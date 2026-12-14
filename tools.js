import "./tools.css";
export const looks = {
  Original: "",
  Coast: "contrast(1.14) saturate(1.45) hue-rotate(-12deg)",
  Sunset: "sepia(.45) saturate(1.65) contrast(1.1)",
  Slate: "saturate(.46) contrast(1.32)",
  Noir: "grayscale(1) contrast(1.35)",
  Film: "sepia(.27) contrast(.86) brightness(1.08)",
};
export const stock = [
  ["tide", "First wave", "director"],
  ["reframe", "Boardwalk", "reframe"],
  ["rescue", "Night lights", "rescue"],
];
export async function asset(path, name, type) {
  const res = await fetch("/" + path);
  if (!res.ok) throw Error("Unable to load " + name);
  return new File([await res.blob()], name, { type });
}
export function rack(icon) {
  const tools = [
    ["timeline", "Timeline", "scissors"],
    ["sources", "Media", "film"],
    ["titles", "Text", "type"],
    ["music", "Music", "music"],
    ["captions", "Captions", "captions"],
    ["looks", "Filters", "blend"],
    ["rate", "Speed", "gauge"],
    ["inspector", "Adjust", "sliders-horizontal"],
  ];
  return `<div id="panels">${tools.map(([id, label, symbol]) => '<button data-panel="' + id + '">' + icon(symbol) + label + "</button>").join("")}</div>
 <div id="extras" class="panel" hidden>
 <section id="titles"><h4>Clip text</h4>
 <input id="overlay" maxlength="84" placeholder="Enter a title" aria-label="Clip text">
 <label>Typeface<select id="face"><option>Display</option><option>Serif</option><option>Mono</option></select></label>
 <label>Color<input type="color" id="ink"></label>
 <label>Size<input id="scaleText" type="range" min="4" max="24"></label>
 <label>Position<input id="heightText" type="range" min="12" max="87"></label>
 <label>Background<input id="plate" type="checkbox"></label>
 <button id="clearText">${icon("trash-2")} Remove text</button>
 <p>Text spans the selected clip. Split a clip to give the title its own timing.</p></section>
 <section id="rate"><h4>Playback speed</h4><output id="factor"></output>
 <input type="range" min=".25" max="4" step=".05" id="speed" aria-label="Playback speed">
 <div id="rates">${[0.5, 1, 1.5, 2, 3, 4].map((n) => '<button data-rate="' + n + '">' + n + "×</button>").join("")}</div><p id="speedDuration"></p></section>
 <section id="looks"><h4>Clip filters</h4><div id="swatches">${Object.keys(
   looks,
 )
   .map(
     (name) =>
       '<button data-look="' +
       name +
       '"><img alt="" style="filter:' +
       looks[name] +
       '">' +
       name +
       "</button>",
   )
   .join("")}</div></section>
 <section id="music"><h4>Soundtrack</h4><button id="chooseSong">${icon("upload")} Import audio</button><input type="file" hidden id="songFile" accept="audio/*">
 <button id="coast">${icon("music")} Coastline · 108 BPM ${icon("plus")}</button>
 <p id="songName"></p><label>Music<input id="volume" type="range" min="0" max="100"></label>
 <label>Video sound<input type="checkbox" id="original"></label>
 <button id="clearSong">${icon("trash-2")} Remove track</button>
 <p>Music loops across your edit. The speaker button mutes all audio, including in exports.</p></section>
 <section id="captions"><h4>Auto captions</h4><p id="speechSource"></p>
 <button id="listen" class="yellow">${icon("captions")} Generate captions</button>
 <p>English · On device. Edit the transcript below. Captions follow the source across cuts.</p>
 <div id="transcript"></div><button id="clearSpeech">Remove captions</button></section>
 </div>`;
}
export const libraryHTML = `<div id="stock"><h4>Sample footage</h4>
 ${stock.map(([file, name, poster], i) => '<button data-sample="' + i + '"><img alt="" src="/' + poster + '.jpg"><span>' + name + (i ? "" : " · Voice") + '</span><i data-lucide="plus"></i></button>').join("")}
 <p>From Pexels · Add to timeline</p></div>`;

