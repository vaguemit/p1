/** Shared parts for the three.js acts: renderer, grading pass, camera rail, loading and clean-up. */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { Tier } from "@/stage/tier";
import { keepCanvas, unseen } from "@/stage/surface";
import { readAway } from "./files";

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Smooth 0..1 ramp between two progress marks. */
export const ramp = (x: number, a: number, b: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Rises between a..b, falls between c..d. */
export const window4 = (x: number, ...[a,b,c,d]: [number,number,number,number]) => ramp(x, a, b) * (1 - ramp(x, c, d));
/** Seeded random, so every visit grows the same field. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Renderers that outlive their scene, with the clean-up each scene leaves behind. */
const shared = new WeakMap<HTMLCanvasElement, THREE.WebGLRenderer>();
const leaving = new WeakMap<THREE.WebGLRenderer, () => void>();
const pmrems = new WeakMap<THREE.WebGLRenderer, THREE.PMREMGenerator>();

export function makeRenderer(canvas: HTMLCanvasElement, tier: Tier, context: THREE.WebGLRendererParameters = { antialias: !tier.post, powerPreference: "high-performance" }) {
  let r = shared.get(canvas)!;
  if (r) {
    // The next scene must find every switch where a new renderer would have it.
    r.setRenderTarget(null);
    r.setClearColor(0x000000, 1);
    r.toneMappingExposure = 1;
    r.autoClear = true;
    r.clippingPlanes = [];
    r.shadowMap.enabled = false;
    r.shadowMap.autoUpdate = true;
    r.shadowMap.type = THREE.PCFShadowMap;
  } else {
    r = new THREE.WebGLRenderer({ ...context, canvas });
    // Reading compile logs waits for the driver; keep that for debugging.
    r.debug.checkShaderErrors = new URLSearchParams(location.search).get("debug") === "shaders";
    shared.set(canvas, r);
    held.set(r, new Set());
    // Two scenes can be alive at once, each on its own renderer, and a texture belongs to one of them only.
    const own = r, draw = r.render.bind(r);
    r.render = (scene, cam) => {
      [noiseTable.u.value, noiseTable.broad.value] = noises.get(own) ?? [null, null];
      draw(scene, cam);
    };
    // Out of sight, shaders wait here and are built one after another by shadersReady.
    const compile = r.compile.bind(r), queue: (() => void)[] = [];
    queues.set(r, queue);
    r.compile = (scene, cam, into = null) => {
      if (!unseen.has(canvas)) return compile(scene, cam, into);
      const target = own.getRenderTarget(), parts: THREE.Object3D[] = [];
      scene.traverse((o) => { if ((o as THREE.Mesh).material) parts.push(o); });
      for (const part of parts) queue.push(() => {
        const now = own.getRenderTarget(), children = part.children;
        own.setRenderTarget(target);
        part.children = [];
        compile(part, cam, into ?? (scene as THREE.Scene));
        part.children = children;
        own.setRenderTarget(now);
      });
      return new Set();
    };
  }
  noiseTable.on = tier.name !== "high";
  delete canvas.dataset.assets;
  if (new URLSearchParams(location.search).has("debug")) {
    const assets = new Set<string>();
    const record = (event: Event) => {
      assets.add((event as CustomEvent<string>).detail);
      canvas.dataset.assets = Array.from(assets).join(", ");
    };
    window.addEventListener("portfolio-model", record);
    leaving.set(r, () => window.removeEventListener("portfolio-model", record));
  }
  r.setPixelRatio(tier.dpr);
  r.toneMapping = tier.post ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  return r;
}

/** Shaders asked for by a scene nobody sees yet. */
const queues = new WeakMap<THREE.WebGLRenderer, (() => void)[]>();
/** While a scene is out of sight, leave the graphics chip to the one on show until it has caught up and drawn again. */
async function yieldChip(r: THREE.WebGLRenderer) {
  if (!unseen.has(r.domElement)) return;
  await caughtUp(r);
  await nextFrame();
}
async function buildQueued(r: THREE.WebGLRenderer) {
  const queue = queues.get(r);
  while (queue?.length && !r.getContext().isContextLost()) {
    const before = r.info.programs?.length ?? 0, since = performance.now();
    while (queue.length && (r.info.programs?.length ?? 0) === before && (performance.now() - since < 4 || !unseen.has(r.domElement))) queue.shift()!();
    if (!unseen.has(r.domElement)) continue;
    const fresh = r.info.programs?.slice(before);
    while (unseen.has(r.domElement) && fresh?.some((x) => !(x as unknown as { isReady(): boolean }).isReady())) await new Promise((next) => setTimeout(next, 12));
    await yieldChip(r);
  }
}

/** Resolve once the driver has finished every shader, without ever blocking on it. */
export async function shadersReady(r: THREE.WebGLRenderer, start = 0) {
  await buildQueued(r);
  // A lighting bake need only wait for programs it just submitted. The
  // scene and post-processing shaders can continue linking in parallel.
  const programs = r.info.programs?.slice(start);
  const pending = () => programs?.some((x) => !(x as unknown as { isReady(): boolean }).isReady());
  while (!r.getContext().isContextLost() && pending()) await new Promise((next) => setTimeout(next, 12));
}

/** Let the page draw a frame in the middle of long work. */
export const breathe = () => new Promise<void>((next) => setTimeout(next, 0));

/** As breathe, but for steps so long that only one fits in a frame. A hidden tab draws none, so it stops waiting. */
export const nextFrame = () => new Promise<void>((next) => {
  const late = setTimeout(next, 60);
  requestAnimationFrame(() => {
    clearTimeout(late);
    setTimeout(next, 0);
  });
});

/** Wait, without blocking the page, until the graphics chip has caught up with everything asked of it. */
async function caughtUp(r: THREE.WebGLRenderer) {
  const gl = r.getContext() as WebGL2RenderingContext;
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fence) return;
  gl.flush();
  do await new Promise((next) => setTimeout(next, 4));
  while (!gl.isContextLost() && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED);
  gl.deleteSync(fence);
}

/** Queue uploads during shader compilation. Limit first-draw fragment work while
 * exercising the actual target format, vertex layouts and material variants. */
export async function warmUp(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera, { into = null, skip = [] }: { into?: THREE.WebGLRenderTarget | null; skip?: THREE.Object3D[] } = {}) {
  const pictures = new Set<THREE.Texture>();
  const saved: [THREE.Object3D, number, boolean][] = [];
  scene.traverse((o) => {
    const own = (o as THREE.Mesh).material;
    if (!own) return;
    saved.push([o, o.layers.mask, o.frustumCulled]);
    if (skip.includes(o)) return;
    for (const m of Array.isArray(own) ? own : [own])
      for (const v of [...Object.values(m), ...Object.values((m as THREE.ShaderMaterial).uniforms ?? {}).map((u) => u?.value)])
        if (v instanceof THREE.Texture && !v.isRenderTargetTexture && v.image) pictures.add(v);
  });
  let since = performance.now();
  for (const t of Array.from(pictures)) {
    r.initTexture(t);
    await yieldChip(r);
    if (performance.now() - since > 8) {
      await breathe();
      since = performance.now();
    }
  }
  await shadersReady(r);
  const draw = (some: Set<THREE.Object3D>) => {
    const viewport = r.getViewport(new THREE.Vector4());
    const original = r.getRenderTarget();
    try {
      for (const [o] of saved) {
        o.layers.mask = some.has(o) ? cam.layers.mask : 0;
        o.frustumCulled = false;
      }
      r.setRenderTarget(into);
      r.setViewport(0, 0, 64, 64);
      r.render(scene, cam);
    } finally {
      r.setViewport(viewport);
      r.setRenderTarget(original);
      for (const [o, mask, culled] of saved) {
        o.layers.mask = mask;
        o.frustumCulled = culled;
      }
    }
  };
  const parts = saved.map(([o]) => o).filter((o) => !skip.includes(o));
  // The first draw of a part uploads it and finishes its shaders. Out of sight they go a few at a time, as many as the chip takes in its stride.
  let few = 1;
  while (parts.length && unseen.has(r.domElement) && !r.getContext().isContextLost()) {
    const from = performance.now();
    draw(new Set(parts.splice(0, few)));
    await caughtUp(r);
    few = performance.now() - from < 9 ? few * 2 : Math.max(1, few >> 1);
    await nextFrame();
  }
  if (parts.length) draw(new Set(parts));
}

