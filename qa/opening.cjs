const {chromium} = require("playwright-core");
const assert = require("node:assert/strict");

// Capture the live renderer without the HTML overlay. Keep the title and
// controls as real HTML so they work while the graphics context starts.
(async()=>{
  const browser = await chromium.launch({channel:"chrome",args:["--force-high-performance-gpu"]});
  try {
    const page = await browser.newPage({viewport:{width:1920,height:1080}});
    await page.goto((process.env.QA_URL || "http://127.0.0.1:3210/")+"?motion=1&fixed&freeze&debug=shaders&tier=high&act=home&p=0");
    await page.addStyleTag({content:".top,.debug-panel,.beats,.pins,.rail,.chapter-menu{display:none!important}"});
    for(const [suffix,width,height] of [["",1920,1080],["-portrait",900,1948]]) {
      await page.setViewportSize({width,height});
      await page.waitForFunction(size=>document.querySelector("output")?.textContent.includes(size),width+"×"+height,{timeout:60000});
      assert.equal(await page.locator(".curtain").evaluate(e=>e.style.opacity),"0");
      await page.screenshot({path:"public/img/opening"+suffix+".jpg",quality:92});
    }
  } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
