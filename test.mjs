import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { align, direct } from "./analysis.js";
import { execFileSync } from "node:child_process";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
const encode = (width, height, delay) => {
  const path = "test-" + width + ".webm";
  execFileSync(ffmpeg.path, [
    "-y",
    "-loglevel",
    "error",
    "-loop",
    "1",
    "-i",
    "public/film.png",
    "-f",
    "lavfi",
    "-i",
    "anoisesrc=color=pink:seed=17:sample_rate=16000",
    "-vf",
    "crop=440:440:888:444,scale=" + width + ":" + height,
    "-af",
    "atrim=start=" + delay + ",asetpts=PTS-STARTPTS",
    "-t",
    "4",
    "-c:v",
    "libvpx",
    "-pix_fmt",
    "yuv420p",
    "-r",
    "15",
    "-c:a",
    "libopus",
    "-f",
    "webm",
    path,
  ]);
  return readFileSync(path);
};
const a = Float32Array.from({ length: 800 }, (_, i) => Math.sin(i ** 2));
assert.equal(align(a, a.slice(60)), 1.2);
assert.equal(align(a, new Float32Array(500)), null);
assert.deepEqual(
  direct(
    [
      [90, 30],
      [40, 80],
    ].map((scores, id) => ({
      id,
      duration: 6,
      offset: 0,
      step: 3,
      samples: scores.map((score) => ({ score })),
    })),
  ).map((c) => c.id),
  [0, 1],
);
const files = [encode(360, 240, 0), encode(240, 360, 0.6)].map((buffer, i) => ({
  name: i + ".webm",
  mimeType: "video/webm",
  buffer,
}));
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--disable-gpu"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
  });
  page.on("pageerror", console.error);
  page.on("console", (m) => {
    if (m.type() === "warning" || m.type() === "log")
      console.log(m.text().slice(0, 130));
  });
  await page.route("**/*", async (route) => {
    const { pathname, origin } = new URL(route.request().url());
    if (origin !== "http://localhost:5180") return route.abort();
    try {
      await route.fulfill({
        path: "dist" + (pathname === "/" ? "/index.html" : pathname),
      });
    } catch {
      await route.abort();
    }
  });
  await page.goto("http://localhost:5180/");
  for (const [width, height] of [
    [1366, 768],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(1100);
    await page.screenshot({ path: "test-" + width + ".jpg" });
  }
  await page.setViewportSize({ width: 1300, height: 960 });
  await page.waitForFunction(() => document.querySelector("#pin").clientHeight === 960);
  await page.click(".guest");
  await page.waitForFunction(() => !document.querySelector("#studio").inert);
  await page.evaluate(() =>
    new MutationObserver(() =>
      console.log(document.querySelector("#status").textContent),
    ).observe(document.querySelector("#status"), { childList: true }),
  );
  await page.setInputFiles("#files", files);
  await page
    .locator("#project:not(.blank)")
    .waitFor({ state: "visible", timeout: 150000 });
  console.log(
    await page.locator("#reason").innerText(),
    await page.locator("#cams").innerText(),
    await page.locator("#cams input").inputValue(),
  );
  assert.equal(await page.locator("#cams > div").count(), 2);
  await page.screenshot({ path: "test-editor.jpg" });
  const count = await page.locator("#rows>div:first-child button").count();
  await page.locator("#scrub").press("Home");
  await page.locator("#scrub").press("PageUp");
  await page.locator("#split").click();
  assert.equal(
    await page.locator("#rows>div:first-child button").count(),
    count + 1,
  );
  await page.locator("#undo").click();
  await page.click("#redo");
  assert.equal(
    await page.locator("#rows>div:first-child button").count(),
    count + 1,
  );
  await page.fill("#title", "Skate cut");
  await page.click("#zoomIn");
  assert.ok(
    await page
      .locator("#lanes")
      .evaluate((el) => el.offsetWidth > el.parentElement.offsetWidth),
  );
  await page.locator("#ratio").selectOption({ label: "9:16" });
  await page.locator("#rescue").check();
  await page.click("#browse");
  await page.getByRole("button", { name: /Drafts/ }).click();
  await page.getByText("Skate cut", { exact: true }).waitFor();
  await page.screenshot({ path: "test-library.jpg" });
  await page.reload();
  await page.click("#myProjects");
  await page.getByText("Skate cut", { exact: true }).click();
  await page.locator("#project:not(.blank)").waitFor({ timeout: 15000 });
  assert.equal(await page.locator("#cams>div").count(), 2);
  assert.equal(
    await page.locator("#rows>div:first-child button").count(),
    count + 1,
  );
  assert.equal(await page.locator("#ratio").inputValue(), "9:16");
  assert.equal(await page.locator("#rescue").isChecked(), true);
  console.log("Draft survived reload");
  const dl = page.waitForEvent("download", { timeout: 25000 });
  await page.locator("#export").click();
  await page.click("#startExport");
  await page.click("#saveMovie");
  await page.click("#finishExport");
  const download = await dl;
  const path = await download.path();
  const pixels = execFileSync(ffmpeg.path, [
    "-loglevel",
    "error",
    "-i",
    path,
    "-vf",
    "scale=18:32",
    "-frames:v",
    "1",
    "-pix_fmt",
    "gray",
    "-f",
    "rawvideo",
    "pipe:1",
  ]);
  console.log(
    "Export",
    download.suggestedFilename(),
    pixels.length,
    Math.max(...pixels),
  );
  assert.equal(pixels.length, 576);
  assert.ok(Math.max(...pixels) > 50);
  await page.click("#browse");
  await page
    .locator(".filters")
    .getByRole("button", { name: /Edited/ })
    .click();
  await page.getByText("Skate cut", { exact: true }).click();
  await page.waitForFunction(
    () => document.querySelector("#details video")?.readyState >= 1,
  );
  await page.getByText("Edit a copy", { exact: true }).click();
  await page.locator("#project:not(.blank)").waitFor();
  await page.click("#browse");
  await page.getByText("Skate cut copy", { exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "test-mobile-library.jpg", fullPage: true });
  await page.getByText("Skate cut copy", { exact: true }).click();
  await page.locator("#project:not(.blank)").waitFor();
  await page.screenshot({ path: "test-mobile-editor.jpg" });
  await page.click('#panels button[data-panel="inspector"]');
  await page.locator("#zoom").waitFor();
  await page.click("#browse");
  await page.click("#libHome");
  await page.click('[data-auth="up"]');
  await page.fill("input[name=email]", "editor@example.invalid");
  await page.fill("input[name=pass]", "local-test-profile");
  await page.click("#modal form button");
  await page.locator(".emptyShelf").waitFor();
  await page.click("#signOut");
  await page.click("#myProjects");
  await page.getByText("Skate cut copy", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Options for Skate cut copy" })
    .click();
  await page.fill("#details input", "City draft");
  await page.click("#details form button");
  await page.getByText("City draft", { exact: true }).waitFor();
  await page.fill(".libTools input", "city");
  assert.equal(await page.locator(".projectCard").count(), 1);
  await page.getByRole("button", { name: "Options for City draft" }).click();
  await page.getByText("Delete project", { exact: true }).click();
  await page.getByText("Delete permanently", { exact: true }).click();
  await page.getByText("No matching projects").waitFor();
  await page.fill(".libTools input", "");
  assert.equal(await page.locator(".projectCard").count(), 1);
  console.log(
    "Edited, duplicate, mobile, profile, rename, search and delete checks passed",
  );
} finally {
  await browser.close();
}
