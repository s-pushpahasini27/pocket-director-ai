// Original 16-bar instrumental loop for the editor and the product tour.
import { execFileSync } from "node:child_process";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
const rate = 44100,
  beat = 60 / 108,
  period = 64 * beat;
const wav = new Float32Array(Math.round(rate * period));
let seed = 199;
const noise = () => (seed = (seed * 16807) % 2147483647) / 1073741824 - 1;
const sin = (x) => Math.sin(2 * Math.PI * x);
const tone = (start, seconds, fn) => {
  const base = Math.round(start * beat * rate);
  for (let i = 0; i < seconds * rate; i++) {
    const t = i / rate;
    wav[(base + i) % wav.length] +=
      fn(t) * Math.min(1, (seconds - t) * 30, t * 600);
  }
};
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
const chords = [
  [38, 57, 60, 65, 69],
  [34, 57, 62, 65, 69],
  [41, 57, 60, 64, 67],
  [36, 55, 60, 62, 64],
];
for (let i = 0; i < 64; i++) {
  const [bass, ...notes] = chords[Math.floor(i / 4) % 4];
  if (i % 4 === 0)
    for (let note of notes)
      tone(
        i,
        3.2,
        (t) =>
          0.067 *
          Math.min(1, t * 10) *
          Math.exp(-0.8 * t) *
          (sin(hz(note) * t) + 0.5 * sin(1.004 * hz(note) * t)),
      );
  if (i % 4 !== 3)
    tone(i, 0.5, (t) => 0.24 * Math.exp(-4 * t) * sin(hz(bass) * t));
  if (i % 2 === 0 || i % 8 === 3)
    tone(
      i + (i % 8 === 3 ? 0.5 : 0),
      0.38,
      (t) => 0.53 * sin(49 * t - 1.5 * Math.exp(-69 * t)) * Math.exp(-11 * t),
    );
  if (i % 2)
    tone(i, 0.22, (t) => 0.22 * (noise() + sin(173 * t)) * Math.exp(-23 * t));
  tone(i + 0.5, 0.11, (t) => 0.086 * noise() * Math.exp(-40 * t));
  const f = hz(notes[[1, 2, 3, 2, 0, 3, 1, 2][i % 8]] + 12);
  for (let j = 0; j < 3; j++)
    tone(
      i + (i % 2 ? 0.5 : 0) + 0.75 * j,
      0.85,
      (t) =>
        0.09 *
        0.36 ** j *
        Math.exp(-5 * t) *
        sin(f * t + 0.18 * sin(f * t * 2)),
    );
}
execFileSync(
  ffmpeg.path,
  [
    "-loglevel",
    "error",
    "-y",
    "-f",
    "f32le",
    "-ar",
    rate + "",
    "-ac",
    "1",
    "-i",
    "pipe:0",
    "-b:a",
    "128k",
    "public/coast.mp3",
  ],
  { input: Buffer.from(wav.buffer) },
);
