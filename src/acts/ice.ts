/** Act 3. Our lander crosses frozen ridges, settles in blowing snow, and leaves again. */
import * as THREE from "three";
import type { ActFactory } from "@/stage/types";
import { cue, passes } from "@/stage/cues";
import { SMOKE, loadShatter, loadSmoke, punch, shake, weather } from "./effects";
import { HANG, loadGear, type Gear } from "./gear";
import { loadRanger } from "./ranger";
import { walker } from "./walker";
import { nextFrame, Grade, NOISE, Pointer, Rail, noiseTable, clamp, disposeAll, drift, eachMesh, lerp, lightFrom, loadLocal, makeRenderer, mapNoise, offset, readyNoise, ramp, retire, rng, steps, window4 } from "./kit";

const SKY = /* glsl */ `
  uniform float uT, uUp; uniform vec3 uSun;
  vec3 mist(vec3 d){ float s = pow(.5 + .5 * dot(normalize(vec3(d.x, 0., d.z) + 1e-5), normalize(vec3(uSun.x, 0., uSun.z))), 4.); return mix(vec3(.42,.47,.51), vec3(.84,.79,.75), s * .8); }
  vec3 skyCol(vec3 d){ float y = max(d.y, 0.); vec2 q = d.xz / (y + .2); float n = fbm(q * .9 + uT * .006), m = fbm(q * 2.6 + n * 1.6 - uT * .009);
    vec3 c = mix(mist(d), vec3(.13,.18,.25), 1. - exp(-y * 3.)); c = mix(c, mix(vec3(.17,.21,.27), vec3(.62,.66,.70), m), smoothstep(.35, .72, n) * smoothstep(0., .2, y) * .8);
    c += vec3(1.,.88,.70) * pow(max(dot(d, uSun), 0.), 40.) * .7; return mix(c, vec3(.002,.004,.010), uUp); }`;

/** Cuts: a skid breaking the ice, back out for the text, frost coming off the hull, and the climb. */
const CUTS = [0.336, 0.392, 0.748, 0.806] as const;
/** Until here we look down on the glacier from far above, and the ship is a mark crossing it. */
const HIGH = 0.13;

