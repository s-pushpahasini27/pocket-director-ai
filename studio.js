import "./studio.css";
import {
  mediaLibrary,
  layerToolbar,
  dragTime,
  edges,
  waveform,
} from "./timeline.js";
import {
  rack,
  stock,
  asset,
  libraryHTML,
  looks,
  paintText,
  softwareLook,
  draggable,
} from "./tools.js";
import { transcribe } from "./captions.js";
import {
  inspect,
  align,
  envelope,
  direct,
  sample,
  stabilizer,
  seek,
  clamp,
} from "./analysis.js";
import { draftSession } from "./projects.js";
import { exportPanel } from "./export.js";
import { comparePanel, replacement } from "./compare.js";
export function setup(icons, exit, projects, owner, existing, copy) {
  const lifetime = new AbortController();
  const root = document.querySelector("#studio");
  const $ = (id) => root.querySelector("#" + id);
  const icon = (name) => '<i data-lucide="' + name + '"></i>';
  root.innerHTML = `<div class="bar">
 <button id="exit" aria-label="Home" title="Home"><i data-lucide="aperture"></i></button>
 <button id="browse" aria-label="My projects" title="My projects"><i data-lucide="folder-open"></i><span>Projects</span></button>
 <div class="projectName"><input id="title" maxlength="80" placeholder="Untitled project" aria-label="Project name"><small id="saved" role="status">New project</small></div>
 <button id="save" aria-label="Save draft" title="Save draft"><i data-lucide="save"></i></button>
 <button id="add" aria-label="Import videos"><i data-lucide="plus"></i><span>Import</span></button>
 <button id="export" class="yellow"><i data-lucide="download"></i> Export</button></div>
 <input type="file" id="files" accept="video/*" multiple hidden>
 <div id="project" class="blank">
 <div class="work">
 <section class="panel" id="sources"><h4>Media</h4><label>Import as<select id="mode"><option value="auto">Multi-camera</option><option value="sequence">Sequence</option></select></label><div id="cams"><button id="addFirst">${icon("plus")} Add camera angles</button></div><button id="auto" class="yellow">Rebuild auto cut</button><p>Uses all original clips. Undo to restore your edit.</p>${libraryHTML}</section>
 <div class="monitor"><div class="screen"><div id="empty"><button id="drop">${icon("upload")}<h3>Import your footage</h3><p>Drop videos here or choose files</p><small>Multiple angles · Local processing</small></button><button id="demoProject">${icon("play")} Try sample project</button></div>
 <canvas id="view"></canvas></div>
 <div class="tools"><button id="previous" aria-label="Previous cut" title="Previous cut"><i data-lucide="skip-back"></i></button><button id="play" aria-label="Play or pause"></button><button id="next" aria-label="Next cut" title="Next cut"><i data-lucide="skip-forward"></i></button><button id="sound" aria-label="Toggle sound"></button><output id="time">0:00.0 / 0:00.0</output>
 <select id="ratio" aria-label="Aspect ratio"><option>16:9</option><option>9:16</option><option>1:1</option><option>4:5</option></select><button id="full" aria-label="Fullscreen preview" title="Fullscreen preview"><i data-lucide="maximize"></i></button></div></div>
 ${rack(icon)}
 <section class="panel" id="inspector"><h4 id="decision">Cut inspector</h4><p id="reason">Import clips to compare sharpness, lighting and stability across angles.</p><div id="metrics"></div>
 <button id="compare" hidden>${icon("film")} Compare angles</button>
 <label>Camera<select id="angle"></select></label>
 <label>Smart reframe<input id="smart" type="checkbox"></label>
 <label>Zoom<input id="zoom" type="range" min="1" max="3" step=".01"></label>
 <label>Pan X<input id="x" type="range" min="-1" max="1" step=".01"></label>
 <label>Pan Y<input id="y" type="range" min="-1" max="1" step=".01"></label>
 <label>Footage rescue<input id="rescue" type="checkbox"></label>
 <p>Lift shadows, sharpen and stabilize with a small crop.</p>
 <label>Fade through black<input id="fade" type="checkbox"></label></section>
 <div id="timeline"><div class="tools"><b>Timeline <small>Drag clips to reorder</small></b><button id="undo">${icon("undo-2")} Undo</button><button id="redo"><i data-lucide="redo-2"></i> Redo</button><button id="split">${icon("scissors")} Split</button><button id="remove">${icon("trash-2")} Delete</button>
 <div id="magnify"><button id="zoomOut" aria-label="Zoom out timeline"><i data-lucide="minus"></i></button><output id="level">1×</output><button id="zoomIn" aria-label="Zoom in timeline"><i data-lucide="plus"></i></button></div><label>In <input type="number" id="start" step=".01"></label><label>Out <input type="number" id="end" step=".01"></label></div>
 ${layerToolbar}
 <div id="scroll"><div id="lanes"><input type="range" id="scrub" step=".001" min="0" aria-label="Playhead"><div id="rows"><div>Cut</div><div>C1</div><div>C2</div></div><div id="needle"></div></div></div></div></div></div>
 <div id="message" role="status" hidden></div><dialog id="progress"><h3 id="task"></h3><p id="status"></p><progress></progress><button id="cancel">Cancel export</button></dialog>
 <svg width="0" height="0" style="position:absolute"><filter id="sharp"><feConvolveMatrix order="3" kernelMatrix="0 -0.22 0 -0.22 1.88 -0.22 0 -0.22 0" preserveAlpha="true"/></filter></svg>`;
  icons();
  let tracks = [],
    cuts = [],
    history = [],
    future = [],
    magnification = 1,
    index = 0,
    pos = 0,
    playing = false,
    token = 0,
    ac,
    bus,
    muted = false,
    stabilize = stabilizer(),
    notice;
  const canvas = $("view"),
    ctx = canvas.getContext("2d", { alpha: false });
  const nativeFilter = "filter" in ctx;
  const cut = () => cuts[index],
    length = (c) => (c.end - c.start) / (c.speed || 1),
    total = () => cuts.reduce((s, c) => s + length(c), 0);
  const before = (i) => cuts.slice(0, i).reduce((s, c) => s + length(c), 0);
  const fmt = (n) =>
    Math.floor(n / 60) + ":" + (n % 60).toFixed(1).padStart(4, "0");
  const pct = (n) => Math.round(n * 100) + "%";
  const report = (s) => {
    $("message").hidden = false;
    $("message").textContent = s;
    clearTimeout(notice);
    notice = setTimeout(() => ($("message").hidden = true), 5500);
  };
  const localTime = () =>
    (pos - before(index)) * (cut().speed || 1) + cut().start;
  const status = (s) => ($("status").textContent = s);
  const openTask = (title, record = false) => {
    $("task").textContent = title;
    $("cancel").hidden = !record;
    $("progress").showModal();
  };
  $("progress").oncancel = (e) => {
    e.preventDefault();
    if (speechJob) $("cancel").click();
  };
  let savingTimer,
    dirty = false,
    restoring = false;
  const field = $("title");
  field.value = existing ? existing.name + (copy ? " copy" : "") : "";
  const session = draftSession(owner, existing, copy, (label, failed) => {
    $("saved").textContent = dirty ? "Saving…" : label;
    $("saved").classList.toggle("failed", !!failed);
  });
  function save(output) {
    clearTimeout(savingTimer);
    if (!cuts.length || restoring) return session.flush();
    dirty = false;
    const state = {
      name: field.value.trim() || "Untitled project",
      tracks: tracks.map(({ v, file, ...data }) => data),
      layers: copyLayers(),
      cuts,
      index,
      pos,
      muted,
      song,
      volume,
      original,
      ratio: $("ratio").value,
      duration: total(),
      thumb: tracks[cuts[0].id].thumb,
    };
    return session.save(state, tracks, output);
  }
  function schedule() {
    if (!cuts.length || restoring) return;
    dirty = true;
    session.dirty();
    clearTimeout(savingTimer);
    savingTimer = setTimeout(() => save(), 240);
  }
  field.oninput = schedule;
  field.onchange = () => {
    if (!field.value.trim()) field.value = "Untitled project";
  };
  $("save").onclick = () => save();
  const resize = new ResizeObserver(() => {
    if (cuts.length && $("scroll")?.clientWidth) timeline();
  });
  resize.observe($("scroll"));
  lifetime.signal.addEventListener("abort", () => resize.disconnect());
  window.addEventListener(
    "pagehide",
    () => {
      if (dirty) save();
    },
    { signal: lifetime.signal },
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden && dirty) save();
    },
    { signal: lifetime.signal },
  );
  async function leave(destination) {
    stop();
    const saved = await (dirty ? save() : session.flush());
    if (
      !saved &&
      !confirm(
        "Your latest changes could not be saved. Leave and discard unsaved changes?",
      )
    )
      return;
    lifetime.abort();
    if (ac) ac.close();
    for (const a of tracks) {
      URL.revokeObjectURL(a.v.src);
      a.v.removeAttribute("src");
      a.v.load();
    }
    clearTimeout(notice);
    root.ondrop = root.ondragover = null;
    root.replaceChildren();
    destination();
  }
  $("exit").onclick = () => leave(exit);
  $("browse").onclick = () => leave(projects);
  function panel(name) {
    const selected = $("extras").querySelector("#" + name);
    $("extras").hidden = !selected;
    for (const el of $("extras").children) el.hidden = el !== selected;
    $("extras").scrollTop = 0;
    if (innerWidth > 950 && name === "timeline") name = "sources";
    $("project").dataset.panel = name;
    $("project").classList.toggle("showTools", !!selected);
    if (innerWidth <= 950 && window.scrollY > 70)
      window.scrollTo({ top: 0, behavior: "instant" });

    if (name === "timeline" && cuts.length) timeline();
    root
      .querySelectorAll("#panels button")
      .forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.panel === name)),
      );
  }
  root
    .querySelectorAll("#panels button")
    .forEach((b) => (b.onclick = () => panel(b.dataset.panel)));
  panel(innerWidth <= 950 ? "timeline" : "sources");
  $("full").onclick = async () => {
    const viewer = root.querySelector(".monitor");
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (viewer.requestFullscreen) await viewer.requestFullscreen();
      else viewer.classList.toggle("expanded");
    } catch {
      viewer.classList.toggle("expanded");
    }
  };
  function jump(step) {
    stop();
    index = clamp(index + step, 0, cuts.length - 1);
    pos = before(index);
    render();
  }
  $("previous").onclick = () => jump(-1);
  $("next").onclick = () => jump(1);
  function zoomTimeline(step) {
    magnification = clamp(magnification + step, 1, 10);
    $("level").textContent = magnification + "×";
    timeline();
    $("scroll").scrollLeft =
      ($("lanes").scrollWidth * pos) / total() - $("scroll").clientWidth / 2;
  }
  $("zoomIn").onclick = () => zoomTimeline(1);
  $("zoomOut").onclick = () => zoomTimeline(-1);
  const editControls = root.querySelectorAll(
    "#export,#save,#previous,#next,#play,#sound,#auto,#inspector input,#inspector select,#timeline button,#timeline input,#panels button:not([data-panel=timeline],[data-panel=sources],[data-panel=inspector])",
  );
  editControls.forEach((el) => (el.disabled = true));
  $("scrub").value = 0;
  $("addFirst").onclick =
    $("add").onclick =
    $("drop").onclick =
      () => $("files").click();
  $("files").onchange = (e) => {
    load([...e.target.files], null, $("mode").value === "sequence");
    e.target.value = "";
  };
  root.ondragover = (e) => e.preventDefault();
  root.ondrop = (e) => {
    e.preventDefault();
    if (!root.querySelector("dialog[open]"))
      load([...e.dataTransfer.files], null, $("mode").value === "sequence");
  };
  function initAudio() {
    if (!ac) {
      ac = new AudioContext();
      bus = ac.createMediaStreamDestination();
    }
    return ac.resume();
  }
  async function load(files, restore, append = false, analysis = []) {
    restoring = !!restore;
    if (!files.length) return;
    stop();
    openTask(restore ? "Opening project" : "Reading footage");
    status("Preparing local analysis…");
    const failed = [],
      old = tracks.length;
    try {
      initAudio();
      for (const file of files) {
        const v = document.createElement("video");
        v.preload = "auto";
        v.playsInline = true;
        v.muted = true;
        try {
          status("Opening " + file.name);
          await new Promise((ok, no) => {
            const timeout = setTimeout(() => no(Error("Timed out")), 15000);
            v.onloadeddata = () => {
              clearTimeout(timeout);
              ok();
            };
            v.onerror = () => {
              clearTimeout(timeout);
              no(Error(v.error?.message || "Unsupported video"));
            };
            v.src = URL.createObjectURL(file);
          });
          if (!v.videoWidth) throw Error("Missing video");
          if (!Number.isFinite(v.duration)) {
            await new Promise((ok, no) => {
              const timer = setTimeout(() => no(Error("No duration")), 5000);
              v.onseeked = () => {
                clearTimeout(timer);
                ok();
              };
              v.currentTime = 1e7;
            });
            v.onseeked = null;
          }
          if (!Number.isFinite(v.duration) || v.duration < 0.05)
            throw Error("Invalid duration");
          const a = {
            v,
            file,
            id: tracks.length,
            duration: v.duration,
            name: file.name,
            samples: [],
            offset: 0,
          };
          if (restore) Object.assign(a, restore.tracks[a.id]);
          else {
            if (analysis[a.id - old]) Object.assign(a, analysis[a.id - old]);
            else await inspect(a, status);
            status("Matching audio · " + file.name);
            a.env = await envelope(file, ac);
            a.match = append ? null : a.id ? align(tracks[0].env, a.env) : 0;
            a.raw = a.match ?? 0;
          }
          const source = ac.createMediaElementSource(v);
          source.connect(bus);
          source.connect(ac.destination);
          tracks.push(a);
        } catch (e) {
          console.warn(e);
          URL.revokeObjectURL(v.src);
          failed.push(file.name);
          if (restore)
            throw Error(
              "Unable to reopen the source clip. Your saved project was not changed.",
            );
        }
      }
      if (tracks.length > old) {
        if (old) remember();
        $("empty").hidden = true;
        $("project").classList.remove("blank");
        editControls.forEach((el) => (el.disabled = false));
        if (!field.value.trim())
          field.value = tracks[0].name.replace(/\.[^.]+$/, "").slice(0, 80);
        if (restore) {
          $("mode").value = "sequence";
          cuts = restore.cuts;
          layers = restore.layers || [];
          for (const layer of layers)
            if (layer.file) await media.load(layer.file);
          muted = restore.muted;
          original = restore.original ?? true;
          volume = restore.volume ?? 36;
          if (restore.song) {
            song = restore.song;
            try {
              songAudio = await ac.decodeAudioData(await song.arrayBuffer());
            } catch {
              report("Music could not be decoded. Choose another track.");
            }
          }
          index = restore.index;
          pos = restore.pos;
          if (pos >= total() - 0.01) {
            index = 0;
            pos = 0;
          }
          $("ratio").value = restore.ratio;
          $("sound").innerHTML = icon(muted ? "volume-x" : "volume-2");
          $("saved").textContent = restore.draft
            ? "Draft saved"
            : "Export saved";
          size();
          render();
          restoring = false;
          if (copy) save();
        } else {
          if (append) {
            index = cuts.length;
            pos = total();
            cuts.push(
              ...tracks.slice(old).map((a) => ({
                id: a.id,
                start: a.offset,
                end: a.offset + a.duration,
                auto: false,
                zoom: 1,
                x: 0,
                y: 0,
                rescue: false,
                smart: true,
                fade: false,
              })),
            );
            render();
          } else rebuild();
          $("mode").value = "sequence";
          save();
        }
      }
      if (failed.length)
        report(
          "Could not open " +
            failed.join(", ") +
            ". Try a browser-compatible MP4 or WebM.",
        );
    } catch (e) {
      if (restore) {
        $("add").disabled = $("drop").disabled = $("addFirst").disabled = true;
        root.ondrop = null;
      }
      report(e.message);
    } finally {
      $("progress").close();
    }
  }
  function normalize() {
    const min = Math.min(...tracks.map((a) => a.raw));
    tracks.forEach((a) => (a.offset = a.raw - min));
  }
  function rebuild() {
    $("export").disabled = false;
    normalize();
    cuts = direct(tracks);
    pos = 0;
    index = 0;
    render();
  }
  function snapshot() {
    return {
      cuts: structuredClone(cuts),
      layers: copyLayers(),
      selected,
      index,
      pos,
      offsets: tracks.map((a) => a.raw),
      cues: tracks.map((a) => structuredClone(a.cues)),
      song,
      songAudio,
      original,
      volume,
    };
  }
  function remember() {
    stop();
    history.push(snapshot());
    future.length = 0;
    if (history.length > 50) history.shift();
    $("undo").disabled = false;
    $("redo").disabled = true;
    schedule();
  }
  function travel(from, to) {
    if (!from.length) return;
    stop();
    to.push(snapshot());
    const prev = from.pop();
    cuts = prev.cuts;
    layers = prev.layers;
    selected = prev.selected;
    index = prev.index;
    pos = prev.pos;
    prev.offsets.forEach((o, i) => (tracks[i].raw = o));
    prev.cues.forEach((cues, i) => (tracks[i].cues = cues));
    ({ song, songAudio, original, volume } = prev);
    normalize();
    render();
    schedule();
  }
  $("undo").onclick = () => travel(history, future);
  $("redo").onclick = () => travel(future, history);
  $("auto").onclick = () => {
    remember();
    rebuild();
  };
  function sources() {
    $("cams").replaceChildren();
    tracks.forEach((a) => {
      const el = document.createElement("div");
      el.innerHTML = '<button><img alt=""><span></span></button><p></p>';
      el.querySelector("img").src = a.thumb;
      el.querySelector("span").textContent = "C" + (a.id + 1) + " · " + a.name;
      el.querySelector("p").textContent =
        a.v.videoWidth +
        "×" +
        a.v.videoHeight +
        " · " +
        fmt(a.duration) +
        " · " +
        (!a.id
          ? "Reference"
          : a.raw !== (a.match ?? 0)
            ? "Manual"
            : a.match === null
              ? "No audio match"
              : "Synced");
      el.querySelector("button").onclick = () => switchTo(a.id);
      if (a.id) {
        const label = document.createElement("label");
        label.innerHTML =
          'Offset (s)<input type="number" step=".02" min="-3600" max="3600" title="Changing sync rebuilds the cut">';
        const field = label.querySelector("input");
        field.value = a.raw;
        field.onchange = () => {
          remember();
          a.raw = clamp(+field.value, -3600, 3600);
          rebuild();
          report("Sync changed and cut rebuilt. Undo to restore.");
        };
        el.append(label);
      }
      $("cams").append(el);
    });
  }
  function covers(a, c) {
    return (
      c.start >= a.offset - 0.001 && c.end <= a.offset + a.duration + 0.001
    );
  }
  function switchTo(id) {
    if (!covers(tracks[id], cut()))
      return report(
        "This angle covers only part of the cut. Split or trim it first.",
      );
    remember();
    cut().id = id;
    cut().auto = false;
    render();
  }
  $("angle").onchange = (e) => switchTo(+e.target.value);
  const compare = comparePanel(root, icons, (parts, otherId, at) => {
    remember();
    const original = cut();
    pos = before(index) + (at - original.start) / (original.speed || 1);
    cuts.splice(index, 1, ...parts);
    index += parts.findIndex((part) => part.id === otherId);
    render();
    report("Switched to C" + (otherId + 1) + " · Undo to restore");
  });
  $("compare").onclick = () => {
    stop();
    compare(tracks, cut(), localTime(), fmt);
  };
  $("comparison").addEventListener("close", () => preview());
  function metrics() {
    const a = tracks[cut().id],
      m = sample(a, localTime());
    $("decision").textContent =
      (cut().auto ? "Auto cut" : "Manual cut") + " · C" + (a.id + 1);
    $("reason").textContent =
      m.label +
      " · " +
      Math.round(m.score) +
      "/100. " +
      (cut().auto
        ? "Ranked by detail, exposure, stability and subject confidence. Small differences favor the current angle."
        : "You selected this angle.");
    $("metrics").textContent =
      "Detail " +
      pct(m.focus) +
      " · Light " +
      pct(m.light) +
      " · Stable " +
      pct(m.steady);
  }
  const keys = ["smart", "zoom", "x", "y", "rescue", "fade"];
  function inspector() {
    metrics();
    $("compare").hidden = !tracks.some(
      (a) => a.id !== cut().id && replacement(cut(), a).length,
    );
    effects();
    $("angle").replaceChildren(
      ...tracks.map((a) => {
        const option = new Option("Camera " + (a.id + 1), a.id);
        option.disabled = !covers(a, cut());
        return option;
      }),
    );
    $("angle").value = cut().id;
    for (let k of keys)
      $(k)[$(k).type === "checkbox" ? "checked" : "value"] = cut()[k];
    const offset = tracks[cut().id].offset;
    for (let k of ["start", "end"]) $(k).value = (cut()[k] - offset).toFixed(2);
    $("remove").disabled = cuts.length === 1;
  }
  keys.forEach((k) => {
    const f = $(k);
    let editing = false;
    f.oninput = () => {
      if (!editing) remember();
      editing = true;
      cut()[k] = f.type === "checkbox" ? f.checked : +f.value;
      draw();
      schedule();
    };
    f.onchange = () => (editing = false);
  });
  for (let k of ["start", "end"])
    $(k).onchange = (e) => {
      const c = cut(),
        a = tracks[c.id],
        t = +e.target.value + a.offset;
      if (
        t < a.offset ||
        t > a.duration + a.offset + 0.01 ||
        (k === "start" ? c.end - t : t - c.start) < 0.05
      ) {
        inspector();
        return report("Choose valid source times in seconds.");
      }
      remember();
      c[k] = Math.min(t, a.offset + a.duration);
      pos = before(index);
      render();
    };
  $("split").onclick = () => {
    const t = localTime(),
      c = cut();
    if (Math.min(t - c.start, c.end - t) < 0.05)
      return report("Move the playhead inside a cut to split it.");
    remember();
    cuts.splice(index + 1, 0, { ...c, start: t });
    c.end = t;
    index++;
    render();
  };
  $("remove").onclick = () => {
    if (cuts.length < 2) return;
    remember();
    cuts.splice(index, 1);
    index = Math.min(index, cuts.length - 1);
    pos = before(index);
    render();
  };
  let song = null,
    songAudio,
    songNode,
    volume = 36,
    original = true,
    musicGain,
    speechJob;
  const defaults = {
    overlay: "",
    face: "Display",
    ink: "#ffffff",
    plate: false,
    scaleText: 11,
    heightText: 50,
    speed: 1,
  };
  function move(from, to) {
    if (to < 0 || to >= cuts.length) return;
    remember();
    cuts.splice(to, 0, cuts.splice(from, 1)[0]);
    index = to;
    pos = before(index);
    render();
    $("rows").firstChild.children[index].focus({ preventScroll: true });
  }
  function effects() {
    const c = cut(),
      a = tracks[c.id];
    for (const [key, d] of Object.entries(defaults))
      $(key)[typeof d === "boolean" ? "checked" : "value"] = c[key] ?? d;
    rateLabel();
    for (const b of root.querySelectorAll("[data-look]")) {
      b.setAttribute("aria-pressed", b.dataset.look === (c.look || "Original"));
      if (b.firstChild.src !== a.thumb) b.firstChild.src = a.thumb;
    }
    $("original").checked = original;
    $("songName").textContent = song?.name || "No music added";
    $("volume").value = volume;
    $("volume").disabled = $("clearSong").disabled = !song;
    $("speechSource").textContent = "Source " + (a.id + 1) + " · " + a.name;
    $("transcript").replaceChildren();
    $("clearSpeech").hidden = !a.cues?.length;
    for (const cue of a.cues || []) {
      const row = document.createElement("div"),
        seekBtn = document.createElement("button"),
        input = document.createElement("input");
      seekBtn.textContent = fmt(cue.start);
      seekBtn.onclick = () => {
        const time = cue.start + a.offset;
        const at = cuts.findIndex(
          (c) => c.id === a.id && time < c.end && cue.end + a.offset > c.start,
        );
        if (at < 0) return report("This caption is outside the current edit.");
        stop();
        index = at;
        pos =
          before(at) +
          Math.max(0, time - cut().start + 0.005) / (cut().speed || 1);
        render();
      };
      input.value = cue.text;
      input.maxLength = 72;
      input.setAttribute("aria-label", "Caption " + seekBtn.textContent);
      let typing = false;
      input.oninput = () => {
        if (!typing) remember();
        typing = true;
        cue.text = input.value;
        draw();
        schedule();
      };
      input.onblur = () => (typing = false);
      row.append(seekBtn, input);
      $("transcript").append(row);
    }
  }
  function rateLabel() {
    const c = cut(),
      speed = c.speed || 1;
    $("factor").textContent = Number(speed.toFixed(2)) + "×";
    $("speedDuration").textContent =
      "Clip duration · " + length(c).toFixed(2) + " s";
    for (const b of root.querySelectorAll("[data-rate]"))
      b.setAttribute("aria-pressed", Number(b.dataset.rate) === speed);
  }
  for (const [key, d] of Object.entries(defaults)) {
    const input = $(key);
    let editing = false;
    input.oninput = () => {
      if (!editing || playing) remember();
      editing = true;
      const time = localTime();
      cut()[key] =
        typeof d === "number"
          ? +input.value
          : typeof d === "boolean"
            ? input.checked
            : input.value;
      if (key === "speed") {
        pos = before(index) + (time - cut().start) / cut().speed;
        rateLabel();
        update();
      }
      timeline();
      draw();
      schedule();
    };
    input.onchange = input.onblur = () => (editing = false);
  }
  $("clearText").onclick = () => {
    remember();
    cut().overlay = "";
    render();
  };
  root.querySelectorAll("[data-rate]").forEach(
    (b) =>
      (b.onclick = () => {
        $("speed").value = b.dataset.rate;
        $("speed").oninput();
        $("speed").onchange();
      }),
  );
  root.querySelectorAll("[data-look]").forEach(
    (b) =>
      (b.onclick = () => {
        remember();
        cut().look = b.dataset.look;
        render();
      }),
  );
  function pauseSong() {
    songNode?.stop();
    songNode = null;
  }
  function playSong() {
    pauseSong();
    if (!songAudio || muted) return;
    songNode = ac.createBufferSource();
    songNode.buffer = songAudio;
    songNode.loop = true;
    if (!musicGain) {
      musicGain = ac.createGain();
      musicGain.connect(bus);
      musicGain.connect(ac.destination);
    }
    musicGain.gain.value = volume / 100;
    songNode.connect(musicGain);
    songNode.start(0, pos % songAudio.duration);
  }
  async function addMusic(file) {
    stop();
    openTask("Adding music");
    status("Decoding audio on this device…");
    try {
      await initAudio();
      file = await file;
      const audio = await ac.decodeAudioData(await file.arrayBuffer());
      remember();
      song = file;
      songAudio = audio;
      render();
    } catch {
      report("Could not read that audio. Try MP3 or WAV.");
    } finally {
      $("progress").close();
    }
  }
  $("chooseSong").onclick = () => $("songFile").click();
  $("songFile").onchange = (e) => {
    if (e.target.files.length) addMusic(e.target.files[0]);
    e.target.value = "";
  };
  $("coast").onclick = () =>
    addMusic(asset("coast.mp3", "Coastline.mp3", "audio/mpeg"));
  $("clearSong").onclick = () => {
    remember();
    song = songAudio = null;
    render();
  };
  $("volume").oninput = (e) => {
    volume = +e.target.value;
    if (musicGain) musicGain.gain.value = volume / 100;
    schedule();
  };
  $("original").onchange = (e) => {
    original = e.target.checked;
    timeline();
    tracks.forEach((a) => (a.v.muted = muted || !original));
    schedule();
  };
  $("clearSpeech").onclick = () => {
    remember();
    tracks[cut().id].cues = [];
    render();
  };
  $("listen").onclick = async () => {
    stop();
    const a = tracks[cut().id];
    speechJob = new AbortController();
    $("cancel").textContent = "Cancel";
    $("cancel").onclick = () => speechJob.abort();
    openTask("Auto captions", true);
    try {
      const cues = await transcribe(a.file, status, speechJob.signal);
      if (!cues.length)
        return report("No English speech detected in this source.");
      remember();
      a.cues = cues;
      const first = cues.find(
        (c) => c.end + a.offset > cut().start && c.start + a.offset < cut().end,
      );
      if (first)
        pos =
          before(index) +
          Math.max(0, first.start + a.offset - cut().start + 0.01) /
            (cut().speed || 1);
      render();
    } catch (e) {
      if (e.name !== "AbortError") report(e.message);
    } finally {
      speechJob = null;
      $("cancel").textContent = "Cancel export";
      $("progress").close();
    }
  };
  async function samples(ids) {
    stop();
    initAudio();
    openTask("Sample project");
    status("Opening local clips…");
    try {
      const files = await Promise.all(
        ids.map((i) =>
          asset(stock[i][0] + ".mp4", stock[i][1] + ".mp4", "video/mp4"),
        ),
      );
      if (!tracks.length && ids.length > 1) field.value = "Motion study";
      const cache = await fetch("/sample-analysis.json")
        .then((r) => r.json())
        .catch(() => ({}));
      $("progress").close();
      await load(
        files,
        null,
        true,
        ids.map((i) => cache[stock[i][0]]),
      );
      panel(innerWidth <= 950 ? "timeline" : "sources");
    } catch (e) {
      $("progress").close();
      report(e.message);
    }
  }
  $("demoProject").onclick = () => samples([0, 1, 2]);
  root
    .querySelectorAll("[data-sample]")
    .forEach((b) => (b.onclick = () => samples([+b.dataset.sample])));

  let layers = [],
    selected = null;
  const media = mediaLibrary(lifetime.signal);
  const copyLayers = () => layers.map((l) => ({ ...l }));
  const currentLayer = () => layers.find((l) => l.key === selected);
  const percent = (n) => (100 * n) / total() + "%";
  function locate(t) {
    pos = clamp(t, 0, total());
    index = cuts.findIndex((c, i) => before(i) + length(c) > pos);
    if (index < 0) index = cuts.length - 1;
  }
  function properties() {
    const l = currentLayer();
    $("stack").hidden = !cuts.length;
    $("layerProps").hidden = !l;
    if (!l) return;
    $("layerText").hidden = $("layerColor").hidden = l.kind !== "text";
    $("visualName").hidden = l.kind === "text";
    $("visualName").textContent =
      (l.kind === "video" ? "Muted · " : "") + (l.file?.name || "");
    $("lowerLayer").disabled = l === layers[0];
    $("raiseLayer").disabled = l === layers.at(-1);
    for (const k of ["Text", "Color", "Size", "Opacity", "X", "Y"]) {
      const field = $("layer" + k);
      if (document.activeElement !== field)
        field.value = l[k.toLowerCase()] ?? "";
    }
  }
  function selectLayer(l) {
    stop();
    selected = l?.key;
    if (l && (pos < l.start || pos >= l.end)) locate(l.start);
    render();
  }
  function addLayer(file, element) {
    const kind = !file
      ? "text"
      : element.tagName === "VIDEO"
        ? "video"
        : "image";
    const start = pos >= total() - 0.05 ? 0 : pos;
    const limit = kind === "video" ? element.duration : Infinity;
    const layer = {
      key: crypto.randomUUID(),
      kind,
      file,
      start,
      end: Math.min(total(), start + (kind === "video" ? limit : 3)),
      offset: 0,
      limit,
      x: kind === "text" ? 50 : 72,
      y: kind === "text" ? 66 : 28,
      size: kind === "text" ? 10 : 42,
      opacity: 100,
      color: "#ffffff",
      text: "Your text",
    };
    remember();
    layers.push(layer);
    selectLayer(layer);
    if (!file) {
      $("layerText").focus();
      $("layerText").select();
    }
  }
  $("addTitleLayer").onclick = () => addLayer();
  $("addVisual").onclick = () => {
    stop();
    $("visualFile").click();
  };
  $("visualFile").onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    openTask("Opening layer");
    status(file.name);
    try {
      const element = await media.load(file);
      addLayer(file, element);
    } catch (error) {
      report(error.message);
    } finally {
      $("progress").close();
    }
  };
  $("closeLayer").onclick = () => selectLayer(null);
  for (const [name, direction] of [
    ["lowerLayer", -1],
    ["raiseLayer", 1],
    ["deleteLayer", 0],
  ]) {
    $(name).onclick = () => {
      const l = currentLayer(),
        i = layers.indexOf(l);
      if (i < 0) return;
      remember();
      layers.splice(i, 1);
      if (direction) layers.splice(i + direction, 0, l);
      else selected = null;
      render();
    };
  }
  for (const key of ["Text", "Color", "Size", "Opacity", "X", "Y"]) {
    const field = $("layer" + key);
    let editing;
    field.oninput = () => {
      const l = currentLayer();
      if (!l) return;
      if (editing !== l || playing) remember();
      editing = l;
      l[key.toLowerCase()] =
        field.type === "range" ? +field.value : field.value;
      if (pos < l.start || pos >= l.end) {
        locate(l.start);
        preview();
        inspector();
      } else draw();
      if (key === "Text") timeline();
      schedule();
    };
    field.onchange = field.onblur = () => (editing = null);
  }
  function layerRow(layer) {
    const row = document.createElement("div");
    row.className = "layerLane";
    const bar = document.createElement("button");
    bar.className = "layerBlock " + layer.kind;
    bar.setAttribute("aria-pressed", String(layer.key === selected));
    bar.textContent =
      layer.text && layer.kind === "text"
        ? layer.text
        : layer.file?.name || "Text";
    bar.title = bar.textContent;
    if (layer.start >= total()) {
      bar.className = "recoverLayer";
      bar.textContent = "Move to playhead · " + bar.title;
      bar.onclick = () => {
        remember();
        const duration = layer.end - layer.start;
        layer.start = pos >= total() - 0.05 ? 0 : pos;
        layer.end = layer.start + duration;
        selectLayer(layer);
      };
      row.append(bar);
      return row;
    }
    const place = (l) => {
      bar.style.left = percent(l.start);
      bar.style.width = percent(Math.min(l.end, total()) - l.start);
    };
    place(layer);
    function bind(node, key) {
      dragTime(
        node,
        $("scroll"),
        total(),
        stop,
        (delta) => {
          const l = { ...layer };
          if (key === "start") {
            l.start = clamp(
              layer.start + delta,
              layer.kind === "video"
                ? Math.max(0, layer.start - layer.offset)
                : 0,
              Math.min(total(), layer.end) -
                Math.min(0.05, total() - layer.start),
            );
            if (layer.kind === "video") l.offset += l.start - layer.start;
          } else if (key === "end") {
            l.end = clamp(
              Math.min(total(), layer.end) + delta,
              Math.min(total(), l.start + 0.05),
              Math.min(total(), l.start + l.limit - l.offset),
            );
          } else {
            const d = Math.min(total(), l.end) - l.start;
            l.start = clamp(l.start + delta, 0, total() - d);
            l.end = l.start + d;
          }
          place(l);
          return {
            l,
            label: l.start.toFixed(2) + " – " + l.end.toFixed(2) + " s",
          };
        },
        (result) => {
          if (!result) return timeline();
          remember();
          Object.assign(layer, result.l);
          selectLayer(layer);
        },
        () => selectLayer(layer),
      );
    }
    bind(bar);
    if (layer.key === selected) edges(bar, bind);
    row.append(bar);
    return row;
  }
  function cutHandles(button, c, i) {
    const a = tracks[c.id],
      speed = c.speed || 1;
    edges(button, (handle, key) => {
      dragTime(
        handle,
        $("scroll"),
        total(),
        stop,
        (delta) => {
          const value =
            key === "start"
              ? clamp(c.start + delta * speed, a.offset, c.end - 0.05)
              : clamp(
                  c.end + delta * speed,
                  c.start + 0.05,
                  a.offset + a.duration,
                );
          const change = (value - c[key]) / speed;
          handle.style.transform =
            "translateX(" + (change / total()) * $("lanes").clientWidth + "px)";
          $(key).value = (value - a.offset).toFixed(2);
          return {
            value,
            label:
              (key === "start" ? "In " : "Out ") +
              (value - a.offset).toFixed(2) +
              " s",
          };
        },
        (result) => {
          if (result && Math.abs(result.value - c[key]) > 0.0001) {
            remember();
            c[key] = result.value;
            pos =
              before(i) + (key === "end" ? Math.max(0, length(c) - 0.04) : 0);
          }
          render();
        },
      );
    });
  }
  function timeline() {
    properties();
    const rows = $("rows");
    rows.replaceChildren();
    const laneWidth =
      Math.max($("scroll").clientWidth, cuts.length * 75) * magnification;
    $("lanes").style.minWidth = laneWidth + "px";
    $("previous").disabled = index === 0;
    $("next").disabled = index === cuts.length - 1;
    $("zoomOut").disabled = magnification === 1;
    $("zoomIn").disabled = magnification === 10;
    $("scrub").max = total();
    for (const a of [null, ...tracks]) {
      const lane = document.createElement("div");
      cuts.forEach((c, i) => {
        const b = document.createElement("button");
        b.style.width = pctExact(length(c) / total());
        if (a) {
          let start = Math.max(c.start, a.offset),
            end = Math.min(c.end, a.offset + a.duration);
          if (end <= start) b.disabled = true;
          else {
            b.style.backgroundImage = "url(" + a.thumb + ")";
            b.style.clipPath =
              "inset(0 " +
              pctExact((c.end - end) / (c.end - c.start)) +
              " 0 " +
              pctExact((start - c.start) / (c.end - c.start)) +
              ")";
            b.textContent = "C" + (a.id + 1);
            if (a.id === c.id) b.className = "live";
          }
        } else {
          b.textContent = "C" + (c.id + 1) + " · " + length(c).toFixed(1) + "s";
          b.addEventListener("pointerdown", () => {
            if (playing) stop();
          });
          draggable(b, i, $("scroll"), move);
          b.style.backgroundImage =
            "linear-gradient(90deg,#0009,#0002),url(" +
            tracks[c.id].thumb +
            ")";
          if (c.speed && c.speed !== 1) b.textContent += " · " + c.speed + "×";
          if (i === index) b.className = "active";
        }
        const label = "C" + ((a?.id ?? c.id) + 1);
        b.title = label + " · " + length(c).toFixed(2) + "s";
        b.setAttribute("aria-label", b.title);
        const width = (length(c) / total()) * laneWidth;
        if (width < 89 && !b.disabled) b.textContent = width >= 28 ? label : "";
        b.onclick = () => {
          stop();
          selected = null;
          index = i;
          pos = before(i);
          render();
          if (a) switchTo(a.id);
        };
        if (!a && i === index) cutHandles(b, c, i);
        lane.append(b);
      });
      rows.append(lane);
      if (!a) {
        const soundRow = document.createElement("div");
        soundRow.className = "audioLane";
        soundRow.title = "Source audio";
        soundRow.style.opacity = muted || !original ? ".4" : "1";
        for (const c of cuts) {
          const a = tracks[c.id],
            cell = document.createElement("span");
          cell.style.width = percent(length(c));
          const wave = waveform(
            a.env,
            (laneWidth * length(c)) / total(),
            c.start - a.offset,
            c.end - c.start,
          );
          if (wave) cell.append(wave);
          else cell.textContent = "No waveform";
          soundRow.append(cell);
        }
        rows.append(soundRow);
        for (const layer of [...layers].reverse()) rows.append(layerRow(layer));
        if (cuts.some((c) => c.overlay || tracks[c.id].cues?.length)) {
          const text = document.createElement("div");
          text.className = "textLane";
          for (const c of cuts) {
            const cell = document.createElement("span");
            cell.style.width = pctExact(length(c) / total());
            cell.textContent = [
              c.overlay,
              tracks[c.id].cues?.length ? "CC" : "",
            ]
              .filter(Boolean)
              .join(" · ");
            text.append(cell);
          }
          rows.append(text);
        }
        if (song) {
          const music = document.createElement("div");
          music.className = "songLane";
          const wave = waveform(songAudio, laneWidth, 0, total(), true);
          if (wave) music.append(wave);
          const name = document.createElement("span");
          name.textContent = "♫   " + song.name;
          music.append(name);
          music.style.opacity = muted || !volume ? ".4" : "1";
          rows.append(music);
        }
      }
    }
    update();
  }
  function pctExact(x) {
    return 100 * x + "%";
  }
  function update() {
    $("scrub").value = pos;
    $("needle").style.left = pctExact(pos / total());
    $("time").textContent = fmt(pos) + " / " + fmt(total());
  }
  $("scrub").oninput = (e) => {
    stop();
    locate(+e.target.value);
    timeline();
    inspector();
    preview();
  };
  function size() {
    const [w, h] = $("ratio").value.split(":").map(Number);
    canvas.width = Math.round((640 * w) / Math.max(w, h)) * 2;
    canvas.height = Math.round((640 * h) / Math.max(w, h)) * 2;
  }
  $("ratio").onchange = () => {
    stop();
    size();
    if (cuts.length) {
      preview();
      schedule();
    }
  };
  function draw() {
    const c = cut(),
      a = tracks[c.id],
      v = a.v,
      m = sample(a, localTime());
    if (v.readyState < 2) return;
    const w = canvas.width,
      h = canvas.height,
      scale =
        Math.max(w / v.videoWidth, h / v.videoHeight) *
        c.zoom *
        (c.rescue ? 1.13 : 1);
    const sw = w / scale,
      sh = h / scale,
      [dx, dy] = c.rescue ? stabilize(v) : [0, 0];
    const source = (dim, len, val, pan, shift) =>
      clamp(
        ((c.smart ? val : 0.5) + shift) * dim - len / 2 + pan * (dim - len),
        0,
        dim - len,
      );
    const x = source(v.videoWidth, sw, m.x, c.x, dx),
      y = source(v.videoHeight, sh, m.y, c.y, dy);
    ctx.fillStyle = "black";
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    if (c.fade)
      ctx.globalAlpha = clamp(
        Math.min(localTime() - c.start, c.end - localTime()) /
          (Math.min(0.35, length(c) / 3) * (c.speed || 1)),
      );
    if (nativeFilter && c.rescue)
      ctx.filter =
        "brightness(" +
        clamp(0.48 / Math.max(0.1, m.light), 1, 2.1) +
        ") contrast(1.06) url(#sharp)";
    if (nativeFilter && looks[c.look])
      ctx.filter = (c.rescue ? ctx.filter + " " : "") + looks[c.look];
    ctx.drawImage(v, x, y, sw, sh, 0, 0, w, h);
    ctx.restore();
    if (!nativeFilter && (looks[c.look] || c.rescue))
      softwareLook(
        ctx,
        c.look,
        c.rescue ? clamp(0.48 / Math.max(0.1, m.light), 1, 2.1) : 1,
      );
    const t = localTime() - a.offset;
    paintText(
      ctx,
      c,
      a.cues?.find((q) => q.start <= t && t < q.end),
    );
    media.paint(ctx, layers, pos, playing);
  }
  async function preview() {
    const id = ++token;
    update();
    stabilize = stabilizer();
    const a = tracks[cut().id];
    try {
      await Promise.all([
        seek(a.v, localTime() - a.offset),
        media.prepare(layers, pos),
      ]);
      if (id === token) draw();
    } catch (e) {
      if (id === token) report(e.message);
    }
  }
  function render() {
    media.prune(
      new Set(
        [
          layers,
          ...history.map((h) => h.layers),
          ...future.map((h) => h.layers),
        ]
          .flat()
          .map((l) => l.file),
      ),
    );
    $("undo").disabled = !history.length;
    $("redo").disabled = !future.length;
    sources();
    timeline();
    inspector();
    preview();
  }
  function stop() {
    media.pause();
    token++;
    playing = false;
    pauseSong();
    tracks.forEach((a) => a.v.pause());
    $("play").innerHTML = icon("play");
    icons();
  }
  $("sound").onclick = () => {
    muted = !muted;
    timeline();
    schedule();
    tracks.forEach((a) => (a.v.muted = muted || !original));
    if (playing) playSong();
    $("sound").innerHTML = icon(muted ? "volume-x" : "volume-2");
    icons();
  };
  $("play").onclick = () => (playing ? stop() : run());
  async function run(exporting = false) {
    if (pos >= total() - 0.005 || exporting) {
      pos = 0;
      index = 0;
    }
    const id = ++token;
    playing = true;
    $("play").innerHTML = icon("pause");
    icons();
    try {
      await initAudio();
      while (id === token && index < cuts.length) {
        const c = cut(),
          a = tracks[c.id],
          v = a.v,
          base = before(index);
        stabilize = stabilizer();
        timeline();
        inspector();
        await Promise.all([
          seek(v, localTime() - a.offset),
          media.prepare(layers, pos),
        ]);
        if (id !== token) return;
        v.muted = muted || !original;
        v.playbackRate = c.speed || 1;
        draw();
        if (exporting && index === 0) exporting.start();
        await v.play();
        if (id !== token) return;
        playSong();
        let last = -1;
        while (id === token) {
          pos =
            base +
            clamp(
              (v.currentTime + a.offset - c.start) / (c.speed || 1),
              0,
              length(c),
            );
          draw();
          update();
          if (Math.floor(pos * 4) !== last) {
            last = Math.floor(pos * 4);
            metrics();
            if (exporting) exporting.progress(pos / total());
          }
          if (v.ended || pos >= base + length(c) - 0.012) break;
          await new Promise(requestAnimationFrame);
        }
        if (id !== token) return;
        v.pause();
        media.pause();
        pauseSong();
        pos = base + length(c);
        update();
        if (index === cuts.length - 1) break;
        index++;
      }
      if (id === token) {
        stop();
        if (exporting) exporting.complete();
      }
    } catch (e) {
      if (id === token) {
        stop();
        if (exporting) exporting.fail();
        else report(e.message);
      }
    }
  }
  const openExport = exportPanel(root, canvas, icons);
  $("export").onclick = async () => {
    if (!cuts.length) return;
    stop();
    if (dirty) save();
    const savedIndex = index,
      savedPosition = pos;
    const expected = token + 1;
    await preview();
    if (
      token !== expected ||
      lifetime.signal.aborted ||
      root.querySelector("dialog[open]")
    )
      return;
    const ok = openExport({
      name: field.value.trim() || "PocketDirector",
      ratio: $("ratio").value,
      duration: total(),
      time: fmt(total()),
      audio:
        !muted && (original || (songAudio && volume > 0))
          ? bus.stream.getAudioTracks()[0]
          : null,
      run,
      stop,
      save,
      restore() {
        stop();
        index = savedIndex;
        pos = savedPosition;
        size();
        render();
      },
    });
    if (!ok) report("No video encoder available. Try current Chrome or Edge.");
  };
  document.addEventListener(
    "keydown",
    (e) => {
      if (
        root.inert ||
        (!root.matches(":focus-within") &&
          (scrollY < root.offsetTop - 2 ||
            scrollY >= root.offsetTop + root.offsetHeight)) ||
        !cuts.length ||
        root.querySelector("dialog[open]") ||
        e.target.matches("button,input,select")
      )
        return;
      if (e.code === "Space") {
        e.preventDefault();
        $("play").click();
      }
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === "z") {
          e.preventDefault();
          $(e.shiftKey ? "redo" : "undo").click();
        }
        if (e.key.toLowerCase() === "s") {
          e.preventDefault();
          save();
        }
      }
    },
    { signal: lifetime.signal },
  );
  size();
  stop();
  $("sound").innerHTML = icon("volume-2");
  icons();
  return (files) => {
    if (existing) load(files, existing);
  };
}
