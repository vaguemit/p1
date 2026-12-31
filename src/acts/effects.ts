/** Effects shared by the scenes: weathered surfaces, hot metal, sparks, ropes and baked simulations. */
import * as THREE from "three";
import { NOISE, loadTexture, mapped, noiseTable, rng } from "./kit";

const TONE = "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n";
type Uniforms = Record<string, THREE.IUniform>;

/** Colour of a body at a temperature in kelvin, from Planck's law at three wavelengths. Dull red near 1000. */
export const BLACKBODY = /* glsl */ `
  vec3 blackbody(float K){
    vec3 b = vec3(11.84, 19.87, 45.99) / (exp(14388. / (vec3(.61, .55, .465) * max(K, 400.))) - 1.);
    return b / max(b.r, max(b.g, b.b)) * pow(max(K - 700., 0.) / 1000., 3.) * 2.6;
  }`;

/**
 * Add wear to a standard or physical material without replacing it. The body runs before lighting and may
 * change diffuseColor, roughnessFactor, metalnessFactor, normal and totalEmissiveRadiance.
 * It can read vAt (place on the model), vWorld (place in the world), up (how far the surface faces the sky).
 */
/**
 * grime: noise laid on from three sides. stain: the same for shapes a hand wide and more.
 * With the noise table a stain is one read a side, and a side that adds under a thirtieth is left out.
 */
const GRIME = () => {
  const sides = (f: string) => `(k.x > 0. ? ${f}(p.zy) * k.x : 0.) + (k.y > 0. ? ${f}(p.xz) * k.y : 0.) + (k.z > 0. ? ${f}(p.xy) * k.z : 0.)`;
  const weigh = `vec3 k = abs(n); k = k * k * k; k = max(k - ${noiseTable.on ? ".03" : ".004"} * (k.x + k.y + k.z), 0.); k /= max(k.x + k.y + k.z, 1e-5);`;
  return `${noiseTable.on ? "uniform sampler2D tBroad; float wide(vec2 p){ return .933 * textureLod(tBroad, p / 64. + .5, 0.).r; }" : "float wide(vec2 p){ return fbm(p); }"}
        float grime(vec3 p, vec3 n){ ${weigh} return ${sides("fbm")}; }
        float stain(vec3 p, vec3 n){ ${weigh} return ${sides("wide")}; }`;
};

export function weather(mat: THREE.MeshStandardMaterial, name: string, uniforms: Uniforms, body: string) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    if (noiseTable.on) Object.assign(s.uniforms, { tNoise: noiseTable.u, tBroad: noiseTable.broad });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vAt, vWorld;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvAt = transformed; vWorld = (modelMatrix * vec4(transformed, 1.)).xyz;");
    const names = Object.entries(uniforms).map(([k, u]) => `uniform ${u.value instanceof THREE.Texture ? "sampler2D" : u.value instanceof THREE.Vector3 ? "vec3" : "float"} ${k};`).join(" ");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\n#define OCT 3\nvarying vec3 vAt, vWorld; ${names}\n${noiseTable.on ? mapped(NOISE) : NOISE}${BLACKBODY}
        // the same pattern laid on from the side each face points to
${GRIME()}
        // tilt a normal by the slope of a height given in metres
        vec3 rough3(vec3 n, float h){ vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), a = cross(dy, n), b = cross(n, dx); float d = dot(dx, a); if (abs(d) < 1e-9) return n; return normalize(abs(d) * n - sign(d) * (dFdx(h) * a + dFdy(h) * b)); }`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        { vec3 face = inverseTransformDirection(normal, viewMatrix); float up = face.y; ${body} }`)
      // three's streaked highlight divides by zero exactly edge-on, and one bad pixel would spread through the bloom
      .replace("#include <lights_physical_pars_fragment>", THREE.ShaderChunk.lights_physical_pars_fragment.replace("float v = 0.5 / ( gv + gl );", "float v = 0.5 / max( gv + gl, 1e-4 );"))
      // where the model gives no direction for the brushing, lay it around the upright axis
      .replace("#include <lights_physical_fragment>", `#include <lights_physical_fragment>
        #ifdef USE_ANISOTROPY
          { vec3 side = cross(normal, normalize(vec3(viewMatrix[1].x + .013, viewMatrix[1].y, viewMatrix[1].z + .007))); material.anisotropyT = normalize(side + 1e-4); material.anisotropyB = normalize(cross(normal, material.anisotropyT) + 1e-5); }
        #endif`);
  };
  mat.customProgramCacheKey = () => name;
  return mat;
}

