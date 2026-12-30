// Attribute GPU time to framebuffer changes on the production build.
const {chromium}=require("playwright-core");
(async()=>{
  const browser=await chromium.launch({channel:"chrome"});
  try {
    const page=await browser.newPage({viewport:{width:1920,height:1080}});
    await page.addInitScript(()=>{
      const proto=WebGL2RenderingContext.prototype;
      let query, items=[], enabled=false;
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
        return items.map(([ctx,q,n])=>{
          const ms=ctx.getQueryParameter(q,ctx.QUERY_RESULT_AVAILABLE)?ctx.getQueryParameter(q,ctx.QUERY_RESULT)/1e6:null;
          ctx.deleteQuery(q);
          return [n,ms];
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
              items.push([gl,query,fn==="viewport"?args.slice(2).join("x"):fn==="blitFramebuffer"?"resolve":"bind"]);
              if(items.length>220){gl.endQuery(ext.TIME_ELAPSED_EXT);enabled=false;}
            }
          }
          return old.apply(this,args);
        };
      }
    });
    for(const act of ["home","earth","ice"]){
      await page.goto((process.env.QA_URL||"http://127.0.0.1:3210/")+"?motion=1&debug=1&fixed&p=.45&act="+act+"&tier=mid");
      await page.waitForFunction(()=>document.querySelector("output")?.textContent.includes("1920"));
      await page.evaluate(()=>window.trace());
      await page.waitForTimeout(1400);
      console.log(act,await page.evaluate(()=>window.results().filter(a=>a[1]>.15).slice(0,22)));
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
