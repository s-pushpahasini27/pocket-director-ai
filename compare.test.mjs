import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 5427 } });
const b = await chromium.launch({ channel: "chrome", args: ["--disable-gpu"] });
try {
  const p = await b.newPage({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  });
  const base = server.resolvedUrls.local[0],
    outbound = [],
    models = [],
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (/failed|unavailable|Human/.test(m.text()))
      console.log(m.text().slice(0, 150));
  });
  await p.route("**/*", (r) => {
    const url = r.request().url();
    if (!url.startsWith(base) && url.startsWith("http")) {
      outbound.push(url);
      return r.abort();
    }
    if (/wasm|json|bin|tfjs/.test(url)) models.push(new URL(url).pathname);
    return r.continue();
  });
  await p.goto(base);
  const tap = (s) => p.tap(s, { timeout: 10000 });
  const wait = (s) => p.waitForSelector(s, { timeout: 15000 });
  await tap(".guest");
  await p.setInputFiles("#files", ["public/rescue.mp4", "public/reframe.mp4"]);
  await p.waitForSelector("#project:not(.blank)", { timeout: 120000 });
  console.log(
    "Loaded",
    models,
    "outbound",
    outbound,
    await p.textContent("#reason"),
  );
  assert.deepEqual(outbound, []);
  assert.ok(models.includes("/blazeface.bin"));
  assert.ok(!models.some((u) => u.includes("wasm")));
  assert.doesNotMatch(await p.textContent("#reason"), /unavailable/);
  await tap('[data-panel="inspector"]');
  const original = await p.inputValue("#angle");
  await tap("#compare");
  await wait("#applyCamera:enabled");
  assert.equal(await p.locator("#pairMeters meter").count(), 8);
  assert.ok(
    await p.locator("#pairFrames canvas").evaluateAll((cs) =>
      cs.every((c) =>
        c
          .getContext("2d")
          .getImageData(0, 0, c.width, c.height)
          .data.some((v) => v > 0),
      ),
    ),
  );
  assert.ok(
    await p
      .locator("#comparison")
      .evaluate((d) => d.clientWidth >= d.scrollWidth),
  );
  await p.locator("#pairScrub").press("PageUp");
  await wait("#applyCamera:enabled");
  assert.notEqual(await p.innerText("#pairTime"), "0:00.0");
  await p.screenshot({ path: "test-comparison.jpg" });
  await tap("#applyCamera");
  assert.notEqual(await p.inputValue("#angle"), original);
  await tap('[data-panel="timeline"]');
  await tap("#undo");
  assert.equal(await p.inputValue("#angle"), original);
  await tap("#redo");
  const changed = await p.inputValue("#angle");
  assert.notEqual(changed, original);
  await tap("#browse");
  await tap(".projectCard button:first-child");
  await wait("#project:not(.blank)");
  assert.equal(await p.inputValue("#angle"), changed);
  await p.setViewportSize({ width: 1280, height: 850 });
  await tap("#compare");
  await wait("#applyCamera:enabled");
  await p.screenshot({ path: "test-compare-desktop.jpg" });
  await p.keyboard.press("Escape");
  await tap("#export");
  await wait("#delivery");
  await p.screenshot({ path: "test-exports-desk.jpg" });
  await tap("#dismissExport");
  // A later starting camera covers only part of the other camera's cut.
  await p.fill("#cams input", "1");
  await p.locator("#cams input").press("Tab");
  const clips = p.locator("#rows>div:first-child button");
  await clips.last().click();
  const count = await clips.count();
  const duration = await p.locator("#scrub").getAttribute("max");
  await tap("#compare");
  await wait("#applyCamera:enabled");
  assert.match(await p.innerText("#applyCamera"), /Switch overlap/);
  await tap("#applyCamera");
  assert.equal(await clips.count(), count + 1);
  assert.equal(await p.locator("#scrub").getAttribute("max"), duration);
  await tap("#undo");
  assert.equal(await clips.count(), count);
  assert.deepEqual(outbound, []);
  assert.deepEqual(errors, []);
  console.log(
    "Comparison, switching, undo/redo, draft recovery and local processing passed.",
  );
} finally {
  await b.close();
  await server.close();
}
