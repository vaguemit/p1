const {chromium} = require("playwright-core");
const assert = require("node:assert/strict");
const url = process.env.QA_URL || "http://127.0.0.1:3210/";
(async()=>{
  const browser = await chromium.launch({channel:"chrome"});
  try {
    for (const [width,height] of [[1920,1080],[390,844]]) {
      const page = await browser.newPage({viewport:{width,height},isMobile:width<500,hasTouch:width<500,deviceScaleFactor:width<500?2:1});
      const errors = [];
      page.on("pageerror",e=>errors.push(e.message));
      await page.addInitScript(()=>{
        const timing = window.timing = {};
        const watch = ()=>{
          const image = document.querySelector(".opening img");
          if (image?.naturalWidth && image.getBoundingClientRect().width) timing.image ??= performance.now();
          if (document.querySelector(".curtain")?.style.opacity==="0") timing.live ??= performance.now();
          if (!timing.live) requestAnimationFrame(watch);
        };
        requestAnimationFrame(watch);
      });
      await page.goto(url+"?motion=1",{waitUntil:"commit"});
      await page.waitForFunction(()=>window.timing.image);
      const img = page.locator(".opening img");
      assert((await img.evaluate(el=>el.currentSrc)).endsWith(width<500?"opening-portrait.jpg":"opening.jpg"));
      if(process.env.CAPTURES) await page.screenshot({path:process.env.CAPTURES+"/entry-"+width+".jpg"});
      await page.waitForFunction(()=>window.timing.live,null,{timeout:60000});
      const timing = await page.evaluate(()=>window.timing);
      assert(timing.image<timing.live);
      assert(await img.isHidden());
      assert(await page.locator(".on-home h1").isVisible());
      console.log(width,timing);
      await page.locator(".rail button").nth(1).evaluate(el=>el.click());
      await page.waitForFunction(()=>document.querySelector(".curtain").style.opacity==="1");
      assert(await img.isHidden(),"Opening image returned during transition");
      assert.deepEqual(errors,[]);
      await page.close();
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
