// Resize in every chapter, then go round the whole journey again and again.
// A picture must fill the window at each size, stay lit, and memory must not keep climbing.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const sharp = require("sharp");
const base = process.env.QA_URL || "http://127.0.0.1:3210/";
const names = ["home","earth","launch","orbit","saturn","wormhole","water","ice","blackhole","tesseract"];
const at = { home: .4, earth: .3, launch: .3, orbit: .5, saturn: .4, wormhole: .5, water: .2, ice: .5, blackhole: .4, tesseract: .4 };
const sizes = [[1280, 720], [820, 1180], [390, 844], [844, 390], [1600, 900], [960, 540]];
const rounds = Number(process.env.QA_ROUNDS || 3);
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } }), errors = [];
    page.setDefaultTimeout(60000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    const open = (act) => page.waitForFunction((n) => document.querySelector("output")?.textContent.startsWith(n + " ·") && document.querySelector(".curtain")?.style.opacity === "0", act);
    for (const act of names) {
      await page.setViewportSize({ width: 960, height: 540 });
      await page.goto(`${base}?motion=1&debug=1&tier=low&act=${act}&p=${at[act]}`);
      await open(act);
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(700);
        const box = await page.evaluate(() => [...document.querySelectorAll(".host canvas, .bh canvas")].filter((c) => c.checkVisibility()).map((c) => { const r = c.getBoundingClientRect(); return { w: r.width, h: r.height, bw: c.width, bh: c.height }; }).sort((a, b) => b.w * b.h - a.w * a.h)[0]);
        assert.ok(box && Math.abs(box.w - width) < 2 && Math.abs(box.h - height) < 2, `${act} ${width}x${height}: canvas ${JSON.stringify(box)}`);
        assert.ok(Math.abs(box.bw / box.bh / (width / height) - 1) < .02, `${act} ${width}x${height}: stretched ${JSON.stringify(box)}`);
        const { channels } = await sharp(await page.screenshot()).removeAlpha().stats();
        const spread = Math.max(...channels.map((c) => c.stdev));
        assert.ok(spread > 4, `${act} ${width}x${height}: empty picture (${spread.toFixed(1)})`);
      }
      const still = (await page.evaluate(() => document.querySelector("output").textContent)).split(" · ")[0];
      assert.equal(still, act, "resizing must not leave the chapter");
      console.log(act, "resized", sizes.length, "times");
    }
    await page.setViewportSize({ width: 960, height: 540 });
    const cdp = await page.context().newCDPSession(page), heap = [];
    for (let round = 0; round < rounds; round++) {
      for (const [i, act] of names.entries()) {
        await page.evaluate((n) => document.querySelectorAll(".rail button")[n].click(), i);
        await open(act);
        await page.waitForTimeout(250);
      }
      await cdp.send("HeapProfiler.collectGarbage");
      heap.push(Math.round((await cdp.send("Runtime.getHeapUsage")).usedSize / 1e6));
      console.log("round", round + 1, "heap", heap.at(-1), "MB, canvases", await page.evaluate(() => document.querySelectorAll("canvas").length));
    }
    assert.ok(heap.at(-1) < heap[0] * 1.35 + 5, `memory keeps climbing: ${heap}`);
    assert.deepEqual(errors, []);
    console.log("resizing and repeated visits passed");
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
