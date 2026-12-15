export const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
let model;
async function detect(canvas) {
  if (model === false) return;
  try {
    if (!model) {
      const { Human } = await import("@vladmandic/human");
      const off = { enabled: false };
      model = new Human({
        backend: "cpu",
        modelBasePath: location.origin + "/",
        wasmPath: location.origin + "/",
        cacheSensitivity: 0,
        filter: off,
        gesture: off,
        body: off,
        hand: off,
        face: {
          enabled: true,
          detector: { modelPath: "blazeface.json", rotation: false },
          mesh: off,
          iris: off,
          emotion: off,
          description: off,
          antispoof: off,
          liveness: off,
        },
        object: {
          enabled: false,
          modelPath: "centernet.json",
          minConfidence: 0.35,
        },
      });
      // A canvas may expose WebGL even when the tensor backend can't use it.
      // Resolve the backend before detect() can probe unbundled runtimes.
      let accelerated = false;
      try {
        if (model.tf.env().get("WEBGL_VERSION") === 2)
          accelerated = await model.tf.setBackend("webgl");
      } catch {
        // Devices with disabled or lost GPU contexts use local face detection.
      }
      if (!accelerated && !(await model.tf.setBackend("cpu")))
        throw Error("No local inference backend");
      model.config.backend = accelerated ? "webgl" : "cpu";
      model.config.object.enabled = accelerated;
    }
    const result = await model.detect(canvas);
    if (result.error) throw Error(result.error);
    const target = result.face[0] || result.object[0];
    if (!target) return { label: "Scene" };
    const [x, y, w, h] = target.box;
    return {
      label: target.label || "Face",
      x: (x + w / 2) / canvas.width,
      y: (y + h / 2) / canvas.height,
      confidence: target.score || 0.5,
    };
  } catch (e) {
    console.warn("Detector unavailable", e);
    model = false;
  }
}
export async function envelope(file, ctx) {
  if (file.size > 100 * 1024 * 1024) return null;
  try {
    const audio = await ctx.decodeAudioData(await file.arrayBuffer());
    const data = audio.getChannelData(0),
      step = Math.round(audio.sampleRate / 50);
    return Float32Array.from(
      { length: Math.floor(data.length / step) },
      (_, i) => {
        let sum = 0;
        for (let n = i * step; n < (i + 1) * step; n += 4)
          sum += data[n] * data[n];
        return Math.log(1 + sum * 50);
      },
    );
  } catch {
    return null;
  }
}
// Positive offset means that this recording starts later than the reference.
export function align(a, b) {
  if (!a || !b) return null;
  a = a.subarray(0, 4500);
  b = b.subarray(0, 4500);
  let best = 0.48,
    lag = null;
  const overlap = Math.max(50, Math.floor(Math.min(a.length, b.length) * 0.4));
  for (
    let d = Math.max(-1500, overlap - b.length);
    d <= Math.min(1500, a.length - overlap);
    d++
  ) {
    let x = 0,
      y = 0,
      xy = 0,
      xx = 0,
      yy = 0,
      n = 0;
    for (let i = Math.max(0, d); i < Math.min(a.length, b.length + d); i++) {
      let u = a[i],
        v = b[i - d];
      x += u;
      y += v;
      xx += u * u;
      yy += v * v;
      xy += u * v;
      n++;
    }
    const r = (n * xy - x * y) / Math.sqrt((n * xx - x * x) * (n * yy - y * y));
    if (r > best) {
      best = r;
      lag = d / 50;
    }
  }
  return lag;
}
function grey(ctx, v) {
  ctx.drawImage(v, 0, 0, 64, 40);
  const p = ctx.getImageData(0, 0, 64, 40).data;
  return Uint8Array.from(
    { length: 2560 },
    (_, i) => p[4 * i] * 0.3 + p[4 * i + 1] * 0.6 + p[4 * i + 2] * 0.1,
  );
}
export function displacement(prev, now) {
  let error = Infinity,
    x = 0,
    y = 0;
  for (let dy = -3; dy <= 3; dy++)
    for (let dx = -4; dx <= 4; dx++) {
      let sum = 4 * (Math.abs(dx) + Math.abs(dy));
      for (let r = 5; r < 35; r += 2)
        for (let c = 5; c < 59; c += 2) {
          const k = r * 64 + c;
          sum += Math.abs(prev[k] - now[k + dy * 64 + dx]);
        }
      if (sum < error) {
        x = dx;
        y = dy;
        error = sum;
      }
    }
  return error > 15000 ? [0, 0] : [x / 64, y / 40];
}
export function stabilizer() {
  let prev,
    x = 0,
    y = 0;
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 40;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  return (v) => {
    let now = grey(ctx, v);
    if (prev) {
      const [dx, dy] = displacement(prev, now);
      x = clamp((x + dx) * 0.78, -0.05, 0.05);
      y = clamp((y + dy) * 0.78, -0.05, 0.05);
    }
    prev = now;
    return [x, y];
  };
}
export function seek(v, t) {
  t = clamp(t, 0, Math.max(0, v.duration - 0.025));
  if (Math.abs(v.currentTime - t) < 0.001 && !v.seeking && v.readyState >= 2)
    return Promise.resolve();
  return new Promise((resolve, reject) => {
    let done = () => {
      clearTimeout(timeout);
      v.removeEventListener("seeked", done);
      resolve();
    };
    let timeout = setTimeout(() => {
      v.removeEventListener("seeked", done);
      reject(Error("Could not seek video"));
    }, 8000);
    v.addEventListener("seeked", done);
    v.currentTime = t;
  });
}
export async function inspect(track, status) {
  const { v, duration } = track,
    c = document.createElement("canvas"),
    tiny = document.createElement("canvas");
  c.width = 320;
  c.height = Math.round((320 * v.videoHeight) / v.videoWidth);
  tiny.width = 64;
  tiny.height = 40;
  const ctx = c.getContext("2d"),
    low = tiny.getContext("2d", { willReadFrequently: true });
  const count = Math.min(24, Math.ceil(duration / 2));
  track.step = duration / count;
  let reference, subject;
  for (let i = 0; i < count; i++) {
    status(
      "Camera " +
        (track.id + 1) +
        " · Analyzing frame " +
        (i + 1) +
        " of " +
        count,
    );
    const t = (i + 0.5) * track.step;
    await seek(v, Math.max(0, t - 0.08));
    const prev = grey(low, v);
    await seek(v, t);
    const frame = grey(low, v),
      [dx, dy] = displacement(prev, frame);
    ctx.drawImage(v, 0, 0, c.width, c.height);
    if (!i) track.thumb = c.toDataURL("image/jpeg", 0.7);
    let edges = 0,
      sum = 0,
      weight = 0,
      cx = 0,
      cy = 0;
    for (let j = 65; j < 2495; j++) {
      const edge = Math.abs(
        4 * frame[j] -
          frame[j - 1] -
          frame[j + 1] -
          frame[j - 64] -
          frame[j + 64],
      );
      edges += edge;
      sum += frame[j];
      weight += edge;
      cx += (edge * (j % 64)) / 64;
      cy += (edge * Math.floor(j / 64)) / 40;
    }
    // Reuse the last detection for almost identical shots, especially on CPU.
    const change = reference
      ? frame.reduce(
          (sum, pixel, k) => sum + Math.abs(pixel - reference[k]),
          0,
        ) / frame.length
      : Infinity;
    if (change > 2) {
      subject = await detect(c);
      reference = frame;
    }
    let light = sum / 2430 / 255,
      focus = clamp(edges / 2430 / 34),
      steady = clamp(1 - Math.hypot(dx, dy) * 10);
    let score =
      100 *
      (0.3 * focus +
        0.3 * (1 - 2 * Math.abs(light - 0.5)) +
        0.2 * steady +
        0.2 * (subject?.confidence || 0));
    track.samples.push({
      score,
      light,
      focus,
      steady,
      confidence: subject?.confidence || 0,
      x: subject?.x ?? (cx / weight || 0.5),
      y: subject?.y ?? (cy / weight || 0.5),
      label: subject?.label || "Contrast only · model unavailable",
    });
  }
  await seek(v, 0);
}
export function sample(track, t) {
  return track.samples[
    clamp(
      Math.floor((t - track.offset) / track.step),
      0,
      track.samples.length - 1,
    )
  ];
}
export const continuityBonus = 4;
export function direct(tracks) {
  const end = Math.max(...tracks.map((a) => a.duration + a.offset));
  const points = new Set([0, end]);
  for (const a of tracks) {
    points.add(a.offset);
    points.add(a.offset + a.duration);
  }
  for (let i = 3; i < end; i += 3) points.add(i);
  const times = [...points].sort((a, b) => a - b),
    cuts = [];
  for (let i = 1; i < times.length; i++) {
    let start = times[i - 1],
      stop = times[i],
      t = (start + stop) / 2,
      last = cuts.at(-1);
    const rank = (a) =>
      sample(a, t).score + (last?.id === a.id ? continuityBonus : 0);
    const best = tracks
      .filter((a) => t >= a.offset && t < a.offset + a.duration)
      .sort((a, b) => rank(b) - rank(a))[0];
    if (!best || stop - start < 0.001) continue;
    if (last?.id === best.id && Math.abs(last.end - start) < 0.001)
      last.end = stop;
    else
      cuts.push({
        start,
        end: stop,
        id: best.id,
        auto: true,
        zoom: 1,
        x: 0,
        y: 0,
        rescue: false,
        fade: false,
        smart: true,
      });
  }
  return cuts;
}
