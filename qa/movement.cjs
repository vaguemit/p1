/** Exercise the actual scroll smoothing, including the turn back out of the crop. */
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const discrete = process.argv.includes("--discrete");
  const tier = process.argv.includes("--mid") ? "mid" : "high";
  const phone = process.argv.includes("--phone");
  const browser = await chromium.launch({channel:"chrome",args:discrete ? ["--force-high-performance-gpu"] : []});
  try {
    const page = await browser.newPage({
      viewport:phone ? {width:390,height:844} : {width:1920,height:1080},
      deviceScaleFactor:phone ? 2 : 1, isMobile:phone, hasTouch:phone
    });
    const errors = [];
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
    const base = process.env.QA_URL || "http://127.0.0.1:3210/";
    await page.goto(base+"?motion=1&debug=shaders&act=earth&p=.45"+(phone ? "" : "&fixed&tier="+tier));
    for (const [act,from,to] of [["earth",.45,.845],["orbit",.02,.56],["orbit",.61,.98],["saturn",.42,.72]]) {
      if (act!=="earth") await page.locator(".rail button").nth(act==="orbit" ? 3 : 4).evaluate(el=>el.click());
      await page.waitForFunction(a=>document.querySelector("output")?.textContent.startsWith(a+" ·"),act);
      if(act==="earth") console.log(await page.evaluate(()=>{
        const gl=document.querySelector(".host canvas").getContext("webgl2");
        return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
      }));
      const slider = page.locator(".debug-panel input");
      await slider.fill(String(from));
      await page.waitForTimeout(1800);
      const sample = await page.evaluate(async ([from,to])=>{
        const slider = document.querySelector(".debug-panel input");
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set;
        const next = () => new Promise(requestAnimationFrame);
        const frames = [];
        let previous = await next();
        const start = previous;
        let reached = false;
        for (let i=0;i<360;i++) {
          const mix = (1-Math.cos(2*Math.PI*i/360))/2;
          set.call(slider,String(from+(to-from)*mix));
          slider.dispatchEvent(new Event("input",{bubbles:true}));
          const now = await next();
          frames.push(now-previous);
          previous=now;
          const progress = Number(document.querySelector("output").textContent.match(/ · p ([0-9.]+)/)?.[1]);
          if (progress>to-.045) reached=true;
        }
        return {reached, fps:360000/(previous-start), p95:frames.sort((a,b)=>a-b)[341],
          worst:frames[359],stats:document.querySelector("output").textContent};
      },[from,to]);
      console.log(act,sample);
      assert(sample.reached);
      if (!phone) assert(sample.stats.includes("1920×1080") && sample.stats.includes("full · scale 1.00"));
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
