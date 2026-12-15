import { sample, seek, clamp, continuityBonus } from "./analysis.js";
import "./compare.css";

export function replacement(cut, track) {
  const start = Math.max(cut.start, track.offset);
  const end = Math.min(cut.end, track.offset + track.duration);
  if (end - start < 0.0499) return [];
  const parts = [];
  if (start > cut.start + 0.001) parts.push({ ...cut, end: start });
  parts.push({ ...cut, start, end, id: track.id, auto: false });
  if (end < cut.end - 0.001) parts.push({ ...cut, start: end });
  return parts;
}

function summary(current, alternative) {
  const metrics = [
    ["sharper detail", (s) => 30 * s.focus],
    ["more balanced exposure", (s) => 30 * (1 - 2 * Math.abs(s.light - 0.5))],
    ["steadier footage", (s) => 20 * s.steady],
    ["stronger subject detection", (s) => 20 * (s.confidence ?? 0)],
  ];
  const diff = current.score - alternative.score;
  if (Math.abs(diff) < 0.5) return "The two angles score about the same.";
  const higher = diff > 0 ? current : alternative;
  const lower = diff > 0 ? alternative : current;
  const [feature, gain] = metrics
    .map(([name, value]) => [name, value(higher) - value(lower)])
    .sort((a, b) => b[1] - a[1])[0];
  const who = diff > 0 ? "The current shot" : "The other angle";
  return (
    who + (gain > 0.5 ? " has " + feature + "." : " scores higher overall.")
  );
}

export function comparePanel(root, icons, choose) {
  const dialog = document.createElement("dialog");
  dialog.id = "comparison";
  dialog.setAttribute("aria-labelledby", "compareTitle");
  dialog.innerHTML = `
    <div class="pairHead"><h2 id="compareTitle">Compare angles</h2>
    <button aria-label="Close comparison" id="closeCompare"><i data-lucide="x"></i></button></div>
    <div id="pairSelect"></div>
    <div id="pairFrames"></div>
    <div id="pairPosition"><span>Overlap</span><input type="range" step="0.01" id="pairScrub" aria-label="Compare at source time"><output id="pairTime" for="pairScrub"></output></div>
    <div id="pairMeters"></div>
    <p id="pairSummary"></p>
    <p id="pairScope"></p>
    <button id="applyCamera" class="yellow"></button>`;
  root.append(dialog);
  icons();
  const get = (s) => dialog.querySelector("#" + s);
  let version = 0;
  get("closeCompare").onclick = () => dialog.close();
  dialog.onclose = () => {
    version++;
    get("pairScrub").oninput = null;
    get("pairSelect").replaceChildren();
    get("pairFrames").replaceChildren();
    get("applyCamera").onclick = null;
  };
  return (tracks, cut, time, fmt) => {
    const source = tracks[cut.id];
    const candidates = tracks.filter(
      (a) => a !== source && replacement(cut, a).length,
    );
    const frame = (a) => {
      const div = document.createElement("div");
      div.innerHTML =
        '<canvas width="440" height="300"></canvas><strong></strong><small></small>';
      div.querySelector("small").textContent = a.name;
      return div;
    };
    const overlap = (a) => [
      Math.max(a.offset, cut.start),
      Math.min(a.offset + a.duration, cut.end),
    ];
    const tabs = get("pairSelect");
    let active, views;
    function select(other) {
      const id = ++version;
      const [start, end] = overlap(other);
      const at = clamp(time, start, Math.max(start, end - 0.025));
      const parts = replacement(cut, other);
      const pair = [source, other];
      const rows = pair.map((a) => sample(a, at));
      const slider = get("pairScrub");
      if (active !== other) {
        active = other;
        views = pair.map(frame);
        get("pairFrames").replaceChildren(...views);
        slider.min = start;
        slider.max = Math.max(start, end - 0.025);
        slider.value = at;
        slider.oninput = () => {
          time = Number(slider.value);
          select(other);
        };
      }
      get("pairTime").textContent = fmt(at);
      slider.setAttribute("aria-valuetext", fmt(at));
      for (const tab of tabs.children)
        tab.setAttribute("aria-pressed", String(+tab.value === other.id));
      const apply = get("applyCamera");
      apply.disabled = true;
      apply.textContent =
        (parts.length > 1 ? "Switch overlap to C" : "Use camera ") +
        (other.id + 1);
      apply.onclick = () => {
        dialog.close();
        choose(parts, other.id, at);
      };
      const markers = [
        ["Score", (v) => Math.round(v.score)],
        ["Detail", (v) => Math.round(v.focus * 100)],
        [
          "Exposure",
          (v) => Math.round((1 - 2 * Math.abs(v.light - 0.5)) * 100),
        ],
        ["Stability", (v) => Math.round(v.steady * 100)],
      ];
      const meters = get("pairMeters");
      meters.replaceChildren();
      for (const [label, fn] of markers) {
        const line = document.createElement("div");
        const values = rows.map(fn);
        line.innerHTML =
          '<span></span><meter min="0" max="100"></meter><b></b><meter min="0" max="100"></meter><span></span>';
        line.querySelector("b").textContent = label;
        line.querySelectorAll("meter").forEach((m, i) => {
          m.value = values[i];
          m.setAttribute("aria-label", "C" + (pair[i].id + 1) + " " + label);
          const n = line.querySelectorAll("span")[i];
          n.textContent = values[i];
          n.classList.toggle("lead", values[i] > values[1 - i]);
        });
        meters.append(line);
      }
      const note =
        (other.match === null && other.raw === 0) ||
        (source.match === null && source.raw === 0)
          ? "Audio sync unverified. Check the offsets in Media."
          : "";
      get("pairSummary").textContent =
        summary(...rows) +
        " " +
        (note ||
          (cut.auto
            ? "Auto cut gives the previous angle a " +
              continuityBonus +
              "-point bonus to avoid rapid switches."
            : "Scores are sampled near the playhead."));
      get("pairScope").textContent =
        parts.length > 1
          ? "Only " +
            fmt(start) +
            "–" +
            fmt(end) +
            " overlaps. The rest of this cut stays on C" +
            (source.id + 1) +
            "."
          : "Applies to this entire cut.";
      Promise.all(
        pair.map(async (a, i) => {
          const div = views[i],
            canvas = div.querySelector("canvas");
          div.querySelector("strong").textContent =
            "C" + (a.id + 1) + (i === 0 ? " · Current" : " · Alternative");
          const v = a.v;
          await seek(v, at - a.offset);
          if (version !== id || !dialog.open) return;
          const scale = Math.min(
            canvas.width / v.videoWidth,
            canvas.height / v.videoHeight,
          );
          const w = v.videoWidth * scale,
            h = v.videoHeight * scale;
          canvas
            .getContext("2d")
            .drawImage(
              v,
              (canvas.width - w) / 2,
              (canvas.height - h) / 2,
              w,
              h,
            );
        }),
      )
        .then(() => {
          if (id === version) apply.disabled = false;
        })
        .catch(() => {
          if (id === version)
            get("pairScope").textContent =
              "Could not load this angle. Close and try again.";
        });
    }
    for (const a of candidates) {
      const button = document.createElement("button");
      button.textContent = "C" + (a.id + 1);
      button.value = a.id;
      button.onclick = () => select(a);
      tabs.append(button);
    }
    tabs.hidden = candidates.length < 2;
    dialog.showModal();
    const atTime = candidates.filter(
      (a) => a.offset <= time && time < a.offset + a.duration,
    );
    select(
      atTime.sort((a, b) => sample(b, time).score - sample(a, time).score)[0] ||
        candidates[0],
    );
  };
}
