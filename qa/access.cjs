const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const url = process.argv[2] || "http://127.0.0.1:3210/";
(async () => {
  const browser = await chromium.launch({channel:"chrome"});
  try {
    const errors = [];
    const page = await browser.newPage({viewport:{width:390,height:844}, deviceScaleFactor:2, isMobile:true, hasTouch:true});
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
    page.on("response",r=>{if(r.status()>=400) errors.push(r.url())});
    const shortcut = name => page.locator(".top").getByRole("button",{name,exact:true});
    const panel = page.locator("dialog[open]");
    const checkLinks = async () => {
      await shortcut("Projects").focus();
      await page.keyboard.press("Enter");
      await panel.waitFor();
      assert.equal(await panel.locator("article a").count(),4);
      assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth));
      await page.keyboard.press("Escape");
      await shortcut("Contact").click();
      await panel.locator('a[href*="linkedin"]').waitFor();
      await panel.locator("button").click();
    };
    await page.emulateMedia({reducedMotion:"reduce"});
    await page.goto(url);
    await page.getByRole("button",{name:"Start the journey"}).waitFor();
    await checkLinks();
    assert.equal(await page.locator("canvas").count(),0);
    await page.goto(url+"?motion=1&freeze&debug=shaders&tier=high");
    const menu = page.getByLabel("Chapters");
    await menu.waitFor();
    assert.equal(await menu.locator("option").count(),11);
    await checkLinks();
    await page.waitForFunction(()=>document.querySelector("output")?.textContent.startsWith("home ·"));
    for (const id of [1,7,3,6]) {
      await menu.selectOption(String(id));
      await page.waitForTimeout(260);
    }
    await page.waitForFunction(()=>document.querySelector("output")?.textContent.startsWith("water ·"));
    await page.locator(".debug-panel input").fill("0.39");
    const framed = () => page.waitForFunction(()=>document.querySelector("output")?.textContent.match(/^water .*p 0[.]390/));
    await framed();
    await page.addStyleTag({content:".debug-panel{opacity:0}"});
    assert.equal(await page.locator(".host canvas").count(),1);
    await page.screenshot({path:"qa/review/portrait-water.jpg"});
    await page.setViewportSize({width:844,height:390});
    await page.waitForTimeout(800);
    await framed();
    assert.equal(await menu.inputValue(),"6");
    await page.screenshot({path:"qa/review/landscape-water.jpg"});
    // three lost contexts are rebuilt, the fourth reloads the page at the same place
    for (let i = 0; i < 4; i++) {
      await page.evaluate(()=>{const c=document.querySelector(".host canvas");c.dataset.gone="1";c.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext()});
      if (i < 3) await page.waitForFunction(()=>{const c=document.querySelector(".host canvas");return c&&!c.dataset.gone&&c.getContext("webgl2")&&document.querySelector(".curtain").style.opacity==="0"},null,{timeout:60000});
    }
    await page.waitForFunction(()=>{const c=document.querySelector(".host canvas");return c&&!c.dataset.gone&&document.querySelector("output")?.textContent.match(/^water .*p 0[.]39/)},null,{timeout:60000});
    await checkLinks();
    await page.goto(url+"resume");
    assert.equal(await page.locator("article h3 a").count(),4);
    assert.deepEqual(errors,[]);
    console.log("Passed reduced motion, keyboard, project links, contact, chapter menu, interruptions, rotation, context loss, resume.");
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
