// Verify the uniforms sent to the live field, including the return trip. No freeze flag.
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch({channel:"chrome"});
  try {
    const page=await browser.newPage({viewport:{width:960,height:540}});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
    await page.addInitScript(()=>{
      const gl=WebGL2RenderingContext.prototype, get=gl.getUniformLocation, set=gl.uniform1f;
      const locations=new WeakMap(), state=window.track={};
      gl.getUniformLocation=function(program,name){
        const location=get.call(this,program,name);
        if(location && ["uS","uCross","uWake","uSpray"].includes(name))locations.set(location,name);
        return location;
      };
      gl.uniform1f=function(location,value){
        const name=locations.get(location);
        if(name)state[name]=value;
        return set.call(this,location,value);
      };
    });
    await page.goto((process.env.QA_URL||"http://127.0.0.1:3210/")+"?motion=1&debug=shaders&fixed&tier=mid&act=earth&p=.02");
    await page.waitForFunction(()=>document.querySelector("output")?.textContent.startsWith("earth ·"));
    const history=new Map();
    for(const p of [.02,.805,.99,.805,.02]){
      await page.locator(".debug-panel input").fill(String(p));
      await page.waitForFunction(target=>{
        const current=Number(document.querySelector("output").textContent.match(/ · p ([0-9.]+)/)?.[1]);
        return Math.abs(target-current)<.001 && window.track.uWake<.0001;
      },p);
      const a=await page.evaluate(()=>window.track);
      await page.waitForTimeout(1000);
      const b=await page.evaluate(()=>window.track);
      console.log(p,b);
      assert(b.uWake<.0001);
      for(const key of ["uS","uCross"]){
        assert(Math.abs(a[key]-b[key])<.001,key+" drifted");
        if(history.has(p))assert(Math.abs(history.get(p)[key]-b[key])<.001,key+" shifted on return");
      }
      history.set(p,b);
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
