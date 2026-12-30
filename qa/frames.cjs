// NODE_PATH as for qa/journey.cjs; node qa/frames.cjs [baseURL] [low|mid|high]
// Instrumented visual sweep, not an FPS benchmark. Readbacks stall the GPU.
const { chromium } = require("playwright-core");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
const tier = process.argv[3] || process.env.TIER || "low";
assert.ok(["low", "mid", "high"].includes(tier));
const url = new URL(process.argv[2] || "http://127.0.0.1:3215/");
url.search = new URLSearchParams({ tier, motion: "1", debug: "1", freeze: "1" });
const output = fs.mkdtempSync(path.join(os.tmpdir(), "mit-frames-" + tier + "-"));
const source = fs.readFileSync(path.join(__dirname, "../src/stage/types.ts"), "utf8");
const acts = [...source.matchAll(/id:\s*"([a-z]+)",\s*label:\s*"[^"]+",\s*vh:\s*(\d+)/g)];
let top = 0;
const chapters = acts.flatMap(([, act, height], i) => {
  const start = top;
  top += Number(height);
  const length = top - start - (i === acts.length - 1 ? 100 : 0);
  const split = start + length * .42;
  return act === "tesseract"
    ? [{ act, label: act, start, end: split }, { act, label: "room", start: split, end: start + length }]
    : [{ act, label: act, start, end: start + length }];
});
assert.equal(chapters.length, 11);

async function sweep({ start, end, label, act }) {
  const tick = () => new Promise(resolve => requestAnimationFrame(resolve));
  const canvas = (w,h) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c.getContext("2d", { willReadFrequently: true });
  };
  const thumb = canvas(128,62);
  const sheet = canvas(1280,350);
  sheet.fillStyle = "#111";
  sheet.fillRect(0,0,1280,350);
  sheet.fillStyle = "#eee";
  sheet.font = "12px monospace";
  const samples = [];
  let previous;
  const offset = i => (start + (end - start) * ((i + .5) / 60)) * document.documentElement.clientHeight / 100;
  scrollTo(0,offset(0));
  await tick();
  for (let i = 0; i < 60; i++) {
    const time = await tick();
    if (Math.abs(scrollY - offset(i)) > 1) throw new Error(label + " missed scroll at " + i);
    const layers = document.querySelectorAll(act === "blackhole" ? ".bh canvas" : ".host canvas");
    if (!layers.length) throw new Error(label + " missing canvas");
    // Include the final approach and the first unobstructed frame after entry.
    const slot = (act === "blackhole" ? [1,13,24,30,33,35,39,50] : [1,9,17,25,34,42,50,58]).indexOf(i);
    const x = slot%4*320, y = Math.floor(slot/4)*175;
    thumb.fillStyle = "black";
    thumb.fillRect(0,0,128,62);
    for (const layer of layers) {
      const overlay = layer.closest(".overlay");
      const opacity = overlay ? Number(getComputedStyle(overlay).opacity) : 1;
      thumb.globalAlpha = sheet.globalAlpha = opacity;
      thumb.drawImage(layer,0,0,128,62);
      if (slot >= 0) sheet.drawImage(layer,x,y,320,155);
    }
    thumb.globalAlpha = sheet.globalAlpha = 1;
    if (slot >= 0) sheet.fillText(label + "  " + (i+1) + "/60",x+6,y+169);
    const rgba = thumb.getImageData(0,0,128,62).data;
    let brightness = 0, delta = 0, peak = 0;
    for (let j = 0; j < rgba.length; j += 4) {
      const lum = .2126*rgba[j]+.7152*rgba[j+1]+.0722*rgba[j+2];
      brightness += lum;
      peak = Math.max(peak,lum);
      if (previous) delta += (Math.abs(rgba[j]-previous[j]) + Math.abs(rgba[j+1]-previous[j+1]) + Math.abs(rgba[j+2]-previous[j+2])) / 3;
    }
    previous = rgba;
    const pixels = rgba.length/4;
    samples.push({ frame:i+1, time, mean:brightness/pixels, peak, delta:i ? delta/pixels : null });
    if (i < 59) scrollTo(0,offset(i+1));
  }
  return { samples, image:sheet.canvas.toDataURL("image/jpeg",.94).split(",")[1] };
}

async function run() {
  console.log("Contact sheets and frame metrics",output);
  const browser = await chromium.launch({ channel:"chrome", args:["--enable-unsafe-swiftshader"] });
  const errors = [], results = [];
  try {
    const page = await browser.newPage({ viewport:{ width:640, height:310 } });
    page.on("request", r => {
      if (r.url().includes("/img/cornfield.webp")) errors.push("Unexpected photo in live chase");
    });
    page.on("pageerror", e => errors.push(e.message));
    page.on("response", r => { if (r.status() >= 400) errors.push(r.status()+" "+r.url()); });
    page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
    await page.addInitScript(() => {
      // The simulation and station have independent clocks. Keep the previous
      // presentation available even if one layer skips a refresh.
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, options) {
        return get.call(this,type,type.startsWith("webgl") ? { ...options, preserveDrawingBuffer:true } : options);
      };
    });
    await page.goto(url.href);
    await page.locator(".rail button").first().waitFor();
    const selected = process.argv.slice(4);
    if (selected.length) assert.ok(selected.every(label => chapters.some(c => c.label === label)));
    for (const [index, chapter] of chapters.entries()) {
      if (selected.length && !selected.includes(chapter.label)) continue;
      await page.evaluate(({start,end}) => scrollTo(0,(start+(end-start)/120)*document.documentElement.clientHeight/100),chapter);
      await page.waitForFunction(([act,index]) =>
        document.querySelectorAll(".rail button")[index]?.getAttribute("aria-current") === "step" &&
        document.querySelector(".debug-panel output")?.textContent?.startsWith(act+" ·") &&
        document.querySelector(".curtain")?.style.opacity === "0", [chapter.act,index], { timeout:90000 });
      const { samples, image } = await page.evaluate(sweep,chapter);
      const name = String(index+1).padStart(2,"0")+"-"+chapter.label;
      fs.writeFileSync(path.join(output,name+".jpg"),Buffer.from(image,"base64"));
      const mean = samples.reduce((sum,s) => sum + s.mean,0)/samples.length;
      const maxDelta = Math.max(...samples.map(s => s.delta));
      const dark = samples.filter(s => s.peak < 3).map(s => s.frame);
      const jumps = samples.filter(s => s.delta > 45).map(s => s.frame);
      const duplicates = samples.filter(s => s.delta === 0).length;
      console.log(name,samples.length,"frames | luma",mean.toFixed(2),"max Δ",maxDelta.toFixed(2),
        "dark",dark.join(",") || "-", "jumps",jumps.join(",") || "-", "duplicates",duplicates);
      results.push({ name,mean,maxDelta,dark,jumps,duplicates,samples });
      if (mean < .1 || maxDelta < .001) errors.push(name + " blank or static");
    }
  } finally {
    fs.writeFileSync(path.join(output,"metrics.json"),JSON.stringify({ tier,results,errors },null,2));
    console.log(results.length,"chapters",results.length*60,"frames",errors.length,"errors");
    await browser.close();
  }
  assert.deepEqual(errors,[]);
}
run().catch(error => { console.error(error); process.exitCode = 1; });