/** Light a scene with the pre-filtered view of a small one. disposeAll frees the result. */
export async function lightFrom(r: THREE.WebGLRenderer, scene: THREE.Scene, from: THREE.Scene, blur = 0) {
  const start = r.info.programs?.length;
  let pm = pmrems.get(r);
  const hdr = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  r.setRenderTarget(hdr);
  r.compile(from, new THREE.PerspectiveCamera());
  if (!pm) pmrems.set(r, (pm = new THREE.PMREMGenerator(r)));
  // The generator would build its large filter shaders on first use and block until they are done.
  const inner = pm as unknown as { _setSize?(n: number): void; _allocateTargets?(): THREE.WebGLRenderTarget; _ggxMaterial?: THREE.Material | null; _blurMaterial?: THREE.Material | null };
  if (!inner._ggxMaterial && inner._setSize && inner._allocateTargets) {
    inner._setSize(256);
    inner._allocateTargets().dispose();
  }
  for (const m of [inner._ggxMaterial, blur ? inner._blurMaterial : null])
    if (m) r.compile(new THREE.Mesh(new THREE.BufferGeometry(), m), new THREE.OrthographicCamera());
  r.setRenderTarget(null);
  await shadersReady(r, start);
  if (unseen.has(r.domElement)) {
    // Each filter's first draw is the slow one: give it a frame of its own, on a single pixel.
    const eye = new THREE.OrthographicCamera(), sheet = new THREE.PlaneGeometry(2, 2);
    for (const m of [inner._ggxMaterial, blur ? inner._blurMaterial : null]) {
      if (!m) continue;
      const one = new THREE.Mesh(sheet, m);
      one.frustumCulled = false;
      r.setRenderTarget(hdr);
      r.render(one, eye);
      r.setRenderTarget(null);
      await yieldChip(r);
    }
    sheet.dispose();
  }
  const lit = pm.fromScene(from, blur, 0.1, 100);
  hdr.dispose();
  scene.environment = lit.texture;
  scene.userData.lit = lit;
}

/** Shader programs already kept for the next visit, by three's own cache key. */
const held = new WeakMap<THREE.WebGLRenderer, Set<string>>();
/** The materials that own them. Meshes share materials, so one can be retired several times. */
const owners = new WeakSet<THREE.Material>();

/**
 * Let go of a material but keep one copy of each shader it compiled. Deleting programs stalls some
 * drivers for seconds, and a kept one is ready at once when the visitor scrolls back.
 */
export function retire(r: THREE.WebGLRenderer, m: THREE.Material) {
  if (owners.has(m)) return;
  const mine = r.properties.get(m) as Record<string, unknown> & { programs?: Map<string, unknown> };
  const keys = held.get(r);
  const fresh = keys && mine.programs ? Array.from(mine.programs.keys()).filter((k) => !keys.has(k)) : [];
  if (!keys || !fresh.length) return m.dispose();
  for (const k of fresh) keys.add(k);
  owners.add(m);
  // The material stays behind only as the owner of its shaders: drop everything heavy it points to.
  const bag = m as unknown as Record<string, unknown>;
  for (const k of Object.keys(bag)) if (bag[k] instanceof THREE.Texture) bag[k] = null;
  if ((m as THREE.ShaderMaterial).isShaderMaterial) (m as THREE.ShaderMaterial).uniforms = {};
  m.onBeforeCompile = () => {};
  mine.uniforms = mine.uniformsList = mine.envMap = mine.environment = null;
}

/** Draw one full-screen quad into a texture, waiting for its shader without blocking the page. */
export async function bake(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, quad: THREE.Mesh) {
  const scene = new THREE.Scene(), cam = new THREE.Camera();
  scene.add(quad);
  r.setRenderTarget(target);
  const start = r.info.programs?.length;
  r.compile(scene, cam);
  r.setRenderTarget(null);
  await shadersReady(r, start);
  r.setRenderTarget(target);
  r.render(scene, cam);
  r.setRenderTarget(null);
  quad.geometry.dispose();
  retire(r, quad.material as THREE.Material);
}

