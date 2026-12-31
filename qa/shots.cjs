const { chromium } = require("playwright-core");
const fs = require("node:fs");
const [dir, width="1280", height="720", tier="mid"] = process.argv.slice(2);
fs.mkdirSync(dir, {recursive:true});
(async()=>{
 const browser=await chromium.launch({channel:"chrome",args:process.argv.includes("--discrete") ? ["--force-high-performance-gpu"] : []});
 try {
 const page=await browser.newPage({viewport:{width:+width,height:+height},deviceScaleFactor:+width<500?2:1,isMobile:+width<500,hasTouch:+width<500});
 const errors=[];
 page.on("pageerror",e=>errors.push(e.message));
 page.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
 await page.addInitScript(()=>{
  let s=window.test={lost:0};
  addEventListener("webglcontextlost",e=>{if(e.target.isConnected)s.lost++},true);
  let f=WebGL2RenderingContext.prototype.renderbufferStorageMultisample;
  WebGL2RenderingContext.prototype.renderbufferStorageMultisample=function(...a){
   f.apply(this,a);
   if(a[1] && !s.samples)s.samples=[a[1],this.getRenderbufferParameter(this.RENDERBUFFER,this.RENDERBUFFER_SAMPLES)];
  };
  function tick(){
   const c=document.querySelector(".curtain")?.style.opacity;
   if(c==="1")s.closed=true;
   if(s.closed&&c&&+c<.9)s.first??=performance.now();
   if(s.closed&&c==="0")s.full??=performance.now();
   requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
 });
 const url = process.env.QA_URL || "http://127.0.0.1:3210/";
 await page.goto(url+"?motion=1&fixed&debug=shaders&freeze&tier="+tier);
 for(const [i,act,p] of [[0,"home",0],[0,"home",.82],[1,"earth",.1],[1,"earth",.45],[1,"earth",.615],[1,"earth",.68],[1,"earth",.76],[1,"earth",.84],[2,"launch",.36],[3,"orbit",.06],[3,"orbit",.25],[3,"orbit",.5],[3,"orbit",.64],[3,"orbit",.78],[3,"orbit",.91],[3,"orbit",.99],[4,"saturn",.2],[4,"saturn",.55],[4,"saturn",.9],[5,"wormhole",.12],[5,"wormhole",.54],[6,"water",.39],[7,"ice",.365],[9,"tesseract",.1],[0,"home",.01]]){
  if(p!==0)await page.evaluate(([i,p])=>{
    const btn=document.querySelectorAll(".rail button")[i];
    Object.assign(window.test,{start:performance.now(),first:null,full:null,closed:false});
    btn.click();
  },[i,p]);
  await page.waitForFunction(a=>document.querySelector(".debug-panel output")?.textContent.startsWith(a+" ·"),act,{timeout:60000});
  await page.locator(".debug-panel input").fill(String(p));
  await page.waitForFunction(x=>Math.abs(Number(document.querySelector("output").textContent.match(/ · p ([0-9.]+)/)?.[1])-x)<.002,p);
  await page.addStyleTag({content:".debug-panel{opacity:0}"});
  await page.waitForTimeout(250);
  await page.screenshot({path:dir+"/"+act+p+".jpg",quality:92});
  console.log(act,p,await page.evaluate(()=>{const s=test;return [s.first && Math.round(s.first-(s.start||0)),s.full && Math.round(s.full-(s.start||0)),s.samples,s.lost,document.querySelector("output").textContent]}));
 }
 if(errors.length)throw new Error(errors.join("\n"));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
