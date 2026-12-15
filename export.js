import "./export.css";
import { download, fileShare } from "./projects.js";

export function dimensions(ratio, shortEdge) {
  const [x, y] = ratio.split(":").map(Number);
  return [x, y].map(
    (n) => 2 * Math.round((shortEdge * n) / Math.min(x, y) / 2),
  );
}

function formats(sound) {
  const avc = sound ? ",mp4a.40.2" : "";
  const options = [
    [
      "MP4",
      [
        "video/mp4;codecs=avc1.42E028" + avc,
        "video/mp4;codecs=avc1" + avc,
        "video/mp4",
      ],
    ],
    ["WebM", ["video/webm;codecs=vp8" + (sound ? ",opus" : ""), "video/webm"]],
  ];
  return options.flatMap(([label, types]) => {
    const type = types.find((t) => MediaRecorder.isTypeSupported(t));
    return type ? [new Option(label, type)] : [];
  });
}

export function exportPanel(root, canvas, icons) {
  const panel = document.createElement("dialog");
  panel.id = "delivery";
  panel.setAttribute("aria-labelledby", "deliveryTitle");
  panel.innerHTML = `
    <div class="deliveryHead">
      <h2 id="deliveryTitle">Export video</h2>
      <button id="dismissExport" aria-label="Close export"><i data-lucide="x"></i></button>
    </div>
    <div class="proof">
      <canvas id="proofFrame"></canvas>
      <video id="proofMovie" playsinline controls hidden></video>
    </div>
    <div class="deliveryInfo"><strong id="deliveryName"></strong><span id="deliveryTime"></span></div>
    <div id="deliverySettings">
      <div class="deliveryFields">
        <label>Resolution<select id="definition">
          <option value="720">720p</option><option value="1080">1080p</option>
        </select></label>
        <label>Format<select id="container"></select></label>
      </div>
      <div id="sizeInfo"></div>
      <p>Rendered on this device. Keep the tab visible until the video is ready.</p>
      <button class="yellow" id="startExport"><i data-lucide="film"></i>Start export</button>
    </div>
    <div id="deliveryProgress" hidden>
      <progress max="100" value="0" aria-label="Export progress"></progress>
      <p>Keep this tab visible. Switching apps stops the export.</p>
      <button id="stopExport">Cancel export</button>
    </div>
    <div id="deliveryResult" hidden>
      <div id="fileInfo"></div>
      <div class="deliveryActions">
        <button id="saveMovie" class="yellow"><i data-lucide="download"></i>Download</button>
        <button id="shareMovie" hidden>Share</button>
      </div>
      <button id="finishExport">Back to editor</button>
    </div>
    <div id="deliveryStatus" role="status"></div>`;
  root.append(panel);
  icons();
  const get = (id) => panel.querySelector("#" + id);
  const title = get("deliveryTitle"),
    frame = get("proofFrame"),
    video = get("proofMovie"),
    definition = get("definition"),
    format = get("container"),
    bar = panel.querySelector("progress"),
    message = get("deliveryStatus");
  let url, job, options;
  const size = () => dimensions(options.ratio, +definition.value);
  const bitrate = () => (+definition.value === 1080 ? 10000000 : 5000000);
  const mb = (n) => (n / 1e6).toFixed(1) + " MB";
  const describe = () =>
    size().join(" × ") +
    " · " +
    options.ratio +
    (options.audio ? " · Stereo" : " · Silent");
  function update() {
    const estimate =
      ((bitrate() + (options.audio ? 128000 : 0)) * options.duration) / 8;
    get("sizeInfo").textContent = describe() + " · ~" + mb(estimate);
  }
  definition.onchange = update;
  function picture() {
    frame.getContext("2d").drawImage(canvas, 0, 0, frame.width, frame.height);
  }
  function stage(mode) {
    const busy = mode === "Progress",
      done = mode === "Result";
    for (const name of ["Settings", "Progress", "Result"])
      get("delivery" + name).hidden = mode !== name;
    get("dismissExport").hidden = busy;
    title.textContent = done
      ? "Video ready"
      : busy
        ? "Exporting 0%"
        : "Export video";
    frame.hidden = done;
    video.hidden = !done;
    message.textContent = "";
    panel.scrollTop = 0;
  }
  get("finishExport").onclick = get("dismissExport").onclick = () =>
    panel.close();
  panel.onclose = () => {
    video.pause();
    video.removeAttribute("src");
    video.load();
    if (url) URL.revokeObjectURL(url);
    url = options = null;
    get("shareMovie").onclick = get("saveMovie").onclick = null;
  };
  function show(blob) {
    stage("Result");
    const name = options.name + "-" + options.ratio.replace(":", "x");
    const share = fileShare(blob, name);
    url = URL.createObjectURL(blob);
    video.src = url;
    get("fileInfo").textContent =
      describe() + " · " + mb(blob.size) + " " + format.selectedOptions[0].text;
    get("saveMovie").onclick = () => download(blob, name);
    get("shareMovie").hidden = !share;
    get("shareMovie").onclick = async () => {
      video.pause();
      try {
        await share();
      } catch (error) {
        message.textContent = error.message;
      }
    };
    get("saveMovie").focus({ preventScroll: true });
    message.textContent = "Saving to Projects…";
    const current = url;
    options.save(blob).then((ok) => {
      if (url === current)
        message.textContent = ok
          ? "Saved in Projects → Edited"
          : "Local save failed. Download before closing.";
    });
  }

  panel.oncancel = (e) => {
    if (!job) return;
    e.preventDefault();
    job.cancel();
  };
  get("stopExport").onclick = () => job?.cancel();
  get("startExport").onclick = () => {
    if (job || !options) return;
    const [width, height] = size();
    const mime = format.value;
    const chunks = [];
    let stream,
      recorder,
      completed = false,
      cancelled = false,
      error = "";
    const onHidden = () => {
      if (document.hidden && !completed)
        cancel(
          "Export interrupted. Keep PocketDirector visible and try again.",
        );
    };
    function finish() {
      if (job?.cancel !== cancel) return;
      document.removeEventListener("visibilitychange", onHidden);
      // Only the canvas track belongs to this export. The audio bus is shared.
      stream?.getVideoTracks().forEach((track) => track.stop());
      job = null;
      options.restore();
      if (cancelled || !completed || !chunks.length) {
        stage("Settings");
        message.textContent =
          error ||
          (cancelled
            ? "Export cancelled. Your edit is unchanged."
            : "Recording stopped early. Try another format or resolution.");
        get("startExport").focus({ preventScroll: true });
        return;
      }
      show(new Blob(chunks, { type: mime.split(";")[0] }));
    }
    function cancel(reason) {
      if (job?.cancel !== cancel) return;
      cancelled = true;
      error = reason;
      options.stop();
      if (recorder && recorder.state !== "inactive") recorder.stop();
      else finish();
    }
    job = { cancel };
    stage("Progress");
    bar.value = 0;
    get("stopExport").focus({ preventScroll: true });
    try {
      canvas.width = width;
      canvas.height = height;
      document.addEventListener("visibilitychange", onHidden);
      options.run({
        start() {
          // Capture only after the first seek and draw, never the cleared canvas.
          stream = canvas.captureStream(30);
          if (options.audio) stream.addTrack(options.audio);
          recorder = new MediaRecorder(stream, {
            mimeType: mime,
            videoBitsPerSecond: bitrate(),
            audioBitsPerSecond: 128000,
          });
          recorder.ondataavailable = (event) => {
            if (event.data.size) chunks.push(event.data);
          };
          recorder.onerror = () =>
            cancel("Encoder failed. Try another format or a lower resolution.");
          recorder.onstop = finish;
          recorder.start(500);
        },
        progress(fraction) {
          bar.value = Math.floor(100 * fraction);
          title.textContent = "Exporting " + bar.value + "%";
          picture();
        },
        complete() {
          completed = true;
          recorder.stop();
        },
        fail() {
          cancel(
            "Could not render the video. Try another format or a lower resolution.",
          );
        },
      });
    } catch {
      cancel(
        "Could not start the encoder. Try another format or a lower resolution.",
      );
    }
  };
  return (config) => {
    if (!window.MediaRecorder?.isTypeSupported || !canvas.captureStream)
      return false;
    format.replaceChildren(...formats(config.audio));
    if (!format.length) return false;
    options = config;
    get("deliveryName").textContent = config.name;
    get("deliveryTime").textContent = config.time;
    [frame.width, frame.height] = dimensions(config.ratio, 360);
    picture();
    stage("Settings");
    update();
    panel.showModal();
    return true;
  };
}