/** The same material with a lacquer coat, or the streaked highlight of brushed metal. */
export function coated(std: THREE.MeshStandardMaterial, o: { clearcoat?: number; clearcoatRoughness?: number; anisotropy?: number; anisotropyRotation?: number }) {
  const m = new THREE.MeshPhysicalMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(m, std);
  m.defines = { STANDARD: "", PHYSICAL: "" };
  return Object.assign(m, o);
}

// ---------- baked simulations (blender/effects.py) ----------
export const loadSmoke = () => loadTexture("/models/fx/smoke.webp", false);

/** Read the smoke simulation at a time from 0 to 1: how lit, how thick, how much flame. */
export const SMOKE = /* glsl */ `
  uniform sampler2D tSmoke;
  vec3 smokeAt(vec2 q, float i){ vec2 c = vec2(mod(i, 8.), floor(i / 8.)); return texture2D(tSmoke, (c + clamp(vec2(q.x, 1. - q.y), .012, .988)) / 8.).rgb; }
  vec3 smoke(vec2 q, float age){ float f = clamp(age, 0., .999) * 63.; return mix(smokeAt(q, floor(f)), smokeAt(q, floor(f) + 1.), fract(f)); }`;

async function numbers(name: string) {
  const b = await (await fetch(`/models/fx/${name}.bin`)).arrayBuffer();
  return { b, head: new Uint32Array(b, 0, 4) };
}

function field(data: Float32Array | Uint16Array, w: number, h: number) {
  const t = new THREE.DataTexture(data as Uint16Array<ArrayBuffer>, w, h, THREE.RGBAFormat, data instanceof Uint16Array ? THREE.HalfFloatType : THREE.FloatType);
  t.needsUpdate = true;
  return t;
}

