// Attribute GPU time to framebuffer changes on the production build.
// node qa/passes.cjs [act:progress ...] prints the median of each step over several frames, in order.
const {chromium}=require("playwright-core");
(async()=>{
  const browser=await chromium.launch({channel:"chrome"});
  try {
    const page=await browser.newPage({viewport:{width:1920,height:1080}});
    await page.addInitScript(()=>{
      const proto=WebGL2RenderingContext.prototype;
      let query, items=[], enabled=false;
      (function count(){window.frame=(window.frame|0)+1;requestAnimationFrame(count)})();
      window.trace=()=>{
        const gl=document.querySelector(".host canvas").getContext("webgl2");
        const ext=gl.getExtension("EXT_disjoint_timer_query_webgl2");
        if(!ext) throw Error("GPU timer unavailable");
        gl.getParameter(ext.GPU_DISJOINT_EXT);
        enabled=true;
      };
      window.results=()=>{
        const gl=items[0][0];
        const ext=gl.getExtension("EXT_disjoint_timer_query_webgl2");
        if(enabled || gl.getParameter(ext.GPU_DISJOINT_EXT)) throw Error("Invalid timer sample");
        return items.map(([ctx,q,frame,n])=>{
          const ms=ctx.getQueryParameter(q,ctx.QUERY_RESULT_AVAILABLE)?ctx.getQueryParameter(q,ctx.QUERY_RESULT)/1e6:null;
          ctx.deleteQuery(q);
          return [n,ms,frame];
        });
      };
      for(const fn of ["bindFramebuffer","blitFramebuffer","viewport"]){
        const old=proto[fn];
        proto[fn]=function(...args){
          if(enabled){
            const gl=this,ext=gl.getExtension("EXT_disjoint_timer_query_webgl2");
            if(ext){
              if(query)gl.endQuery(ext.TIME_ELAPSED_EXT);
              query=gl.createQuery();
              gl.beginQuery(ext.TIME_ELAPSED_EXT,query);
              items.push([gl,query,window.frame|0,fn==="viewport"?args.slice(2).join("x"):fn==="blitFramebuffer"?"resolve":"bind"]);
              if(items.length>420){gl.endQuery(ext.TIME_ELAPSED_EXT);enabled=false;}
            }
          }
          return old.apply(this,args);
        };
      }
    });
    const shots=process.argv.slice(2).filter(a=>a.includes(":"));
    for(const shot of shots.length?shots:["home:.45","earth:.45","ice:.45"]){
      const [act,p]=shot.split(":");
      await page.goto((process.env.QA_URL||"http://127.0.0.1:3210/")+"?motion=1&debug=1&fixed&p="+p+"&act="+act+"&tier="+(process.env.TIER||"mid"));
      await page.waitForFunction(()=>document.querySelector("output")?.textContent.includes("1920"));
      await page.waitForTimeout(1500);
      await page.evaluate(()=>window.trace());
      await page.waitForTimeout(1800);
      const rows=await page.evaluate(()=>window.results()), frames=new Map();
      for(const [n,ms,f] of rows){ if(!frames.has(f)) frames.set(f,[]); frames.get(f).push([n,ms]); }
      const all=[...frames.values()].slice(1,-1), size=all.map(f=>f.length).sort((a,b)=>a-b)[all.length>>1], same=all.filter(f=>f.length===size);
      const mid=v=>v.sort((a,b)=>a-b)[v.length>>1];
      const steps=same[0].map(([n],i)=>[n,+mid(same.map(f=>f[i][1])).toFixed(2)]);
      console.log(shot,"total",mid(same.map(f=>f.reduce((s,a)=>s+a[1],0))).toFixed(1),"ms over",same.length,"frames |",steps.filter(s=>s[1]>.12).map(s=>s.join(" ")).join(" | "));
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
