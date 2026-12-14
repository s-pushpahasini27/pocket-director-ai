import "@fontsource-variable/space-grotesk/index.css";
import { library } from "./library.js";
import "@fontsource-variable/manrope/index.css";
import {
  createIcons,
  Type,
  Music,
  Captions,
  Blend,
  Gauge,
  Aperture,
  FolderOpen,
  Search,
  HardDrive,
  Redo2,
  Save,
  SkipBack,
  SkipForward,
  Minus,
  Maximize,
  ArrowUpRight,
  ArrowRight,
  ArrowDown,
  Play,
  X,
  Plus,
  Pause,
  Scissors,
  Trash2,
  Undo2,
  Download,
  Upload,
  ChevronLeft,
  Volume2,
  VolumeX,
  Film,
  SlidersHorizontal,
} from "lucide";
const $ = (s) => document.querySelector(s);
const icons = () =>
  createIcons({
    icons: {
      Type,
      Music,
      Captions,
      Blend,
      Gauge,
      Aperture,
      FolderOpen,
      Search,
      HardDrive,
      Redo2,
      Save,
      SkipBack,
      SkipForward,
      Minus,
      Maximize,
      ArrowUpRight,
      ArrowRight,
      ArrowDown,
      Play,
      X,
      Plus,
      Pause,
      Scissors,
      Trash2,
      Undo2,
      Download,
      Upload,
      ChevronLeft,
      Volume2,
      VolumeX,
      Film,
      SlidersHorizontal,
    },
  });
import { mountJourney } from "./journey.js";
const modal = $("#modal");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
setInterval(() => {
  $("#clock").value = new Date(performance.now()).toISOString().slice(11, 19);
}, 500);
function show(content) {
  modal.innerHTML =
    '<button id="close" aria-label="Close"><i data-lucide="x"></i></button>' +
    content;
  $("#close").onclick = () => modal.close();
  if (!modal.open) modal.showModal();
  icons();
}
document
  .querySelectorAll(".privacy")
  .forEach(
    (b) =>
      (b.onclick = () =>
        show(
          "<h3>On this device</h3><p>Processing runs locally. Your browser saves drafts with copies of imported clips and the last exported video. Guest projects are visible to anyone using this browser profile. Keep your originals and download important exports.</p><p>Demo profiles store an email and a salted password hash in browser storage. Clearing site data removes them. These demo profiles are not encrypted vaults.</p>",
        )),
  );
import { setup } from "./studio.js";
const home = $("#home"),
  studio = $("#studio");
const shelf = $("#library");
let returnPosition = 0,
  returnFocus,
  owner = sessionStorage.getItem("pd-session") || "Guest";
function setOwner(user) {
  owner = user;
  sessionStorage.setItem("pd-session", user);
  const signed = user !== "Guest";
  $(".guest").firstChild.textContent = signed
    ? "My projects "
    : "Continue as Guest ";
  document
    .querySelectorAll("[data-auth]")
    .forEach((el) => (el.hidden = signed));
  $("#myProjects span").textContent = signed ? "My projects" : "Projects";
}
function page(target) {
  if (!home.hidden && target !== home) {
    returnPosition = scrollY;
    returnFocus = document.activeElement;
    document.querySelectorAll("#example video").forEach((v) => v.pause());
  }
  for (const view of [shelf, studio, home])
    view.hidden = view.inert = view !== target;
  if (target === home) measure();
  window.scrollTo({
    top: target === home ? returnPosition : 0,
    behavior: "instant",
  });
  if (target === home) returnFocus?.focus({ preventScroll: true });
}
function enter(project, files, copy = false) {
  modal.close();
  page(studio);
  const session = setup(
    icons,
    () => page(home),
    () => projects(),
    owner,
    project,
    copy,
  );
  session(files);
  $("#exit").focus({ preventScroll: true });
}
const showLibrary = library({
  icons,
  home: () => page(home),
  start: enter,
  signOut: () => {
    setOwner("Guest");
    page(home);
  },
});
function projects() {
  page(shelf);
  showLibrary(owner);
}
$("#myProjects").onclick = projects;
import chapters from "./chapters.json";
const tour = $("#tour"),
  player = tour.querySelector("video"),
  chapter = $("#sectionSelect");
chapters.forEach(({ title, time }) => chapter.add(new Option(title, time)));
function updateChapter() {
  const i = chapters.findLastIndex((c) => c.time <= player.currentTime);
  if (i < 0) return;
  chapter.selectedIndex = i;
  $("#chapters p").textContent = chapters[i].text;
}
chapter.onchange = () => {
  player.currentTime = Number(chapter.value);
  updateChapter();
};
player.ontimeupdate = updateChapter;
updateChapter();
$("#watch").onclick = () => {
  tour.showModal();
  tour
    .querySelector("video")
    .play()
    .catch(() => {});
};
tour.onclose = () => tour.querySelector("video").pause();
$("#tryEdit").onclick = () => {
  tour.close();
  enter();
  $("#demoProject").click();
};
$("#endTour").onclick = () => tour.close();
setOwner(owner);
const measure = mountJourney(reduced, icons);
function auth(type) {
  let up = type === "up",
    title = up ? "Sign Up" : "Sign In";
  show(
    "<h3>" +
      title +
      '</h3><p>Local demo profile · This browser only. Use a unique demo password.</p><form><label>Email<input name="email" type="email" required placeholder="you@example.com"></label><label>Password<input name="pass" type="password" required minlength="8" placeholder="8 or more characters"></label><p role="alert"></p><button class="yellow">' +
      title +
      '</button></form><button id="alternate">' +
      (up ? "Sign In" : "Sign Up") +
      '</button><button id="skip">Continue as Guest →</button>',
  );
  $("#alternate").onclick = () => auth(up ? "in" : "up");
  $("#skip").onclick = () => {
    setOwner("Guest");
    enter();
  };
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    const data = new FormData(e.target),
      email = data.get("email").toLowerCase(),
      key = "pd:" + email;
    try {
      let saved = JSON.parse(localStorage.getItem(key));
      if (up && saved) throw Error("Profile already exists. Sign in instead.");
      let salt = saved?.salt || crypto.randomUUID(),
        enc = new TextEncoder();
      const base = await crypto.subtle.importKey(
        "raw",
        enc.encode(data.get("pass")),
        "PBKDF2",
        false,
        ["deriveBits"],
      );
      const hash = Array.from(
        new Uint8Array(
          await crypto.subtle.deriveBits(
            {
              name: "PBKDF2",
              hash: "SHA-256",
              salt: enc.encode(salt),
              iterations: 310000,
            },
            base,
            256,
          ),
        ),
      ).join("-");
      if (up) localStorage.setItem(key, JSON.stringify({ salt, hash }));
      else if (hash !== saved?.hash)
        throw Error("Check your email and password or create a local profile.");
      setOwner(email);
      modal.close();
      projects();
    } catch (err) {
      $("[role=alert]").textContent = err.message;
    }
  };
}
document
  .querySelectorAll("[data-auth]")
  .forEach((b) => (b.onclick = () => auth(b.dataset.auth)));
document.querySelectorAll(".start").forEach((b) => (b.onclick = () => enter()));
$(".guest").onclick = () => {
  if (owner !== "Guest") {
    projects();
    return;
  }
  enter();
};
icons();
