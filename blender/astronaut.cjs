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
  const body = joint("Torso",null,0,.55,0);
  skin.setSkeleton(body);
  joint("Helmet",body,0,.836,0);
  for(const side of [-1,1]){
    const arm = joint("Shoulder"+side,body,0,.782,.112*side);
    joint("Elbow"+side,arm,0,.78,.295*side);
    const leg = joint("Hip"+side,body,0,.475,.066*side);
    joint("Knee"+side,leg,0,.246,.066*side);
  }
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
        const [,y,z]=pos.getElement(i,[]),r=Math.abs(z),base=z<0?2:6;
        let first=1, blend=smooth(.839,.874,y), tip=0;
        if(y<.54){ first=base+2;blend=1-smooth(.415,.52,y);tip=1-smooth(.208,.29,y); }
        else if(r>.102 && y>.64){first=base;blend=smooth(.102,.17,r);tip=smooth(.262,.33,r);}
        indices.set([0,first,first+1,0],i*4);
        weights.set([1-blend,blend*(1-tip),blend*tip,0],i*4);
      }
      prim.setAttribute("JOINTS_0",attr("VEC4",indices)).setAttribute("WEIGHTS_0",attr("VEC4",weights));
      console.log(count);
    }
  }
  await doc.transform(prune(),meshopt({encoder:MeshoptEncoder,level:"medium"}),unpartition());
  await io.write("public/models/local/astronaut.glb",doc);
}
build().catch(e=>{console.error(e);process.exitCode=1});