export function paintText(ctx, c, cue) {
  const { width: w, height: h } = ctx.canvas;
  function line(text, y, size, font, fill, plate) {
    ctx.font = font;
    const max = w * 0.88;
    const width = Math.min(max, ctx.measureText(text).width);
    if (plate) {
      ctx.fillStyle = "rgba(0,0,0,.76)";
      ctx.fillRect(
        (w - width) / 2 - size * 0.25,
        y - size * 0.63,
        width + size * 0.5,
        size * 1.26,
      );
    }
    ctx.fillStyle = fill;
    ctx.shadowBlur = plate ? 0 : size / 6;
    ctx.shadowColor = "black";
    ctx.fillText(text, w / 2, y, max);
  }
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (c.overlay) {
    const size = (Math.min(w, h) * (c.scaleText || 11)) / 100;
    const family =
      { Mono: "monospace", Serif: "Georgia" }[c.face] ||
      '"Space Grotesk Variable", sans-serif';
    line(
      c.overlay,
      (h * (c.heightText || 50)) / 100,
      size,
      "700 " + size + "px " + family,
      c.ink || "white",
      c.plate,
    );
  }
  if (cue?.text) {
    const size = Math.min(w, h) * 0.052;
    line(
      cue.text,
      h * (c.overlay && c.heightText > 70 ? 0.14 : 0.87),
      size,
      "bold " + size + "px Arial",
      "white",
      true,
    );
  }
  ctx.restore();
}

// Older phone browsers can show CSS filter thumbnails but lack canvas.filter.
// Bake a similar grade into the pixels for both live preview and recording.
export function softwareLook(ctx, look, exposure) {
  const image = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  const rgb = image.data;
  const [sat, contrast, rGain, gGain, bGain] = {
    Coast: [1.45, 1.14, 0.95, 1.06, 1.02],
    Slate: [0.46, 1.32, 1, 1, 1],
    Noir: [0, 1.35, 1, 1, 1],
    Film: [0.83, 0.86, 1.16, 1.08, 0.96],
    Sunset: [1.32, 1.1, 1.2, 1.05, 0.81],
  }[look] || [1, 1, 1, 1, 1];
  const offset = 128 * (1 - contrast),
    gain = contrast * exposure;
  for (let i = 0; i < rgb.length; i += 4) {
    const grey =
      (rgb[i] * 0.213 + rgb[i + 1] * 0.715 + rgb[i + 2] * 0.072) * (1 - sat);
    rgb[i] = (rgb[i] * sat + grey) * rGain * gain + offset;
    rgb[i + 1] = (rgb[i + 1] * sat + grey) * gGain * gain + offset;
    rgb[i + 2] = (rgb[i + 2] * sat + grey) * bGain * gain + offset;
  }
  ctx.putImageData(image, 0, 0);
}
export function draggable(button, i, scroll, move) {
  button.onkeydown = (e) => {
    if (e.altKey && ["ArrowRight", "ArrowLeft"].includes(e.key)) {
      e.preventDefault();
      move(i, i + (e.key === "ArrowRight" ? 1 : -1));
    }
  };
  button.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    const row = button.parentNode;
    if (row.children.length < 2) return;
    button.setPointerCapture(e.pointerId);
    let dragging = false,
      target = i,
      ghost;
    function clear() {
      ghost?.remove();
      row.children[target]?.classList.remove("dropTarget");
      button.classList.remove("dragging");
      button.onpointermove =
        button.onpointerup =
        button.onlostpointercapture =
          null;
    }
    button.onlostpointercapture = clear;
    button.onpointermove = (m) => {
      if (!dragging && Math.abs(m.clientX - e.clientX) < 6) return;
      if (!dragging) {
        dragging = true;
        button.classList.add("dragging");
        ghost = document.createElement("span");
        ghost.className = "moving";
        ghost.textContent = button.title;
        document.body.append(ghost);
      }
      ghost.style.left = m.clientX + "px";
      ghost.style.top = m.clientY + "px";
      const box = scroll.getBoundingClientRect();
      scroll.scrollLeft +=
        m.clientX > box.right - 25 ? 14 : m.clientX < box.left + 25 ? -14 : 0;
      row.children[target].classList.remove("dropTarget");
      target = Array.from(row.children).findIndex(
        (el) => el.getBoundingClientRect().right > m.clientX,
      );
      if (target < 0) target = row.children.length - 1;
      row.children[target].classList.add("dropTarget");
    };
    button.onpointerup = () => {
      clear();
      if (dragging && target !== i) move(i, target);
    };
  };
}