const gradeFrag = /* glsl */ `
  // These render targets have only level zero. Explicit LOD lets the
  // driver skip fetches inside divergent branches (blur, occlusion, rays).
  vec4 sampleRT(sampler2D tex, vec2 uv){ return textureLod(tex, uv, 0.); }
  uniform sampler2D tColor, tBloom, tDepth, tNear, tGlow, tHalo;
  uniform float uOcclude, uBounce, uShutter, uAberration, uBend, uHalation, uFlare, uRays, uMirage;
  uniform vec2 uRaysAt; uniform vec4 uHaze[3]; uniform vec4 uMover[2]; uniform mat4 uMoved[2], uWorld, uWas; uniform vec3 uDrift;
  uniform float uBloom, uTime, uExposure, uVignette, uGrain, uFade, uSat, uFocus, uAperture, uNear, uFar, uStreak;
  uniform vec3 uLift, uGain, uFadeColor;
  uniform vec2 uRes, uStreakAt;
  varying vec2 vUv;
  float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float viewZ(vec2 uv){ float d = sampleRT(tDepth, uv).x; return uNear * uFar / (uFar - d * (uFar - uNear)); }
  vec3 aces(vec3 v){
    v = mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777) * v;
    v = (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .4329510) + .238081);
    return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602) * v, 0., 1.);
  }
  // Air of uneven density bends light. Sources sit at a screen position and a depth; nearer things stay sharp.
  vec2 shimmer(vec2 uv, float z){
    float m = uMirage * smoothstep(45., 150., z) * (1. - smoothstep(420., 800., z)); vec2 a = vec2(uRes.x / uRes.y, 1.);
    for (int i = 0; i < 3; i++) if (uHaze[i].z > .0001) { vec2 d = (uv - uHaze[i].xy) * a / uHaze[i].z; m += abs(uHaze[i].w) * exp(-dot(d, d) * 1.6); }
    if (m < .002) return vec2(0.);
    vec2 q = uv * a * 90.; q.y -= uTime * 9.; q.x += sin(q.y * .31) * 1.7;
    vec2 i = floor(q), f = q - i; f = f * f * (3. - 2. * f); vec4 h = vec4(hash(i), hash(i + vec2(1., 0.)), hash(i + vec2(0., 1.)), hash(i + 1.));
    return m * .0015 * vec2(mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y) - .5, mix(mix(h.y, h.z, f.x), mix(h.w, h.x, f.x), f.y) - .5);
  }
  // Where this point of the world was one shutter ago, following whichever body it belongs to.
  vec2 smear(vec2 uv, float d){
    vec4 w = uWorld * vec4(vec3(uv, d) * 2. - 1., 1.); w /= w.w; vec4 b = vec4(w.xyz - uDrift, 1.);
    for (int i = 0; i < 2; i++) if (uMover[i].w > 0. && distance(w.xyz, uMover[i].xyz) < uMover[i].w) { b = uMoved[i] * w; break; }
    b = uWas * b; if (b.w <= 0.) return vec2(0.);
    vec2 v = (uv - (b.xy / b.w * .5 + .5)) * uShutter; float l = length(v); return l > .022 ? v * .022 / l : v;
  }
  // Occlusion and bounced light were gathered at half size. Mix the four nearest that lie on the same surface.
  vec4 around(vec2 uv, float z){
    vec4 s = vec4(0.); float w = 0.; vec2 e = 2.2 / uRes;
    float inv = 1. / (z * .02 + .05);
    #pragma unroll_loop_start
    for ( int i = 0; i < 4; i ++ ) {
      {
        vec2 p = uv + e * (vec2(UNROLLED_LOOP_INDEX & 1, UNROLLED_LOOP_INDEX >> 1) * 2. - 1.);
        float k = .002 + max(0., 1. - abs(viewZ(p) - z) * inv);
        s += sampleRT(tNear, p) * k;
        w += k;
      }
    }
    #pragma unroll_loop_end
    return s / w;
  }
  float coc(float z){ return clamp(abs(z - uFocus) / z * uAperture, 0., 1.); }
  #ifdef AIRMAP
  uniform sampler2D tMist;
  // Fog was marched at half size. Blend the nearest texels by place, and only across the same surface.
  // Past 170 m the march has ended, so everything further counts as one depth.
  vec4 airAt(vec2 uv, float z){
    vec2 size = vec2(textureSize(tMist, 0)), q = uv * size - .5, f = fract(q); vec4 s = vec4(0.); float w = 0.;
    z = min(z, 170.); float inv = 1. / (z * .06 + .15);
    #pragma unroll_loop_start
    for ( int i = 0; i < 4; i ++ ) {
      {
        vec2 o = vec2(UNROLLED_LOOP_INDEX & 1, UNROLLED_LOOP_INDEX >> 1), p = (floor(q) + o + .5) / size, m = mix(1. - f, f, o);
        float k = (m.x * m.y + .02) * (.004 + max(0., 1. - abs(min(viewZ(p), 170.) - z) * inv));
        s += sampleRT(tMist, p) * k;
        w += k;
      }
    }
    #pragma unroll_loop_end
    return s / w;
  }
  #elif defined(FOG)
    FOGCODE
  #endif
  void main(){
    vec2 off = vUv - .5; float rim = dot(off, off);
    // a real lens bows straight lines very slightly outwards
    vec2 at = .5 + off * (1. + uBend * rim) / (1. + uBend * .5);
    float raw = sampleRT(tDepth, at).x, zv = uNear * uFar / (uFar - raw * (uFar - uNear));
    vec2 wob = vec2(0.);
    if (uMirage > 0. || uHaze[0].z + uHaze[1].z + uHaze[2].z > 0.) wob = shimmer(at, zv);
    at += wob;
    vec3 c = sampleRT(tColor, at).rgb, first = c;
    if (uShutter > 0.) {
      vec2 v = smear(at, raw);
      if (dot(v * uRes, v * uRes) > 1.44) { float j = hash(gl_FragCoord.xy + fract(uTime) * 37.); vec3 s = vec3(0.); for (int i = 0; i < SMEAR; i++) s += sampleRT(tColor, at - v * ((float(i) + j) / float(SMEAR) - .5)).rgb; c = s / float(SMEAR); }
    }
    #ifdef DOF
    if (uAperture > .001) {
      float z0 = viewZ(at), r0 = coc(z0);
      vec3 s = c; float w = 1.;
      float a0 = hash(gl_FragCoord.xy) * 6.2831;
      for (int i = 1; i < 23; i++) {
        float fi = float(i), a = a0 + fi * 2.39996, rad = sqrt(fi / 22.);
        vec2 uv = at + vec2(cos(a), sin(a)) * rad * 15. / uRes * (uRes.y / 900.);
        float z = viewZ(uv), r = coc(z);
        float k = z < z0 - .4 ? r : min(r, r0);
        float in_ = smoothstep(rad - .12, rad + .12, k + .001);
        // a broken value on one edge sample must not be spread over the whole blur
        vec3 t = min(max(sampleRT(tColor, uv).rgb, 0.), 400.); if (t.r + t.g + t.b <= 0.) in_ = 0.;
        s += t * in_; w += in_;
      }
      c = s / w;
    }
    #endif
    // glass bends blue more than red, and only towards the edge of the frame
    if (uAberration > 0.) { vec2 s = off * rim * uAberration; c.r = max(0., c.r + sampleRT(tColor, at + s).r - first.r); c.b = max(0., c.b + sampleRT(tColor, at - s).b - first.b); }
    if (uOcclude > 0. && raw < 1.) {
      vec4 n = around(at, zv); c *= mix(1., n.a, uOcclude);
      c += c / (dot(c, vec3(.3, .6, .1)) + .12) * n.rgb * uBounce;
    }
    #ifdef FOG
      float za = all(equal(wob,vec2(0.))) ? zv : viewZ(at);
      #ifdef AIRMAP
      vec4 air = airAt(at, za);
      #else
      vec4 air = volume(at, za, hash(gl_FragCoord.xy + fract(uTime) * 61.));
      #endif
      c = c * air.a + air.rgb;
    #endif
    if (uStreak > .001) {
      vec2 d = (vUv - uStreakAt) * uStreak; vec3 s = c; float j = hash(gl_FragCoord.xy + uTime);
      for (int i = 1; i < 9; i++) s += sampleRT(tColor, vUv - d * (float(i) + j - .5) / 8.).rgb;
      c = s / 9.;
    }
    #ifdef COMBINED_GLOW
    c += sampleRT(tBloom, at).rgb;
    #else
    c += sampleRT(tBloom, at).rgb * uBloom;
    // Light that goes through the film, bounces off its back and returns through the red layer.
    c += sampleRT(tGlow, at).rgb * vec3(1., .26, .07) * uHalation;
    if (uFlare > 0.) {
      vec3 g = vec3(0.);
      for (int i = 0; i < 4; i++) { float k = -(.35 + .42 * float(i)); vec2 p = .5 + off * k, e = p - .5; vec3 h = sampleRT(tHalo, p).rgb; g += min(h, 2.) * smoothstep(.5, .1, length(e)) * (i == 0 ? vec3(.5, .8, 1.) : i == 1 ? vec3(1., .72, .4) : i == 2 ? vec3(.45, 1., .8) : vec3(.9, .5, 1.)); }
      vec2 ring = normalize(off + 1e-5) * .42; g += min(sampleRT(tHalo, .5 - off + ring * .9).rgb, 2.) * vec3(1., .8, .6) * smoothstep(.12, 0., abs(length(off * vec2(uRes.x / uRes.y, 1.)) - .46)) * .6;
      c += g * uFlare;
    }
    if (uRays > .001) {
      vec2 d = (uRaysAt - at) * .85 / 12.; vec3 s = vec3(0.); float j = hash(gl_FragCoord.xy + 3.), k = 1.;
      for (int i = 0; i < 12; i++) { s += min(sampleRT(tGlow, at + d * (float(i) + j)).rgb, 3.) * k; k *= .9; }
      c += s / 12. * uRays;
    }
    #endif
    #ifdef COMBINED_GLOW
    c *= vec3(1.0054, 1.0054, 1.0108); // the average of what the packed picture buffer rounds down
    #endif
    c = aces(c * uExposure / .6);
    c = c * uGain + uLift * (1. - c);
    float l = dot(c, vec3(.2126, .7152, .0722));
    c = mix(vec3(l), c, uSat);
    vec2 q = (vUv - .5) * vec2(uRes.x / uRes.y, 1.) / max(1., uRes.x / uRes.y * .72);
    c *= mix(1., smoothstep(1.05, .25, length(q)), uVignette);
    c = mix(c, uFadeColor, uFade);
    c = mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c));
    // film grain doubles as dither, so slow gradients never band
    float g = hash(gl_FragCoord.xy + fract(uTime) * 517.) + hash(gl_FragCoord.xy + fract(uTime + .37) * 911.) - 1.;
    c += g * (uGrain * (1. - uFade) + 1. / 255.);
    gl_FragColor = vec4(c, 1.);
  }`;

