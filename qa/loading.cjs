// Loading milestones in milliseconds, each cold start in its own browser process with an empty cache.
//   node qa/loading.cjs [runs=3]        QA_URL, TIER, GPU=rtx, SIZE=1920x1080
// Then one visit scrolls through every chapter boundary forwards and backwards at reading pace.
const { chromium } = require("playwright-core");
const url = process.env.QA_URL || "http://127.0.0.1:3215/", runs = +(process.argv[2] || 3);
const [width, height] = (process.env.SIZE || "1920x1080").split("x").map(Number);
const query = "?motion=1&debug=1" + (process.env.TIER ? "&fixed&tier=" + process.env.TIER : "");
const args = process.env.GPU === "rtx" ? ["--force_high_performance_gpu"] : [];
const median = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const hooks = () => {
  const m = (window.mile = { long: [] }), now = () => performance.now();
  new PerformanceObserver((l) => l.getEntries().forEach((e) => m.long.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: "longtask", buffered: true });
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...r) { const c = get.call(this, kind, ...r); if (c && kind === "webgl2") m.context ??= now(); return c; };
  const G = WebGL2RenderingContext.prototype, link = G.linkProgram, ask = G.getProgramParameter;
  G.linkProgram = function (p) { m.shadersAsked = now(); return link.call(this, p); };
  G.getProgramParameter = function (p, k) { const v = ask.call(this, p, k); if (k === 0x91b1 && v && !m.uncovered) m.shadersReady = now(); return v; };
  const watch = () => {
    const image = document.querySelector(".opening img"), curtain = document.querySelector(".curtain");
    if (image?.naturalWidth) m.image ??= now();
    if (curtain && curtain.style.opacity !== "" && +curtain.style.opacity < 1) m.uncovered ??= now();
    if (curtain?.style.opacity === "0") m.interactive ??= now();
    if (!m.interactive) requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);
};
(async () => {
  const all = [];
  for (let i = 0; i < runs; i++) {
    const browser = await chromium.launch({ channel: "chrome", args });
    try {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.addInitScript(hooks);
      let files = 0, script = 0, began = Date.now();
      page.on("requestfinished", (r) => { const at = Date.now() - began; if (/\.js/.test(r.url())) script = at; else if (/\/(models|light)\//.test(r.url())) files = Math.max(files, at); });
      began = Date.now();
      await page.goto(url + query, { waitUntil: "commit" });
      await page.waitForFunction(() => window.mile?.interactive, null, { timeout: 60000 });
      const r = await page.evaluate(() => ({ html: performance.getEntriesByType("navigation")[0].responseEnd, ...window.mile, gpu: (() => { const g = document.createElement("canvas").getContext("webgl"); return g.getParameter(g.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL); })() }));
      all.push({ ...r, script, files });
      if (!i) console.log(r.gpu);
      console.log("cold", i + 1, ["html", "image", "script", "context", "files", "shadersAsked", "shadersReady", "uncovered", "interactive"].map((k) => k + " " + Math.round(all.at(-1)[k])).join(" | "), "| long tasks over 50 ms:", r.long.map((l) => l.join("+")).join(" "));
      if (i === runs - 1) {
        await page.reload({ waitUntil: "commit" });
        await page.waitForFunction(() => window.mile?.interactive, null, { timeout: 60000 });
        console.log("repeat visit interactive", Math.round(await page.evaluate(() => window.mile.interactive)));
        const walk = async (dir) => page.evaluate(async (dir) => {
          const out = [], curtain = document.querySelector(".curtain"), n = document.querySelectorAll(".rail button").length;
          const acts = () => document.querySelector("output").textContent.split(" ")[0];
          let from = acts(), closed = 0, dark = 0, last = performance.now(), worst = 0;
          window.mile.long.length = 0;
          const end = document.documentElement.scrollHeight - innerHeight, start = performance.now();
          // a steady read: about one screen height every 0.45 s
          for (let y = scrollY; dir > 0 ? y < end : y > 0; ) {
            const t = await new Promise(requestAnimationFrame), dt = Math.min(100, t - last); last = t; worst = Math.max(worst, dt);
            const shut = +curtain.style.opacity;
            if (shut >= 1 && !closed) closed = t;
            if (closed && shut < 1) { dark = t - closed; out.push([from + ">" + acts(), Math.round(dark)]); closed = 0; from = acts(); }
            if (!closed) { y += dir * innerHeight * dt / 450; scrollTo(0, y); }
            if (performance.now() - start > 240000) break;
          }
          return { out, n, long: window.mile.long.map((l) => l[1]).sort((a, b) => b - a).slice(0, 8) };
        }, dir);
        for (const [name, dir] of [["forwards", 1], ["backwards", -1], ["forwards again", 1]]) {
          const w = await walk(dir);
          console.log(name + ": covered ms", w.out.map((o) => o.join(" ")).join(" | "), "| longest tasks", w.long.join(" "));
        }
      }
    } finally { await browser.close(); }
  }
  console.log("median interactive", Math.round(median(all.map((a) => a.interactive))), "| uncovered", Math.round(median(all.map((a) => a.uncovered))));
})().catch((e) => { console.error(e); process.exitCode = 1; });
