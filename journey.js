import "./journey.css";
const $ = (selector) => document.querySelector(selector);
const clamp = (x) => Math.min(1, Math.max(0, x));
function ease(a, b, x) {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

import { showcase } from "./showcase.js";
export function mountJourney(reduced, icons) {
  const film = $("#film"),
    button = $("#camera"),
    image = button.querySelector("img");
  const hero = $(".hero"),
    runway = $("#runway"),
    features = $("#features");
  const play = button.querySelector("span");
  const title = $(".stage h1"),
    header = $("header"),
    base = $(".base");
  const order = [7, 0, 1, 5, 2, 4, 6, 3];
  film.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 32; i++) {
    const frame = document.createElement("div"),
      n = order[i % 8];
    frame.style.backgroundPosition =
      ((n % 4) * 100) / 3 + "% " + (n > 3 ? 100 : 0) + "%";
    film.append(frame);
  }
  let render,
    pending = 0,
    target = 0,
    progress = 0,
    previousTime = 0;
  let dx = 0,
    dy = 0,
    x = 0,
    y = 0,
    unit,
    width,
    height,
    lensX,
    lensY,
    diameter,
    lastPose = "";
  const pin = $("#pin");
  const schedule = () => {
    if (!pending) pending = requestAnimationFrame(draw);
  };
  const go = (i) =>
    window.scrollTo({
      top: unit * [1.54, 2.58, 3.65][i],
      behavior: reduced ? "instant" : "smooth",
    });
  const update = showcase(go, reduced, icons);
  button.onclick =
    $("nav a").onclick =
    $(".scroll").onclick =
      (e) => {
        e.preventDefault();
        go(0);
      };
  function scroll() {
    if ($("#home").hidden) return;
    target = Math.max(0, scrollY / unit);
    schedule();
  }
  function measure() {
    if ($("#home").hidden) return;
    width = pin.clientWidth;
    height = pin.clientHeight;
    unit = (runway.offsetHeight - height) / 4;
    lensX = button.offsetLeft + (button.offsetWidth * 880) / 1536;
    lensY =
      $(".stage").offsetTop +
      button.offsetTop +
      (button.offsetHeight * 584) / 1024;
    diameter = button.offsetWidth * 0.356;
    scroll();
  }
  function draw(now) {
    pending = 0;
    if ($("#home").hidden) return;
    const dt = Math.min(80, now - previousTime || 16);
    previousTime = now;
    const k = reduced ? 1 : 1 - Math.exp(-dt / 76);
    x += (dx - x) * k;
    y += (dy - y) * k;
    progress += (target - progress) * k;
    if (Math.abs(target - progress) < 0.0007) progress = target;
    if (progress !== target || Math.abs(dx - x) + Math.abs(dy - y) > 0.001)
      schedule();
    const p = clamp(progress / 1.4);
    const first = ease(1.82, 2.36, progress),
      second = ease(2.87, 3.41, progress);
    const reveal = ease(0.41, 0.68, p);
    const showing = progress > 0.48 && target < 5.01;
    update(first + second, showing, progress);
    hero.inert = p > 0.33;
    features.inert = p < 0.95;
    hero.style.visibility = p === 1 ? "hidden" : "visible";
    film.style.animationPlayState = p > 0.55 ? "paused" : "running";
    features.style.visibility = reveal ? "visible" : "hidden";
    features.style.opacity = reveal;
    features.style.setProperty("--details", ease(0.86, 0.99, p));
    if (p === 1) {
      features.style.clipPath = "none";
      return;
    }
    const focus = ease(0, 0.43, p);
    const distance = Math.hypot(width, height);
    // Zoom on a logarithmic scale. Align the axis before glass fills the frame.
    const zoom = reduced
      ? 1
      : Math.pow((distance * 1.08) / diameter, ease(0, 0.96, p));
    const turn = Math.sin(Math.PI * focus);
    const yaw = reduced ? 0 : x * 0.13 * (1 - focus) + turn * 0.27;
    const pitch = reduced ? 0 : -y * 0.075 * (1 - focus) - turn * 0.08;
    const mx = (width / 2 - lensX) * focus,
      my = (height / 2 - lensY) * focus;
    button.style.transform =
      "translate3d(" + mx + "px," + my + "px,0) scale(" + zoom + ")";
    const pose = [yaw, pitch, Math.min(0.44, p)].join();
    if (render && lastPose !== pose) {
      render(yaw, pitch, Math.min(0.44, p));
      lastPose = pose;
    } else if (!render)
      image.style.transform =
        "perspective(950px) rotateY(" + yaw + "rad) rotateX(" + pitch + "rad)";
    play.style.opacity = 1 - ease(0, 0.12, p);
    header.style.opacity = base.style.opacity = 1 - ease(0.01, 0.21, p);
    title.style.opacity = 1 - ease(0.02, 0.29, p);
    title.style.transform = reduced
      ? "none"
      : "translateY(" + -height * 0.23 * p + "px)";
    film.style.transform =
      "translate3d(" + (-50 - (reduced ? 0 : 20 * p)) + "%,0,0)";
    film.style.opacity = 1 - ease(0.16, 0.43, p);
    hero.style.backgroundColor =
      "rgb(" +
      [255, 211, 25]
        .map((c) => Math.round(c + (10 - c) * ease(0.12, 0.44, p)))
        .join(",") +
      ")";
    const radius = diameter * zoom * 0.5 * (0.34 + 0.66 * ease(0.41, 0.7, p));
    features.style.clipPath = reduced
      ? "none"
      : "circle(" +
        radius +
        "px at " +
        (lensX + mx) +
        "px " +
        (lensY + my) +
        "px)";
  }
  measure();
  progress = target;
  addEventListener("resize", measure);
  addEventListener("scroll", scroll, { passive: true });
  if (reduced) return measure;
  hero.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch" || target > 0.7) return;
    dx = (e.clientX / width) * 2 - 1;
    dy = (e.clientY / height) * 2 - 1;
    schedule();
  });
  hero.addEventListener("pointerleave", () => {
    dx = dy = 0;
    schedule();
  });
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  if (!context) return measure;
  canvas.setAttribute("aria-hidden", "true");
  canvas.onwebglcontextlost = (e) => {
    e.preventDefault();
    render = null;
    button.classList.remove("modeled");
    canvas.remove();
    schedule();
  };
  Promise.all([import("./optics.js"), image.decode()])
    .then(([module]) => {
      render = module.mountOptics(button, image, canvas, context);
      render(0, 0, 0);
      button.insertBefore(canvas, play);
      button.classList.add("modeled");
      schedule();
    })
    .catch((err) => {
      render = null;
      console.warn("Using static camera fallback", err);
    });
  return measure;
}