/**
 * Half-size gather from the depth buffer: how closed-in each point is, the colour its neighbours throw on
 * it, and whether anything stands between it and the sun over the last stretch.
 */
const nearFrag = /* glsl */ `
  uniform sampler2D tColor, tDepth; uniform float uNear, uFar, uReach, uSunLen; uniform vec4 uLens; uniform vec3 uSunV; uniform vec2 uRes;
  varying vec2 vUv;
  float zAt(vec2 uv){ float d = texture2D(tDepth, uv).x; return uNear * uFar / (uFar - d * (uFar - uNear)); }
  vec3 pos(vec2 uv, float z){ return vec3((uv * 2. - 1. + uLens.zw) * uLens.xy * z, -z); }
  void main(){
    float z = zAt(vUv); if (z > uFar * .98 || z > uReach * 220.) { gl_FragColor = vec4(0., 0., 0., 1.); return; }
    vec2 e = 1. / uRes; vec3 P = pos(vUv, z);
    // the normal from whichever neighbour lies on the same surface
    float l = zAt(vUv - vec2(e.x, 0.)), r = zAt(vUv + vec2(e.x, 0.)), b = zAt(vUv - vec2(0., e.y)), t = zAt(vUv + vec2(0., e.y));
    vec3 dx = abs(l - z) < abs(r - z) ? P - pos(vUv - vec2(e.x, 0.), l) : pos(vUv + vec2(e.x, 0.), r) - P;
    vec3 dy = abs(b - z) < abs(t - z) ? P - pos(vUv - vec2(0., e.y), b) : pos(vUv + vec2(0., e.y), t) - P;
    vec3 N = normalize(cross(dx, dy));
    float j = fract(52.9829189 * fract(dot(floor(mod(gl_FragCoord.xy, 4.)), vec2(.06711056, .00583715) * 97.))), size = min(uReach / (z * uLens.y) * .5, .16);
    float shut = 0.; vec3 light = vec3(0.);
    for (int i = 0; i < TAPS; i++) {
      float f = (float(i) + j) / float(TAPS), a = f * 6.2831853 * 3. + j * 6.2831853;
      vec2 uv = vUv + vec2(cos(a) * uLens.y / uLens.x, sin(a)) * size * (f + .04); float q = zAt(uv);
      vec3 v = pos(uv, q) - P; float d2 = dot(v, v), k = max(0., 1. - d2 / (uReach * uReach)); k *= max(0., dot(v, N) - z * .0022) / sqrt(d2 + 1e-5);
      shut += k; if (k > 0.) light += min(textureLod(tColor, uv, 0.).rgb, 3.) * k;
    }
    float open = 1. - min(shut * 1.7 / float(TAPS), .85), fade = 1. - smoothstep(uReach * 90., uReach * 220., z);
    if (uSunLen > 0. && dot(N, uSunV) > .04) {
      float hit = 0.;
      for (int i = 0; i < STEPS; i++) {
        float f = (float(i) + .35 + j) / float(STEPS); vec3 q = P + N * z * .003 + uSunV * uSunLen * f * f; if (q.z > -uNear) break;
        vec2 uv = (q.xy / (uLens.xy * -q.z) - uLens.zw) * .5 + .5; if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.) break;
        float gap = -q.z - zAt(uv); if (gap > z * .002 && gap < uSunLen * .5) { hit = 1. - f * .7; break; }
      }
      open *= 1. - .5 * hit;
    }
    gl_FragColor = vec4(light / float(TAPS) * fade, mix(1., open, fade));
  }`;

/** The same fog march at half size, for graphics built into the processor. */
const airFrag = /* glsl */ `
  uniform sampler2D tDepth; uniform float uTime, uNear, uFar; varying vec2 vUv;
  FOGCODE
  void main(){
    float d = textureLod(tDepth, vUv, 0.).x, z = uNear * uFar / (uFar - d * (uFar - uNear));
    // evenly spread offsets: four neighbours together sample the ray at four depths
    float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * mod(floor(uTime * 60.), 64.), vec2(.06711056, .00583715))));
    gl_FragColor = volume(vUv, z, j);
  }`;

/** HDR render, bloom, optional depth of field, then one filmic grade. */
const spot = new THREE.Vector3(), vp = new THREE.Matrix4();
// A renderer lives across chapter changes. Hand its largest allocations
// straight to the next grade, never to a different or interrupted context.
const gradeBuffers = new WeakMap<THREE.WebGLRenderer, {
  rt: THREE.WebGLRenderTarget; bloom: UnrealBloomPass; near: THREE.WebGLRenderTarget;
}>();
export class Grade {
  readonly u: Record<string, THREE.IUniform>;
  private rt: THREE.WebGLRenderTarget;
  private bloom: UnrealBloomPass;
  private quad: FullScreenQuad;
  private black: THREE.Texture;
  private flat: FullScreenQuad | null = null;
  private gather: { rt: THREE.WebGLRenderTarget; quad: FullScreenQuad; u: Record<string, THREE.IUniform> } | null = null;
  private fog: boolean;
  private air: { rt: THREE.WebGLRenderTarget; quad: FullScreenQuad } | null = null;
  private was = { vp: new THREE.Matrix4(), t: -1, bodies: [new THREE.Matrix4(), new THREE.Matrix4()] };
  /** Direction to the sun in the world, for short shadows cast from the depth buffer. */
  sun: THREE.Vector3 | null = null;
  /** Bodies that travel on their own, with the radius around each that travels along. */
  movers: { body: THREE.Object3D; r: number }[] = [];

