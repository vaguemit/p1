// Takes the graphics context away while a scene plays and while one loads: the journey must come back.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const url = process.env.QA_URL || "http://127.0.0.1:3210/";
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } }), errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(url + "?motion=1&debug=1&fixed&tier=low");
    const at = (act) => page.waitForFunction((a) => document.querySelector("output")?.textContent.startsWith(a + " ·") && document.querySelector(".curtain").style.opacity === "0", act, { timeout: 60000 });
    const lose = () => page.evaluate(() => {
      const c = document.querySelector(".stage canvas, main canvas, canvas");
      c.dataset.gone = "1";
      c.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext();
    });
    await at("home");
    await lose();
    await page.waitForFunction(() => { const c = document.querySelector("canvas"); return c && !c.dataset.gone; }, null, { timeout: 60000 });
    await at("home");
    await page.locator(".rail button").nth(6).evaluate((b) => b.click());
    await page.waitForFunction(() => document.querySelector("output")?.textContent.startsWith("water"));
    await page.waitForTimeout(250);
    await lose();
    await at("water");
    const lit = await page.screenshot();
    assert(lit.length > 20000, "the picture is empty");
    assert.deepEqual(errors, []);
    console.log("Passed: rebuilt after losing the context while playing and while loading");
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
