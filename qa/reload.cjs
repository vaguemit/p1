// Makes the 3D fail in each way a visitor can meet. It must come back by itself, and no static page may appear.
// QA_URL=http://127.0.0.1:3215/ node qa/reload.cjs [case]
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const url = process.env.QA_URL || "http://127.0.0.1:3210/";
const only = process.argv[2];
const live = (page, act = "home", timeout = 90000) => page.waitForFunction((a) => document.querySelector("output")?.textContent.startsWith(a + " ·") && document.querySelector(".curtain")?.style.opacity === "0", act, { timeout });
/** Refuses WebGL on the first page loads; window.name counts them, as the site's own storage must stay untouched. */
const refuse = (times) => {
  const n = Number(window.name || 0) + 1;
  window.name = String(n);
  window.refusing = n <= times;
  const real = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return window.refusing && /webgl/.test(kind) ? null : real.call(this, kind, ...rest); };
};
const cases = {
  async "refused twice, then allowed"(page) {
    await page.addInitScript(refuse, 2);
    await page.goto(url + "?motion=1&debug=1&fixed&act=water&p=0.4");
    await live(page, "water");
    assert.equal(await page.evaluate(() => window.name), "3");
    assert(Math.abs(await page.evaluate(() => Number(document.querySelector(".debug-panel input").value)) - .4) < .02, "came back at another place");
  },
  async "refused for long"(page) {
    await page.addInitScript(refuse, 99);
    await page.goto(url + "?motion=1&debug=1&fixed");
    await page.getByRole("button", { name: "Try now" }).waitFor({ timeout: 30000 });
    assert.equal(await page.evaluate(() => window.name), "4", "three reloads, then it waits");
    assert(await page.locator("main h1").isVisible());
    assert(await page.locator(".opening img").evaluate((i) => i.complete && i.naturalWidth > 0));
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await page.locator("dialog[open] h3 a").first().waitFor();
    await page.locator("dialog[open]").getByRole("button", { name: "Close" }).click();
    if (process.env.SHOTS) for (const [w, h] of [[1280, 720], [390, 844], [844, 390]]) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.SHOTS}/wait-${w}.jpg`, type: "jpeg", quality: 90 }); }
    // the graphics come back without anyone touching the page
    await page.setViewportSize({ width: 960, height: 540 });
    await page.addInitScript(() => { window.refusing = false; });
    await page.evaluate(() => { window.refusing = false; });
    await live(page);
  },
  async "a model file fails once"(page) {
    let failed = 0;
    await page.route("**/models/local/truck.glb*", (r) => failed++ < 1 ? r.abort() : r.continue());
    await page.goto(url + "?motion=1&debug=1&fixed");
    await live(page);
    assert(failed >= 1, "the file was never asked for");
  },
  async "the scene code fails until the page reloads"(page) {
    let loads = 0;
    page.on("load", () => loads++);
    await page.addInitScript(() => {
      const n = Number(window.name || 0) + 1;
      window.name = String(n);
      if (n > 1) return;
      const real = WebGL2RenderingContext.prototype.linkProgram;
      WebGL2RenderingContext.prototype.linkProgram = function (...a) { if (document.querySelector(".host canvas") === this.canvas) throw new Error("out of memory (test)"); return real.apply(this, a); };
    });
    await page.goto(url + "?motion=1&debug=1&fixed");
    await live(page);
    assert(loads >= 2, "it did not reload");
  },
  async "a file never arrives"(page) {
    let asked = 0;
    await page.route("**/models/local/house.glb*", (r) => { if (asked++ > 0 && page.reloaded) return r.continue(); });
    page.on("framenavigated", () => { if (asked) page.reloaded = true; });
    await page.goto(url + "?motion=1&debug=1&fixed");
    await live(page, "home", 150000);
    assert(page.reloaded, "it did not reload");
  },
  async "less motion"(page) {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(url + "?debug=1&fixed");
    const go = page.getByRole("button", { name: "Start the journey" });
    await go.waitFor();
    assert.equal(await page.locator("canvas").count(), 0);
    await go.click();
    await live(page);
  },
};
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    for (const [name, run] of Object.entries(cases)) {
      if (only && !name.includes(only)) continue;
      const context = await browser.newContext({ viewport: { width: 960, height: 540 } }), page = await context.newPage(), t0 = Date.now();
      await run(page);
      assert.equal(await page.locator(".still").count(), 0);
      console.log("passed:", name, ((Date.now() - t0) / 1000).toFixed(1) + " s");
      await context.close();
    }
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