  /** fog.glsl must define vec4 volume(vec2 uv, float viewDepth, float jitter): light added, and how much of the scene survives. */
  constructor(private r: THREE.WebGLRenderer, private tier: Tier, fog?: { glsl: string; uniforms: Record<string, THREE.IUniform> }) {
    this.fog = !!fog;
    const previous = gradeBuffers.get(r);
    gradeBuffers.delete(r);
    const depth = previous?.rt.depthTexture ?? new THREE.DepthTexture(4, 4);
    depth.type = THREE.FloatType;
    // Graphics built into a processor share memory with everything else. Eleven-bit floats hold the same
    // range in half the space; what they round away is put back in the grade, and is finer than the grain.
    const packed = tier.name === "mid";
    this.rt = previous?.rt ?? new THREE.WebGLRenderTarget(4, 4, {
      type: packed ? THREE.UnsignedInt101111Type : THREE.HalfFloatType,
      format: packed ? THREE.RGBFormat : THREE.RGBAFormat,
      samples: tier.name === "high" ? 4 : 2,
      depthTexture: depth,
    });
    this.bloom = previous?.bloom ?? new UnrealBloomPass(new THREE.Vector2(4, 4), 1, 0.55, 1.0);
    // The eleven bloom targets only receive fullscreen draws. No depth attachment
    // is needed to preserve the Gaussian kernels or the HDR colour format.
    const targets = this.bloom as unknown as {
      renderTargetBright: THREE.WebGLRenderTarget;
      renderTargetsHorizontal: THREE.WebGLRenderTarget[];
      renderTargetsVertical: THREE.WebGLRenderTarget[];
    };
    for (const target of [targets.renderTargetBright, ...targets.renderTargetsHorizontal, ...targets.renderTargetsVertical])
      target.depthBuffer = false;
    // The pass ends by adding its result to the picture. The grade does that itself, and even an
    // invisible draw there would make the driver resolve the whole anti-aliased buffer again.
    const { _fsQuad: sheet, blendMaterial } = this.bloom as unknown as { _fsQuad: FullScreenQuad; blendMaterial: THREE.Material };
    const draw = sheet.render.bind(sheet);
    if (!previous) sheet.render = (to) => { if (sheet.material !== blendMaterial) draw(to); };
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    this.black.needsUpdate = true;
    this.u = {
      tColor: { value: this.rt.texture },
      tBloom: { value: this.black },
      tDepth: { value: depth },
      uBloom: { value: 0.35 },
      uTime: { value: 0 },
      uExposure: { value: 1 },
      uVignette: { value: 0.45 },
      uGrain: { value: 0.022 },
      uFade: { value: 0 },
      uFadeColor: { value: new THREE.Color(0, 0, 0) },
      uSat: { value: 1 },
      uLift: { value: new THREE.Color(0, 0, 0) },
      uGain: { value: new THREE.Color(1, 1, 1) },
      uFocus: { value: 10 },
      uAperture: { value: 0 },
      uNear: { value: 0.1 },
      uFar: { value: 100 },
      uStreak: { value: 0 },
      uStreakAt: { value: new THREE.Vector2(0.5, 0.5) },
      uRes: { value: new THREE.Vector2(4, 4) },
      tNear: { value: this.black }, tGlow: { value: this.black }, tHalo: { value: this.black },
      uOcclude: { value: 0.85 }, uBounce: { value: 0.35 },
      uShutter: { value: 0 }, uWorld: { value: new THREE.Matrix4() }, uWas: { value: new THREE.Matrix4() }, uDrift: { value: new THREE.Vector3() },
      uMover: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uMoved: { value: [new THREE.Matrix4(), new THREE.Matrix4()] },
      uAberration: { value: 0.0045 }, uBend: { value: 0.02 }, uHalation: { value: 0.05 }, uFlare: { value: 0 },
      uRays: { value: 0 }, uRaysAt: { value: new THREE.Vector2(0.5, 0.5) }, uMirage: { value: 0 },
      uHaze: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
    };
    if (tier.post) {
      const rt = previous?.near ?? new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
      const u = { tColor: this.u.tColor!, tDepth: this.u.tDepth!, uNear: this.u.uNear!, uFar: this.u.uFar!, uReach: { value: 1 }, uSunLen: { value: 0 }, uLens: { value: new THREE.Vector4() }, uSunV: { value: new THREE.Vector3() }, uRes: { value: new THREE.Vector2() } };
      this.gather = { rt, u, quad: new FullScreenQuad(new THREE.ShaderMaterial({
        uniforms: u, defines: tier.name === "high" ? { TAPS: 14, STEPS: 9 } : { TAPS: 7, STEPS: 5 }, depthTest: false, depthWrite: false, toneMapped: false,
        vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }", fragmentShader: nearFrag,
      })) };
      this.u.tNear!.value = rt.texture;
    }
    // The glow and halo inputs are 1/8 and 1/16 of the viewport. Integrate
    // them in the existing 1/4 bloom composite, before the final lens warp.
    // Double the radial samples to avoid introducing coarse jitter.
    const combined = tier.name === "mid";
    if (combined) {
      const { compositeMaterial: composite } = this.bloom as unknown as { compositeMaterial: THREE.ShaderMaterial };
      for (const key of ["uBloom","uHalation","uRays","uRaysAt","uFlare","uRes"])
        composite.uniforms[key] = this.u[key]!;
      if (!previous) {
        composite.fragmentShader = `
          uniform float uBloom, uHalation, uRays, uFlare;
          uniform vec2 uRaysAt, uRes;
        ` + composite.fragmentShader.replace("float bloomAlpha =", `
          vec3 c = bloom*uBloom + texture2D(blurTexture2,vUv).rgb*vec3(1.,.26,.07)*uHalation;
          vec2 off = vUv-.5;
    if (uFlare > 0.) {
      vec3 g = vec3(0.);
      for (int i = 0; i < 4; i++) { float k = -(.35 + .42 * float(i)); vec2 p = .5 + off * k, e = p - .5; vec3 h = texture2D(blurTexture3, p).rgb; g += min(h, 2.) * smoothstep(.5, .1, length(e)) * (i == 0 ? vec3(.5, .8, 1.) : i == 1 ? vec3(1., .72, .4) : i == 2 ? vec3(.45, 1., .8) : vec3(.9, .5, 1.)); }
      vec2 ring = normalize(off + 1e-5) * .42; g += min(texture2D(blurTexture3, .5 - off + ring * .9).rgb, 2.) * vec3(1., .8, .6) * smoothstep(.12, 0., abs(length(off * vec2(uRes.x / uRes.y, 1.)) - .46)) * .6;
      c += g * uFlare;
    }
          if (uRays > .001) {
            vec2 d = (uRaysAt-vUv)*(.85/24.);
            vec3 s = vec3(0.);
            float k = 1.;
            for (int i=0; i<24; i++) {
              s += min(texture2D(blurTexture2,vUv+d*(float(i)+.5)).rgb,3.)*k;
              if ((i & 1)==1) k *= .9;
            }
            c += s*(uRays/24.);
          }
          bloom = c;
          float bloomAlpha =
        `);
      }
    }
    if (fog && combined) {
      const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      this.air = { rt, quad: new FullScreenQuad(new THREE.ShaderMaterial({
        uniforms: { ...fog.uniforms, tDepth: this.u.tDepth!, uTime: this.u.uTime!, uNear: this.u.uNear!, uFar: this.u.uFar! },
        vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
        fragmentShader: airFrag.replace("FOGCODE", () => fog.glsl), depthTest: false, depthWrite: false, toneMapped: false,
      })) };
      this.u.tMist = { value: rt.texture };
    }
    const mat = new THREE.ShaderMaterial({
      uniforms: fog ? Object.assign(this.u, fog.uniforms) : this.u,
      defines: { ...(combined ? { COMBINED_GLOW: "" } : {}), SMEAR: tier.name === "high" ? 9 : 6, ...(tier.dof ? { DOF: "" } : {}), ...(fog ? { FOG: "" } : {}), ...(this.air ? { AIRMAP: "" } : {}) },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
      fragmentShader: gradeFrag.replace("FOGCODE", () => fog?.glsl ?? ""),
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.quad = new FullScreenQuad(mat);
    if (!tier.post) {
      // cheap path still needs the fades between acts
      this.flat = new FullScreenQuad(
        new THREE.ShaderMaterial({
          uniforms: { uFade: this.u.uFade!, uFadeColor: this.u.uFadeColor! },
          vertexShader: "void main(){ gl_Position = vec4(position.xy, 0., 1.); }",
          fragmentShader: "uniform float uFade; uniform vec3 uFadeColor; void main(){ gl_FragColor = vec4(uFadeColor, uFade); }",
          transparent: true,
          depthTest: false,
          depthWrite: false,
        }),
      );
    }
  }

  /** Start compiling a scene's shaders in the form they take when drawn into an HDR buffer. */
  compileHDR(scene: THREE.Object3D, cam: THREE.Camera, into: THREE.Scene | null = null) {
    const was = this.r.getRenderTarget();
    this.r.setRenderTarget(this.rt);
    this.r.compile(scene, cam, into);
    this.r.setRenderTarget(was);
  }

  private postPrepared = false;

  /** Start compiling everything a frame needs, exactly as the frame will use it. Follow with shadersReady. */
  prepare(scene: THREE.Scene, cam: THREE.Camera) {
    const { r } = this;
    if (!this.tier.post) {
      r.setRenderTarget(null);
      r.compile(scene, cam);
      return;
    }
    this.compileHDR(scene, cam);
    this.preparePost(cam);
  }

  preparePost(cam: THREE.Camera) {
    if (!this.tier.post) return;
    const r = this.r;
    // The scene gains meshes during loading. The fixed post stack does not.
    if (this.postPrepared) return;
    this.postPrepared = true;
    const sheet = (mats: THREE.Material[]) => {
      const s = new THREE.Scene(), g = new THREE.PlaneGeometry(2, 2);
      for (const m of mats) s.add(new THREE.Mesh(g, m));
      return s;
    };
    const b = this.bloom as unknown as { materialHighPassFilter: THREE.Material; separableBlurMaterials: THREE.Material[]; compositeMaterial: THREE.Material };
    this.compileHDR(sheet([b.materialHighPassFilter, ...b.separableBlurMaterials, b.compositeMaterial, this.gather!.quad.material as THREE.Material, ...(this.air ? [this.air.quad.material as THREE.Material] : [])]), cam);
    r.setRenderTarget(null);
    r.compile(sheet([this.quad.material as THREE.Material]), cam);
  }

  /** Compile the effects and upload the scene before the first live draw. */
  async warm(scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    await readyNoise(this.r);
    // A single traversal also compiles invisible meshes and all material slots.
    this.prepare(scene, cam);
    await warmUp(this.r, scene, cam, { into: this.tier.post ? this.rt : null });
    // The real first frame runs behind the curtain. An empty render here
    // would resolve MSAA and run every effect at full size a second time.
    await caughtUp(this.r);
  }

  resize(w: number, h: number) {
    const d = this.tier.dpr;
    this.rt.setSize(Math.round(w * d), Math.round(h * d));
    this.bloom.setSize(Math.round((w * d) / 2), Math.round((h * d) / 2));
    (this.u.uRes!.value as THREE.Vector2).set(w * d, h * d);
    this.gather?.rt.setSize(Math.round((w * d) / 2), Math.round((h * d) / 2));
    this.air?.rt.setSize(Math.round((w * d) / 2), Math.round((h * d) / 2));
    (this.gather?.u.uRes!.value as THREE.Vector2 | undefined)?.set(w * d, h * d);
  }

  /** Bend the air around a point: reach is its radius in metres, strength about 0 to 3. */
  haze(i: number, cam: THREE.PerspectiveCamera, at: THREE.Vector3, [reach, strength]: [number, number]) {
    const v = this.u.uHaze!.value[i] as THREE.Vector4, z = -spot.copy(at).applyMatrix4(cam.matrixWorldInverse).z;
    if (strength < 0.01 || z < 0.5) return v.set(0, 0, 0, 0);
    spot.applyMatrix4(cam.projectionMatrix);
    return v.set(spot.x * 0.5 + 0.5, spot.y * 0.5 + 0.5, (reach * cam.projectionMatrix.elements[5]!) / z / 2, strength);
  }

  /** Point the light shafts and lens ghosts at a far light, fading as it leaves the frame. */
  shine(cam: THREE.PerspectiveCamera, dir: THREE.Vector3, rays: number, flare: number) {
    spot.copy(dir).multiplyScalar(cam.far * 0.5).add(cam.position).applyMatrix4(cam.matrixWorldInverse);
    const ahead = spot.z < 0;
    spot.applyMatrix4(cam.projectionMatrix);
    const k = ahead ? 1 - ramp(Math.max(Math.abs(spot.x), Math.abs(spot.y)), 0.9, 1.5) : 0;
    (this.u.uRaysAt!.value as THREE.Vector2).set(spot.x * 0.5 + 0.5, spot.y * 0.5 + 0.5);
    this.u.uRays!.value = rays * k;
    this.u.uFlare!.value = flare * k;
  }

  /** Follow the camera and the marked bodies from the last frame to this one. */
  private motion(cam: THREE.PerspectiveCamera, t: number) {
    const { was, u } = this, dt = t - was.t, live = was.t >= 0 && dt > 0.001 && dt < 0.1;
    // the shutter stays open for a hundredth of a second, whatever the frame rate
    vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const still = !this.movers.length && (u.uDrift!.value as THREE.Vector3).lengthSq() === 0 && vp.equals(was.vp);
    u.uShutter!.value = live && !still ? Math.min(1, 0.007 / dt) : 0;
    (u.uWorld!.value as THREE.Matrix4).copy(vp).invert();
    (u.uWas!.value as THREE.Matrix4).copy(was.vp);
    was.vp.copy(vp);
    was.t = t;
    this.movers.forEach(({ body, r }, i) => {
      const at = u.uMover!.value[i] as THREE.Vector4;
      spot.setFromMatrixPosition(body.matrixWorld);
      at.set(spot.x, spot.y, spot.z, body.visible ? r : 0);
      (u.uMoved!.value[i] as THREE.Matrix4).copy(body.matrixWorld).invert().premultiply(was.bodies[i]!);
      was.bodies[i]!.copy(body.matrixWorld);
    });
  }

  /** The next frame starts a new shot: nothing smears from the last one. */
  cut() { this.was.t = -1; }

  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, t: number) {
    const { r } = this;
    if (!this.tier.post) {
      r.toneMappingExposure = this.u.uExposure!.value;
      r.setRenderTarget(null);
      r.render(scene, cam);
      if (this.u.uFade!.value > 0.001) {
        r.autoClear = false;
        this.flat!.render(r);
        r.autoClear = true;
      }
      return;
    }
    this.u.uTime!.value = t;
    this.u.uNear!.value = cam.near;
    this.u.uFar!.value = cam.far;
    // A device that falls behind gives up what is read from the depth buffer before it gives up sharpness:
    // copying depth out of the anti-aliased picture costs more than everything drawn with it.
    const { u } = this, lean = !!this.tier.lean, occlude = u.uOcclude!.value as number;
    this.rt.resolveDepthBuffer = !lean || this.fog || this.tier.dof;
    u.tDepth!.value = this.rt.resolveDepthBuffer ? this.rt.depthTexture : this.black;
    if (lean) u.uOcclude!.value = 0;
    r.setRenderTarget(this.rt);
    if (!r.autoClear) r.clear();
    r.render(scene, cam);
    // UnrealBloomPass blends its result over the buffer it reads; feed it a throwaway additive target instead
    this.u.tBloom!.value = this.bloomTexture();
    this.motion(cam, t);
    if (lean) u.uShutter!.value = 0;
    const clear = r.autoClear;
    r.autoClear = false; // both quads replace every pixel, with depth testing off
    if (this.gather && u.uOcclude!.value > 0) {
      const { u, rt, quad } = this.gather, m = cam.projectionMatrix.elements;
      (u.uLens!.value as THREE.Vector4).set(1 / m[0]!, 1 / m[5]!, m[8]!, m[9]!);
      u.uSunLen!.value = this.sun ? u.uReach!.value * 1.6 : 0;
      if (this.sun) (u.uSunV!.value as THREE.Vector3).copy(this.sun).transformDirection(cam.matrixWorldInverse);
      r.setRenderTarget(rt);
      quad.render(r);
    }
    if (this.air) {
      r.setRenderTarget(this.air.rt);
      this.air.quad.render(r);
    }
    r.setRenderTarget(null);
    this.quad.render(r);
    r.autoClear = clear;
    u.uOcclude!.value = occlude;
  }

