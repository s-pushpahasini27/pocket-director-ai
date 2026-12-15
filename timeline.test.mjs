import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 5431 } });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--disable-gpu"],
});
try {
  for (const mobile of [true, false]) {
    const p = await browser.newPage({
      viewport: mobile
        ? { width: 375, height: 812 }
        : { width: 1366, height: 920 },
      isMobile: mobile,
      hasTouch: mobile,
    });
    p.setDefaultTimeout(12000);
    const errors = [];
    p.on("pageerror", (e) => {
      errors.push(e);
      console.log(e);
    });
    const tap = (s) => (mobile ? p.tap(s) : p.click(s));
    const drag = async (s, d) => {
      const node = p.locator(s).first();
      await node.evaluate((b) =>
        b.scrollIntoView({
          block: "end",
          behavior: "instant",
          inline: "nearest",
        }),
      );
      await p.waitForTimeout(230);
      const box = await node.boundingBox();
      const x = box.x + box.width / 2,
        y = box.y + box.height / 2;
      console.log(
        s,
        box,
        await p.evaluate(
          ([x, y]) => document.elementFromPoint(x, y)?.className,
          [x, y],
        ),
      );
      if (mobile) {
        const session = await p.context().newCDPSession(p);
        const touch = (type, n) =>
          session.send("Input.dispatchTouchEvent", {
            type,
            touchPoints: type === "touchEnd" ? [] : [{ x: x + n, y }],
          });
        await touch("touchStart", 0);
        for (let i = 1; i <= 8; i++) await touch("touchMove", (d * i) / 8);
        await touch("touchEnd", d);
        await session.detach();
      } else {
        await p.mouse.move(x, y);
        await p.mouse.down();
        await p.mouse.move(x + d, y, { steps: 10 });
        await p.mouse.up();
      }
      await p.waitForTimeout(200);
    };
    try {
      await p.goto(server.resolvedUrls.local[0]);
      await tap(".guest");
      if (mobile) await tap('[data-panel="sources"]');
      await tap('[data-sample="0"]');
      await p.waitForSelector("#stack");
      assert.ok(
        await p.locator(".audioLane canvas").evaluate((c) =>
          c
            .getContext("2d")
            .getImageData(0, 0, c.width, 5)
            .data.some((v) => v > 0),
        ),
      );
      await drag(".active .start", 55);
      assert.ok(+(await p.inputValue("#start")) > 0.12);
      await drag(".active .end", -55);
      assert.ok(+(await p.inputValue("#end")) < 6.6);
      await tap("#undo");
      assert.ok(+(await p.inputValue("#end")) > 6.6);
      await tap("#redo");

      await p.locator("#scrub").press("Home");
      await tap("#addTitleLayer");
      await p.fill("#layerText", "ULTRON");
      await p.locator("#layerColor").evaluate((input) => {
        input.value = "#ff00ff";
        input.dispatchEvent(new Event("input"));
      });
      await p.locator("#layerText").blur();
      await drag(".layerBlock .end", -42);
      await drag(".layerBlock", 43);
      assert.ok(
        await p
          .locator(".layerBlock")
          .evaluate((e) => parseFloat(e.style.left) > 0),
      );
      await p.setInputFiles("#visualFile", "public/reframe.mp4");
      await p.waitForSelector(".layerBlock.video");
      await p.setInputFiles("#visualFile", "public/director.jpg");
      await p.waitForSelector(".layerBlock.image");
      await p.locator("#layerX").evaluate((input) => {
        input.value = "26";
        input.dispatchEvent(new Event("input"));
      });
      await tap("#lowerLayer");
      assert.match(
        await p.locator(".layerBlock").first().getAttribute("class"),
        /video/,
      );
      await tap("#deleteLayer");
      assert.equal(await p.locator(".layerBlock").count(), 2);
      await tap("#undo");
      await tap("#closeLayer");
      await p.waitForTimeout(400);
      await p.screenshot({ path: "test-timeline-" + mobile + ".jpg" });
      await tap("#browse");
      await p.reload();
      await tap("#myProjects");
      await tap(".projectCard button:first-child");
      await p.waitForSelector(".layerBlock.image");
      assert.equal(await p.locator(".layerBlock").count(), 3);
      assert.match(await p.innerText(".layerBlock.text"), /ULTRON/);
      await tap("#play");
      await p.waitForTimeout(600);
      await tap("#play");
      if (mobile) {
        await tap("#export");
        await tap("#startExport");
        await p.waitForSelector("#saveMovie", { timeout: 25000 });
        await p.waitForFunction(
          () => document.querySelector("#proofMovie").readyState >= 2,
        );
        const result = await p
          .locator("#proofMovie")
          .evaluate(async (video) => {
            const c = document.createElement("canvas");
            c.width = 640;
            c.height = 360;
            const ctx = c.getContext("2d", { willReadFrequently: true });
            async function read(t) {
              await new Promise((resolve) => {
                video.onseeked = resolve;
                video.currentTime = t;
              });
              ctx.drawImage(video, 0, 0, c.width, c.height);
              const data = ctx.getImageData(0, 0, 640, 360).data;
              let magenta = 0;
              for (let i = 0; i < data.length; i += 4)
                if (data[i] > 160 && data[i + 1] < 90 && data[i + 2] > 150)
                  magenta++;
              return {
                magenta,
                video: ctx.getImageData(350, 40, 215, 120).data,
                image: ctx.getImageData(60, 40, 215, 120).data,
              };
            }
            const before = await read(0.13),
              a = await read(1),
              b = await read(1.7);
            const difference = (x, y) =>
              x.reduce((sum, n, i) => sum + Math.abs(n - y[i]), 0) / x.length;
            return {
              before: before.magenta,
              after: a.magenta,
              videoChange: difference(a.video, b.video),
              imageChange: difference(a.image, b.image),
            };
          });
        console.log("Decoded layer output", result);
        assert.ok(result.after > result.before + 90);
        assert.ok(result.videoChange > result.imageChange + 1);
        await tap("#finishExport");
        await p.fill("#end", String(+(await p.inputValue("#start")) + 0.3));
        await p.locator("#end").press("Tab");
        await p.waitForSelector(".recoverLayer");
        await p.locator(".recoverLayer").first().tap();
        await tap("#undo");
        await tap("#undo");
        assert.equal(await p.locator(".layerBlock").count(), 3);
      }
      assert.deepEqual(errors, []);
      console.log("Timeline passed", mobile);
    } catch (e) {
      await p.screenshot({ path: "test-timeline-fail.jpg" });
      throw e;
    }
    await p.close();
  }
} finally {
  await browser.close();
  await server.close();
}
