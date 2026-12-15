import { clamp, seek } from "./analysis.js";
import "./timeline.css";

export const layerToolbar = `<section id="stack" hidden>
<div class="layerBar"><b>Layers</b><button id="addTitleLayer">+ Text</button><button id="addVisual">+ Video / image</button><input id="visualFile" type="file" accept="image/*,video/*" hidden></div>
<div id="layerProps" hidden>
<div class="layerBar"><input id="layerText" type="text" maxlength="96" aria-label="Layer text"><input id="layerColor" type="color" aria-label="Text color"><strong id="visualName"></strong>
<button id="lowerLayer">Lower</button><button id="raiseLayer">Raise</button><button id="deleteLayer">Remove</button><button id="closeLayer">Done</button></div>
<div class="layerValues">${["Size", "Opacity", "X", "Y"].map((key) => `<label>${key}<input type="range" id="layer${key}" min="${key === "Size" ? 5 : 0}" max="100"></label>`).join("")}</div>
</div></section>`;

export function mediaLibrary(signal) {
  const cache = new Map();
  function release(file, el) {
    URL.revokeObjectURL(el.src);
    el.removeAttribute("src");
    if (el.tagName === "VIDEO") el.load();
    cache.delete(file);
  }
  function prune(files) {
    for (const [file, el] of cache) if (!files.has(file)) release(file, el);
  }
  signal.addEventListener("abort", () => prune(new Set()));
  async function load(file) {
    if (cache.has(file)) return cache.get(file);
    const video = file.type.startsWith("video/");
    const el = video ? document.createElement("video") : new Image();
    el.muted = true;
    el.playsInline = true;
    el.preload = "auto";
    cache.set(file, el);
    try {
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(
          () => reject(Error("Layer took too long to load.")),
          15000,
        );
        el[video ? "onloadeddata" : "onload"] = () => {
          clearTimeout(timeout);
          resolve();
        };
        el.onerror = () => {
          clearTimeout(timeout);
          reject(Error("Unsupported layer file."));
        };
        el.src = URL.createObjectURL(file);
      });
      if (
        video &&
        (!el.videoWidth || !Number.isFinite(el.duration) || el.duration < 0.05)
      )
        throw Error("Use a video layer with a valid duration.");
      return el;
    } catch (error) {
      release(file, el);
      throw error;
    }
  }
  function pause() {
    for (const el of cache.values()) el.pause?.();
  }
  function prepare(layers, t) {
    return Promise.all(
      layers
        .filter((l) => l.kind === "video")
        .map((l) => {
          const v = cache.get(l.file);
          if (v)
            return seek(v, clamp(t - l.start, 0, l.end - l.start) + l.offset);
        }),
    );
  }
  function paint(ctx, layers, t, playing) {
    const { width: w, height: h } = ctx.canvas;
    for (const l of layers) {
      const el = cache.get(l.file);
      if (t < l.start || t >= l.end) {
        el?.pause?.();
        continue;
      }
      const x = (w * l.x) / 100,
        y = (h * l.y) / 100;
      ctx.save();
      ctx.globalAlpha = l.opacity / 100;
      if (l.kind === "text") {
        const size = (Math.min(w, h) * l.size) / 100;
        ctx.font = "700 " + size + 'px "Space Grotesk Variable",sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = l.color;
        ctx.shadowColor = "#000b";
        ctx.shadowBlur = size / 9;
        ctx.fillText(l.text, x, y, w * 0.96);
      } else if (el) {
        if (l.kind === "video" && playing) {
          const at = t - l.start + l.offset;
          if (!el.seeking && Math.abs(el.currentTime - at) > 0.15)
            el.currentTime = at;
          if (el.paused && !el.ended) el.play().catch(() => {});
        }
        if (l.kind === "image" || el.readyState >= 2) {
          const width = el.videoWidth || el.naturalWidth,
            height = el.videoHeight || el.naturalHeight;
          const scale = (Math.min(w / width, h / height) * l.size) / 100;
          ctx.drawImage(
            el,
            x - (width * scale) / 2,
            y - (height * scale) / 2,
            width * scale,
            height * scale,
          );
        }
      }
      ctx.restore();
    }
  }
  return { load, paint, prepare, pause, prune };
}

const cachedPeaks = new WeakMap();
export function waveform(data, width, start, duration, loop = false) {
  if (!data?.length) return;
  let peaks = cachedPeaks.get(data);
  if (!peaks) {
    if (loop) {
      const channel = data.getChannelData(0),
        step = Math.round(data.sampleRate / 50);
      peaks = Float32Array.from(
        { length: Math.ceil(channel.length / step) },
        (_, i) => {
          let peak = 0;
          for (
            let j = i * step;
            j < Math.min((i + 1) * step, channel.length);
            j += 4
          )
            peak = Math.max(peak, Math.abs(channel[j]));
          return peak;
        },
      );
    } else peaks = data;
    const max = peaks.reduce((a, b) => Math.max(a, b), 0.0001);
    peaks = peaks.map((a) => a / max);
    cachedPeaks.set(data, peaks);
  }
  const c = document.createElement("canvas");
  c.className = "wave";
  c.width = clamp(Math.round(width), 2, 8192);
  c.height = 32;
  c.setAttribute("aria-hidden", "true");
  const ctx = c.getContext("2d");
  ctx.fillStyle = loop ? "#70ebca" : "#7bd8ff";
  for (let x = 0; x < c.width; x += 3) {
    const a = Math.floor(50 * (start + (duration * x) / c.width));
    const b = Math.ceil(50 * (start + (duration * (x + 3)) / c.width));
    let peak = 0;
    for (let j = a; j < b; j++)
      peak = Math.max(peak, peaks[loop ? j % peaks.length : j] || 0);
    const h = Math.max(1, Math.round(peak * 30));
    ctx.fillRect(x, 16 - h / 2, 2, h);
  }
  return c;
}

// Keep the captured pointer on the original node until the gesture ends.
export function dragTime(node, scroll, seconds, onStart, show, commit, tap) {
  node.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onStart();
    node.setPointerCapture(e.pointerId);
    const left = scroll.scrollLeft,
      scale = seconds / scroll.firstElementChild.clientWidth;
    let moved = false,
      value;
    const hint = document.createElement("output");
    hint.className = "trimHint";
    node.onpointermove = (m) => {
      if (!moved && Math.abs(m.clientX - e.clientX) < 3) return;
      moved = true;
      const r = scroll.getBoundingClientRect();
      if (m.clientX < r.left + 12) scroll.scrollLeft -= 9;
      if (m.clientX > r.right - 12) scroll.scrollLeft += 9;
      value = show((m.clientX - e.clientX + scroll.scrollLeft - left) * scale);
      hint.textContent = value.label;
      hint.style.left = clamp(m.clientX, 75, innerWidth - 75) + "px";
      hint.style.top = Math.max(8, m.clientY - 70) + "px";
      if (!hint.isConnected) document.body.append(hint);
    };
    function finish(up) {
      hint.remove();
      node.onpointermove = node.onpointerup = node.onlostpointercapture = null;
      if (moved) commit(up ? value : null);
      else if (up) tap?.();
    }
    node.onpointerup = () => finish(true);
    node.onlostpointercapture = () => finish(false);
  };
  node.onclick = (e) => {
    e.stopPropagation();
    if (e.detail === 0) tap?.();
  };
}

export function edges(parent, attach) {
  for (const key of ["start", "end"]) {
    const handle = document.createElement("span");
    handle.className = "edge " + key;
    handle.title = key === "start" ? "Trim start" : "Trim end";
    parent.append(handle);
    attach(handle, key);
  }
}
