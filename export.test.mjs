import { preview } from "vite";
import { chromium } from "playwright";
import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import ffmpeg from "@ffmpeg-installer/ffmpeg";

const server = await preview({ preview: { host: "127.0.0.1", port: 5419 } });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--disable-gpu"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 360, height: 740 },
    isMobile: true,
    hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    Object.defineProperties(navigator, {
      canShare: { value: (data) => data.files[0] instanceof File },
      share: {
        value: async (data) => {
          window.shared = data.files[0].name;
        },
      },
    });
  });
  await page.goto(server.resolvedUrls.local[0]);
  const tap = (s) => page.tap(s, { timeout: 10000 });
  const wait = (s) => page.waitForSelector(s, { timeout: 14000 });
  await tap(".guest");
  await tap('[data-panel="sources"]');
  await tap('[data-sample="0"]');
  await wait("#project:not(.blank)");
  await page.evaluate(() => {
    const end = document.getElementById("end");
    end.value = "2.2";
    end.dispatchEvent(new Event("change"));
    const scrub = document.getElementById("scrub");
    scrub.value = "0.7";
    scrub.dispatchEvent(new Event("input"));
  });
  const initial = await page.inputValue("#scrub");
  await page.selectOption("#ratio", "9:16");
  await tap("#export");
  await page.selectOption("#definition", "1080");
  assert.match(await page.innerText("#sizeInfo"), /1080 × 1920/);
  assert.equal(
    await page
      .locator("#delivery")
      .evaluate((d) => d.scrollWidth <= d.clientWidth),
    true,
  );
  await page.screenshot({ path: "test-export-tall.jpg" });
  await tap("#startExport");
  await page.waitForFunction(
    () => document.querySelector("#delivery progress").value > 5,
  );
  await tap("#stopExport");
  await wait("#startExport");
  assert.match(await page.innerText("#deliveryStatus"), /cancelled/);
  assert.equal(await page.inputValue("#scrub"), initial);
  const check = async (format, resolution, sound) => {
    await page.selectOption("#container", { label: format });
    await tap("#startExport");
    await wait("#saveMovie");
    await page.waitForFunction(
      () => document.querySelector("#proofMovie").readyState >= 2,
    );
    const info = await page.locator("#proofMovie").evaluate(async (v) => {
      await v.play();
      return [v.videoWidth, v.videoHeight];
    });
    assert.equal(info.join("x"), resolution);
    await tap("#shareMovie");
    assert.ok(
      (await page.evaluate(() => window.shared)).endsWith(
        "." + format.toLowerCase(),
      ),
    );
    const dl = page.waitForEvent("download");
    await tap("#saveMovie");
    const file = await dl;
    const result = spawnSync(
      ffmpeg.path,
      ["-nostats", "-hide_banner", "-i", await file.path(), "-f", "null", "-"],
      { encoding: "utf8" },
    );
    const input = result.stderr.split("Stream mapping:")[0];
    console.log(file.suggestedFilename(), input.match(/Stream .*/g));
    assert.equal(result.status, 0);
    assert.match(input, format === "MP4" ? /Video: h264/ : /Video: vp8/);
    assert.equal(input.includes("Audio:"), sound);
    assert.match(input, new RegExp(resolution));
    await page.waitForFunction(() =>
      document
        .querySelector("#deliveryStatus")
        .textContent.includes("Saved in Projects"),
    );
    assert.equal(await page.inputValue("#scrub"), initial);
    await tap("#finishExport");
  };
  await check("MP4", "1080x1920", true);
  await tap("#sound");
  await page.selectOption("#ratio", "4:5");
  await tap("#export");
  await page.selectOption("#definition", "720");
  await check("WebM", "720x900", false);
  await tap("#browse");
  await tap(".projectCard button:first-child");
  await wait("#details video");
  await page.getByRole("button", { name: "Share", exact: true }).tap();
  assert.match(await page.evaluate(() => window.shared), /\.webm$/);
  assert.deepEqual(errors, []);
  console.log(
    "Cancellation, playhead, preview, file formats and simulated share passed.",
  );
} finally {
  await browser.close();
  await server.close();
}