export const createIce: ActFactory = (canvas, tier) => {
  const renderer = makeRenderer(canvas, tier);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(36, 1, 0.3, 9000);
  const grade = new Grade(renderer, tier), pointer = new Pointer();
  let p = 0, heard = 0, W = 1, H = 1, FLOOR = 0, craftBody: THREE.Object3D = new THREE.Group(), gear: Gear | undefined;
  const u = { uT: { value: 0 }, uUp: { value: 0 }, uSun: { value: new THREE.Vector3(0.55, 0.3, -0.78).normalize() }, uBlow: { value: 0 }, uCam: { value: new THREE.Vector3() }, uFloor: { value: 0 }, tSmoke: { value: null as THREE.Texture | null } };
  const cold = { value: 0 }, hot = { value: 0 }, steps_ = tier.name === "high" ? 7 : 4;
  let sheets: Awaited<ReturnType<typeof loadShatter>> | null = null;
  const broken: THREE.Mesh[] = [];
  const TONE = "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n";
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({
    uniforms: u, side: THREE.BackSide, depthWrite: false,
    vertexShader: "varying vec3 vD; void main(){ vD = position; vec4 q = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = q.xyww; }",
    fragmentShader: `#define OCT ${tier.name === "high" ? 5 : 4}\n${NOISE}${SKY} varying vec3 vD; void main(){ gl_FragColor = vec4(skyCol(normalize(vD)), 1.); ${TONE} }`,
  }));
  dome.frustumCulled = false;
  // Drawn after the solid things, so it is only shaded where it shows.
  dome.renderOrder = 10;
  scene.add(dome);

  // Rear skids in world space at the final landing yaw.
  const pads = [-3, 3].map(x => new THREE.Vector2(x, 0.75).rotateAround(new THREE.Vector2(), -0.55));
  const fracture = { value: 0 };
  // ---------- land: our snow and blue-ice shading over whichever terrain is present ----------
  const landMat = (map: THREE.Texture | null, bump: number) => new THREE.ShaderMaterial({
    uniforms: { ...u, tMap: { value: map }, uPads: { value: pads }, uFracture: fracture, tBroad: noiseTable.broad }, defines: map ? { MAP: "" } : {}, side: THREE.DoubleSide,
    vertexShader: "varying vec3 vW, vN; varying vec2 vU; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vU = uv; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `#define OCT 4\n${NOISE}${SKY} ${noiseTable.on ? "uniform sampler2D tBroad; float fbm4(vec2 p){ return textureLod(tBroad, p / 64. + .5, 0.).r; }" : "float fbm4(vec2 p){ return fbm(p); }"} uniform sampler2D tMap; varying vec3 vW, vN; varying vec2 vU;
      uniform vec2 uPads[2]; uniform float uFracture;
      // wind-cut snow: long low drifts across finer grain, height 0 to 1
      float crust(vec2 q){ return vn(vec2(q.x * .8 + q.y * .5, q.y * 2.6 - q.x * .9)) * .72 + vn(q * 5.3) * .28; }
      // cracks frozen into clear ice, as thin bright sheets
      float veins(vec2 q){ vec2 w = q + vec2(vn(q * .7), vn(q * .7 + 9.)) * 1.3; return pow(1. - abs(vn(w * 1.1) * 2. - 1.), 14.) + .5 * pow(1. - abs(vn(w * 2.7 + 5.) * 2. - 1.), 18.); }
      void main(){ vec3 V = vW - cameraPosition; float dist = length(V); V /= dist; vec3 n = normalize(vN); if (n.y < 0.) n = -n; float px = max(fwidth(vW.x), fwidth(vW.z));
        #ifdef MAP
          float rock = dot(texture2D(tMap, vU).rgb, vec3(.33));
        #else
          float rock = fbm(vW.xz * .05);
        #endif
        float near = smoothstep(.5, .06, px); float e = .22, close = ${tier.name === "low" ? "0." : "smoothstep(46., 22., dist)"}, bed = 1.; vec2 at = vW.xz, slide = V.xz / max(-V.y, .16);
        // Step along the view until it meets the height of the crust, so the drifts hide what lies behind them.
        if (close > 0.) { const float K = ${steps_}.; float lift = 1., was = 0., h = 0.; vec2 d = slide * .10 * close / K;
          for (int i = 0; i < ${steps_}; i++) { h = crust(at); if (h > lift) break; was = lift - h; lift -= 1. / K; at += d; }
          float over = max(h - lift, 0.); at -= d * over / max(over + was, 1e-3); bed = crust(at);
          float towards = crust(at + uSun.xz * .16); bed = mix(1., clamp(1. - (towards - bed) * 1.5, .45, 1.2), close); }
        float h0 = .5;
        if (near > 0.) {
          vec2 q = at * .9;
          h0 = fbm(q);
          float hx = fbm(q + vec2(e, 0.)), hz = fbm(q + vec2(0., e));
          n = normalize(n + vec3(h0 - hx, 0., h0 - hz) * ${bump.toFixed(1)} * near);
        }
        float snow = smoothstep(.62, .93, n.y + (fbm4(vW.xz * .03) - .5) * .45 + (rock - .4) * .3);
        // round the landing place the wind has kept old ice bare: grey as stone, and split
        float bare = smoothstep(130., 40., length(vW.xz) + 60. * (fbm4(vW.xz * .017 + 5.) - .5));
        snow *= 1. - bare * mix(.55, .97, smoothstep(.28, .60, vn(vW.xz * .11 + 3.) * .7 + rock * .3));
        vec3 ice = mix(mix(vec3(.055,.10,.14), vec3(.30,.44,.52), smoothstep(.12, .62, rock + (h0 - .5) * .3 * near)), mix(vec3(.040,.047,.053), vec3(.215,.235,.245), smoothstep(.22, .78, vn(vW.xz * .6) * .55 + h0 * .5)), bare * .85); vec3 alb = mix(ice, vec3(.74,.78,.82), snow);
        // Below the bare patches the cracks lie at four depths and slide past each other as you move.
        if (close > 0. && snow < .98) { vec3 in_ = refract(V, n, 1. / 1.31); vec2 s = in_.xz / max(-in_.y, .3); float v = 0.; for (int i = 0; i < 4; i++) { float d = .05 + .16 * float(i); v += veins(vW.xz * 1.3 + s * d) * exp(-d * 3.2); } ice += vec3(.20,.36,.44) * v * close * (1. - .8 * bare); alb = mix(ice, vec3(.74,.78,.82), snow); }
        float nl = max(dot(n, uSun), 0.) * bed; vec3 S = vec3(1.25,1.08,.88), A = vec3(.27,.35,.46);
        // Light sinks into snow and ice and comes out further on: blue travels furthest, so shadow edges turn blue.
        vec3 spread = mix(vec3(.10,.22,.34), vec3(.16,.42,.58), 1. - snow), soft = max((dot(n, uSun) + spread) / (1. + spread), 0.); soft = mix(vec3(nl), soft * soft * mix(1., bed, .6), .72);
        vec3 c = alb * (S * soft + A * (.6 + .4 * n.y)); c += vec3(.030,.105,.140) * pow(max(dot(V, uSun), 0.), 3.) * (1. - max(n.y, 0.) * .7) * (.4 + .6 * (1. - snow)); vec3 h = normalize(uSun - V); c += (1. - snow) * (1. - .93 * bare) * S * pow(max(dot(n, h), 0.), 70.) * .7 + mist(reflect(V, n)) * (1. - snow) * (1. - .8 * bare) * .16 * pow(1. - max(dot(n, -V), 0.), 3.);
        float far_ = smoothstep(7., 13., dist); c += snow * near * (step(.985, h21(floor(vW.xz * 26.))) * far_ + step(.988, h21(floor(vW.xz * 110.))) * (1. - far_) * 1.4 * smoothstep(2.4, 4.6, dist)) * pow(max(dot(n, h), 0.), 12.) * 1.2;
        if (bare > .01) { // weathered like stone: gritty, dusted in the hollows, and split along straight breaks
          float grit = vn(vW.xz * 7.) * .6 + vn(vW.xz * 17.) * .4; c *= mix(1., .62 + .76 * grit, bare * smoothstep(.12, .02, px)); c = mix(c, vec3(.50,.52,.53) * (S * soft + A * .7), bare * smoothstep(.56, .74, vn(vW.xz * 1.7 + 4.) * .5 + h0 * .2 + grit * .3) * .42);
          if (dist < 70.) { vec2 g = vW.xz * .19 + .18 * vec2(vn(vW.xz * .6), vn(vW.xz * .6 + 8.)), id = floor(g), fr = g - id; float d1 = 9., d2 = 9.;
          for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 o = vec2(float(x), float(y)); vec2 v = o + vec2(h21(id + o), h21(id + o + 47.)) - fr; float d = dot(v, v); if (d < d1) { d2 = d1; d1 = d; } else d2 = min(d2, d); }
          float split = (sqrt(d2) - sqrt(d1)) / .19, some = smoothstep(.36, .58, vn(vW.xz * .16 + 21.));
          c *= 1. - .85 * bare * some * smoothstep(.10 + px * 2., .02, split) * smoothstep(1.2, .3, px); } }
        // Angular faults propagate through the surface as the skids take weight.
        if (uFracture > 0. && dot(vW.xz,vW.xz) < 36.) {
          vec2 a = vW.xz - uPads[0], b = vW.xz - uPads[1];
          vec2 delta = dot(a,a) < dot(b,b) ? a : b;
          float radius = length(delta);
          float edge = abs(sin(atan(delta.y,delta.x + .00001)*4. + 2.3*fbm(vW.xz*4.))) * radius;
          float fault = (1. - smoothstep(.012,.025 + px*3.,edge)) * (1. - smoothstep(1.7,2.1,radius/max(.01,uFracture)));
          float contact = (1.-smoothstep(.24,.88,radius))*uFracture;
          c *= (1. - .79 * fault * near) * (1. - .58 * contact);
          c += vec3(.027,.092,.12)*fault*(1.-contact);
        }
        // snow crawling over the ground
        float drift_ = fbm4(vec2(vW.x * .05 - uT * .9, vW.z * .16 + uT * .12)); c = mix(c, mist(V) * 1.05, smoothstep(.52, .8, drift_) * .35 * smoothstep(3., 30., dist));
        c = mix(c, mist(V), 1. - exp(-pow(dist * .00115, 1.25) - max(0., 1. - max(vW.y, 0.) * .02) * dist * .0005)); gl_FragColor = vec4(c, 1.); ${TONE} }`,
  });
  const land = new THREE.Group();
  scene.add(land);

  // ---------- air: flakes in a box that travels with the camera, and the blast under the engines ----------
  const N = Math.round(2600 * tier.density), r = rng(8);
  const fg = new THREE.BufferGeometry();
  fg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(Array.from({ length: N * 3 }, () => r())), 3));
  const flakes = new THREE.Points(fg, new THREE.ShaderMaterial({
    uniforms: { ...u, uPx: { value: 900 } }, transparent: true, depthWrite: false,
    vertexShader: `uniform float uT, uPx; uniform vec3 uCam; varying float vA; void main(){ vec3 B = vec3(36., 16., 36.); vec3 v = vec3(-7., -1.1, 2.2) * (.7 + position.x * .7) * uT;
      vec3 q = mod(position * B + v + vec3(sin(uT + position.y * 40.), 0., cos(uT * .8 + position.x * 50.)) * .5 - uCam, B) - B * .5 + uCam;
      vec4 m = viewMatrix * vec4(q, 1.); float d = -m.z; vA = smoothstep(.6, 2.4, d) * smoothstep(18., 9., d); gl_PointSize = clamp(.034 * uPx / max(d, .1), 1., 9.); gl_Position = projectionMatrix * m; }`,
    fragmentShader: `uniform float uUp; varying float vA; void main(){ gl_FragColor = vec4(vec3(.85,.89,.93), smoothstep(.5, .1, length(gl_PointCoord - .5)) * vA * .7 * (1. - uUp)); ${TONE} }`,
  }));
  flakes.frustumCulled = false;
  flakes.renderOrder = 6;
  scene.add(flakes);
  const BN = Math.round(90 * Math.max(0.5, tier.density)), bg = new THREE.InstancedBufferGeometry();
  bg.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  bg.setIndex([0, 1, 2, 0, 2, 3]);
  bg.setAttribute("seed", new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: BN * 3 }, () => r())), 3));
  bg.instanceCount = BN;
  const blast = new THREE.Mesh(bg, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    vertexShader: `attribute vec3 seed; uniform float uT, uBlow, uFloor; varying vec2 vQ; varying float vA, vK; void main(){ float g = fract(seed.x + uT * .42); float a = seed.y * 6.283; float R = 2. + 24. * g;
      vec3 c = vec3(cos(a) * R, uFloor + .4 + g * (1. + 3.4 * seed.z), sin(a) * R); vQ = position.xy; vK = seed.z * 30. + seed.x * 11.; vA = smoothstep(0., .1, g) * pow(1. - g, 1.4) * uBlow;
      vec4 m = viewMatrix * vec4(c, 1.); vA *= smoothstep(2., 8., -m.z); m.xy += position.xy * (1. + 5. * g); gl_Position = projectionMatrix * m; }`,
    fragmentShader: `#define OCT 3\n${NOISE}${SMOKE} uniform float uT; varying vec2 vQ; varying float vA, vK; void main(){ float l = length(vQ); if (l > 1.) discard; float w = vK; vec3 s = smoke(mat2(cos(w), sin(w), -sin(w), cos(w)) * vQ * .5 + .5, .35 + .6 * fract(vK * .37 + uT * .2)); float a = s.g * smoothstep(1., .5, l) * vA; gl_FragColor = vec4(mix(vec3(.40,.47,.55), vec3(.92,.90,.86), clamp(s.r * .8 + .2 * vQ.y + .1, 0., 1.)), a * .72); ${TONE} }`,
  }));
  blast.frustumCulled = false;
  blast.renderOrder = 5;
  scene.add(blast);
  const chips = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),
    new THREE.MeshStandardMaterial({ color: 0xaac6d4, roughness: 0.31, flatShading: true }),
    tier.name === "low" ? 28 : 96);
  const chip = new THREE.Object3D();
  let lastAge = -1, take = -1, friend: ReturnType<typeof walker> | null = null;
  const start = new THREE.Vector2(3.4, 9.6);
  const seeds = Array.from({ length: chips.count }, () => [r() * Math.PI * 2, 0.4 + r(), 0.012 + 0.075 * Math.pow(r(), 3)] as const);
  chips.frustumCulled = false;
  scene.add(chips);

  const sun = new THREE.DirectionalLight(0xffe9cc, 3), hemi = new THREE.HemisphereLight(0xa9c0d8, 0x9fb0c0, 1.1), burn = new THREE.PointLight(0x9fc8ff, 0, 0, 1.4);
  sun.position.copy(u.uSun.value).multiplyScalar(60);
  scene.add(sun, hemi, burn);
  if (tier.name === "high") {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const c = sun.shadow.camera;
    c.left = c.bottom = -14;
    c.right = c.top = 14;
    c.near = 1;
    c.far = 140;
    sun.shadow.normalBias = 0.05;
  }
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(9, 15), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uA: { value: 0 } },
    vertexShader: "varying vec2 vQ; void main(){ vQ = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: "uniform float uA; varying vec2 vQ; void main(){ gl_FragColor = vec4(.02,.035,.055, smoothstep(1., .1, length(vQ)) * uA); }",
  }));
  shade.rotation.x = -Math.PI / 2;
  shade.renderOrder = 2;
  scene.add(shade);

  const ship = new THREE.Group();
  ship.rotation.order = "YXZ";
  scene.add(ship);
  const jets: THREE.Mesh[] = [];
  const jetMat = new THREE.ShaderMaterial({
    uniforms: { uGo: { value: 0 }, uT: u.uT }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: "varying float vY; varying vec3 vN, vV; void main(){ vY = 1. - uv.y; vec4 m = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = -m.xyz; gl_Position = projectionMatrix * m; }",
    fragmentShader: "uniform float uGo, uT; varying float vY; varying vec3 vN, vV; void main(){ float f = pow(abs(dot(normalize(vN), normalize(vV))), 2.); gl_FragColor = vec4(mix(vec3(.25,.45,1.), vec3(1.,.95,.9), exp(-vY * 6.)) * exp(-vY * 3.5) * f * uGo * 5. * smoothstep(1., .7, vY), 1.); }",
  });

  // the way in, over the ridges, and the way out, straight up into the dark
  const way = new THREE.CatmullRomCurve3([[-520, 150, -760], [-330, 96, -470], [-120, 60, -250], [30, 34, -110], [26, 13, -34], [4, 4.5, -5], [0, 0, 0]].map((q) => new THREE.Vector3(...(q as [number, number, number]))), false, "centripetal");
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  const rail = new Rail([
    { p: 0.0, pos: [5, 2.4, 17.5], at: [-300, 62, -450], fov: 38 },
    { p: 0.13, pos: [7.5, 2.4, 17.6], at: [-140, 44, -275], fov: 37 },
    { p: 0.2, pos: [9.5, 2.4, 17.8], at: [-8, 28, -150], fov: 38 },
    { p: 0.27, pos: [12, 2.5, 18.2], at: [20, 13, -58], fov: 39 },
    { p: CUTS[0], pos: [13.4, 2.5, 18.4], at: [4, 3.4, -8], fov: 38 },
    { p: CUTS[0] + .0001, pos: [-5.0, 0.62, 5.3], at: [-1.9, 0.75, 1.7], fov: 38 },
    { p: CUTS[1], pos: [-5.5, 0.5, 4.5], at: [-1.95, 0.5, 1.9], fov: 33 },
    { p: CUTS[1] + .0001, pos: [13, 2.4, 18.4], at: [0, 1.7, 0.2], fov: 37 },
    { p: 0.52, pos: [7.5, 1.9, 17.5], at: [0.3, 1.6, 1], fov: 37 },
    { p: 0.62, pos: [-8, 1.9, 16.5], at: [0, 1.7, 1], fov: 38 },
    { p: CUTS[2], pos: [-11.5, 2.1, 16], at: [0, 1.9, 0.6], fov: 38 },
    { p: CUTS[2] + .0001, pos: [-5.6, 1.25, 5.8], at: [-0.7, 1.55, 0.6], fov: 34 },
    { p: CUTS[3], pos: [-6.1, 0.95, 4.6], at: [-0.9, 1.45, 0.2], fov: 34 },
    { p: CUTS[3] + .0001, pos: [-13, 2.2, 16], at: [0, 2.2, 0], fov: 38 },
    { p: 0.88, pos: [-15, 2.4, 20], at: [0, 9, -6], fov: 42 },
    { p: 1.0, pos: [-15, 3, 22], at: [6, 120, -90], fov: 40 },
  ]);
  const shift = steps([[0, 0], [CUTS[1], 0], [CUTS[1] + .0001, 0.16], [CUTS[2], 0.16], [CUTS[2] + .0001, 0], [1, 0]]);

  grade.movers = [{ body: ship, r: 8 }];
  // The environment depends only on the initial sky. Build its filtered
  // lighting while the worker decodes the terrain, before any raycasts.
  async function prepareLight() {
    const s = new THREE.Scene();
    const m = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, toneMapped: false,
      vertexShader: "varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: `#define OCT 3\n${NOISE}${SKY} varying vec3 vD; void main(){ vec3 d = normalize(vD); gl_FragColor = vec4(d.y > 0. ? skyCol(d) : vec3(.34,.40,.46), 1.); }` }));
    s.add(m);
    await lightFrom(renderer, scene, s, 0.02);
    m.geometry.dispose();
    retire(renderer, m.material as THREE.Material);
  }
  grade.reach = 0.7;
  grade.sun = u.uSun.value;
  return {
    async load(done) {
      const assets = Promise.all([loadLocal("ice"), loadRanger(tier, { name: "ranger-ice", uniforms: { cold, hot }, body: `
          // Rime grows from the edges of the panels while it stands in the wind, and melts off when the engines light.
          diffuseColor.rgb *= .82 + .22 * grime(vAt * 1.1, face);
          float cells = grime(vAt * 3.1, face), fern = 1. - abs(vn(vAt.xz * 21. + cells * 6.) * 2. - 1.), fine = grime(vAt * 26., face);
          float reach_ = cold * .80 - (.84 - .34 * smoothstep(-.2, .9, up) - 1.10 * (cells - .5) - .22 * fern);
          float rime = smoothstep(0., .22, reach_); float damp_ = smoothstep(-.12, .02, reach_) * (1. - rime);
          diffuseColor.rgb = mix(diffuseColor.rgb * (1. - .3 * damp_), vec3(.78,.86,.94) * (.72 + .4 * fine), rime * .66);
          roughnessFactor = mix(mix(roughnessFactor, .12, damp_), .62, rime); metalnessFactor *= 1. - rime; normal = rough3(normal, rime * (.006 * fine + .010 * fern));
          totalEmissiveRadiance += vec3(.9,1.,1.1) * rime * step(.992, h21(floor(vAt.xz * 90. + vAt.y * 70.))) * .7 * pow(max(dot(normal, normalize(vViewPosition)), 0.), 6.);` }), loadSmoke(), loadLocal("tars", "companion"), loadShatter(u, `#define OCT 3\n${NOISE}${SKY}`, `
        vec3 V = normalize(vW - cameraPosition), n = normalize(vN); if (dot(n, V) > 0.) n = -n;
        float crack = pow(1. - abs(vn(vL.xz * 5. + vK) * 2. - 1.), 8.), top = smoothstep(.02, .06, vL.y) * step(.5, vN.y), frosty = fbm(vL.xz * 9. + vK);
        vec3 S = vec3(1.25,1.08,.88), A = vec3(.27,.35,.46), wrap = max((dot(n, uSun) + vec3(.3,.6,.8)) / vec3(1.3,1.6,1.8), 0.);
        vec3 alb = mix(vec3(.13,.235,.29), vec3(.72,.78,.83), clamp(top * (.5 + .7 * frosty) + crack * .5, 0., 1.));
        // light entering the far side of a thin piece leaves through this one, blue
        vec3 c = alb * (S * wrap * wrap + A * (.6 + .4 * n.y)) + vec3(.10,.30,.38) * pow(max(dot(V, uSun), 0.), 2.) * (1. - top);
        float F = .03 + .97 * pow(1. - max(dot(n, -V), 0.), 5.); c = mix(c, skyCol(reflect(V, n) * vec3(1., sign(reflect(V, n).y), 1.)), F * .7);
        c += S * pow(max(dot(n, normalize(uSun - V)), 0.), 160.) * 2.2; gl_FragColor = vec4(c, 1.);`)]);
      mapNoise(scene);
      grade.prepare(scene, cam);
      const [[terrain, { model: craft, legs }, smoke, robot, sheet]] = await Promise.all([assets, prepareLight(), readyNoise(renderer)]);
      u.tSmoke.value = smoke;
      sheets = sheet;
      for (const [i, q] of pads.entries()) {
        const m = sheet.mesh();
        m.position.set(q.x, -0.125, q.y);
        m.rotation.y = i * 2.4;
        m.scale.setScalar(0.92);
        broken.push(m);
        scene.add(m);
      }
      done(0.7);
      if (terrain) {
        eachMesh(terrain.model, (m, mat) => {
          if (mat.map) {
            mat.map.wrapS = mat.map.wrapT = THREE.RepeatWrapping;
            mat.map.anisotropy = 8;
          }
          m.material = landMat(mat.map, m.name.includes("far") ? 0 : 1.6);
          mat.normalMap?.dispose();
          mat.dispose();
        });
        land.add(terrain.model);
        land.updateMatrixWorld(true);
        // rest the feet on the highest ground under them
        const ray = new THREE.Raycaster();
        const soles = [...pads, ...[-1.5, 1.5].map((x) => new THREE.Vector2(x, -5.2).rotateAround(new THREE.Vector2(), -0.55))];
        const hits: number[] = [];
        let started = performance.now();
        for (const { x, y } of soles) {
          if (performance.now() - started > 7) {
            await nextFrame();
            started = performance.now();
          }
          ray.set(a.set(x, 400, y), b.set(0, -1, 0));
          hits.push(ray.intersectObject(land, true)[0]?.point.y ?? 0);
        }
        FLOOR = Math.max(...hits);
        // Level the snow locally beneath all four feet. Blend back to the
        // scanned surface beyond the pad, preserving the surrounding ridges.
        const near = terrain.model.getObjectByName("ice_near") as THREE.Mesh | undefined;
        if (near) {
          const points = near.geometry.getAttribute("position");
          for (let i = 0; i < points.count; i++) {
            const d = Math.hypot(points.getX(i), points.getZ(i));
            if (d < 18) points.setY(i, lerp(FLOOR, points.getY(i), ramp(d, 10, 18)));
          }
          points.needsUpdate = true;
          near.geometry.computeVertexNormals();
        }
      } else {
        const g = new THREE.PlaneGeometry(3000, 3000, 160, 160);
        g.rotateX(-Math.PI / 2);
        const q = g.getAttribute("position");
        for (let i = 0; i < q.count; i++) {
          const x = q.getX(i), z = q.getZ(i), d = Math.hypot(x, z);
          q.setY(i, ramp(d, 30, 900) * (120 * Math.abs(Math.sin(x * 0.006 + Math.sin(z * 0.004) * 2)) + 60 * Math.abs(Math.sin(z * 0.011 + x * 0.003))));
        }
        g.computeVertexNormals();
        land.add(new THREE.Mesh(g, landMat(null, 1.6)));
      }
      land.position.y = -FLOOR;
      // the hull rides on its legs, so the two move apart when the weight comes on
      craftBody = new THREE.Group();
      craftBody.add(craft.getObjectByName("ranger_body")!);
      gear = await loadGear(craft, legs);
      if (gear) craftBody.add(gear.root);
      else if (legs) craftBody.add(legs);
      craft.add(craftBody);
      ship.add(craft);
      if (robot) {
        friend = walker(robot.model);
        eachMesh(friend.root, (m, mat) => { m.castShadow = m.receiveShadow = tier.name === "high"; if (mat.name === "slab") { mat.metalness = 0.45; mat.envMapIntensity = 1.3; } });
        scene.add(friend.root);
      }
      const cone = new THREE.CylinderGeometry(0.3, 0.1, 3.8, 20, 1, true);
      cone.translate(0, -1.9, 0);
      for (const [x, z] of [[-1.25, -2.9], [1.25, -2.9], [-0.95, 2.4], [0.95, 2.4]] as const) {
        const j = new THREE.Mesh(cone, jetMat);
        j.position.set(x, 0.80, z);
        craftBody.add(j);
        jets.push(j);
      }
      eachMesh(ship, (m, mat) => {
        if (mat === (jetMat as unknown as THREE.MeshStandardMaterial)) return;
        m.castShadow = m.receiveShadow = tier.name === "high";
        if (mat.map) mat.map.anisotropy = 8;
      });
      mapNoise(scene);
      if (gear) gear.root.visible = true;
      await grade.warm(scene, cam);
      done(1);
    },
    setProgress: (x) => (p = x),
    resize(w, h) {
      W = w;
      H = h;
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      (flakes.material as THREE.ShaderMaterial).uniforms.uPx!.value = h * tier.dpr;
      grade.resize(w, h);
    },
    frame(dt, t) {
      pointer.step(dt);
      if (passes(heard, p, 0.348)) cue("crack", 1, -0.2);
      if (passes(heard, p, 0.362)) cue("crack", 0.5, 0.3);
      if (passes(heard, p, 0.785)) cue("crack", 0.35, 0.1);
      heard = p;
      const next = p < HIGH ? -2 : CUTS.filter((c) => p > c).length;
      if (next !== take) {
        take = next;
        grade.cut();
      }
      // arrival eases to nothing at the ground; departure builds from nothing
      const k = 1 - Math.pow(1 - clamp(p / 0.35), 1.9), out = clamp((p - 0.8) / 0.2);
      way.getPointAt(clamp(k), a);
      way.getPointAt(clamp(k + 0.012), b);
      const land_ = ramp(k, 0.86, 1), hover = Math.sin(t * 1.3) * 0.12 * (1 - land_) + Math.sin(t * 2.1) * 0.03 * window4(p, 0.8, 0.83, 0.86, 0.9);
      ship.position.copy(a);
      ship.position.y += hover + 150 * Math.pow(out, 2.6);
      ship.position.z -= 110 * Math.pow(out, 2.8);
      ship.position.x += 8 * out * out;
      if (k < 0.985) {
        const yaw = Math.atan2(b.x - a.x, b.z - a.z);
        way.getTangentAt(clamp(k + 0.05), b);
        const turn = Math.atan2(b.x, b.z) - yaw;
        ship.rotation.set(-0.10 * ramp(k, 0.7, 0.92) * (1 - land_), lerp(yaw, 0.55, ramp(k, 0.8, 0.985)), clamp(-Math.atan2(Math.sin(turn), Math.cos(turn)) * 1.6, -0.6, 0.6) * (1 - ramp(k, 0.8, 0.95)));
      } else ship.rotation.set(-0.75 * ramp(out, 0.12, 0.7), 0.55 + 2.4 * ramp(out, 0.02, 0.45), 0.12 * window4(out, 0.05, 0.2, 0.3, 0.5));
      const burnUp = 0.35 * (1 - land_) + 1.1 * ramp(p, 0.79, 0.86);
      fracture.value = ramp(p, 0.348, 0.378);
      // the legs give and push back once: weight arriving, held in the springs
      const land = clamp((p - 0.346) / 0.075), give = Math.exp(-land * 4) * Math.sin(land * 15) * 0.16 * (p > 0.346 && p < 0.79 ? 1 : 0);
      // they hang at full stretch until the ground takes them, and again as it lifts away
      craftBody.position.y = p < 0.6 ? HANG * (1 - ramp(p, 0.337, 0.352)) - give : HANG * clamp(ship.position.y / 0.5);
      gear?.set(clamp((p - 0.19) / 0.115) * (1 - clamp((p - 0.845) / 0.075)), craftBody, ship.position.y);
      // chips jump from under the skids, and later the frost lets go of the hull in flakes
      const shed = clamp((p - 0.782) / 0.07), age = shed > 0 ? 1 + shed : clamp((p - 0.348) / 0.075);
      chips.visible = age > 0 && shed < 1;
      if (chips.visible && age !== lastAge) {
        lastAge = age;
        seeds.forEach(([angle, speed, size], i) => {
          if (shed > 0) {
            const fall = Math.max(0, shed * 2.2 - (i % 12) * 0.09), side = i % 2 ? 1 : -1;
            chip.position.set(side * (1.3 + 0.7 * Math.abs(Math.cos(angle * 5))), Math.max(0.03, 1.15 + speed * 0.5 - 1.6 * fall * fall), Math.sin(angle) * 4.6).applyAxisAngle(UP, 0.55);
            chip.rotation.set(angle + fall * 5 * speed, angle, fall * 3);
            chip.scale.set(size * 1.1, 0.16 * size, size * 1.4).multiplyScalar(fall > 0 ? 1 : 0);
            chip.updateMatrix();
            chips.setMatrixAt(i, chip.matrix);
            return;
          }
          const pad = pads[i % 2]!;
          // thrown out, down again well before we leave the shot, and left lying
          const air = Math.min(1, age * (1.7 + speed * 0.6)), radius = 0.3 + 1.1 * speed * air * (1.6 - 0.6 * air);
          chip.position.set(pad.x + radius * Math.cos(angle), Math.max(size * 0.3, 1.5 * air * (1 - air) * speed), pad.y + radius * Math.sin(angle));
          chip.rotation.set(angle + speed * air * 9, angle, speed * air * 6);
          chip.scale.set(size, 0.46 * size, size * 1.5);
          chip.updateMatrix();
          chips.setMatrixAt(i, chip.matrix);
        });
        chips.instanceMatrix.needsUpdate = true;
      }

      // the sheet under each skid breaks as it takes the weight
      const breaking = clamp((p - 0.346) / 0.085);
      for (const m of broken) m.visible = p > 0.345 && p < 0.97; // whole until the feet come down on it
      sheets?.play(0.07 + 0.93 * breaking);
      cold.value = ramp(p, 0.38, 0.76) * (1 - ramp(p, 0.79, 0.87));
      jetMat.uniforms.uGo!.value = burnUp * (0.94 + 0.06 * Math.sin(t * 41));
      jets.forEach((j) => (j.visible = burnUp > 0.02));
      u.uBlow.value = window4(p, 0.2, 0.29, 0.324, 0.388) + window4(p, 0.785, 0.82, 0.85, 0.92);
      blast.visible = u.uBlow.value > 0.01;
      burn.position.set(ship.position.x, ship.position.y + 0.6, ship.position.z);
      burn.intensity = 40 * u.uBlow.value;
      const height = ship.position.y;
      shade.position.set(ship.position.x, 0.06, ship.position.z);
      shade.rotation.z = ship.rotation.y;
      (shade.material as THREE.ShaderMaterial).uniforms.uA!.value = 0.62 * Math.exp(-Math.max(height, 0) * 0.35) * (tier.name === "high" ? 0.6 : 1);
      u.uT.value = t;
      u.uUp.value = ramp(p, 0.93, 0.99);
      const d = drift(t, 0.0022), q = u.uBlow.value * 0.00035;
      rail.apply(cam, p, { x: d.x - pointer.x * 0.018 + q * Math.sin(t * 27), y: d.y - pointer.y * 0.01 + q * Math.sin(t * 33 + 1) });
      if (friend) {
        // it goes ahead over the ice while the ship cools, and is back aboard before the engines light
        friend.root.visible = take === 2;
        if (friend.root.visible) friend.pose(start, -2.55, 6.2 * ramp(p, CUTS[1], CUTS[2]), 0);
      }
      if (take === -2) {
        const e = p / HIGH, tall = clamp((1 - cam.aspect) / 0.5);
        cam.position.set(ship.position.x + lerp(-150, -60, e), ship.position.y + lerp(330, 270, e) * (1 + .3 * tall), ship.position.z + lerp(330, 300, e));
        cam.lookAt(a.set(ship.position.x + lerp(-50, 30, e), 0, ship.position.z - lerp(40, 70, e)));
        cam.rotateZ(-.05);
        cam.updateMatrixWorld();
      }
      // touchdown and lift-off reach the camera through the ground
      const thud = window4(p, 0.335, 0.348, 0.35, 0.39) * 0.8 + window4(p, 0.79, 0.82, 0.85, 0.92), s = shake(t, thud, 0.004);
      cam.rotateY(s.x);
      cam.rotateX(s.y);
      punch(cam, 2.4 * window4(p, 0.795, 0.825, 0.84, 0.9), s.roll);
      cam.updateMatrixWorld();
      offset(cam, W, H, shift(p));
      a.set(0, -0.6, -3.9).applyEuler(ship.rotation).add(ship.position);
      grade.haze(0, cam, a, [2.4, burnUp * 1.3]);
      a.set(0, -0.6, 2.4).applyEuler(ship.rotation).add(ship.position);
      grade.haze(1, cam, a, [2.4, burnUp * 1.3]);
      grade.shine(cam, u.uSun.value, 0.02, 0.02);
      u.uCam.value.copy(cam.position);
      const g = grade.u;
      g.uGrain!.value = 0.006;
      g.uFade!.value = 0.28 * (1 - ramp(p, 0, 0.08)) + 0.65 * ramp(p, 0.91, 1);
      g.uBloom!.value = 0.2;
      const near = take === 1 || take === 3;
      g.uFocus!.value = near ? cam.position.distanceTo(rail.at) : 24;
      g.uAperture!.value = near ? 0.5 : 0;
      g.uVignette!.value = 0.42;
      g.uSat!.value = 0.95;
      grade.render(scene, cam, t);
    },
    dispose() {
      pointer.dispose();
      chips.dispose();
      retire(renderer, jetMat);
      grade.dispose();
      disposeAll(renderer, scene);
    },
  };
};

const UP = new THREE.Vector3(0, 1, 0);
