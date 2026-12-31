// Pushes the page the way people do: one hard flick, a long shove, a reversal, keys, jumps and a finger.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const URL_ = process.env.QA_URL || "http://127.0.0.1:3210/";
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const open = async (act, p, phone) => {
      const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 960, height: 540 } });
      await page.goto(`${URL_}?motion=1&debug=1&fixed&tier=low&act=${act}&p=${p}`);
      await shows(page, act);
      return page;
    };
    const shows = (page, act) => page.waitForFunction((a) => document.querySelector("output")?.textContent.startsWith(a + " ·"), act, { timeout: 60000 });
    const now = (page) => page.evaluate(() => { const s = document.querySelector("output").textContent; return { act: s.split(" ")[0], p: Number(s.match(/ · p ([0-9.]+)/)?.[1]), y: scrollY }; });
    const rail = (page) => page.evaluate(() => [...document.querySelectorAll(".rail button")].findIndex((b) => b.getAttribute("aria-current") === "step"));
    /** A flick: big steps close together that die away, as a trackpad sends them. */
    const flick = async (page, size, count) => { for (let i = 0; i < count; i++) { await page.mouse.wheel(0, size * Math.pow(.93, i)); await page.waitForTimeout(16); } };

    let page = await open("earth", .1);
    await page.mouse.move(400, 300);
    const began = Date.now();
    await flick(page, 1400, 24); // about 16,000 px: without control, enough to cross four chapters
    const lasted = (Date.now() - began) / 1000;
    await page.waitForTimeout(1800);
    let at = await now(page);
    console.log("one hard flick from the pursuit .10 ends at", at.act, at.p, "after", lasted.toFixed(1), "s of wheel");
    assert.equal(at.act, "earth", "one flick left the chapter");
    assert((at.p - .1) * 6.4 < .95 * lasted + 1.2, "one flick ran further than the film can play");

    await page.evaluate(() => { window.top_ = 0; let was, when; const read = () => { const p = Number(document.querySelector(".debug-panel input").value), t = performance.now(); const s = document.querySelector("output").textContent.match(/ · p ([0-9.]+)/); if (s) { const q = +s[1]; if (was !== undefined && q !== was) { window.top_ = Math.max(window.top_, Math.abs(q - was) * 6.4 / ((t - when) / 1000)); } if (q !== was) { was = q; when = t; } } requestAnimationFrame(read); }; read(); });
    // keep shoving for a while: the next chapter opens, and only that one
    for (let i = 0; i < 190; i++) { await page.mouse.wheel(0, 500); await page.waitForTimeout(16); if ((await rail(page)) > 1) break; }
    console.log("fastest playback seen, screens a second", (await page.evaluate(() => window.top_)).toFixed(2));
    await flick(page, 700, 40);
    await page.waitForTimeout(400);
    const after = await rail(page);
    console.log("a long shove reaches chapter", after + 1);
    assert.equal(after, 2, "the shove went through more than one boundary");
    await shows(page, "launch");
    await page.waitForTimeout(1500);
    await page.mouse.wheel(0, -400); await page.waitForTimeout(700); await page.mouse.wheel(0, -900);
    await page.waitForTimeout(900);
    for (let i = 0; i < 12 && (await rail(page)) !== 1; i++) { await page.mouse.wheel(0, -300); await page.waitForTimeout(350); }
    assert.equal(await rail(page), 1, "reversing did not return to the pursuit");
    await shows(page, "earth");
    console.log("reversing returns to the pursuit at", (await now(page)).p);
    await page.close();

    page = await open("saturn", .4);
    await page.keyboard.press("PageDown"); await page.waitForTimeout(1600);
    at = await now(page);
    assert(at.p > .5 && at.act === "saturn", "Page Down did not move the scene");
    await page.keyboard.press("End"); await page.waitForTimeout(400);
    assert.equal(await rail(page), 10, "End did not jump");
    await page.keyboard.press("Home"); await page.waitForTimeout(400);
    assert.equal(await rail(page), 0, "Home did not jump");
    for (const n of [6, 2, 9, 4]) { await page.locator(".rail button").nth(n).click(); await page.waitForTimeout(350); assert.equal(await rail(page), n, "chapter list did not jump"); }
    await shows(page, "saturn");
    console.log("keys and chapter list jump straight there");
    await page.close();

    page = await open("orbit", .3, true);
    const cdp = await page.context().newCDPSession(page);
    const finger = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: y === undefined ? [] : [{ x: 195, y }] });
    for (let n = 0; n < 3; n++) {
      await finger("touchStart", 700);
      for (let i = 1; i <= 10; i++) { await finger("touchMove", 700 - 55 * i); await page.waitForTimeout(10); }
      await finger("touchEnd");
      await page.waitForTimeout(120);
    }
    await page.waitForTimeout(2500);
    at = await now(page);
    console.log("three hard swipes on an emulated phone end at", at.act, at.p);
    assert.equal(at.act, "orbit");
    assert(at.p > .32, "the swipe did nothing");
    await page.close();
    console.log("scrolling passed");
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