  private bloomTexture(): THREE.Texture {
    const b = this.bloom as unknown as {
      render: (r: THREE.WebGLRenderer, w: null, read: { texture: THREE.Texture }, dt: number, mask: boolean) => void;
      renderTargetsHorizontal: THREE.WebGLRenderTarget[];
      renderTargetsVertical: THREE.WebGLRenderTarget[];
    };
    // the composited mips stay in the first horizontal target
    b.render(this.r, null, this.rt, 0, false);
    this.u.tGlow!.value = b.renderTargetsVertical[1]!.texture;
    this.u.tHalo!.value = b.renderTargetsVertical[2]!.texture;
    return b.renderTargetsHorizontal[0]!.texture;
  }

  /** How far, in metres, closed-in corners reach. */
  set reach(metres: number) { if (this.gather) this.gather.u.uReach!.value = metres; }

  dispose() {
    if (this.gather && !this.r.getContext().isContextLost()) {
      gradeBuffers.set(this.r, { rt: this.rt, bloom: this.bloom, near: this.gather.rt });
      retire(this.r, this.gather.quad.material as THREE.Material);
      this.gather.quad.dispose();
    } else {
      this.gather?.rt.dispose();
      this.rt.dispose();
      this.bloom.dispose();
    }
    if (this.air) {
      retire(this.r, this.air.quad.material as THREE.Material);
      this.air.quad.dispose();
      this.air.rt.dispose();
    }
    this.black.dispose();
    retire(this.r, this.quad.material as THREE.Material);
    this.quad.dispose();
    if (this.flat) {
      retire(this.r, this.flat.material as THREE.Material);
      this.flat.dispose();
    }
  }
}

