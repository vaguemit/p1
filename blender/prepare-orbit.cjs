/** Offline only. Node 24 with @gltf-transform/{core,extensions,functions}, meshoptimizer and sharp. */
const { NodeIO } = require("@gltf-transform/core");
const { ALL_EXTENSIONS } = require("@gltf-transform/extensions");
const { meshopt, prune, unpartition } = require("@gltf-transform/functions");
const { MeshoptEncoder } = require("meshoptimizer");
const sharp = require("sharp");
const fs = require("node:fs");
const path = require("node:path");
const base = process.argv[2] || "../3D Models";
const out = "public/models/local";
const find = (folder, pattern) => {
  const dir = path.join(base, folder);
  return path.join(dir, fs.readdirSync(dir).find(file => pattern.test(file)));
};
async function cook() {
  fs.mkdirSync(out, {recursive:true});
  await MeshoptEncoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({"meshopt.encoder": MeshoptEncoder});
  for (const [folder, id, limit] of [
    ["01- Combine.Harvester", "combine", 1024],
    ["01- International.Docking.System.IDSS", "idss", 1536],
    ["01- Rigged.NASA.Astronaut.Spacesuit", "eva", 512],
  ]) {
    const doc = await io.read(find(folder, /_Textured\.gltf$/));
    await doc.transform(prune({keepLeaves:true}));
    for (const tex of doc.getRoot().listTextures()) {
      const img = sharp(tex.getImage()).resize({width:limit, withoutEnlargement:true});
      const alpha = (await img.stats()).isOpaque === false;
      tex.setURI("").setMimeType(alpha ? "image/png" : "image/jpeg")
        .setImage(await (alpha ? img.png() : img.jpeg({quality:92,chromaSubsampling:"4:4:4"})).toBuffer());
    }
    await doc.transform(meshopt({encoder:MeshoptEncoder,level:"medium"}), unpartition());
    await io.write(path.join(out,id+".glb"),doc);
  }
  // The upper half holds two polar insets. The lower strip is the cloud belt.
  const planet = sharp(find("02- Saturn",/saturn1_diff.png$/));
  const {width,height} = await planet.metadata();
  await planet.extract({left:0,top:height/2,width,height:height/2}).resize(1536)
    .jpeg({quality:95}).toFile(path.join(out,"saturn.jpg"));
  await sharp(find("02- Saturn",/saturn2_diff.png$/)).resize(8,1024,{fit:"fill"})
    .png().toFile(path.join(out,"bands.png"));
}
cook().catch(e=>{console.error(e);process.exitCode=1});
