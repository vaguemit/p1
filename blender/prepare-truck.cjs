/**
 * Offline only. Turns the supplied pickup into the web model without redrawing it.
 * Every painted panel, window and lamp keeps its original triangles and normals. Only the parts nobody can see
 * closely (chassis, cabin, the insides of the wheels) lose triangles, and only where the surface moves by millimetres.
 *
 *   node blender/prepare-truck.cjs "<folder with the supplied models>"
 */
const { NodeIO, Document } = require("@gltf-transform/core");
const { ALL_EXTENSIONS, EXTMeshoptCompression } = require("@gltf-transform/extensions");
const { quantize, reorder, unpartition, weld } = require("@gltf-transform/functions");
const { MeshoptEncoder, MeshoptSimplifier } = require("meshoptimizer");
const fs = require("node:fs"), path = require("node:path");

const find = (dir) => { for (const f of fs.readdirSync(dir, { withFileTypes: true })) { const at = path.join(dir, f.name); if (f.isDirectory()) { const hit = f.name.includes("Dodge.Ram") ? at : f.name === "Downloads" && find(at); if (hit) return hit; } } };
const from = find(process.argv[2] || "../3D Models"), out = "public/models/local/truck.glb";

// what each part of the supplied file is: [material, millimetres it may move, base colour]
const PAINT = [.23, .022, .018], BLACK = [.018, .018, .019], CABIN = [.075, .066, .055], WHITE = [1, 1, 1];
const PARTS = {
  "Material2.007": ["paint", 0, PAINT], "Material3.019": ["paint", 0, PAINT],
  "Material2.001": ["chrome", 0, WHITE], "Material2": ["chrome", 2.2, WHITE], "Material2.002": ["chrome", 1, WHITE], "Material2.005": ["black", 1, BLACK],
  "Material2.008": ["glass", 0, WHITE], "Material3.003": ["head", 0, WHITE], "Material3.005": ["head", 0, WHITE], "Material3.021": ["head", 0, WHITE],
  "Material3.007": ["tail", 0, WHITE], "Material3.004": ["amber", 0, WHITE], "Material3.023": ["amber", 0, WHITE], "Material3.024": ["black", 0, BLACK],
  "Material3": ["black", 0, [.03, .03, .031]], "Material2.006": ["black", 0, [.03, .03, .031]], // the grille
  "Material2.003": ["black", 0, BLACK], "Material2.004": ["black", 3, BLACK], "Material3.001": ["black", 4, BLACK], "Material2.011": ["black", 12, [.03, .024, .02]],
  "Material3.018": ["black", .5, BLACK], "Material3.020": ["black", 0, BLACK], "Material3.006": ["black", 2, BLACK], "Material3.013": ["black", 2, BLACK], "Material3.014": ["black", 2, BLACK],
  "Material2.009": ["black", 3, CABIN], "Material3.008": ["black", 3, [.04, .036, .032]], "Material3.009": ["black", 3, CABIN], "Material3.010": ["black", 3, [.10, .085, .068]],
  "Material3.011": ["black", 3, CABIN], "Material3.015": ["black", 2, BLACK], "Material3.016": ["black", 2, BLACK], "Material3.017": ["black", 2, BLACK],
};
const FINISH = {
  paint: [WHITE, .5, 0], black: [WHITE, .85, 0], chrome: [[.5, .48, .45], .34, .9], glass: [[.02, .03, .035], .08, 0, .45],
  head: [[.8, .78, .7], .2, 0, 1, [1, .86, .6]], tail: [[.3, .01, .01], .3, 0, 1, [1, .05, .02]], amber: [[.42, .14, .015], .3, 0],
};
const K = .0254, DUST = [.33, .235, .15];

