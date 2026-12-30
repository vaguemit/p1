const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const url = process.env.QA_URL || "http://127.0.0.1:3210/";
const cues = ["home","earth","launch","orbit","wormhole","water","ice","blackhole","tesseract","room"];

(async () => {
  const browser = await chromium.launch({channel:"chrome"});
  try {
    const page = await browser.newPage({viewport:{width:960,height:540}});
    const requests = [], errors = [];
    page.on("pageerror", e=>errors.push(e.message));
    page.on("request", r=>{
      if(r.url().includes("/music/")) requests.push(r.url().split("/").pop());
    });
    await page.addInitScript(()=>{
      window.plays = [];
      const proto = AudioBufferSourceNode.prototype, start = proto.start;
      proto.start = function(...args) {
        if(this.buffer?.duration>10) {
          const data = this.buffer.getChannelData(0);
          let energy=0, peak=0;
          for(let i=0;i<data.length;i+=11){
            energy+=data[i]*data[i];
            peak=Math.max(peak,Math.abs(data[i]));
          }
          const play = {loop:this.loop,seconds:this.buffer.duration,peak,
            rms:Math.sqrt(energy*11/data.length),ended:false};
          window.plays.push(play);
          this.addEventListener("ended",()=>{play.ended=true});
        }
        return start.apply(this,args);
      };
    });
    await page.goto(url+"?motion=1&debug=shaders&freeze&tier=low");
    await page.waitForFunction(()=>document.querySelector("output")?.textContent.startsWith("home ·"));
    assert.deepEqual(requests,[]);
    await page.getByRole("button",{name:"Sound off",exact:true}).click();
    const jump=i=>page.locator(".rail button").nth(i).evaluate(el=>el.click());
    for(const [n,cue] of cues.entries()){
      // Saturn, the fifth chapter, carries on with the docking music
      const i = n<4 ? n : n+1;
      if(i) await jump(i);
      await page.waitForFunction(n=>window.plays.length>=n,n+1);
      assert.equal(requests.at(-1),cue+".mp3");
      const row=await page.evaluate(()=>window.plays.at(-1));
      assert(row.loop && row.seconds>25 && row.rms>.04 && row.peak<1);
      console.log(cue,fs.statSync("public/music/"+cue+".mp3").size,row.seconds,row.rms);
    }
    await jump(3);
    await page.waitForFunction(()=>window.plays.length===11);
    const heard=requests.length;
    await jump(4);
    await page.waitForFunction(()=>document.querySelector("output")?.textContent.startsWith("saturn ·"));
    await page.waitForTimeout(800);
    assert.equal(requests.length,heard);
    assert.equal(await page.evaluate(()=>window.plays.length),11);
    await page.getByRole("button",{name:"Sound on",exact:true}).click();
    await page.waitForFunction(()=>window.plays.every(p=>p.ended));
    const count=requests.length;
    await jump(0);
    await page.waitForTimeout(800);
    assert.equal(requests.length,count);
    await page.getByRole("button",{name:"Sound off",exact:true}).click();
    for(const i of [3,2,5,1]){await jump(i); await page.waitForTimeout(100)}
    await page.waitForFunction(()=>window.plays.filter(p=>!p.ended).length===1);
    assert.equal(requests.at(-1),"earth.mp3");
    assert.deepEqual(errors,[]);
    console.log("Passed opt-in, ten decoded loops, mute, resume and interrupted playback");
  } finally { await browser.close() }
})().catch(e=>{console.error(e);process.exitCode=1});
