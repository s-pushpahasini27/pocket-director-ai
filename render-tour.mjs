import { execFileSync } from "node:child_process";
import { writeFileSync, readFileSync } from "node:fs";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
const dir = "unused-assets/tour/";
const { frames, chapter, end } = JSON.parse(readFileSync(dir + "data.json"));
writeFileSync(
  "chapters.json",
  JSON.stringify(
    chapter.map(([ms, title, text]) => ({
      time: Math.max(0, (ms - frames[0]) / 1000),
      title,
      text,
    })),
    null,
    2,
  ),
);
const duration = (end - frames[0]) / 1000;
const playlist = frames
  .map(
    (t, i) =>
      "file '" + i + ".jpg'\nduration " + ((frames[i + 1] ?? end) - t) / 1000,
  )
  .join("\n");
writeFileSync(
  dir + "tour.txt",
  playlist + "\nfile '" + (frames.length - 1) + ".jpg'\n",
);
let filters = [
  "fps=24",
  "format=yuv420p",
  "pad=1440:914:0:0:color=0x080808",
  "drawbox=x=0:y=820:w=1440:h=2:color=0xffd319:t=fill",
];
for (const [i, [time, title, desc]] of chapter.entries()) {
  const at = Math.max(0, (time - frames[0]) / 1000);
  const until = ((chapter[i + 1]?.[0] ?? end) - frames[0]) / 1000;
  for (const [text, bold, x] of [
    [title, true, 38],
    [desc, false, 343],
  ]) {
    filters.push(
      "drawtext=fontfile='C\\:/Windows/Fonts/arial" +
        (bold ? "bd" : "") +
        ".ttf':text='" +
        text +
        "':fontsize=" +
        (bold ? 25 : 26) +
        ":fontcolor=" +
        (bold ? "0xffd319" : "white") +
        ":x=" +
        x +
        ":y=856:enable='between(t," +
        at +
        "," +
        until +
        ")'",
    );
  }
}
execFileSync(
  ffmpeg.path,
  [
    "-loglevel",
    "error",
    "-y",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    dir + "tour.txt",
    "-stream_loop",
    "-1",
    "-i",
    "public/coast.mp3",
    "-vf",
    filters.join(","),
    "-af",
    "volume=0.62,afade=t=in:d=0.6,afade=t=out:st=" +
      (duration - 1.3) +
      ":d=1.3",
    "-t",
    duration.toString(),
    "-pix_fmt",
    "yuv420p",
    "-c:v",
    "libx264",
    "-threads",
    "4",
    "-preset",
    "veryfast",
    "-crf",
    "17",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-movflags",
    "+faststart",
    "public/showcase.mp4",
  ],
  { stdio: "inherit" },
);
console.log("Encoded", duration);
