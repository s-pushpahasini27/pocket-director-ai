// Keep timeline edits cheap. Original video blobs are written once per import.
let opening;
function database() {
  if (!opening)
    opening = new Promise((resolve, reject) => {
      const req = indexedDB.open("pocketdirector-projects", 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore("projects", { keyPath: "id" }).createIndex(
          "owner",
          "owner",
        );
        db.createObjectStore("media");
        db.createObjectStore("exports");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  return opening;
}
async function transaction(stores, mode, action) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result;
    tx.oncomplete = () => resolve(result?.result);
    tx.onabort = () =>
      reject(tx.error || Error("Storage transaction interrupted"));
    try {
      result = action((name) => tx.objectStore(name));
    } catch (e) {
      tx.abort();
      reject(e);
    }
  });
}
export const list = (owner) =>
  transaction(["projects"], "readonly", (store) =>
    store("projects").index("owner").getAll(owner),
  );
export const movie = (id) =>
  transaction(["exports"], "readonly", (store) => store("exports").get(id));
export const originals = (id) =>
  transaction(["media"], "readonly", (store) =>
    store("media").getAll(IDBKeyRange.bound([id, 0], [id, Infinity])),
  );
export const rename = (record, name) =>
  transaction(["projects"], "readwrite", (store) =>
    store("projects").put({ ...record, name }),
  );
export function remove(record) {
  return transaction(["projects", "media", "exports"], "readwrite", (store) => {
    store("projects").delete(record.id);
    store("media").delete(
      IDBKeyRange.bound([record.id, 0], [record.id, Infinity]),
    );
    store("exports").delete(record.id);
  });
}
export function write(record, files, skip, output) {
  return transaction(["projects", "media", "exports"], "readwrite", (store) => {
    for (let i = skip; i < files.length; i++)
      store("media").put(files[i], [record.id, i]);
    store("projects").put(record);
    if (output) store("exports").put(output, record.id);
  });
}
function movieName(blob, name) {
  return (
    name.replace(/[^\p{L}\p{N} ._-]/gu, "_") +
    (blob.type.includes("mp4") ? ".mp4" : ".webm")
  );
}
export function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = movieName(blob, name);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export function fileShare(blob, name) {
  if (!navigator.share || !navigator.canShare) return null;
  try {
    const file = new File([blob], movieName(blob, name), {
      type: blob.type.split(";")[0],
    });
    const data = { files: [file] };
    if (!navigator.canShare(data)) return null;
    return async () => {
      try {
        await navigator.share(data);
      } catch (error) {
        if (error.name !== "AbortError")
          throw Error("Sharing unavailable. Download the video to share it.");
      }
    };
  } catch {
    return null;
  }
}
export function draftSession(owner, existing, duplicate, notify) {
  let id = duplicate || !existing ? crypto.randomUUID() : existing.id;
  let written = duplicate ? 0 : existing?.tracks.length || 0;
  let published = duplicate ? null : existing?.published;
  let pending = Promise.resolve(true),
    generation = 0;
  const dirty = () => {
    notify("Saving…");
  };
  function save(state, tracks, output) {
    const n = ++generation,
      files = tracks.map((t) => t.file);
    const snapshot = {
      ...structuredClone(state),
      id,
      owner,
      updated: Date.now(),
    };
    dirty();
    pending = pending.then(async () => {
      const release = output ? { ...snapshot } : published;
      const record = { ...snapshot, draft: !output, published: release };
      try {
        await write(record, files, written, output);
        written = files.length;
        published = release;
        if (n === generation) notify(output ? "Export saved" : "Draft saved");
        return true;
      } catch (e) {
        if (n === generation)
          notify(
            e.name === "QuotaExceededError"
              ? "Storage full · unsaved"
              : "Save failed · retry",
            true,
          );
        return false;
      }
    });
    return pending;
  }
  return { save, flush: () => pending, dirty };
}
