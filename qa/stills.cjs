// Pictures for the still page (reduced motion, no WebGL), taken from the live scenes without the text.
// QA_URL=http://127.0.0.1:3215/ node qa/stills.cjs
const { chromium } = require("playwright-core");
const shots = { earth: 0.33, water: 0.44, ice: 0.56 };
(async () => {
  const browser = await chromium.launch({ channel: "chrome", args: ["--force_high_performance_gpu"] });
  try {
    for (const [act, p] of Object.entries(shots)) {
      const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
      await page.goto((process.env.QA_URL || "http://127.0.0.1:3210/") + `?motion=1&fixed&freeze&debug=shaders&tier=high&act=${act}&p=${p}`);
      await page.waitForFunction((a) => document.querySelector("output")?.textContent.startsWith(a + " ·"), act, { timeout: 60000 });
      await page.addStyleTag({ content: ".top,.debug-panel,.beats,.pins,.rail,.chapter-menu{display:none!important}" });
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `public/img/still-${act}.jpg`, quality: 80 });
      await page.close();
    }
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
