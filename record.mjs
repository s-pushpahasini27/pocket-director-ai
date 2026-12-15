import { preview } from "vite";
import { chromium } from "playwright";
import { writeFileSync, mkdirSync } from "node:fs";
const server = await preview({ preview: { host: "127.0.0.1", port: 5474 } });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--disable-gpu"],
});
const p = await browser.newPage({ viewport: { width: 1440, height: 820 } });
p.on("pageerror", console.log);
const sleep = (n) => p.waitForTimeout(n);
async function move(sel) {
  let b = await p.locator(sel).boundingBox();
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 });
  await sleep(140);
}
async function click(sel) {
  await move(sel);
  await p.mouse.down();
  await sleep(120);
  await p.mouse.up();
  await sleep(540);
}
const chapter = [],
  frames = [];
let begin,
  skip = 0;
const now = () => Date.now() - begin - skip;
const step = (label, desc) => {
  chapter.push([now(), label, desc]);
  console.log(now(), label);
};
let frozen = false;
async function jump(wait) {
  frozen = true;
  const t = Date.now();
  await wait;
  skip += Date.now() - t;
  frozen = false;
  await sleep(360);
}
try {
  await p.goto(server.resolvedUrls.local[0]);
  await p.evaluate(() => {
    const pointer = document.createElement("div");
    pointer.style.cssText =
      "position:fixed;z-index:9999;pointer-events:none;width:29px;height:29px;border-radius:100%;border:2px solid white;background:#ffd31866;box-shadow:0 0 8px #0009;transform:translate(-50%,-50%);left:-40px;top:0";
    document.body.append(pointer);
    document.addEventListener("pointermove", (e) => {
      pointer.style.left = e.clientX + "px";
      pointer.style.top = e.clientY + "px";
    });
    document.addEventListener(
      "pointerdown",
      () => (pointer.style.background = "#ffd318f0"),
    );
    document.addEventListener(
      "pointerup",
      () => (pointer.style.background = "#ffd31866"),
    );
  });
  await sleep(1300);
  const cdp = await p.context().newCDPSession(p);
  const dir = "unused-assets/tour";
  mkdirSync(dir, { recursive: true });
  cdp.on("Page.screencastFrame", ({ data, sessionId }) => {
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    if (frozen || (frames.length && now() - frames.at(-1) < 39)) return;
    writeFileSync(
      dir + "/" + frames.length + ".jpg",
      Buffer.from(data, "base64"),
    );
    frames.push(now());
  });
  begin = Date.now();
  step(
    "POCKETDIRECTOR AI",
    "Edit video on your device. Your footage stays with you.",
  );
  await cdp.send("Page.startScreencast", {
    format: "jpeg",
    quality: 89,
    everyNthFrame: 1,
  });
  await sleep(2000);
  await click(".guest");
  step(
    "01    MEDIA",
    "Start with three clips, including a narrated surf sequence.",
  );
  await sleep(920);
  await click("#demoProject");
  await p.waitForSelector("#project:not(.blank)");
  await sleep(1700);
  step(
    "02    AUTO CUT",
    "Compare angles by sharpness, exposure and stability. Undo to return.",
  );
  await p.locator("#auto").scrollIntoViewIfNeeded();
  await click("#auto");
  await sleep(1400);
  await click("#undo");
  await sleep(420);
  const panel = (id) => click('[data-panel="' + id + '"]');
  step(
    "03    TEXT",
    "Add a title to the selected clip and check it in the preview.",
  );
  await panel("titles");
  await click("#overlay");
  await p.keyboard.type("FIRST WAVE", { delay: 130 });
  await sleep(650);
  step("04    FILTERS", "Compare looks on the same frame.");
  await panel("looks");
  await click('[data-look="Noir"]');
  await sleep(550);
  await click('[data-look="Coast"]');
  await sleep(650);
  step(
    "05    CAPTIONS",
    "Transcribe the original voice locally. Tap a line to correct it.",
  );
  await panel("captions");
  await click("#listen");
  await jump(p.waitForSelector("#transcript input", { timeout: 90000 }));
  await move("#transcript div:first-child input");
  await sleep(1450);
  step("06    MUSIC", "Layer a beat under the dialogue and control the mix.");
  await panel("music");
  await click("#coast");
  await sleep(540);
  await click("#play");
  await sleep(3000);
  await click("#play");
  step(
    "07    TIMELINE",
    "Drag a clip into a new position with a mouse or a finger.",
  );
  const selector = "#rows>div:first-child button";
  await move(selector + ":nth-child(2)");
  await p.mouse.down();
  const b = await p.locator(selector + ":nth-child(3)").boundingBox();
  await p.mouse.move(b.x + b.width * 0.55, b.y + 24, { steps: 28 });
  await sleep(420);
  await p.mouse.up();
  await sleep(840);
  step("08    SPEED", "Retime a clip. The timeline updates to match.");
  await panel("rate");
  await click('[data-rate="2"]');
  await sleep(470);
  await click("#play");
  await sleep(1650);
  await click("#play");
  step("09    REFRAME", "Switch to vertical video with smart reframing.");
  await move("#ratio");
  await p.selectOption("#ratio", "9:16");
  await sleep(1650);
  await p.selectOption("#ratio", "16:9");
  await sleep(520);
  step("10    EXPORT", "Render the edit locally and save a copy in Projects.");
  await click("#export");
  await click("#startExport");
  await sleep(1100);
  await jump(p.waitForSelector("#saveMovie", { timeout: 55000 }));
  await click("#saveMovie");
  await click("#finishExport");
  await move("#browse");
  await click("#browse");
  await sleep(750);
  const tab = await p
    .locator(".filters")
    .getByRole("button", { name: /Edited/ })
    .boundingBox();
  await p.mouse.move(tab.x + 16, tab.y + 16, { steps: 12 });
  await p.mouse.click(tab.x + 16, tab.y + 16);
  await sleep(860);
  step(
    "11    PLAYBACK",
    "Review the finished video or reopen an editable copy.",
  );
  await p.getByText("Motion study", { exact: true }).first().click();
  await sleep(650);
  await p.locator("#details video").evaluate((v) => {
    v.muted = true;
    return v.play();
  });
  await sleep(4200);
  await cdp.send("Page.stopScreencast");
  writeFileSync(
    dir + "/data.json",
    JSON.stringify({ frames, chapter, end: now() }),
  );
  console.log("Final frames", frames.length, now());
} finally {
  await browser.close();
  await server.close();
}
