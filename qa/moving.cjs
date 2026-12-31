// Frame pacing while scrolling through each whole chapter, at 1920 x 1080.
// QA_URL=... node qa/moving.cjs [mid|high] [native|adaptive] [seconds]      GPU=rtx for the separate card
const { chromium } = require("playwright-core");
const [tier = "mid", mode = "native", seconds = "12"] = process.argv.slice(2);
const base = process.env.QA_URL || "http://127.0.0.1:3210/";
(async () => {
  const browser = await chromium.launch({ channel: "chrome", args: process.env.GPU === "rtx" ? ["--force-high-performance-gpu"] : [] });
  try {
    for (const act of ["home", "earth", "launch", "orbit", "saturn", "wormhole", "water", "ice", "blackhole", "tesseract"]) {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      await page.goto(`${base}?motion=1&debug=1&tier=${tier}${mode === "native" ? "&fixed" : ""}&act=${act}&p=.05`);
      await page.waitForFunction((a) => document.querySelector("output")?.textContent.startsWith(a + " ·") && document.querySelector(".curtain")?.style.opacity === "0", act, { timeout: 90000 });
      await page.waitForTimeout(5000);
      const seek = (p) => page.evaluate((v) => { const el = document.querySelector(".debug-panel input"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); return scrollY; }, String(p));
      const to = await seek(.95); await page.waitForTimeout(600);
      const from = await seek(.05); await page.waitForTimeout(3000);
      const r = await page.evaluate(([a, b, ms]) => new Promise((done) => {
        const d = []; let start, last;
        const step = (t) => { start ??= t; if (last) d.push(t - last); last = t; const k = Math.min(1, (t - start) / ms); scrollTo({ top: a + (b - a) * k, behavior: "instant" }); k < 1 ? requestAnimationFrame(step) : done(d); };
        requestAnimationFrame(step);
      }), [from, to, seconds * 1000]);
      const o = r.slice().sort((x, y) => x - y), at = (q) => o[Math.floor(q * o.length)].toFixed(1);
      console.log(act.padEnd(10), (1000 * r.length / r.reduce((x, y) => x + y, 0)).toFixed(1), "fps p95", at(.95), "p99", at(.99), "worst", o.at(-1).toFixed(0), "|", Math.round(to - from), "px |", (await page.evaluate(() => document.querySelector("output").textContent)).replace(/· local.*?(?=· (full|lean))/, ""));
      await page.close();
    }
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
