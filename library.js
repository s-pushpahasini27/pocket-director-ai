import * as db from "./projects.js";
import "./library.css";

export function library({ icons, home, start, signOut }) {
  const root = document.querySelector("#library"),
    $ = (s) => root.querySelector(s);
  const icon = (name) => '<i data-lucide="' + name + '"></i>';
  root.innerHTML = `<header><button id="libHome" aria-label="Home"></button><div class="row"><span id="owner"></span><button id="signOut">Sign out</button></div></header>
 <div class="shelf">
 <div class="libTitle"><h2>My projects</h2><button class="yellow" id="newProject">${icon("plus")} New project</button></div>
 <div class="libTools"><div class="filters"></div><label>${icon("search")}<input type="search" placeholder="Search projects" aria-label="Search projects"></label><select aria-label="Sort projects"><option>Recent first</option><option>Name A–Z</option><option>Oldest first</option></select></div>
 <p id="libStatus" role="status"></p><div id="grid"></div>
 <p class="localNote">${icon("hard-drive")} Saved in this browser only. Clearing site data removes projects and videos.</p></div>
 <dialog id="projectDialog"><button id="dismiss" aria-label="Close">${icon("x")}</button><div id="details"></div></dialog>`;
  $("#libHome").append(document.querySelector(".brand").cloneNode(true));
  $("#libHome .brand").removeAttribute("href");
  $("#libHome").onclick = home;
  $("#newProject").onclick = () => start();
  $("#signOut").onclick = signOut;
  const tabs = ["All", "Drafts", "Edited"];
  let filter = 0,
    records = [],
    owner,
    previewUrl;
  const dialog = $("#projectDialog");
  $("#dismiss").onclick = () => dialog.close();
  dialog.onclose = () => {
    $("#details").replaceChildren();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
  };
  function error(e) {
    $("#libStatus").textContent =
      "Could not access local projects. " + e.message;
  }
  function show(content, title) {
    $("#details").innerHTML = "<h3></h3>" + content;
    $("#details h3").textContent = title;
    dialog.showModal();
  }
  function action(text, fn) {
    const b = document.createElement("button");
    b.textContent = text;
    b.onclick = async () => {
      b.disabled = true;
      try {
        await fn();
      } catch (e) {
        dialog.close();
        error(e);
      } finally {
        b.disabled = false;
      }
    };
    return b;
  }
  async function open(item, copy = false, version = item) {
    const files = await db.originals(item.id);
    if (files.length < version.tracks.length)
      throw Error("Original footage is missing.");
    dialog.close();
    start(
      { ...version, name: item.name },
      files.slice(0, version.tracks.length),
      copy,
    );
  }
  async function watch(item) {
    const blob = await db.movie(item.id);
    if (!blob) throw Error("The saved export is unavailable.");
    show(
      '<video controls playsinline></video><div class="row"></div><p role="status"></p>',
      item.name,
    );
    previewUrl = URL.createObjectURL(blob);
    $("#details video").src = previewUrl;
    const share = db.fileShare(blob, item.name);
    const status = $("#details p");
    $("#details .row").append(
      action("Download", () => db.download(blob, item.name)),
      ...(share
        ? [
            action("Share", () =>
              share().catch((e) => {
                status.textContent = e.message;
              }),
            ),
          ]
        : []),
      action("Edit a copy", () => open(item, true, item.published)),
    );
  }
  function manage(item) {
    show(
      '<form><label>Project name<input required maxlength="80"></label><button class="yellow">Save name</button></form><div class="actions"></div>',
      "Project options",
    );
    const input = $("#details input");
    input.value = item.name;
    $("#details form").onsubmit = async (e) => {
      e.preventDefault();
      if (!input.value.trim()) return;
      try {
        await db.rename(item, input.value.trim());
        dialog.close();
        await refresh();
      } catch (err) {
        dialog.close();
        error(err);
      }
    };
    $(".actions").append(
      action("Duplicate as draft", () => open(item, true)),
      action("Delete project", () => {
        $("#details").innerHTML =
          '<h3>Delete project?</h3><p></p><div class="row"></div>';
        $("#details p").textContent =
          "This removes “" +
          item.name +
          "”, its source copies and its saved export from this browser. Your original files are untouched.";
        $("#details .row").append(
          action("Cancel", () => dialog.close()),
          action("Delete permanently", async () => {
            await db.remove(item);
            dialog.close();
            await refresh();
          }),
        );
      }),
    );
  }
  function render() {
    const grid = $("#grid");
    grid.replaceChildren();
    const groups = [
      records,
      records.filter((r) => r.draft),
      records.filter((r) => r.published),
    ];
    $(".filters").replaceChildren(
      ...tabs.map((name, i) => {
        const b = action(name + "  " + groups[i].length, () => {
          filter = i;
          render();
        });
        b.setAttribute("aria-pressed", filter === i);
        return b;
      }),
    );
    const search = $("input[type=search]").value.toLowerCase().trim();
    const projects = groups[filter].filter((r) =>
      r.name.toLowerCase().includes(search),
    );
    const order = $("select").selectedIndex;
    const date = (item) =>
      filter === 2 ? item.published.updated : item.updated;
    projects.sort((a, b) =>
      order === 1
        ? a.name.localeCompare(b.name)
        : (order === 2 ? 1 : -1) * (date(a) - date(b)),
    );
    if (!projects.length) {
      const block = document.createElement("div");
      block.className = "emptyShelf";
      block.innerHTML = icon("film") + "<h3></h3><p></p>";
      block.querySelector("h3").textContent = search
        ? "No matching projects"
        : filter === 2
          ? "No finished edits yet"
          : filter === 1
            ? "No drafts yet"
            : "Your first cut starts here";
      block.querySelector("p").textContent = search
        ? "Try another project name."
        : filter === 2
          ? "Export an edit to watch it here or download it again."
          : "Import footage to start a project. Your draft saves automatically.";
      grid.append(block);
    }
    for (const item of projects) {
      const released = filter === 2 || !item.draft;
      const version = released ? item.published : item;
      const card = document.createElement("div");
      card.className = "projectCard";
      const dur = Math.round(version.duration);
      const openButton = action("", () =>
        released ? watch(item) : open(item),
      );
      openButton.innerHTML =
        '<div class="poster"><img alt=""><small></small><time></time></div><strong></strong><span></span>';
      openButton.querySelector("img").src = version.thumb;
      openButton.querySelector("small").textContent = released
        ? "Edited"
        : "Draft";
      openButton.querySelector("time").textContent =
        Math.floor(dur / 60) + ":" + String(dur % 60).padStart(2, "0");
      openButton.querySelector("strong").textContent = item.name;
      openButton.querySelector("span").textContent =
        version.ratio +
        " · " +
        version.tracks.length +
        " clips · " +
        new Date(date(item)).toLocaleString(undefined, {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        });
      const options = action("•••", () => manage(item));
      options.setAttribute("aria-label", "Options for " + item.name);
      card.append(openButton, options);
      grid.append(card);
    }
    icons();
  }
  async function refresh() {
    $("#libStatus").textContent = "Loading projects…";
    try {
      records = await db.list(owner);
      $("#libStatus").textContent = "";
      render();
    } catch (e) {
      error(e);
    }
  }
  $("input").oninput = $("select").onchange = render;
  return (user, tab = 0) => {
    owner = user;
    filter = tab;
    records = [];
    $("#grid").replaceChildren();
    $(".filters").replaceChildren();
    $("input").value = "";
    $("#owner").textContent = user;
    $("#signOut").hidden = user === "Guest";
    refresh();
  };
}
