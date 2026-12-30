// Use a fresh Chrome process per direct entry. Include full startup and
// curtain fade, and compare frames only after measuring live readiness.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const sharp = require("sharp");
const frames = new Map();
const urls = process.argv.slice(2).filter(x=>x.startsWith("http"));
if (!urls.length) urls.push("http://127.0.0.1:3210/");

async function visit(url,act,positions){
  const browser = await chromium.launch({channel:"chrome"});
  try {
    const page = await browser.newPage({viewport:{width:1920,height:1080}});
    const errors = [], maps = [];
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{if(m.type()==="error") errors.push(m.text())});
    page.on("response",r=>{if(r.url().endsWith(".hdrz")) maps.push(r.status())});
    await page.addInitScript(()=>{
      function tick(){
        if(document.querySelector(".curtain")?.style.opacity==="0") window.revealed=performance.now();
        else requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
    await page.goto(url+"?motion=1&fixed&freeze&debug=shaders&tier=mid&act="+act+"&p="+positions[0]);
    await page.waitForFunction(()=>window.revealed,null,{timeout:60000});
    console.log(url,act,Math.round(await page.evaluate(()=>window.revealed)),maps);
    if(process.argv.includes("--cold")){
      assert.deepEqual(errors,[]);
      return;
    }
    await page.addStyleTag({content:".debug-panel{opacity:0}"});
    for(const position of positions){
      const id=act+position;
      await page.locator(".debug-panel input").fill(String(position));
      await page.waitForFunction(x=>Math.abs(Number(document.querySelector("output").textContent.match(/ · p ([0-9.]+)/)?.[1])-x)<.002,position);
      const stats=await page.locator("output").innerText();
      assert(stats.includes("1920×1080") && stats.includes("full · scale 1.00"),stats);
      await page.waitForTimeout(450);
      const pixels=await sharp(await page.screenshot()).removeAlpha().raw().toBuffer();
      const old=frames.get(id);
      if(old){
        let sum=0,large=0,max=0;
        for(let j=0;j<pixels.length;j++){
          const d=Math.abs(old[j]-pixels[j]);
          sum+=d;
          if(d>8) large++;
          max=Math.max(max,d);
        }
        console.log(id,{mean:sum/pixels.length,large,max});
        assert(sum/pixels.length<1 && large/pixels.length<.01);
      }else frames.set(id,pixels);
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
}

(async()=>{
  for(const url of urls) {
    await visit(url,"home",[0,.48,.82]);
    await visit(url,"earth",[.45,.615,.68,.76,.84]);
  }
})().catch(e=>{console.error(e);process.exitCode=1});
