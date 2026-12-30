// Optional QA dependencies only. See JOURNEY.md.
const { chromium } = require("playwright-core");
const validator = require("gltf-validator");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const url = process.argv.find(arg => arg.startsWith("http")) || "http://127.0.0.1:3210/";
const native = process.argv.includes("--native");
const tier = process.argv.includes("--high") ? "high" : "mid";
const discrete = process.argv.includes("--discrete");
const chapters = [
  ["home", "house", "truck", "corn", "combine"], ["earth", "truck", "corn"],
  ["launch", "ranger"], ["orbit", "ranger", "ring", "idss"], ["saturn", "saturn", "ring", "ranger"], ["wormhole", "ring", "ranger"], ["water", "tars", "ranger"],
  ["ice", "ice", "ranger"], ["blackhole"], ["tesseract"], ["tesseract"],
];

async function run() {
  for (const id of ["house", "truck", "corn", "ring", "ice", "tars", "ranger", "combine", "idss", "saturn"]) {
    const bytes = fs.readFileSync("public/models/local/" + id + ".glb");
    const { issues } = await validator.validateBytes(new Uint8Array(bytes));
    console.log(id, bytes.length, "bytes", issues.numErrors, "errors", issues.numWarnings, "warnings");
    assert.equal(issues.numErrors, 0, id);
    assert.equal(issues.numWarnings, 0, id);
  }
  const browser = await chromium.launch({ channel: "chrome", args: discrete ? ["--force-high-performance-gpu"] : [] });
  try {
    const page = await browser.newPage({ viewport: native ? {width:1920,height:1080} : { width: 960, height: 540 } });
    const errors = [];
    page.on("request", r => {
      if (r.url().includes("/img/cornfield.webp")) errors.push("Unexpected photo in live chase");
    });
    page.on("pageerror", e => errors.push(e.message));
    page.on("response", r => { if (r.status() >= 400) errors.push(r.url()); });
    page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
    await page.goto(url + (native ? "?motion=1&debug=shaders&fixed&tier=" + tier : "?motion=1&debug=1&tier=low"));
    page.setDefaultTimeout(90000);
    const buttons = page.locator(".rail button");
    await buttons.first().waitFor();
    assert.equal(await buttons.count(), chapters.length);
    const focus = process.argv.slice(2).find(arg => !arg.startsWith("--") && !arg.startsWith("http"));
    if (focus) assert.ok(chapters.some(([id]) => id === focus));
    for (const [index, [act, ...assets]] of chapters.entries()) {
      if (focus && focus !== act) continue;
      const start = index === 0 ? 0 : await page.evaluate(()=>performance.now());
      await buttons.nth(index).click();
      await page.waitForFunction(([act, index]) => {
        const text = document.querySelector(".debug-panel output")?.textContent || "";
        return document.querySelectorAll(".rail button")[index]?.getAttribute("aria-current") === "step"
          && text.startsWith(act + " ·") && (index !== 10 || /p 0\.4/.test(text));
      }, [act, index], { timeout: 60000 });
      if (index === 0) console.log(await page.evaluate(() => {
        const gl = document.querySelector(".host canvas").getContext("webgl2");
        return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
      }));
      const readyMs = Math.round(await page.evaluate(()=>performance.now())-start);
      const timing = await page.evaluate(async () => {
        const next = () => new Promise(resolve => requestAnimationFrame(resolve));
        for (let i = 0; i < 90; i++) await next();
        const frames = [];
        let last = await next();
        const hole = document.querySelector(".bh canvas[data-render-count]");
        const initial = Number(hole?.dataset.renderCount);
        for (let i = 0; i < 120; i++) {
          const now = await next();
          frames.push(now-last);
          last = now;
        }
        const mean = frames.reduce((sum, ms) => sum+ms,0) / frames.length;
        return { ...(hole ? { submissions: Number(hole.dataset.renderCount)-initial } : {}), fps: +(1000 / mean).toFixed(1), p95ms: +frames.sort((a,b) => a-b)[113].toFixed(1) };
      });
      if (act === "blackhole") assert.ok(timing.submissions >= 118, "Black hole missed refresh callbacks");
      const stats = await page.locator(".debug-panel output").innerText();
      console.log(index + 1, stats.split(" · ").slice(0,3).join(" "), {readyMs,...timing}, stats.split(" · ").slice(7).join(", "));
      if (native && act !== "blackhole") assert(stats.includes("1920×1080") && stats.includes("full · scale 1.00"),stats);
      for (const id of assets) assert.ok(stats.includes("local/" + id), id);
      assert.ok(!stats.includes("probe"), "The old lander is back");
      assert.ok(!/ghost\s*desk/i.test(await page.content()), "GhostDesk is back");
      if (act !== "blackhole") assert.equal(await page.locator(".host canvas").count(), 1);
    }
    await page.getByRole("button", { name: "Contact", exact: true }).click();
    await page.locator("dialog[open]").getByRole("heading", { name: "Skills and contact" }).waitFor();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(url);
    await page.getByRole("button", { name: "Start the journey" }).waitFor();
    assert.deepEqual(errors, []);
    console.log("Passed", focus || "chapters", "contact and reduced motion");
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
