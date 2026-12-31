/** Offline only. Packs what gear.py wrote: node prepare-gear.cjs <in.glb> [out.glb]
 *  Every part keeps its own pin as a node, because packing moves the origin of the mesh itself. */
const { NodeIO } = require("@gltf-transform/core");
const { ALL_EXTENSIONS } = require("@gltf-transform/extensions");
const { meshopt, weld } = require("@gltf-transform/functions");
const { MeshoptEncoder } = require("meshoptimizer");
(async () => {
  await MeshoptEncoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
  const doc = await io.read(process.argv[2]);
  for (const node of doc.getRoot().listNodes()) if (node.getMesh()) {
    node.addChild(doc.createNode(node.getName() + "_mesh").setMesh(node.getMesh()));
    node.setMesh(null);
  }
  await doc.transform(weld(), meshopt({ encoder: MeshoptEncoder, level: "medium", quantizePosition: 16 }));
  await io.write(process.argv[3] || "public/models/local/gear.glb", doc);
})();