export type Key = { p: number; pos: [number, number, number]; at: [number, number, number]; fov?: number; roll?: number };

/**
 * Camera rail. Monotone cubic interpolation per channel: velocity is continuous,
 * there is no overshoot between keys, and repeated keys give a true hold.
 */
export class Rail {
  private ch: number[][];
  private m: number[][];
  readonly at = new THREE.Vector3();
  /** With `cuts`, the places where the shot changes: a move then starts at its own speed instead of being thrown by the
   *  cut before it, and corners in the path are rounded over `soft` either side, less and less towards a cut. */
  constructor(private keys: Key[], private cuts?: number[], private soft = 0) {
    this.ch = keys.map((k) => [...k.pos, ...k.at, k.fov ?? 40, k.roll ?? 0]);
    const n = keys.length;
    this.m = this.ch.map((_, i) =>
      this.ch[0]!.map((_, c) => {
        const d = (a: number) => (this.ch[a + 1]![c]! - this.ch[a]![c]!) / (keys[a + 1]!.p - keys[a]!.p);
        if (i === 0 || i === n - 1) return 0;
        const a = d(i - 1), b = d(i);
        if (cuts && keys[i]!.p - keys[i - 1]!.p < 1e-3) return b;
        if (cuts && keys[i + 1]!.p - keys[i]!.p < 1e-3) return a;
        if (a * b <= 0) return 0;
        const h0 = keys[i]!.p - keys[i - 1]!.p, h1 = keys[i + 1]!.p - keys[i]!.p;
        const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
        return (w1 + w2) / (w1 / a + w2 / b);
      }),
    );
  }
  private rounded(p: number): number[] {
    let room = this.soft;
    for (const c of [0, 1, ...this.cuts!]) room = Math.min(room, Math.abs(p - c));
    if (room < 1e-4) return this.sample(p);
    const sum = this.sample(p).map((v) => v * 4);
    for (const [at, w] of [[.25, 3], [.5, 2], [.75, 1]] as const)
      for (const side of [-1, 1]) this.sample(p + side * at * room).forEach((v, c) => { sum[c]! += v * w; });
    return sum.map((v) => v / 16);
  }
  sample(p: number): number[] {
    const k = this.keys;
    const x = clamp(p, k[0]!.p, k[k.length - 1]!.p);
    let i = 0;
    while (i < k.length - 2 && x > k[i + 1]!.p) i++;
    const h = k[i + 1]!.p - k[i]!.p;
    const t = (x - k[i]!.p) / h;
    const t2 = t * t, t3 = t2 * t;
    return this.ch[i]!.map(
      (a, c) =>
        (2 * t3 - 3 * t2 + 1) * a +
        (t3 - 2 * t2 + t) * h * this.m[i]![c]! +
        (-2 * t3 + 3 * t2) * this.ch[i + 1]![c]! +
        (t3 - t2) * h * this.m[i + 1]![c]!,
    );
  }
  apply(cam: THREE.PerspectiveCamera, p: number, sway?: { x: number; y: number }) {
    // development aid: window.__cam = [x,y,z, tx,ty,tz, fov, roll] overrides the rail
    const dev = process.env.NODE_ENV !== "production" ? (window as unknown as { __cam?: number[] }).__cam : undefined;
    const v = dev ?? (this.cuts ? this.rounded(p) : this.sample(p));
    cam.position.set(v[0]!, v[1]!, v[2]!);
    this.at.set(v[3]!, v[4]!, v[5]!);
    // keep the framing on tall screens by widening the lens instead of cropping the subject
    const fov = v[6]!;
    cam.fov = cam.aspect < 1.2 ? Math.min(78, fov * (1 + (1.2 - cam.aspect) * 0.75)) : fov;
    cam.lookAt(this.at);
    if (sway) {
      cam.rotateY(sway.x);
      cam.rotateX(sway.y);
    }
    if (v[7]) cam.rotateZ(v[7]!);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
}

/** Eased piecewise curve through [progress, value] marks. */
export const steps = (k: [number, number][]) => (x: number) => {
  for (let i = 1; i < k.length; i++) if (x <= k[i]![0]) return lerp(k[i - 1]![1], k[i]![1], ramp(x, k[i - 1]![0], k[i]![0]));
  return k[k.length - 1]![1];
};

/** Slide the picture sideways (wide screens) or up (tall ones) to leave room for text. */
export function offset(cam: THREE.PerspectiveCamera, w: number, h: number, s: number) {
  if (w / h > 1.1) cam.setViewOffset(w, h, -s * w, 0, w, h);
  else cam.setViewOffset(w, h, 0, Math.min(0.17, Math.abs(s) * 1.2) * h, w, h);
  cam.updateMatrixWorld();
}

/** Handheld drift: layered sines at unrelated periods, never repeating noticeably. */
export const drift = (t: number, k: number) => ({
  x: k * (Math.sin(t * 0.31) * 0.6 + Math.sin(t * 0.73 + 1.3) * 0.3 + Math.sin(t * 1.9 + 4) * 0.08),
  y: k * (Math.sin(t * 0.27 + 2) * 0.5 + Math.sin(t * 0.61 + 0.4) * 0.3 + Math.sin(t * 2.3) * 0.07),
});

type Parser = {
  textureLoader: { isImageBitmapLoader?: boolean };
  sourceCache: Record<number, Promise<THREE.Texture> | undefined>;
  loadImageSource(index: number, loader: unknown): Promise<THREE.Texture>;
};
/** Give three's loader the pictures that are already decoded; it fetches any other itself. */
function handOver(parser: Parser, pictures: Record<number, ImageBitmap>) {
  const usual = parser.loadImageSource.bind(parser);
  parser.loadImageSource = (index, loader) => {
    const image = pictures[index];
    if (!image || !parser.textureLoader.isImageBitmapLoader || parser.sourceCache[index]) return usual(index, loader);
    const t = new THREE.Texture(image);
    t.needsUpdate = true;
    return (parser.sourceCache[index] = Promise.resolve(t));
  };
  return { name: "decoded-pictures" };
}

/**
 * three draws a see-through, two-sided part twice, back then front, and works out its material's
 * settings again each time. Two parts, one per side, draw the same without that.
 */
function splitSides(model: THREE.Object3D) {
  const fronts = new Map<THREE.Material, THREE.Material>(), parts: THREE.Mesh[] = [];
  eachMesh(model, (m, mat) => {
    if (!Array.isArray(mat) && mat.transparent && mat.side === THREE.DoubleSide) parts.push(m);
  });
  for (const m of parts) {
    const back = m.material as THREE.Material, front = fronts.get(back) ?? back.clone();
    fronts.set(back, front);
    front.side = THREE.FrontSide;
    m.add(new THREE.Mesh(m.geometry, front));
  }
  fronts.forEach((_, back) => (back.side = THREE.BackSide));
}

export async function loadModel(name: string): Promise<THREE.Group> {
  const url = `/models/${name}.glb`, gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), away = await readAway(url);
  if (away?.pictures) gltf.register((p) => handOver(p as unknown as Parser, away.pictures!));
  const g = await (away?.bytes ? gltf.parseAsync(away.bytes, "/models/") : gltf.loadAsync(url));
  if (new URLSearchParams(location.search).has("debug"))
    window.dispatchEvent(new CustomEvent("portfolio-model", { detail: name }));
  g.scene.animations = g.animations;
  splitSides(g.scene);
  return g.scene;
}

