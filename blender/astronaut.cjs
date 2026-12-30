/** Offline import for the unskinned 01- ASTRONAUT source. Keep all originals intact. */
const {NodeIO,getBounds} = require("@gltf-transform/core");
const {ALL_EXTENSIONS} = require("@gltf-transform/extensions");
const {convertPrimitiveToTriangles,join,weld,simplify,meshopt,unpartition,prune} = require("@gltf-transform/functions");
const {MeshoptEncoder,MeshoptSimplifier} = require("meshoptimizer");
const sharp = require("sharp");
const fs = require("node:fs");
const path = require("node:path");
const dir = process.argv[2] || "../3D Models/01- ASTRONAUT";
const source = suffix => path.join(dir,fs.readdirSync(dir).find(f=>f.endsWith(suffix)));
async function build(){
  await Promise.all([MeshoptEncoder.ready,MeshoptSimplifier.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({"meshopt.encoder":MeshoptEncoder});
  const doc = await io.read(source(".gltf")), root = doc.getRoot();
  const atlas = await sharp(source(".jpeg")).resize(1536).jpeg({quality:94,chromaSubsampling:"4:4:4"}).toBuffer();
  const texture = doc.createTexture("Pressure suit").setMimeType("image/jpeg").setImage(atlas);
  root.listMaterials()[0].setBaseColorTexture(texture).setMetallicFactor(.08).setRoughnessFactor(.68).setDoubleSided(false);
  for(const mesh of root.listMeshes()) mesh.listPrimitives()[0].setAttribute("TANGENT",null);
  for(const mesh of root.listMeshes()) convertPrimitiveToTriangles(mesh.listPrimitives()[0]);
  for(const ext of root.listExtensionsUsed()) if(ext.extensionName==="KHR_mesh_primitive_restart") ext.dispose();
  await doc.transform(join(),weld(),simplify({simplifier:{...MeshoptSimplifier,simplify:(idx,pos,stride,count,error)=>MeshoptSimplifier.simplify(idx,pos,stride,count,error,["Permissive","Prune"])},ratio:.095,error:.004}),prune(),unpartition());
  const scene = root.listScenes()[0], buffer = root.listBuffers()[0];
  console.log(getBounds(scene));
  // Bind in the original one-metre coordinate system. The arms lie on Z.
  const skin = doc.createSkin("EVA");
  const bind = [];
  const joint = (name, parent, x,y,z) => {
    const node = doc.createNode(name);
    const origin = parent ? parent.getWorldTranslation() : [0,0,0];
    node.setTranslation([x-origin[0],y-origin[1],z-origin[2]]);
    (parent || scene).addChild(node);
    skin.addJoint(node);
    bind.push(1,0,0,0,0,1,0,0,0,0,1,0,-x,-y,-z,1);
    return node;
  };
  // Rest coordinates in the supplied T pose. The boots point along +X.
  const pelvis = joint("Pelvis",null,.055,.47,0);
  skin.setSkeleton(pelvis);
  const body = joint("Torso",pelvis,.05,.57,0);
  const helmet = joint("Helmet",body,.05,.836,0);
  const limbs = [-1,1].map(side=>{
    const shoulder = joint("Shoulder"+side,body,.04,.776,.127*side);
    const elbow = joint("Elbow"+side,shoulder,.04,.766,.29*side);
    const wrist = joint("Wrist"+side,elbow,.04,.744,.405*side);
    const hip = joint("Hip"+side,pelvis,.055,.47,.088*side);
    const knee = joint("Knee"+side,hip,.069,.25,.089*side);
    const ankle = joint("Ankle"+side,knee,.034,.076,.105*side);
    const toe = joint("Toe"+side,ankle,.107,.032,.111*side);
    return {side,shoulder,elbow,wrist,hip,knee,ankle,toe};
  });
  const attr = (type,arr) => doc.createAccessor().setBuffer(buffer).setType(type).setArray(arr);
  skin.setInverseBindMatrices(attr("MAT4",new Float32Array(bind)));
  const smooth = (a,b,x) => {const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
  for(const node of root.listNodes().filter(n=>n.getMesh())){
    const mesh=node.getMesh();
    // The source has cancelling FBX unit conversions on its parents.
    scene.addChild(node);
    node.setTranslation([0,0,0]).setRotation([0,0,0,1]).setScale([1,1,1]).setSkin(skin);
    for(const prim of mesh.listPrimitives()){
      const pos=prim.getAttribute("POSITION"),count=pos.getCount();
      const indices=new Uint8Array(count*4),weights=new Float32Array(count*4);
      for(let i=0;i<count;i++){
        const [x,y,z]=pos.getElement(i,[]),r=Math.abs(z),base=z<0?3:10;
        if(y<.535){
          const leg=1-smooth(.41,.516,y), shin=1-smooth(.202,.291,y);
          const foot=1-smooth(.061,.107,y), toes=smooth(.09,.124,x);
          if(foot>0){
            indices.set([base+4,base+5,base+6,0],4*i);
            weights.set([1-foot,foot*(1-toes),foot*toes,0],4*i);
          }else{
            indices.set([0,base+3,base+4,0],4*i);
            weights.set([1-leg,leg*(1-shin),leg*shin,0],4*i);
          }
        }else if(r>.111 && y>.645 && x>-.062){
          const arm=smooth(.111,.185,r)*smooth(-.062,-.031,x), fore=smooth(.252,.324,r), hand=smooth(.382,.426,r);
          indices.set([1,base,base+1,base+2],4*i);
          weights.set([1-arm,arm*(1-fore),arm*fore*(1-hand),arm*fore*hand],4*i);
        }else{
          const chest=smooth(.535,.628,y),head=smooth(.825,.858,y)*smooth(-.065,-.018,x);
          indices.set([0,1,2,0],4*i);
          weights.set([1-chest,chest*(1-head),head,0],4*i);
        }
      }
      prim.setAttribute("JOINTS_0",attr("VEC4",indices)).setAttribute("WEIGHTS_0",attr("VEC4",weights));
      console.log(count);
    }
  }
  // A two-step, in-place cycle with 56% stance and double support.
  // Solve both legs at authoring time, so a normal glTF player needs no IK.
  const walk=doc.createAnimation("MagneticWalk");
  const frames=64, duration=1.6, stride=.40, stance=.56;
  const phases=Array.from({length:frames+1},(_,i)=>i/frames);
  const times=attr("SCALAR",Float32Array.from(phases,t=>t*duration));
  const track=(node,path,sample)=>{
    const output=attr(path==="rotation"?"VEC4":"VEC3",Float32Array.from(phases.flatMap(sample)));
    const sampler=doc.createAnimationSampler().setInput(times).setOutput(output).setInterpolation("LINEAR");
    walk.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
  };
  const tau=2*Math.PI;
  const quat=(x,y,z)=>{
    const [a,b,c]=[x/2,y/2,z/2].map(Math.sin),[d,e,f]=[x/2,y/2,z/2].map(Math.cos);
    return [a*e*f-d*b*c,d*b*f+a*e*c,d*e*c-a*b*f,d*e*f+a*b*c];
  };
  const rise=t=>-.028-.009*Math.cos(2*tau*(t-.03));
  track(pelvis,"translation",t=>[.055,.47+rise(t),0]);
  track(body,"rotation",t=>quat(.025*Math.sin(tau*t),.088*Math.cos(tau*t),-.07+.018*Math.sin(2*tau*t)));
  track(helmet,"rotation",t=>quat(0,-.056*Math.cos(tau*t),.045-.015*Math.sin(2*tau*t)));
  for(const {side,shoulder,elbow,wrist,hip,knee,ankle,toe} of limbs){
    const phase=t=>(t+(side>0?.5:0))%1;
    const swing=t=>Math.cos(tau*(phase(t)-.03));
    track(shoulder,"rotation",t=>quat(side*1.27,0,-.29*swing(t)-.14));
    track(elbow,"rotation",t=>quat(0,side*(.42-.11*swing(t)),0));
    track(wrist,"rotation",t=>quat(0,side*.064,.064*swing(t)));
    const a=Math.hypot(.014,.22),b=Math.hypot(.035,.174);
    const rest=Math.atan2(.014,.22),lower=Math.atan2(-.035,.174);
    const solve=t=>{
      const u=phase(t),v=Math.max(0,(u-stance)/(1-stance));
      // Linear backwards travel cancels root motion exactly while planted.
      const x=stride*(stance*.5-u+v*v*(3-2*v));
      const lift=Math.sin(Math.PI*v)**2;
      const down=.394+rise(t)-.061*lift;
      const bend=-Math.acos(Math.min(1,(x*x+down*down-a*a-b*b)/(2*a*b)));
      const thigh=Math.atan2(x,down)-Math.atan2(b*Math.sin(bend),a+b*Math.cos(bend));
      const pitch=-.24*lift*Math.cos(Math.PI*v);
      return [thigh-rest,bend-lower+rest,pitch-thigh-bend+lower,.105*lift];
    };
    [hip,knee,ankle,toe].forEach((bone,i)=>track(bone,"rotation",t=>quat(0,0,solve(t)[i])));
  }
  // Root travel per loop in unscaled model units.
  walk.setExtras({stride});
  await doc.transform(prune(),meshopt({encoder:MeshoptEncoder,level:"medium"}),unpartition());
  await io.write("public/models/local/astronaut.glb",doc);
}
build().catch(e=>{console.error(e);process.exitCode=1});
