/**
 * Offline only. Turns the supplied 235 MB Saturn glTF into one small GLB.
 * node blender/prepare-saturn.cjs "../3D Models"
 *
 * Kept: the oblate planet with its own UVs, the ring sheet, both moons.
 * The million-triangle ring debris becomes one point per grain, with its size.
 * Points are shuffled, so any leading part of the buffer is an even sample of
 * the whole ring and each device can draw as many as it can afford.
 */
const { Document, NodeIO, Primitive } = require("@gltf-transform/core");
const { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } = require("@gltf-transform/extensions");
const { quantize, weld } = require("@gltf-transform/functions");
const { MeshoptEncoder } = require("meshoptimizer");
const sharp = require("sharp");
const fs = require("node:fs");
const path = require("node:path");

const dir = path.join(process.argv[2] || "../3D Models", "02- Saturn");
const out = "public/models/local";
const KEEP = 90000;
const find = (pattern) => path.join(dir, fs.readdirSync(dir).find((f) => pattern.test(f)));

const src = JSON.parse(fs.readFileSync(find(/\.gltf$/), "utf8"));
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const KIND = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array };
function read(i) {
  const a = src.accessors[i], v = src.bufferViews[a.bufferView], T = KIND[a.componentType];
  const bytes = Buffer.from(src.buffers[v.buffer].uri.split(",")[1], "base64");
  const at = bytes.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0);
  return new T(bytes.buffer.slice(at, at + a.count * WIDTH[a.type] * T.BYTES_PER_ELEMENT));
}
/** Triangle strips to plain triangles, without the zero-area joins. */
function triangles(strip) {
  const t = [];
  for (let i = 0; i + 2 < strip.length; i++) {
    const a = strip[i], b = strip[i + 1], c = strip[i + 2];
    if (a === b || b === c || a === c) continue;
    if (i & 1) t.push(b, a, c);
    else t.push(a, b, c);
  }
  return t;
}
const part = (name) => {
  const node = src.nodes.find((n) => n.name === name), p = src.meshes[node.mesh].primitives[0];
  return { P: read(p.attributes.POSITION), N: read(p.attributes.NORMAL), U: read(p.attributes.TEXCOORD_0), I: triangles(read(p.indices)) };
};

/** One entry per separate rock: centre and mean radius, in planet radii. */
function grains(unit) {
  const list = [];
  for (const node of src.nodes) {
    if (!/^Saturn2_B_saturn2_A/.test(node.name || "") || node.mesh === undefined) continue;
    const p = src.meshes[node.mesh].primitives[0], P = read(p.attributes.POSITION), I = triangles(read(p.indices));
    const n = P.length / 3, up = Int32Array.from({ length: n }, (_, i) => i), seen = new Map();
    const root = (x) => { while (up[x] !== x) x = up[x] = up[up[x]]; return x; };
    // Hard edges repeat a corner once per face. Rejoin them by position.
    for (let i = 0; i < n; i++) {
      const k = `${P[3 * i]},${P[3 * i + 1]},${P[3 * i + 2]}`;
      if (seen.has(k)) up[root(i)] = root(seen.get(k));
      else seen.set(k, i);
    }
    for (let i = 0; i < I.length; i += 3) { up[root(I[i])] = root(I[i + 1]); up[root(I[i + 1])] = root(I[i + 2]); }
    const rocks = new Map();
    for (const i of new Set(I)) {
      const r = root(i);
      let b = rocks.get(r);
      if (!b) rocks.set(r, (b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]));
      for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], P[3 * i + k]); b[k + 3] = Math.max(b[k + 3], P[3 * i + k]); }
    }
    for (const b of rocks.values())
      list.push([(b[0] + b[3]) / 2 / unit, (b[1] + b[4]) / 2 / unit, (b[2] + b[5]) / 2 / unit, (b[3] - b[0] + b[4] - b[1] + b[5] - b[2]) / 6 / unit]);
  }
  return list;
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  await MeshoptEncoder.ready;
  const planet = part("0");
  const unit = Math.max(...planet.P.filter((_, i) => i % 3 === 0));
  const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene("saturn");
  const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const add = (name, { P, N, U, I }, scale) => {
    const prim = doc.createPrimitive()
      .setAttribute("POSITION", accessor("VEC3", Float32Array.from(P, (x) => x / scale)))
      .setAttribute("NORMAL", accessor("VEC3", N)).setAttribute("TEXCOORD_0", accessor("VEC2", U))
      .setIndices(accessor("SCALAR", Uint32Array.from(I))).setMaterial(doc.createMaterial(name));
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
    console.log(name, I.length / 3, "triangles");
  };
  add("planet", planet, unit);
  add("sheet", part("Saturn2_B_saturn2_B_0"), unit);
  add("mimas", part("Mimas_Mimas_0"), 800);
  add("enceladus", part("Enceladus_Enceladus_0"), 1000);

  const all = grains(unit);
  let seed = 7;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  const kept = all.slice(0, KEEP), sizes = kept.map((g) => g[3]).sort((a, b) => a - b);
  console.log("grains", all.length, "kept", kept.length, "radius p50", sizes[sizes.length >> 1], "max", sizes.at(-1));
  const points = doc.createPrimitive().setMode(Primitive.Mode.POINTS)
    .setAttribute("POSITION", accessor("VEC3", Float32Array.from(kept.flatMap((g) => g.slice(0, 3)))))
    .setAttribute("_SIZE", accessor("SCALAR", Float32Array.from(kept, (g) => g[3])));
  scene.addChild(doc.createNode("grains").setMesh(doc.createMesh("grains").addPrimitive(points)));

  // No reorder(): it would undo the shuffle.
  await doc.transform(weld(), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 13, pattern: /^(POSITION|NORMAL|TEXCOORD_0)$/ }));
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
  await io.write(path.join(out, "saturn.glb"), doc);

  // The planet's own UVs address the whole atlas, polar insets included.
  const pictures = [[/saturn1_diff\.png$/, "saturn-atlas.webp", 2048], [/saturn1_bump\.png$/, "saturn-bump.webp", 1024], [/enceladus1_diff\.png$/, "enceladus.webp", 512], [/mimas1_diff\.png$/, "mimas.webp", 256]];
  for (const [pattern, name, size] of pictures) {
    const image = sharp(find(pattern)), { width, height } = await image.metadata();
    await image.resize({ width: size, withoutEnlargement: true }).webp({ quality: 90 }).toFile(path.join(out, name));
    console.log(name, `${width}x${height}`, "->", fs.statSync(path.join(out, name)).size);
  }
  console.log("saturn.glb", fs.statSync(path.join(out, "saturn.glb")).size, "bytes");
})().catch((e) => { console.error(e); process.exitCode = 1; });
