import { preview } from "vite";
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
const publicUrl = process.env.PD_TEST_URL;
const useWebKit = process.env.PD_TEST_ENGINE === "webkit";
const server = publicUrl
  ? null
  : await preview({ preview: { host: "127.0.0.1", port: 5418 } });
const browser = useWebKit
  ? await webkit.launch()
  : await chromium.launch({
      channel: "chrome",
      args: ["--disable-gpu"],
    });
const p = await browser.newPage({
  hasTouch: true,
  isMobile: true,
  viewport: { width: 390, height: 844 },
});
const errors = [];
p.on("response", (r) => {
  if (r.status() >= 400) console.log("Request failed", r.url());
});
p.on("pageerror", (e) => {
  errors.push(e);
  console.log(e);
});
p.on("console", (m) => {
  if (["error", "warning"].includes(m.type()))
    console.log(m.text().slice(0, 140));
});
const sleep = (t) => p.waitForTimeout(t),
  tap = (sel) => p.tap(sel, { timeout: 8000 }),
  shot = async (name) => {
    await sleep(430);
    await p.screenshot({ path: "test-" + name + ".jpg", quality: 84 });
  };
const tool = (id) => tap('[data-panel="' + id + '"]');
const wait = () =>
  p.locator("#progress").waitFor({ state: "hidden", timeout: 150000 });
try {
  await p.goto(publicUrl || server.resolvedUrls.local[0]);
  await shot("home2");
  await tap("#watch");
  await p.waitForFunction(
    () => document.querySelector("#tour video").currentTime > 0.2,
  );
  await shot("tour");
  await p.selectOption("#sectionSelect", { index: 5 });
  await p.waitForFunction(
    () => document.querySelector("#tour video").currentTime > 18,
  );
  assert.match(await p.innerText("#chapters p"), /Transcribe/);
  await tap("#tryEdit");
  await p.locator("#project:not(.blank)").waitFor();
  await wait();
  await shot("cuts");
  console.log(
    await p.locator("#message").textContent(),
    await p.locator("#time").textContent(),
  );
  const clips = p.locator("#rows>div:first-child button");
  assert.equal(await clips.count(), 3);
  await tool("titles");
  await p.fill("#overlay", "WAVE RIDER");
  await tap("#plate");
  await shot("type");
  await tool("looks");
  await tap('[data-look="Sunset"]');
  await shot("look");
  await tool("rate");
  await tap('[data-rate="1.5"]');
  await shot("speed");
  await tool("music");
  await p.setInputFiles("#songFile", "public/coast.mp3");
  await wait();
  assert.equal(await p.textContent("#songName"), "coast.mp3");
  await tap("#clearSong");
  await tap("#coast");
  await wait();
  await shot("audio");
  await tool("captions");
  await tap("#listen");
  await wait();
  await shot("speech");
  console.log(
    "Auto captions",
    await p
      .locator("#transcript input")
      .evaluateAll((els) => els.map((e) => e.value)),
    await p.locator("#message").textContent(),
  );
  assert.ok((await p.locator("#transcript input").count()) >= 2);
  await p
    .locator("#transcript input")
    .first()
    .fill("Every day starts with a new wave");
  await tool("timeline");
  await shot("before");
  if (useWebKit) {
    const source = await clips.nth(1).boundingBox(),
      target = await clips.nth(2).boundingBox();
    await p.mouse.move(source.x + 15, source.y + 20);
    await p.mouse.down();
    await p.mouse.move(target.x + 30, source.y + 20, { steps: 12 });
    await p.mouse.up();
  } else {
    const cdp = await p.context().newCDPSession(p);
    const a = await clips.nth(1).boundingBox(),
      b = await clips.nth(2).boundingBox();
    const touch = (type, x) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: x ? [{ x, y: a.y + 21 }] : [],
      });
    await touch("touchStart", a.x + 15);
    for (let i = a.x + 25; i < b.x + 55; i += 10) await touch("touchMove", i);
    await touch("touchEnd");
  }
  await shot("dropped");
  assert.match(await clips.nth(1).textContent(), /C3/);
  await clips.first().tap();
  await tap("#play");
  await sleep(900);
  await tap("#play");
  await tap("#browse");
  await p.reload();
  await tap("#myProjects");
  await p.getByText("Motion study", { exact: true }).first().tap();
  await wait();
  await clips.first().tap();
  await tool("titles");
  assert.equal(await p.inputValue("#overlay"), "WAVE RIDER");
  await tool("captions");
  assert.equal(
    await p.locator("#transcript input").first().inputValue(),
    "Every day starts with a new wave",
  );
  await tool("music");
  assert.match(await p.textContent("#songName"), /Coastline/);
  await p.setViewportSize({ width: 1440, height: 900 });
  await shot("desk");
  await tool("looks");
  await shot("desk2");
  await p.setViewportSize({ width: 390, height: 844 });
  await tool("rate");
  assert.equal(await p.inputValue("#speed"), "1.5");
  await tool("timeline");
  assert.match(await clips.nth(1).textContent(), /C3/);
  const dl = p.waitForEvent("download", { timeout: 45000 });
  await tap("#export");
  await shot("export");
  await tap("#startExport");
  await p.locator("#saveMovie").waitFor({ timeout: 44000 });
  await shot("result");
  await tap("#saveMovie");
  await tap("#finishExport");
  const file = await dl;
  const path = await file.path();
  execFileSync(ffmpeg.path, [
    "-loglevel",
    "error",
    "-y",
    "-ss",
    "0.7",
    "-i",
    path,
    "-frames:v",
    "1",
    "-vf",
    "scale=640:-2",
    "test-output.jpg",
  ]);
  const sound = execFileSync(ffmpeg.path, [
    "-loglevel",
    "error",
    "-ss",
    "9",
    "-i",
    path,
    "-t",
    "1",
    "-vn",
    "-ac",
    "1",
    "-ar",
    "8000",
    "-f",
    "s16le",
    "pipe:1",
  ]);
  assert.ok(
    sound.length > 10000 && sound.some((n) => n > 0),
    "Music must be present over the silent clip",
  );
  assert.deepEqual(errors, []);
  console.log("Editing tests passed");
} finally {
  await browser.close();
  await server?.close();
}
