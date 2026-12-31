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
    // The black hole has two canvases of its own: the engine, and the ship in front of it.
    const hole = async (which, when) => {
      await page.evaluate((w) => {
        const all = [...document.querySelectorAll(".bh canvas")].filter((c) => w === "both" || (w === "ship") === !!c.closest(".overlay"));
        if (!all.length) throw new Error("no canvas for " + w);
        for (const c of all) { c.dataset.gone = "1"; c.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext(); }
      }, which);
      await page.waitForFunction(() => { const all = [...document.querySelectorAll(".bh canvas")]; return all.length === 2 && all.every((c) => !c.dataset.gone); }, null, { timeout: 60000 });
      await page.waitForTimeout(400);
      await at("blackhole");
      await page.waitForTimeout(700);
      const seen = await page.evaluate(() => [...document.querySelectorAll(".bh canvas")].map((c) => c.getContext("webgl2").isContextLost()));
      assert.deepEqual(seen, [false, false], which + " " + when);
      const shot = await page.screenshot({ path: process.env.SHOTS ? `${process.env.SHOTS}/${which}-${when}.png` : undefined });
      // White-hot to orange gas against black or a dark teal haze: never a white or an empty page.
      const tone = await page.evaluate(async (b64) => {
        const i = new Image(); i.src = "data:image/png;base64," + b64; await i.decode();
        const c = document.createElement("canvas"); c.width = 96; c.height = 54;
        const g = c.getContext("2d"); g.drawImage(i, 0, 0, 96, 54);
        const d = g.getImageData(0, 0, 96, 54).data; let r = 0, gas = 0;
        for (let n = 0; n < d.length; n += 4) { r += d[n]; if (d[n] > 90 && d[n] > d[n + 2] * 1.25) gas++; }
        return [r / (96 * 54), 100 * gas / (96 * 54)];
      }, shot.toString("base64"));
      assert(tone[0] > 15 && tone[0] < 120 && tone[1] > 4, `${which} ${when}: wrong picture ${tone}`);
      console.log("black hole back after losing", which, when, tone.map((v) => v.toFixed(0)).join("/"));
    };
    const lit = await page.screenshot();
    assert(lit.length > 20000, "the picture is empty");
    for (const [which, when] of [["engine", "playing"], ["ship", "playing"], ["both", "playing"], ["engine", "loading"], ["fourth", ""]]) {
      // A fresh visit each time: three rebuilds are allowed per visit.
      await page.goto(url + "?motion=1&debug=1&tier=mid&act=blackhole&p=0.32" );
      if (when === "loading") {
        await page.waitForFunction(() => document.querySelectorAll(".bh canvas").length === 2);
        await page.waitForTimeout(500);
      } else await at("blackhole");
      if (which !== "fourth") { await hole(which, when); continue; }
      for (let n = 0; n < 3; n++) await hole("engine", "again" + n);
      await page.evaluate(() => document.querySelector(".bh canvas").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
      await page.waitForEvent("load", { timeout: 15000 });
      await at("blackhole");
      console.log("fourth loss in a row reloads the page, back at the black hole");
    }
    // A real crash of the graphics process: afterwards the browser may refuse new contexts for a moment.
    const cdp = await browser.newBrowserCDPSession();
    for (const [act, p] of [["water", 0.42], ["blackhole", 0.32]]) {
      await page.goto(url + `?motion=1&debug=1&tier=mid&act=${act}&p=${p}`);
      await at(act);
      await page.evaluate(() => { for (const c of document.querySelectorAll(".host canvas, .bh canvas")) c.dataset.gone = "1"; });
      const t0 = Date.now();
      cdp.send("Browser.crashGpuProcess").catch(() => {});
      await page.waitForFunction(() => { const all = [...document.querySelectorAll(".host canvas, .bh canvas")]; return all.length && all.every((c) => !c.dataset.gone); }, null, { timeout: 60000 });
      await page.waitForTimeout(400);
      await at(act);
      console.log(act, "back", Date.now() - t0, "ms after a real graphics crash");
    }
    assert.deepEqual(errors, []);
    console.log("Passed: rebuilt after losing the context while playing and while loading, in the scenes and in the black hole");
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
