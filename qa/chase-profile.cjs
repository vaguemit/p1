// QA_URL=http://127.0.0.1:3272/ node qa/chase-profile.cjs [--discrete]
// Fresh browser for each cold load. Measure command submission separately from presentation.
const {chromium} = require("playwright-core");
const assert = require("node:assert/strict");
const url = process.env.QA_URL || "http://127.0.0.1:3210/";
function hooks() {
  const now = () => performance.now();
  const m = window.profile = {long:[], cpu:[]};
  document.addEventListener("DOMContentLoaded",()=>m.domReady=now(),{once:true});
  const send=Worker.prototype.postMessage;
  Worker.prototype.postMessage=function(...args){
    if(args[0]?.url && !this.traced) {
      this.traced=true;
      this.addEventListener("message",()=>{if(!m.live)m.lastWorkerReply=now()});
    }
    return send.apply(this,args);
  };
  new PerformanceObserver(list => {
    for (const item of list.getEntries()) m.long.push(Math.round(item.duration));
  }).observe({type:"longtask",buffered:true});
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(kind,...args) {
    const ctx = get.call(this,kind,...args);
    if (ctx && kind==="webgl2") m.context ??= now();
    return ctx;
  };
  const raf = window.requestAnimationFrame.bind(window);
  let draws=0, triangles=0;
  window.requestAnimationFrame = fn => raf(t => {
    const start=now(), before=draws, initial=triangles;
    fn(t);
    if (draws!==before && m.live) {
      m.cpu.push(now()-start);
      m.calls=draws-before;
      m.triangles=triangles-initial;
    }
  });
  const gl=WebGL2RenderingContext.prototype;
  const bound=new WeakMap(), widths=new WeakMap();
  const bind=gl.bindFramebuffer, viewport=gl.viewport;
  gl.bindFramebuffer=function(target,value) {
    if (target!==this.READ_FRAMEBUFFER) bound.set(this,value);
    return bind.call(this,target,value);
  };
  gl.viewport=function(x,y,w,h) {
    widths.set(this,w);
    return viewport.call(this,x,y,w,h);
  };
  for (const key of ["drawArrays","drawElements","drawArraysInstanced","drawElementsInstanced"]) {
    const original=gl[key];
    gl[key]=function(...a) {
      const result=original.apply(this,a);
      draws++;
      if (a[0]===4) triangles+=(key.includes("Arrays")?a[2]:a[1])*(key.endsWith("Instanced")?a.at(-1):1)/3;
      if (!m.live && !bound.get(this) && widths.get(this)===1920 && this.canvas.matches?.(".host canvas")) m.live=now();
      return result;
    };
  }
  for (const key of ["bufferData","texImage2D","texSubImage2D","linkProgram","getProgramParameter"]) {
    const original=gl[key];
    gl[key]=function(...a) {
      const result=original.apply(this,a);
      if (!m.live) {
        if (key==="getProgramParameter") { if (a[1]===0x91b1 && result) m.parallelReady=now(); }
        else m[key]=now();
      }
      return result;
    };
  }
  function watch() {
    if (document.querySelector(".opening img")?.naturalWidth) m.posterDecoded ??= now();
    if (m.live && document.querySelector(".curtain")?.style.opacity==="0") m.full=now();
    else raf(watch);
  }
  raf(watch);
}
(async()=>{
  for (const act of ["home","earth"]) {
    const browser=await chromium.launch({channel:"chrome",args:process.argv.includes("--discrete")?["--force-high-performance-gpu"]:[]});
    try {
      const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
      const errors=[];
      page.on("pageerror",e=>errors.push(e.message));
      page.on("console",m=>{if(m.type()==="error") errors.push(m.text())});
      await page.addInitScript(hooks);
      await page.goto(url+"?motion=1&debug=1&fixed&tier=mid"+(act==="earth" ? "&act=earth&p=.45" : ""));
      await page.waitForFunction(()=>window.profile?.full,null,{timeout:60000});
      const result=await page.evaluate(async()=>{
        const m=window.profile, gl=document.querySelector(".host canvas").getContext("webgl2");
        const gpu=gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
        const next=()=>new Promise(requestAnimationFrame), frames=[];
        m.cpu.length=0;
        let start=await next(), last=start;
        for(let i=0;i<180;i++){const t=await next(); frames.push(t-last); last=t;}
        const pct=(a,q)=>+a.sort((x,y)=>x-y)[Math.ceil(a.length*q)-1].toFixed(2);
        const {cpu,...milestones}=m;
        return {gpu,html:performance.getEntriesByType("navigation")[0].responseStart,...milestones,
          fps:+(180000/(last-start)).toFixed(1),p95:pct(frames,.95),p99:pct(frames,.99),
          callbackMedian:pct(cpu,.5),heapMB:performance.memory?.usedJSHeapSize/1e6,
          stats:document.querySelector("output").textContent};
      });
      console.log(act,JSON.stringify(result));
      assert.match(result.stats,/mid · 1920×1080.*full · scale 1.00/);
      if(act==="home") for(const index of [1,0,1]) {
        const start=await page.locator(".rail button").nth(index).evaluate(b=>{
          const t=performance.now();
          b.click();
          return t;
        });
        await page.waitForFunction(()=>document.querySelector(".curtain").style.opacity==="1");
        await page.waitForFunction(i=>document.querySelector(".curtain").style.opacity==="0" &&
          document.querySelectorAll(".rail button")[i]?.getAttribute("aria-current")==="step",index);
        const elapsed=Math.round(await page.evaluate(()=>performance.now())-start);
        console.log("click to fully revealed",index,elapsed);
      }
      assert.deepEqual(errors,[]);
    } finally {await browser.close()}
  }
})().catch(e=>{console.error(e);process.exitCode=1});
