// Scrolls the whole journey with the sound on and measures what reaches the speakers.
// QA_URL=http://127.0.0.1:3215/ node qa/sound.cjs
// PLACES=1 swaps the music for silence, to hear the places alone.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const url = process.env.QA_URL || "http://127.0.0.1:3210/";
const plan = { home: [0, 0.8], earth: [0.05, 0.3, 0.6, 0.76], launch: [0.04, 0.11, 0.25, 0.9], orbit: [0.1, 0.7, 0.87, 0.94], saturn: [0.1, 0.9], wormhole: [0.2, 0.72], water: [0.2, 0.3, 0.9, 0.94], ice: [0.28, 0.33, 0.6, 0.82], blackhole: [0.2, 0.8], tesseract: [0.2, 0.7] };

(async () => {
  const browser = await chromium.launch({ channel: "chrome", args: ["--autoplay-policy=no-user-gesture-required"] });
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } }), errors = [], fetched = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => /\/music\/|audio/.test(r.url()) && fetched.push(r.url()));
    await page.addInitScript(() => {
      const join = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (to, ...rest) {
        if (to === this.context.destination && !window.meter) {
          const meter = (window.meter = this.context.createAnalyser());
          meter.fftSize = 32768;
          join.call(this, meter);
        }
        return join.call(this, to, ...rest);
      };
      window.hearNow = () => {
        const d = new Float32Array(window.meter.fftSize);
        window.meter.getFloatTimeDomainData(d);
        let peak = 0, sum = 0, dc = 0, jump = 0;
        d.forEach((v, i) => { peak = Math.max(peak, Math.abs(v)); sum += v * v; dc += v; if (i) jump = Math.max(jump, Math.abs(v - d[i - 1])); });
        return { peak, rms: Math.sqrt(sum / d.length), dc: Math.abs(dc / d.length), jump };
      };
    });
    if (process.env.PLACES) {
      const wav = Buffer.alloc(44 + 88200);
      wav.write("RIFF", 0); wav.writeUInt32LE(36 + 88200, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
      wav.writeUInt32LE(44100, 24); wav.writeUInt32LE(88200, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(88200, 40);
      await page.route("**/music/*", (r) => r.fulfill({ body: wav, contentType: "audio/wav" }));
    }
    await page.goto(url + "?motion=1&debug=1&fixed&tier=low");
    await page.waitForFunction(() => document.querySelector("output")?.textContent.startsWith("home ·"));
    assert.deepEqual(fetched, [], "nothing may be fetched before the sound is switched on");
    await page.getByRole("button", { name: "Sound off", exact: true }).click();
    const rail = Object.keys(plan);
    for (const act of rail) {
      if (act !== "home") await page.locator(".rail button").nth(rail.indexOf(act)).evaluate((b) => b.click());
      await page.waitForFunction((a) => document.querySelector("output")?.textContent.startsWith(a + " ·"), act, { timeout: 60000 });
      for (const p of plan[act]) {
        await page.locator(".debug-panel input").fill(String(p));
        await page.waitForTimeout(1300);
        // then move on by hand, so that footsteps, jets and locks really happen
        let peak = 0, rms = 0, dc = 0;
        for (let i = 0; i < 4; i++) {
          await page.mouse.wheel(0, 60);
          await page.waitForTimeout(260);
          const now = await page.evaluate(() => window.hearNow());
          peak = Math.max(peak, now.peak);
          rms = Math.max(rms, now.rms);
          dc = Math.max(dc, now.dc);
        }
        console.log(`${act}:${p}`.padEnd(16), "peak", peak.toFixed(2), "level", (20 * Math.log10(rms + 1e-9)).toFixed(1), "dB");
        assert(peak < 1, "clipped at " + act + " " + p);
        assert(process.env.PLACES || rms > 0.002, "silent at " + act + " " + p);
        assert(dc < 0.06, "offset at " + act + " " + p);
      }
    }
    await page.getByRole("button", { name: "Sound on", exact: true }).click();
    await page.waitForTimeout(4000);
    const rest = await page.evaluate(() => window.hearNow());
    assert(rest.peak < 0.01, "still audible after switching off: " + rest.peak);
    assert.deepEqual(errors, []);
    console.log("Passed: opt-in, audible in every chapter, no clipping, silent after switching off");
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
