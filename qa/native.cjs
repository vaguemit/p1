const { chromium } = require("playwright-core");
const url = process.argv.find(arg => arg.startsWith("http")) || "http://127.0.0.1:3210/";
const tier = process.argv.includes("--high") ? "high" : "mid";
const intervals = process.argv.includes("--quick") ? 120 : 240;
const args = process.argv.includes("--discrete") ? ["--force-high-performance-gpu"] : [];
(async () => {
  const browser = await chromium.launch({channel:"chrome",args});
  try {
    const page = await browser.newPage({viewport:{width:1920,height:1080}});
    await page.addInitScript(() => {
      const state = window.bench = {waits:0};
      const gl = WebGL2RenderingContext.prototype, fence = gl.fenceSync;
      gl.fenceSync = function(...args) {
        state.waits++;
        return fence.apply(this,args);
      };
      function observe() {
        const opacity = document.querySelector(".curtain")?.style.opacity;
        if (opacity === "1") state.closed = true;
        if (state.closed && opacity && +opacity < .9) state.first ??= performance.now();
        if (state.closed && opacity === "0") state.full ??= performance.now();
        requestAnimationFrame(observe);
      }
      requestAnimationFrame(observe);
    });
    const shots = process.argv.includes("--chase")
      ? [["earth",.68],["earth",.78],["orbit",.76],["orbit",.94]]
      : [["home",0],["earth",.45],["ice",.365],["earth",.45]];
    for (const [act, progress] of shots) {
      await page.goto(url+"?motion=1&fixed&tier="+tier+"&debug=1&act="+act+"&p="+progress);
      await page.waitForFunction(()=>window.bench.full,null,{timeout:60000});
      const result = await page.evaluate(async count => {
        const canvas = document.querySelector(".host canvas");
        const gl = canvas.getContext("webgl2"), ext = gl.getExtension("WEBGL_debug_renderer_info");
        const renderer = ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
        const frames = [];
        let heap = 0;
        const start = await new Promise(requestAnimationFrame);
        let previous = start;
        for(let i=0;i<count;i++) {
          const now = await new Promise(requestAnimationFrame);
          frames.push(now-previous);
          previous = now;
          heap = Math.max(heap, performance.memory?.usedJSHeapSize || 0);
        }
        const sorted = frames.slice().sort((a,b)=>a-b);
        return {...window.bench, renderer, dpr:devicePixelRatio, maxHeapMB:heap/1e6,
          fps:count*1000/(previous-start), p95:sorted[Math.ceil(.95*count)-1], worst:sorted[count-1],
          last:document.querySelector(".debug-panel output").textContent};
      },intervals);
      console.log(JSON.stringify(result));
      if (!result.last.includes("1920×1080") || !result.last.includes("full · scale 1.00"))
        throw new Error("Native benchmark changed resolution or effects");
    }
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
