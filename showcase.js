const $ = (s) => document.querySelector(s);
const chapters = [
  [
    "Auto director",
    "Switch from a wide shot to the action as the wave breaks.",
  ],
  [
    "Footage rescue",
    "Compare the original night shot with brighter shadows and stronger contrast.",
  ],
  [
    "Smart reframe",
    "Follow the skater as a vertical crop moves across a wide shot.",
  ],
];
export function showcase(go, reduced, icons) {
  const shots = [...document.querySelectorAll(".shot")];
  const videos = shots.map((shot) => shot.querySelector("video"));
  const toggle = $("#playDemo"),
    counter = $("#counter"),
    corrected = $("#corrected");
  const ctx = corrected.getContext("2d", { alpha: false });
  const labels = ["A · Wide", "B · Action", "B · Close crop"];
  let paused = reduced,
    visible = false,
    active = -1,
    slide = 0;
  const choices = chapters.map(([name, text], i) => {
    const b = document.createElement("button");
    b.onclick = () => go(i);
    b.setAttribute("aria-label", name);
    $("#choices").append(b);
    const copy = document.createElement("div");
    copy.innerHTML = "<h2>" + name + "</h2><p>" + text + "</p>";
    $("#descriptions").append(copy);
    return { copy, b };
  });
  function toggleIcon() {
    toggle.innerHTML =
      '<i data-lucide="' + (paused ? "play" : "pause") + '"></i>';
    toggle.setAttribute(
      "aria-label",
      paused ? "Play preview" : "Pause preview",
    );
    icons();
  }
  function playback() {
    videos.forEach((v, i) => {
      const want =
        visible &&
        !paused &&
        !document.hidden &&
        !$("#home").hidden &&
        Math.abs(slide - i) < 1;
      if (want && v.paused) {
        v.muted = true;
        v.play().catch((e) => {
          if (e.name === "NotAllowedError" && active === i) {
            paused = true;
            toggleIcon();
          }
        });
      } else if (!want && !v.paused) v.pause();
    });
  }
  toggle.onclick = () => {
    paused = !paused;
    toggleIcon();
    playback();
  };
  if (paused) toggleIcon();
  document.addEventListener("visibilitychange", playback);
  // Keyframes measured on the demo skater, in normalized source coordinates.
  const track = [
    0.71, 0.69, 0.65, 0.61, 0.54, 0.51, 0.47, 0.43, 0.39, 0.36, 0.35, 0.33,
    0.38, 0.45, 0.53,
  ];
  function frame(i) {
    const v = videos[i],
      t = v.currentTime;
    if (i === 0) {
      const label = labels[t < 2.2 ? 0 : t < 4.4 ? 1 : 2];
      if ($("#angleLabel").textContent !== label)
        $("#angleLabel").textContent = label;
    }
    if (i === 1 && v.readyState >= 2) {
      ctx.drawImage(v, 0, 0, 1280, 720);
      shots[1].style.setProperty(
        "--split",
        50 + 20 * Math.sin((t * 2 * Math.PI) / 7) + "%",
      );
    }
    if (i === 2) {
      const j = Math.min(13, Math.floor(t * 2)),
        u = Math.min(1, t * 2 - j);
      const focus = track[j] * (1 - u) + track[j + 1] * u;
      const w = shots[i].clientWidth,
        h = shots[i].clientHeight;
      const drawn = Math.max(w, (h * 16) / 9);
      const center = focus * drawn - (drawn - w) * focus;
      v.style.objectPosition = focus * 100 + "% 50%";
      $("#tracking").style.left = center + "px";
    }
  }
  videos.forEach((v, i) => {
    v.addEventListener("loadeddata", () => frame(i));
    const tick = () => {
      if (v.paused) return;
      frame(i);
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(tick);
      else requestAnimationFrame(tick);
    };
    v.addEventListener("playing", tick);
  });
  return (position, shown, q) => {
    const old = slide,
      was = visible;
    slide = reduced ? Math.round(position) : position;
    visible = shown;
    const next = Math.round(slide);
    if (next !== active) {
      active = next;
      counter.textContent = "FEATURE   0" + (next + 1) + " / 03";
      choices.forEach(({ b, copy }, i) => {
        b.setAttribute("aria-pressed", String(i === active));
        copy.setAttribute("aria-hidden", String(i !== active));
      });
    }
    if (
      visible !== was ||
      old !== slide ||
      (visible && videos[active].paused && !paused)
    )
      playback();
    shots.forEach((shot, i) => {
      const diff = i - slide,
        delta = Math.min(1, Math.abs(diff));
      const strength = Math.max(0, 1 - delta);
      shot.style.opacity =
        i === 0 ? 1 : Math.min(1, Math.max(0, slide - i + 1));
      shot.style.visibility =
        delta === 1 && Math.abs(diff) > 1 ? "hidden" : "visible";
      shot.style.transform =
        "scale(" +
        (1 + (reduced ? 0 : 0.065 * delta + 0.12 * Math.max(0, 1 - q / 1.4))) +
        ")";
      const { copy, b } = choices[i];
      copy.style.opacity = Math.max(0, Math.min(1, (0.5 - delta) * 6));
      copy.style.transform = "translateY(" + (reduced ? 0 : diff * 42) + "px)";
      b.style.setProperty("--strength", strength);
    });
  };
}
