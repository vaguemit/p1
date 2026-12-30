// Time the actual curtain going down and back up, with a shared WebGL context.
// Provide one or more production URLs, each with a fresh page and browser cache.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const sharp = require("sharp");
const urls = process.argv.slice(2);
const compare = process.env.QA_COMPARE === "1";
const baseline = new Map();
if (!urls.length) urls.push("http://127.0.0.1:3210/");

(async () => {
  const browser = await chromium.launch({channel:"chrome"});
  try {
    for (const url of urls) {
      const page = await browser.newPage({viewport:{width:1920,height:1080}});
      const errors = [];
      page.on("pageerror", e=>errors.push(e.message));
      page.setDefaultTimeout(60000);
      await page.goto(url+"?motion=1&debug=1&fixed&tier=mid"+(compare?"&freeze":""));
      await page.waitForFunction(()=>document.querySelector(".curtain")?.style.opacity==="0");
      console.log(url,"home",Math.round(await page.evaluate(()=>performance.now())));
      if(compare) await page.addStyleTag({content:".debug-panel{opacity:0}"});
      const captured = new Set();
      for(const index of [1,2,3,4,5,6,7,6,7,1,0]){
        const timing=await page.evaluate(async i=>{
          const start=performance.now();
          const curtain=document.querySelector(".curtain");
          document.querySelectorAll(".rail button")[i].click();
          let closed;
          while(performance.now()-start<60000){
            await new Promise(requestAnimationFrame);
            if(curtain.style.opacity==="1") closed ??= performance.now();
            if(closed && curtain.style.opacity==="0"){
              const canvas=document.querySelector(".host canvas");
              return {ms:Math.round(performance.now()-start),width:canvas.width,height:canvas.height};
            }
          }
          throw Error("Chapter did not open: "+i);
        },index);
        assert.equal(timing.width,1920);
        assert.equal(timing.height,1080);
        console.log(index,timing.ms);
        await page.waitForTimeout(450);
        if(compare && !captured.has(index)){
          captured.add(index);
          const pos=[0,.45,.36,.4,.6,.54,.39,.365][index];
          await page.locator(".debug-panel input").fill(String(pos));
          await page.waitForFunction(x=>Math.abs(Number(document.querySelector("output").textContent.match(/ · p ([0-9.]+)/)?.[1])-x)<.002,pos);
          await page.waitForTimeout(350);
          const pixels=await sharp(await page.screenshot()).removeAlpha().raw().toBuffer();
          const previous=baseline.get(index);
          if(!previous) baseline.set(index,pixels);
          else {
            let total=0,large=0;
            for(let i=0;i<pixels.length;i++){
              const d=Math.abs(previous[i]-pixels[i]);
              total+=d;
              if(d>8) large++;
            }
            console.log("mean absolute channel delta", total/pixels.length,"fraction >8",large/pixels.length);
          }
        }
      }
      assert.deepEqual(errors,[]);
      await page.close();
    }
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
