// Build once with NEXT_PUBLIC_BAKE_LIGHTING=1 and serve on port 3210.
const {gzipSync}=require("node:zlib");
const {chromium}=require("playwright-core"), fs=require("fs");
(async()=>{
 const b=await chromium.launch({channel:"chrome"});
 try {
 const p=await b.newPage({viewport:{width:1920,height:1080}});
 p.on("console",x=>{if(x.type()==="error") console.error(x.text())});
 for (const act of ["home","earth"]){
 await p.goto("http://127.0.0.1:3210/?motion=1&debug=shaders&fixed&tier=mid&act="+act);
 await p.waitForFunction(()=>window.lightPixels);
 const maps=[];
 for (const id of act==="home"?["lightPixels"]:["airPixels","lightPixels"]){
 const [w,h,bytes]=await p.evaluate(id=>window[id],id);
 console.log(act,id,w,h);
 maps.unshift(Buffer.from(bytes,"base64"));
 }
 const raw=Buffer.concat(maps), n=raw.length/8, packed=Buffer.alloc(raw.length);
 for(let c=0;c<4;c++){
   let previous=0;
   for(let i=0,j=c*n;i<n;i++,j++){
     const value=raw.readUInt16LE(8*i+2*c);
     const delta=value-previous;
     packed[j]=delta;
     packed[j+4*n]=delta>>8;
     previous=value;
   }
 }
 fs.mkdirSync("public/light",{recursive:true});
 fs.writeFileSync("public/light/"+act+".hdrz",gzipSync(packed,{level:9}));
 }
 }finally{await b.close()}
})();