/** Linen on a line, simulated in gusting wind and played back from a texture of positions. */
export async function loadCloth(u: { uT: THREE.IUniform }, shade: { head: string; body: string; uniforms: Uniforms }) {
  const { b, head } = await numbers("cloth");
  const nx = head[0]!, ny = head[1]!, frames = head[2]!;
  const moves = field(new Uint16Array(b, 16), nx * ny, frames);
  const id: number[] = [], uv: number[] = [], index: number[] = [];
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    id.push(x, y, 0);
    uv.push(x / (nx - 1), y / (ny - 1));
    if (x < nx - 1 && y < ny - 1) { const i = y * nx + x; index.push(i, i + 1, i + nx, i + 1, i + nx + 1, i + nx); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(id, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return (tint: number, phase: number) => {
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { ...shade.uniforms, ...u, tMoves: { value: moves }, uTint: { value: new THREE.Color(tint) }, uPhase: { value: phase } },
      vertexShader: `uniform sampler2D tMoves; uniform float uT, uPhase; varying vec3 vW, vN; varying vec2 vU;
        vec3 at(vec2 c){ c = clamp(c, vec2(0.), vec2(${nx - 1}., ${ny - 1}.)); float f = mod(uT * 24. + uPhase * ${frames}., ${frames}.); int i = int(c.y * ${nx}. + c.x + .5), k = int(f);
          return mix(texelFetch(tMoves, ivec2(i, k), 0).xyz, texelFetch(tMoves, ivec2(i, (k + 1) % ${frames}), 0).xyz, fract(f)); }
        void main(){ vec2 c = position.xy; vec3 n = cross(at(c + vec2(1., 0.)) - at(c - vec2(1., 0.)), at(c + vec2(0., 1.)) - at(c - vec2(0., 1.)));
          vec4 w = modelMatrix * vec4(at(c), 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * n); vU = uv; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `${shade.head} uniform vec3 uTint; varying vec3 vW, vN; varying vec2 vU; void main(){ ${shade.body} ${TONE} }`,
    }));
    m.frustumCulled = false;
    return m;
  };
}

/** A sheet of ice cut into cells and broken by a falling foot, one texture row per frame of the simulation. */
export async function loadShatter(uniforms: Uniforms, head: string, body: string) {
  const { b, head: h } = await numbers("shatter");
  const pieces = h[0]!, frames = h[1]!, n = h[2]!, g = new THREE.BufferGeometry();
  let at = 16;
  const next = (count: number) => { const a = new Float32Array(b, at, count); at += count * 4; return a; };
  g.setAttribute("position", new THREE.BufferAttribute(next(n * 3), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(next(n * 3), 3));
  g.setAttribute("piece", new THREE.BufferAttribute(next(n), 1));
  const uFrame = { value: 0 }, moves = field(next(frames * pieces * 8), pieces * 2, frames);
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uFrame, tMoves: { value: moves } },
    vertexShader: `attribute float piece; uniform sampler2D tMoves; uniform float uFrame; varying vec3 vW, vN, vL; varying float vK;
      vec3 turn(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
      void main(){ int i = int(piece + .5) * 2, k = int(uFrame), m = min(k + 1, ${frames - 1}); float f = fract(uFrame);
        vec3 p = mix(texelFetch(tMoves, ivec2(i, k), 0).xyz, texelFetch(tMoves, ivec2(i, m), 0).xyz, f);
        vec4 q = normalize(mix(texelFetch(tMoves, ivec2(i + 1, k), 0), texelFetch(tMoves, ivec2(i + 1, m), 0), f));
        vec4 w = modelMatrix * vec4(turn(q, position) + p, 1.); vL = position; vK = piece; vW = w.xyz; vN = mat3(modelMatrix) * turn(q, normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${head} varying vec3 vW, vN, vL; varying float vK; void main(){ ${body} ${TONE} }`,
  });
  return { mesh: () => { const m = new THREE.Mesh(g, mat); m.frustumCulled = false; return m; }, /** 0 whole .. 1 at rest */ play: (x: number) => (uFrame.value = x * (frames - 1.001)) };
}

// ---------- particles ----------
/**
 * Sparks in three stages from one formula: thrown out hot, bouncing once off the ground, then drifting as
 * cooling embers. uGo is how many burn; each streak is stretched along its own path.
 */
export function sparks(count: number, u: { uT: THREE.IUniform; uGo: THREE.IUniform }, o: { from: string; push: string; life: number; size: number; floor: number }) {
  const g = new THREE.InstancedBufferGeometry(), r = rng(77);
  g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute("seed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => r()), 4));
  g.instanceCount = count;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `${BLACKBODY} attribute vec4 seed; uniform float uT, uGo; varying vec2 vQ; varying vec3 vC;
      vec3 path(float t, vec4 s, vec3 from, vec3 push){
        float drag = 1.4, k = (1. - exp(-drag * t)) / drag; vec3 q = from + push * k - vec3(0., 9.81 * (t - k) / drag, 0.);
        // below the ground the fall turns into a lower bounce, and then a slow drift
        float under = ${o.floor.toFixed(2)} - q.y; if (under > 0.) q.y = ${o.floor.toFixed(2)} + min(under * .34, 1.4) * exp(-under * .12); 
        return q + vec3(sin(t * 3. + s.x * 40.), .4 * t, cos(t * 2.6 + s.y * 40.)) * .16 * t; }
      void main(){ float life = ${o.life.toFixed(2)} * (.4 + .6 * seed.w), n = uT / life + seed.x, age = fract(n); vec4 s = fract(seed + floor(n) * vec4(.618, .383, .271, .137));
        vec3 from = ${o.from}, push = ${o.push}; float t = age * life; vec3 a = path(t, s, from, push), b = path(max(0., t - .05), s, from, push);
        vec4 A = viewMatrix * modelMatrix * vec4(a, 1.), B = viewMatrix * modelMatrix * vec4(b, 1.); vec2 d = A.xy - B.xy; float l = length(d); d = l > 1e-4 ? d / l : vec2(0., 1.);
        float wide = max(${o.size.toFixed(3)} * (1. - age * .6), -A.z * .0007); vec4 c = (A + B) * .5; c.xy += d * position.y * (l * .5 + wide) + vec2(d.y, -d.x) * position.x * wide;
        vQ = position.xy; vC = blackbody(mix(2300., 950., pow(age, .7))) * (.7 + .6 * sin(uT * 60. * s.z + s.x * 9.)) * smoothstep(1., .8, age) * step(seed.z, uGo); gl_Position = uGo > 0. ? projectionMatrix * c : vec4(2., 2., 2., 1.); }`,
    fragmentShader: `varying vec2 vQ; varying vec3 vC; void main(){ float r = length(vQ); gl_FragColor = vec4(vC * smoothstep(1., .1, r), 1.); ${TONE} }`,
  }));
  m.frustumCulled = false;
  return m;
}

// ---------- ropes ----------
type Rope = { a: THREE.Vector3; b: THREE.Vector3; /** 0 when the far end hangs free */ held: number; length: number; now: THREE.Vector3[]; was: THREE.Vector3[] };

/** Hanging cables: chains of points that keep their spacing, pulled by gravity, wind and whatever holds the ends. */
export class Ropes {
  readonly list: Rope[] = [];
  readonly mesh: THREE.InstancedMesh;
  private d = new THREE.Vector3();
  private left = 0;
  constructor(count: number, private nodes: number, radius: number, material: THREE.Material) {
    this.mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(radius, radius, 1, 6, 1, true), material, count * (nodes - 1));
    this.mesh.frustumCulled = false;
  }
  add(a: THREE.Vector3, b: THREE.Vector3, slack: number) {
    const make = () => Array.from({ length: this.nodes }, (_, i) => a.clone().lerp(b, i / (this.nodes - 1)));
    const rope = { a: a.clone(), b: b.clone(), held: 1, length: a.distanceTo(b) * slack, now: make(), was: make() };
    this.list.push(rope);
    return rope;
  }
  /** Fixed steps keep the swing the same at any frame rate. */
  step(dt: number, wind: (at: THREE.Vector3, out: THREE.Vector3) => void) {
    this.left = Math.min(this.left + dt, 0.05);
    for (; this.left >= 1 / 90; this.left -= 1 / 90) for (const r of this.list) this.tick(r, wind);
    let k = 0;
    for (const r of this.list) for (let i = 0; i < this.nodes - 1; i++) {
      const a = r.now[i]!, b = r.now[i + 1]!;
      this.d.subVectors(b, a);
      const l = this.d.length();
      quat.setFromUnitVectors(UP, this.d.divideScalar(l || 1));
      this.mesh.setMatrixAt(k++, mat4.compose(mid.addVectors(a, b).multiplyScalar(0.5), quat, size.set(1, l * 1.04, 1)));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  settle(wind: (at: THREE.Vector3, out: THREE.Vector3) => void) { for (let i = 0; i < 240; i++) for (const r of this.list) this.tick(r, wind); }
  private tick(r: Rope, wind: (at: THREE.Vector3, out: THREE.Vector3) => void) {
    const n = this.nodes, gap = r.length / (n - 1), h = 1 / 90, { d } = this;
    for (let i = 0; i < n; i++) {
      const q = r.now[i]!, o = r.was[i]!;
      wind(q, d);
      d.y -= 9.81;
      const x = q.x, y = q.y, z = q.z;
      q.set(x + (x - o.x) * 0.992 + d.x * h * h, y + (y - o.y) * 0.992 + d.y * h * h, z + (z - o.z) * 0.992 + d.z * h * h);
      o.set(x, y, z);
    }
    for (let pass = 0; pass < 10; pass++) {
      r.now[0]!.copy(r.a);
      if (r.held > 0) r.now[n - 1]!.lerp(r.b, r.held);
      for (let i = 0; i < n - 1; i++) {
        const a = r.now[i]!, b = r.now[i + 1]!;
        d.subVectors(b, a);
        const l = d.length() || 1e-6;
        d.multiplyScalar(((l - gap) / l) * 0.5);
        a.add(d);
        b.sub(d);
      }
    }
    r.now[0]!.copy(r.a);
  }
}
const UP = new THREE.Vector3(0, 1, 0), quat = new THREE.Quaternion(), mat4 = new THREE.Matrix4(), mid = new THREE.Vector3(), size = new THREE.Vector3();

/** Shake from layered noise that grows with the square of the load, so small loads barely tremble. */
export const shake = (t: number, load: number, k = 0.012) => {
  const s = k * load * load;
  return { x: s * (Math.sin(t * 31.7) * 0.5 + Math.sin(t * 53.1 + 1) * 0.3 + Math.sin(t * 17.3 + 4) * 0.4), y: s * (Math.sin(t * 37.9 + 2) * 0.5 + Math.sin(t * 61.3) * 0.3 + Math.sin(t * 14.1 + 3) * 0.4), roll: s * 0.6 * Math.sin(t * 23.3 + 5) };
};

/** Widen the lens for a moment of force. */
export function punch(cam: THREE.PerspectiveCamera, degrees: number, roll = 0) {
  if (Math.abs(degrees) < 0.01 && Math.abs(roll) < 1e-5) return;
  cam.fov += degrees;
  cam.rotateZ(roll);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
}