/** A supplied model from public/models/local, or our own stand-in when that file is absent. */
export async function loadLocal(name: string, standIn?: string): Promise<{ model: THREE.Group; supplied: boolean } | null> {
  try {
    return { model: await loadModel(`local/${name}`), supplied: true };
  } catch {
    // fall through to the stand-in
  }
  return standIn ? { model: await loadModel(standIn), supplied: false } : null;
}

/** A picture the right way up for a model's own coordinates: never flipped. */
export async function loadTexture(url: string, srgb = true): Promise<THREE.Texture> {
  const image = (await readAway(url))?.pictures?.[0];
  const t = image ? new THREE.Texture(image) : await new THREE.TextureLoader().loadAsync(url);
  t.flipY = false;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export function eachMesh(o: THREE.Object3D, f: (m: THREE.Mesh, mat: THREE.MeshStandardMaterial) => void) {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.isMesh) f(m, m.material as THREE.MeshStandardMaterial);
  });
}

/** Free every geometry, material and texture under a scene. The context lives on for the next scene when it can. */
export function disposeAll(r: THREE.WebGLRenderer, ...scenes: THREE.Object3D[]) {
  const tex = new Set<THREE.Texture>();
  const skeletons = new Set<THREE.Skeleton>();
  for (const s of scenes) {
    s.traverse((c) => {
      const m = c as THREE.Mesh;
      m.geometry?.dispose();
      if (m instanceof THREE.SkinnedMesh) skeletons.add(m.skeleton);
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats) {
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) tex.add(v);
        const u = (mat as THREE.ShaderMaterial).uniforms;
        if (u) for (const k of Object.values(u)) if (k?.value instanceof THREE.Texture) tex.add(k.value);
        retire(r, mat);
      }
      (c as THREE.InstancedMesh).isInstancedMesh && (c as THREE.InstancedMesh).dispose();
      (c as THREE.DirectionalLight).shadow?.map?.dispose();
    });
    if (s instanceof THREE.Scene) {
      s.environment?.dispose();
      (s.userData.lit as THREE.WebGLRenderTarget | undefined)?.dispose();
      s.clear();
    }
  }
  skeletons.forEach(skeleton => skeleton.dispose());
  tex.forEach((t) => { if (!noiseMaps.has(t)) t.dispose(); });
  r.renderLists.dispose();
  leaving.get(r)?.();
  leaving.delete(r);
  if (shared.get(r.domElement) === r && !r.getContext().isContextLost() && keepCanvas(r.domElement)) {
    r.setRenderTarget(null);
    return;
  }
  const buffers = gradeBuffers.get(r);
  if (buffers) {
    buffers.rt.dispose();
    buffers.bloom.dispose();
    buffers.near.dispose();
    gradeBuffers.delete(r);
  }
  shared.delete(r.domElement);
  pmrems.get(r)?.dispose();
  r.dispose();
  r.forceContextLoss();
}

/** GLSL value noise + fbm used by sky, water, dust and the light corridor. */
export const NOISE = /* glsl */ `
  float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
    return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < OCT; i++){ s += a * vn(p); p = mat2(1.6,1.2,-1.2,1.6) * p + 17.3; a *= .5; } return s; }
`;

/**
 * The same vn() read from a table of its own lattice values. One texture fetch replaces four hashes,
 * which integrated and phone graphics feel. The pattern repeats after 1024 cells.
 */
const NOISE_MAP = NOISE.replace(/float vn\(vec2 p\)\{[\s\S]*?f\.y\); \}/, `uniform sampler2D tNoise;
  float vn(vec2 p){ vec2 i = floor(p), f = p - i; f = f*f*f*(f*(f*6.-15.)+10.); return textureLod(tNoise, (i + f + .5) / 1024., 0.).r; }`);
export const mapped = (glsl: string) => glsl.replace(NOISE, () => NOISE_MAP);

/** One table per renderer, kept between scenes. High-tier devices compute the noise instead. */
export const noiseTable = { on: false, u: { value: null as THREE.Texture | null }, /** four octaves summed, for shapes many metres wide */ broad: { value: null as THREE.Texture | null } };
const tables = new WeakMap<THREE.WebGLRenderer, Promise<void>>(), noises = new WeakMap<THREE.WebGLRenderer, [THREE.Texture, THREE.Texture]>(), noiseMaps = new WeakSet<THREE.Texture>();

/** Make the table if this device reads one. Lattice points from -512 to 511 hold exactly what h21 gives them. */
export async function readyNoise(r: THREE.WebGLRenderer) {
  if (!noiseTable.on) return;
  let table = tables.get(r);
  if (!table) tables.set(r, (table = (async () => {
    const made: THREE.Texture[] = [];
    for (const [wrap, value] of [[THREE.RepeatWrapping, "vec2 i = floor(gl_FragCoord.xy); i -= 1024. * step(512., i); float v = h21(i);"], [THREE.MirroredRepeatWrapping, "float v = fbm((gl_FragCoord.xy - 512.) / 16.);"]] as const) {
      const rt = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false, wrapS: wrap, wrapT: wrap });
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        depthTest: false, toneMapped: false, vertexShader: "void main(){ gl_Position = vec4(position.xy, 0., 1.); }",
        fragmentShader: `#define OCT 4\n${NOISE} void main(){ ${value} gl_FragColor = vec4(v, 0., 0., 1.); }`,
      }));
      quad.frustumCulled = false;
      await bake(r, rt, quad);
      made.push(rt.texture);
      noiseMaps.add(rt.texture);
    }
    noises.set(r, made as [THREE.Texture, THREE.Texture]);
  })()));
  await table;
}

/** Let the shaders of a scene read their noise from the table, on devices that keep one. */
export function mapNoise(root: THREE.Object3D) {
  if (!noiseTable.on) return;
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
    if (!m?.isShaderMaterial || !(m.vertexShader + m.fragmentShader).includes(NOISE)) return;
    m.vertexShader = mapped(m.vertexShader);
    m.fragmentShader = mapped(m.fragmentShader);
    m.uniforms.tNoise = noiseTable.u;
  });
}

/** Pointer position, eased, for a slight parallax. */
export class Pointer {
  x = 0;
  y = 0;
  private tx = 0;
  private ty = 0;
  private on = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    this.tx = (e.clientX / innerWidth) * 2 - 1;
    this.ty = (e.clientY / innerHeight) * 2 - 1;
  };
  constructor() {
    addEventListener("pointermove", this.on, { passive: true });
  }
  step(dt: number) {
    const k = 1 - Math.exp(-dt * 2.2);
    this.x += (this.tx - this.x) * k;
    this.y += (this.ty - this.y) * k;
  }
  dispose() {
    removeEventListener("pointermove", this.on);
  }
}

/** Sparse sharp stars on a cube, needs NOISE. */
export const STARS = /* glsl */ `
  float star(vec3 d, float k){
    vec3 a = abs(d); vec2 uv; float f;
    if (a.x > a.y && a.x > a.z) { uv = d.yz / a.x; f = d.x > 0. ? 0. : 1.; }
    else if (a.y > a.z) { uv = d.xz / a.y; f = d.y > 0. ? 2. : 3.; }
    else { uv = d.xy / a.z; f = d.z > 0. ? 4. : 5.; }
    uv = uv * k + f * 37.; vec2 i = floor(uv), q = fract(uv) - .5;
    float h = h21(i); if (h < .82) return 0.;
    vec2 o = vec2(h21(i + 3.1), h21(i + 7.7)) * .7 - .35;
    float m = pow(fract(h * 91.7), 6.) * 3. + .12;
    return m * smoothstep(.09, .0, length(q - o));
  }`;
