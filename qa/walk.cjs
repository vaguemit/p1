// Inspect the exported, quantized tracks, including foot placement after root travel.
const assert = require("node:assert/strict");
const { NodeIO } = require("@gltf-transform/core");
const { ALL_EXTENSIONS } = require("@gltf-transform/extensions");
const { MeshoptDecoder } = require("meshoptimizer");

(async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({"meshopt.decoder":MeshoptDecoder});
  const doc = await io.read("public/models/local/astronaut.glb");
  const root = doc.getRoot(), skin = root.listSkins()[0];
  const bones = skin.listJoints();
  assert.equal(bones.length,17);
  const walk = root.listAnimations().find(clip=>clip.getName()==="MagneticWalk");
  const tracks = walk.listChannels();
  assert.equal(new Set(tracks.map(c=>c.getTargetNode())).size,17);
  const count = tracks[0].getSampler().getInput().getCount();
  const steps = [-1,1].map(side=>({
    side,foot:bones.find(n=>n.getName()==="Ankle"+side),lift:0,drift:0
  }));
  for(let i=0;i<count;i++){
    for(const track of tracks){
      const node=track.getTargetNode(), values=track.getSampler().getOutput();
      const value=values.getElement(i,[]);
      if(track.getTargetPath()==="rotation") node.setRotation(value);
      else node.setTranslation(value);
      if(i===count-1) assert.deepEqual(value,values.getElement(0,[]),"loop seam");
    }
    for(const step of steps){
      const phase=(i/(count-1)+(step.side>0?.5:0))%1;
      const [x,y]=step.foot.getWorldTranslation();
      step.lift=Math.max(step.lift,y-.076);
      if(phase<=.56){
        const target=.055+walk.getExtras().stride*(.28-phase);
        step.drift=Math.max(step.drift,Math.hypot(x-target,y-.076));
      }
    }
  }
  for(const {side,lift,drift} of steps){
    console.log({side,lift,drift});
    assert(lift>.055 && drift<.002);
  }
  const prim=root.listMeshes()[0].listPrimitives()[0];
  const weights=prim.getAttribute("WEIGHTS_0"), indices=prim.getAttribute("JOINTS_0");
  const used=new Set();
  for(let i=0;i<weights.getCount();i++){
    const w=weights.getElement(i,[]), joints=indices.getElement(i,[]);
    assert(Math.abs(w.reduce((s,x)=>s+x,0)-1)<.01);
    w.forEach((v,j)=>{if(v>0) used.add(joints[j])});
  }
  assert.equal(used.size,17);
  console.log(weights.getCount(),"skinned vertices,",count,"poses");
})().catch(e=>{console.error(e);process.exitCode=1});
