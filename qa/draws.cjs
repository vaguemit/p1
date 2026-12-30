// GPU time of every draw call in a frame, summed by mesh size. Attribution only: the timers themselves cost a little.
// node qa/draws.cjs act:progress ...   (QA_URL, TIER)
const {chromium}=require("playwright-core");
(async()=>{
  const browser=await chromium.launch({channel:"chrome"});
  try{
    const page=await browser.newPage({viewport:{width:1920,height:1080}});
    await page.addInitScript(()=>{
      const P=WebGL2RenderingContext.prototype;let on=false,items=[];window.frame=0;
      (function tick(){window.frame++;requestAnimationFrame(tick)})();
      const names=new WeakMap(),source=P.shaderSource,attach=P.attachShader,use=P.useProgram;let shader=new WeakMap(),now="";
      P.shaderSource=function(s,t){shader.set(s,t);return source.call(this,s,t)};
      P.attachShader=function(p,s){const n=/#define SHADER_NAME (\S+)/.exec(shader.get(s)||"");const old=names.get(p);names.set(p,(n?n[1]:"")||old||"");return attach.call(this,p,s)};
      P.useProgram=function(p){now=p&&names.get(p)||"";return use.call(this,p)};
      window.trace=()=>{items=[];on=true};
      window.stop=()=>{on=false;return items.map(([gl,q,l,f])=>[l,gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6,f])};
      for(const fn of ["drawElements","drawArrays","drawElementsInstanced","drawArraysInstanced"]){
        const old=P[fn];
        P[fn]=function(...a){
          const ext=on&&items.length<1500&&this.getExtension("EXT_disjoint_timer_query_webgl2");
          if(!ext)return old.apply(this,a);
          const q=this.createQuery(),n=fn.includes("Arrays")?a[2]:a[1],many=fn.includes("Instanced")?a[a.length-1]:0;
          this.beginQuery(ext.TIME_ELAPSED_EXT,q);const r=old.apply(this,a);this.endQuery(ext.TIME_ELAPSED_EXT);
          items.push([this,q,now+" "+n+(many?"x"+many:""),window.frame]);return r;
        };
      }
    });
    for(const shot of process.argv.slice(2)){
      const [act,p]=shot.split(":");
      await page.goto((process.env.QA_URL||"http://127.0.0.1:3210/")+`?motion=1&debug=1&fixed&act=${act}&p=${p}&tier=${process.env.TIER||"mid"}`);
      await page.waitForFunction(()=>document.querySelector("output")?.textContent.includes("1920"),null,{timeout:60000});
      await page.waitForTimeout(2200);
      await page.evaluate(()=>window.trace());await page.waitForTimeout(1200);
      const rows=await page.evaluate(()=>window.stop()),frames=new Map();
      for(const [l,ms,f] of rows){if(!frames.has(f))frames.set(f,new Map());const m=frames.get(f),k=l.replace(/x\d+$/,"x");const o=m.get(k)||[0,0,l];o[0]+=ms;o[1]++;m.set(k,o)}
      const all=[...frames.values()].slice(1,-1),keys=new Map();
      for(const m of all)for(const [k,[ms,n,l]] of m){if(!keys.has(k))keys.set(k,{ms:[],n,l});keys.get(k).ms.push(ms)}
      const out=[...keys].map(([k,v])=>[v.l,v.ms.sort((a,b)=>a-b)[v.ms.length>>1],v.n]).sort((a,b)=>b[1]-a[1]);
      console.log("\n"+shot,out.reduce((s,a)=>s+a[1],0).toFixed(1)+" ms,",out.reduce((s,a)=>s+a[2],0),"draws");
      for(const [l,ms,n] of out.slice(0,14))console.log("  "+ms.toFixed(2),n>1?l+" ("+n+" draws)":l);
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
