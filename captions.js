// Word timestamps always refer to the original media, including after a split.
function cuesFor(words) {
  const cues = [];
  for (const { word, start, end } of words) {
    const last = cues.at(-1);
    if (
      !last ||
      start - last.end > 0.43 ||
      last.text.length + word.length > 32 ||
      end - last.start > 3.2
    )
      cues.push({ text: word, start, end });
    else {
      last.text += " " + word;
      last.end = end;
    }
  }
  return cues;
}
function decodeSpeech(model, samples, status, signal) {
  const recognizer = new model.KaldiRecognizer(16000);
  recognizer.setWords(true);
  return new Promise((resolve, reject) => {
    let pos = 0,
      final = false;
    const words = [];
    function next({ result } = {}) {
      if (signal.aborted) return reject(signal.reason);
      if (result?.result) words.push(...result.result);
      if (final) return resolve(cuesFor(words));
      if (pos >= samples.length) {
        final = true;
        recognizer.retrieveFinalResult();
        return;
      }
      status(
        "Transcribing English · " +
          Math.floor((100 * pos) / samples.length) +
          "%",
      );
      recognizer.acceptWaveformFloat(samples.subarray(pos, pos + 16000), 16000);
      pos += 16000;
    }
    recognizer.on("partialresult", next);
    recognizer.on("result", next);
    recognizer.on("error", () => reject(Error("Speech recognition failed.")));
    next();
  }).finally(() => recognizer.remove());
}
export async function transcribe(file, status, signal) {
  status("Reading the original soundtrack…");
  const audio = await new OfflineAudioContext(1, 1, 16000)
    .decodeAudioData(await file.arrayBuffer())
    .catch(() => null);
  if (!audio)
    throw Error("No readable audio. Try a video with an English soundtrack.");
  const samples = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    let channel = audio.getChannelData(c);
    for (let i = 0; i < samples.length; i++)
      samples[i] += channel[i] / audio.numberOfChannels;
  }
  signal.throwIfAborted();
  status("Opening English speech model · 40 MB on first use");
  const { Model } = await import("vosk-browser");
  const model = new Model(new URL("/english.tar.gz", location.href).href, -1);
  let timer;
  try {
    return await Promise.race([
      new Promise((resolve, reject) => {
        model.on("load", ({ result }) =>
          result ? resolve() : reject(Error("Could not open English model.")),
        );
        model.on("error", () =>
          reject(Error("Could not load speech recognition.")),
        );
      }).then(() => decodeSpeech(model, samples, status, signal)),
      new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason), {
          once: true,
        });
        timer = setTimeout(
          () =>
            reject(
              Error("Speech recognition timed out. Try a shorter source."),
            ),
          120000 + audio.duration * 3000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
    model.terminate();
  }
}