async function cook() {
  await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
  MeshoptSimplifier.useExperimentalFeatures = true;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
  const src = await io.read(path.join(from, fs.readdirSync(from).find((f) => /_Textured\.gltf$/.test(f))));

  // ---- read: strips to triangles, inches to metres, nose to +Z, wheels on the ground
  const seen = {}, parts = [];
  let total = 0;
  for (const node of src.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue;
    const n = node.getName(), k = seen[n] = (seen[n] ?? -1) + 1, name = k ? `${n}.${String(k).padStart(3, "0")}` : n;
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 5) continue; // the rest are the outlines of the drawing program
      const p = prim.getAttribute("POSITION").getArray(), q = prim.getAttribute("NORMAL"), ix = prim.getIndices().getArray(), count = p.length / 3;
      const P = new Float32Array(count * 3), N = new Float32Array(count * 3), e = [], T = [];
      for (let i = 0; i < count; i++) {
        P.set([K * (p[i * 3 + 1] + 95.49), K * (p[i * 3 + 2] + 14.257), K * (p[i * 3] - 222)], i * 3);
        q.getElement(i, e); N.set([e[1], e[2], e[0]], i * 3);
      }
      for (let i = 0; i < ix.length - 2; i++) {
        const a = ix[i], b = ix[i + 1], c = ix[i + 2];
        if (a === b || b === c || a === c) continue;
        T.push(...(i % 2 ? [b, a, c] : [a, b, c]));
      }
      total += T.length / 3;
      if (!PARTS[name]) { console.log("left out:", name, T.length / 3, "triangles"); continue; }
      parts.push({ name, P, N, T });
    }
  }

  const at = (P, i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };

  // ---- the bright trim carries a second skin that lies on the roof, tailgate and bed. Where it lies on paint, the paint wins
  const CELL = .06, grid = new Map();
  for (const { name, P, T } of parts) if (PARTS[name][0] === "paint") for (let i = 0; i < T.length; i += 3) {
    const t = [at(P, T[i]), at(P, T[i + 1]), at(P, T[i + 2])], n = unit(cross(sub(t[1], t[0]), sub(t[2], t[0]))), lo = [0, 1, 2].map((k) => Math.floor((Math.min(t[0][k], t[1][k], t[2][k]) - .012) / CELL)), hi = [0, 1, 2].map((k) => Math.floor((Math.max(t[0][k], t[1][k], t[2][k]) + .012) / CELL));
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const key = `${x},${y},${z}`; (grid.get(key) ?? grid.set(key, []).get(key)).push({ t, n }); }
  }
  const onPaint = (c, n) => (grid.get(c.map((x) => Math.floor(x / CELL)).join()) ?? []).some(({ t, n: m }) => {
    const d = dot(sub(c, t[0]), m);
    if (Math.abs(d) > .010 || Math.abs(dot(n, m)) < .9) return false;
    const q = sub(c, m.map((x) => x * d));
    return [0, 1, 2].every((k) => dot(cross(sub(t[(k + 1) % 3], t[k]), sub(q, t[k])), m) > -1e-5);
  });
  for (const part of parts) if (part.name === "Material2.001") {
    const keep = [];
    for (let i = 0; i < part.T.length; i += 3) {
      const t = part.T.slice(i, i + 3), [a, b, c] = t.map((k) => at(part.P, k)), mid = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3);
      const covers = mid[1] > 1.70 && Math.abs(mid[0]) < .86 || mid[2] < -2.2 && mid[1] > .78;
      if (!covers && !onPaint(mid, unit(cross(sub(b, a), sub(c, a))))) keep.push(...t);
    }
    console.log("second skin taken off the paint:", (part.T.length - keep.length) / 3, "triangles");
    part.T = keep;
  }

  // ---- wheels: loose pieces that lie wholly inside a wheel's cylinder
  const tread = parts.find((p) => p.name === "Material2.003");
  let zMin = Infinity, zMax = -Infinity;
  for (const i of tread.T) { const z = tread.P[i * 3 + 2]; zMin = Math.min(zMin, z); zMax = Math.max(zMax, z); }
  let rTyre = 0; for (const i of tread.T) rTyre = Math.max(rTyre, tread.P[i * 3 + 1]); rTyre /= 2;
  const axle = { F: zMax - rTyre, R: zMin + rTyre };
  console.log("tyre radius", rTyre.toFixed(3), "axles", axle);
  const bins = {};
  for (const { name, P, N, T } of parts) {
    const [material, slack, colour] = PARTS[name];
    const ids = new Map(), root = [], find_ = (a) => { while (root[a] !== a) a = root[a] = root[root[a]]; return a; };
    const id = new Int32Array(P.length / 3).fill(-1), box = [];
    for (const i of T) if (id[i] < 0) { const key = at(P, i).map((x) => Math.round(x * 2e4)).join(); if (!ids.has(key)) { ids.set(key, root.length); root.push(root.length); } id[i] = ids.get(key); }
    for (let i = 0; i < T.length; i += 3) { const a = find_(id[T[i]]); root[find_(id[T[i + 1]])] = a; root[find_(id[T[i + 2]])] = a; }
    for (const i of T) {
      const r = find_(id[i]), [x, y, z] = at(P, i), b = box[r] ??= { F: true, R: true, x: 0, n: 0 };
      for (const k of ["F", "R"]) if (Math.hypot(z - axle[k], y - rTyre) > rTyre + .02 || Math.abs(x) < .45) b[k] = false;
      b.x += x; b.n++;
    }
    for (let i = 0; i < T.length; i += 3) {
      const b = box[find_(id[T[i]])], k = b.F ? "F" : b.R ? "R" : null, where = k && Math.abs(b.x / b.n) > .5 ? `wheel_${k}${b.x > 0 ? "L" : "R"}` : "truck_body";
      const bin = (bins[where] ??= {})[name] ??= { material, slack, colour, P, N, T: [] };
      bin.T.push(T[i], T[i + 1], T[i + 2]);
    }
  }

  // ---- write
  const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene(), mats = {};
  for (const [name, [c, rough, metal, alpha = 1, glow]] of Object.entries(FINISH)) {
    const m = mats[name] = doc.createMaterial(name).setBaseColorFactor([...c, alpha]).setRoughnessFactor(rough).setMetallicFactor(metal).setDoubleSided(true);
    if (alpha < 1) m.setAlphaMode("BLEND");
    if (glow) m.setEmissiveFactor(glow);
  }
  let kept = 0;
  for (const where of ["wheel_FL", "wheel_FR", "wheel_RL", "wheel_RR", "truck_body"]) {
    const groups = {}, wheel = where !== "truck_body", lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const [name, { material, slack, colour, P, N, T }] of Object.entries(bins[where])) {
      // the winding follows the normals the model came with, so both sides light correctly
      for (let i = 0; i < T.length; i += 3) {
        const [a, b, c] = T.slice(i, i + 3).map((k) => at(P, k)), g = cross(sub(b, a), sub(c, a)), m = [0, 1, 2].map((k) => N[T[i] * 3 + k] + N[T[i + 1] * 3 + k] + N[T[i + 2] * 3 + k]);
        if (dot(g, m) < 0) { const x = T[i + 1]; T[i + 1] = T[i + 2]; T[i + 2] = x; }
      }
      let index = new Uint32Array(T);
      if (slack) index = MeshoptSimplifier.simplifyWithAttributes(index, P, 3, N, 3, [.3, .3, .3], null, 0, slack / 1000 * (wheel ? .7 : 1), ["ErrorAbsolute"])[0];
      kept += index.length / 3;
      const g = groups[material] ??= { p: [], n: [], c: [], i: [], map: new Map() };
      for (const i of index) {
        const key = name + i;
        if (!g.map.has(key)) {
          const [x, y, z] = at(P, i), base = colour;
          let s = Math.max(0, Math.min(1, (1.15 - y) / .95)) ** 1.6 * .75 + (material === "paint" ? .12 : .05);
          s *= .75 + .5 * Math.abs(Math.sin(-z * 7.1 + x * 3.3) * Math.sin(y * 9.7 - z * 2.1));
          const t = material === "paint" || material === "black" ? Math.min(.85, s * (wheel ? .7 : 1)) : 0;
          g.map.set(key, g.p.length / 3);
          g.p.push(x, y, z); g.n.push(...unit([N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]));
          g.c.push(...base.map((v, k) => v + (DUST[k] - v) * t), 1);
          [x, y, z].forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); });
        }
        g.i.push(g.map.get(key));
      }
    }
    const pivot = wheel ? lo.map((v, k) => (v + hi[k]) / 2) : [0, 0, 0], mesh = doc.createMesh(where);
    for (const [material, g] of Object.entries(groups)) {
      for (let i = 0; i < g.p.length; i++) g.p[i] = Math.round((g.p[i] - pivot[i % 3]) * 8192) / 8192; // an eighth of a millimetre
      const acc = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
      mesh.addPrimitive(doc.createPrimitive().setMaterial(mats[material]).setIndices(acc("SCALAR", new Uint32Array(g.i)))
        .setAttribute("POSITION", acc("VEC3", new Float32Array(g.p))).setAttribute("NORMAL", acc("VEC3", new Float32Array(g.n))).setAttribute("COLOR_0", acc("VEC4", new Float32Array(g.c))));
    }
    scene.addChild(doc.createNode(where).setMesh(mesh).setTranslation(pivot));
    console.log(where, Object.entries(groups).map(([k, g]) => `${k} ${g.i.length / 3}`).join(", "), "at", pivot.map((v) => v.toFixed(3)).join(" "));
  }
  // Positions stay in metres: the paint is laid out by them, and the wheels turn about their own middles.
  await doc.transform(weld(), reorder({ encoder: MeshoptEncoder, target: "size" }), quantize({ pattern: /^(NORMAL|COLOR)/, quantizeNormal: 10, quantizeColor: 8 }), unpartition());
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(out, doc);
  console.log(`${total} triangles supplied, ${kept} kept, ${(fs.statSync(out).size / 1e6).toFixed(2)} MB`);
}
cook().catch((e) => { console.error(e); process.exitCode = 1; });
