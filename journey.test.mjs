import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage();
  page.on("pageerror", console.error);
  page.on("console", (m) => console.log(m.text().slice(0, 150)));
  await page.route("**/*", async (route) => {
    const { pathname } = new URL(route.request().url());
    await route.fulfill({
      path: "dist" + (pathname === "/" ? "/index.html" : pathname),
    });
  });
  await page.goto("http://localhost:5180/");
  if (process.env.FALLBACK) {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...options) {
        return type === "webgl2" ? null : original.call(this, type, ...options);
      };
    });
    await page.reload();
  }
  for (let [width, height] of [
    [1200, 750],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(1200);
    console.log("mode", await page.locator("#camera").getAttribute("class"));

    for (const p of [0, 0.4, 0.85, 1.05, 1.55, 2.6, 3.65]) {
      await page.evaluate((p) => {
        const unit =
          (document.querySelector("#runway").offsetHeight -
            document.querySelector("#pin").offsetHeight) /
          4;
        window.scrollTo({ top: Math.round(p * unit), behavior: "instant" });
      }, p);
      await page.waitForTimeout(950);
      await page.screenshot({ path: "test-demo-" + width + "-" + p + ".jpg" });
      if (p >= 1.5) {
        const n = Math.floor(p) - 1;
        const v = page.locator("video").nth(n);
        await page.waitForFunction(
          (i) => document.querySelectorAll("video")[i].currentTime > 0.05,
          n,
          { timeout: 12000 },
        );
        assert.equal(
          await page
            .locator("#choices button")
            .nth(n)
            .getAttribute("aria-pressed"),
          "true",
        );
        assert.equal(await page.locator("#drop").isVisible(), false);
        console.log(
          width,
          p,
          await v.evaluate((el) => [el.currentTime, el.videoWidth, el.paused]),
        );
      }
    }
    await page.click("#playDemo");
    assert.ok(
      await page
        .locator("video")
        .last()
        .evaluate((v) => v.paused),
    );
    await page.click("#playDemo");
    await page.locator("#choices button").first().click();
    await page.waitForFunction(
      () =>
        document
          .querySelector("#choices button")
          .getAttribute("aria-pressed") === "true",
    );
    await page.waitForTimeout(550);
    await page.click("#features .start");
    assert.equal(await page.locator("#studio").getAttribute("inert"), null);
    await page.click("#exit");
    await page.waitForFunction(() => !document.querySelector("#home").hidden);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.waitForFunction(() => !document.querySelector(".hero").inert);
  }
  await page.click(".guest");
  await page.waitForFunction(() => !document.querySelector("#studio").inert);
  await page.locator("#ratio").selectOption({ label: "9:16" });
  assert.equal(await page.locator("#view").getAttribute("height"), "1280");
  console.log("Transition, guest entry and empty workspace passed.");
} finally {
  await browser.close();
}
