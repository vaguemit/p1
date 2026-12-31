/**
 * The living cornfield for the chase: physical sky, one light model for the whole crop,
 * thousands of instances of a single maize plant, ray-marched ground fog and drifting pollen.
 */
import * as THREE from "three";
import type { Tier } from "@/stage/tier";
import { NOISE, eachMesh, loadLocal, bake, loadTexture, rng } from "./kit";

export const ROW = 0.76;
const EDGE = 3.95, GAP = 0.235, LUT_W = 512, LUT_H = 256;

/** Reads the baked atmosphere. Same function names as the farmhouse sky, so every shader can use either. */
export const FIELD_SKY = /* glsl */ `
  uniform float uT, uDay, uClear; uniform vec3 uSun; uniform sampler2D tAir;
  // The chase opens in the farmhouse's own morning (1) and clears to its own hour (0). tAir already holds the mixture.
  uniform float uDawn;
  vec3 air(vec3 d){ return texture2D(tAir, vec2(atan(d.x, -d.z) / 6.2831853 + .5, sqrt(clamp(d.y, .0004, .9999)))).rgb; }
  vec3 hazeCol(vec3 d){ return air(normalize(vec3(d.x, .035, d.z))); }
  vec3 skyCol(vec3 d){
    vec3 c = air(d); float mu = dot(d, uSun);
    c += vec3(26., 22., 17.) * smoothstep(.99990, .99997, mu);
    c += vec3(1., .86, .66) * (.34 * pow(max(mu, 0.), 420.) + .05 * pow(max(mu, 0.), 40.));
    return c;
  }`;

/**
 * Light inside a crop. Leaves absorb along the sun's path (Beer and Lambert), so the same call
 * shades the plants, the soil, the grass, the pollen and the shafts in the fog.
 */
// The line the truck drives. On the road it is a 30 m turn to the right into the crop.
// Where uLane is 0 there is no road, only crop, and the line weaves through it, fixed to
// the soil. Every part of the wake samples the same curve, also when the scroll reverses.
// uDir is 1 when the truck drives away from us and -1 when it comes towards us.
export const TRACK = /* glsl */ `
  uniform float uTurnDistance, uLane, uDir, uS;
  float pathX(float z){
    float d = uTurnDistance-z;
    return 10.*smoothstep(0.,30.,d) + 2.8*smoothstep(25.,48.,d) - 2.*smoothstep(52.,70.,d);
  }
`;
/** The harvester: the middle of its strip, half the width of its head, and metres into the turn at which the truck clears it. */
export const REAPER = { x: -3.7, half: 3.38, meet: 12, pace: 1.11 };
export const FIELD_LIGHT = /* glsl */ `
  ${TRACK}
  uniform float uCross;
  // The master and the reverse angle use different local axes. Measure in soil space.
  float crossing(vec2 q){
    // One machine opens the field along the lane, from the far headland towards the truck. What it has cut is
    // one straight strip behind it, exactly as wide as its head.
    if (uDir > 0.) return max(abs(q.x + ${-REAPER.x}) - ${(REAPER.half - 1.7).toFixed(2)}, q.y - uCross - 3.2);
    // Looking back at the truck, the machine is behind us. What we see is an older pass of it, across the lane,
    // which wanders off through the crop on the left and curls away out there.
    float out_ = -q.x;
    return abs(q.y - uCross + (out_ < 0. ? 7. : 5. * smoothstep(0., 46., out_) - 26. * smoothstep(50., 84., out_))) - ${(REAPER.half - 1.7).toFixed(2)} + 99. * step(92., out_);
  }
  float headland(vec2 soil){ return -soil.y-138.+.055*soil.x; }
  // how deep a point stands in the crop, measured from the nearest open ground
  float inside(vec3 P){ return uLane > .5 ? max(abs(P.x) - uLane, 0.) : P.z > -3. ? max(abs(P.x - pathX(P.z)) - 1.5, 0.) : 3.; }
  const float CROP = 2.12;
  vec3 sunCol(){ return mix(vec3(2.35, 2.02, 1.52), vec3(2.26, 1.035, .393), uDawn); }
  vec3 ambCol(){ return mix(vec3(.34, .43, .56), vec3(.275, .26, .32), uDawn); }
  float canopySun(vec3 P){
    float sx = sign(uSun.x), ax = P.x * sx, side = max(abs(uSun.x), .05);
    float enter = abs(P.x) < uLane ? (uLane - ax) / side : 0.;
    vec3 Q = P + uSun * enter;
    float L = max(CROP - Q.y, 0.) / uSun.y;
    if (uLane > .5 && ax < -uLane) L = min(L, (-ax - uLane) / side);
    if (L <= 0.) return 1.;
    vec3 M = Q + uSun * min(L, 1.4) * .5; vec2 m = vec2(M.z - uS, M.x);
    float leaf = vn(m * vec2(3.4, 2.6) + M.y * 2.3) * .62 + vn(m * 8.3 + M.y * 5.1) * .38;
    return exp(-L * mix(.05, 2.5, smoothstep(.22, .74, leaf)));
  }
  /** Share of the sky a point can see from inside the rows. The lane opens up the outer plants. */
  float canopySky(vec3 P){
    float deep = max(CROP - P.y, 0.), lane = inside(P);
    return max(exp(-1.25 * deep) , .52 * exp(-lane * .95));
  }
  /** Light that has already bounced: green from neighbouring leaves, warm from the sunlit road. */
  vec3 canopyBounce(vec3 P, float down){
    float deep = max(CROP - P.y, 0.), lane = inside(P);
    vec3 green = vec3(.052, .098, .018) * exp(-.62 * deep) * smoothstep(-.1, .6, deep + .2);
    vec3 road = vec3(.21, .135, .078) * exp(-lane * .8) * exp(-max(P.y, 0.) * .55) * (.25 + .75 * down);
    return sunCol() * (green + road);
  }
  vec3 fogged(vec3 c, vec3 V, float dist){
    #ifdef FLATFOG
      float tau = .00055 * dist + .0011 * min(dist, 260.);
    #else
      float tau = .00055 * dist;
    #endif
    return mix(c, hazeCol(V), 1. - exp(-tau * (1. - .8 * uClear)));
  }`;

/** Rayleigh, Mie and ozone, marched once into a small map. The chase keeps one time of day. */
export async function bakeAir(renderer: THREE.WebGLRenderer, sun: THREE.Vector3) {
  const rt = new THREE.WebGLRenderTarget(LUT_W, LUT_H, { type: THREE.HalfFloatType, depthBuffer: false });
  rt.texture.wrapS = THREE.RepeatWrapping;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, toneMapped: false, uniforms: { uSun: { value: sun.clone() } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: /* glsl */ `varying vec2 vUv; uniform vec3 uSun;
      const float RE = 6360e3, RA = 6440e3;
      const vec3 BR = vec3(5.80e-6, 13.56e-6, 33.1e-6), BO = vec3(.65e-6, 1.881e-6, .085e-6); const float BM = 9.5e-6;
      float shell(vec3 o, vec3 d, float r){ float b = dot(o, d); return -b + sqrt(max(b * b - dot(o, o) + r * r, 0.)); }
      vec3 dens(vec3 q){ float h = max(length(q) - RE, 0.); return vec3(exp(-h / 8000.), exp(-h / 1150.), max(0., 1. - abs(h - 25000.) / 15000.)); }
      vec3 trans(vec3 od){ return exp(-(BR * od.x + BM * 1.1 * od.y + BO * od.z)); }
      void main(){
        float az = (vUv.x - .5) * 6.2831853, y = max(vUv.y * vUv.y, .0015), r = sqrt(1. - y * y);
        vec3 d = vec3(sin(az) * r, y, -cos(az) * r), o = vec3(0., RE + 60., 0.);
        float len = shell(o, d, RA), mu = dot(d, uSun); vec3 od = vec3(0.), L = vec3(0.), multi = vec3(0.);
        float pr = .0596831 * (1. + mu * mu), g = .78, pm = .1193662 * (1. - g * g) * (1. + mu * mu) / ((2. + g * g) * pow(1. + g * g - 2. * g * mu, 1.5));
        float last = 0.;
        for (int i = 0; i < 40; i++){
          float t1 = len * pow((float(i) + 1.) / 40., 2.2), dt = t1 - last; vec3 q = o + d * (last + dt * .5); last = t1;
          vec3 n = dens(q); od += n * dt * .5;
          float sl = shell(q, uSun, RA); vec3 so = vec3(0.);
          for (int j = 0; j < 8; j++) so += dens(q + uSun * sl * (float(j) + .5) / 8.) * sl / 8.;
          vec3 T = trans(od + so), V = trans(od);
          L += T * (BR * n.x * pr + BM * n.y * pm) * dt;
          // light scattered more than once arrives from everywhere
          multi += V * (BR * n.x + BM * n.y) * trans(so * .55) * dt;
          od += n * dt * .5;
        }
        vec3 c = L * 15. + multi * vec3(.50, .53, .56);
        gl_FragColor = vec4(c * .92, 1.);
      }`,
  }));
  quad.frustumCulled = false;
  await bake(renderer, rt, quad);
  return rt;
}

/** Ground haze and wheel dust, marched along each view ray. The rows cut the sun into shafts. */
export const fogGLSL = (tier: Tier) => /* glsl */ `
  #define OCT 3
  ${NOISE}${FIELD_SKY}${FIELD_LIGHT}
  uniform mat4 uInvVP; uniform vec3 uEye, uFwd; uniform float uSpray;
  // One noise lookup instead of two: fog only needs the broad gaps between rows.
  float shaft(vec3 P){
    float sx = sign(uSun.x), side = max(abs(uSun.x), .05);
    vec3 Q = P + uSun * (abs(P.x) < uLane ? (uLane - P.x * sx) / side : 0.);
    float L = max(CROP - Q.y, 0.) / uSun.y;
    if (L <= 0.) return 1.;
    vec3 M = Q + uSun * min(L, 1.4) * .5;
    return exp(-L * mix(.05, 2.2, smoothstep(.25, .72, vn(vec2(M.z - uS, M.x) * vec2(3.4, 2.6) + M.y * 2.3))));
  }
  vec4 volume(vec2 uv, float z, float j){
    vec4 a = uInvVP * vec4(uv * 2. - 1., 1., 1.); vec3 d = normalize(a.xyz / a.w - uEye);
    float end = min(z / max(dot(d, uFwd), .2), 170.), mu = dot(d, uSun);
    float phase = min(.055 + .0796 * (1. - .49) / pow(1.49 - 1.4 * mu, 1.5), .42);
    vec3 S = sunCol() * phase * 3.1, A = hazeCol(d) * .30, L = vec3(0.); float T = 1., last = 0.;
    const int N = ${tier.name === "high" ? 10 : 7};
    for (int i = 0; i < N; i++){
      float t1 = end * pow((float(i) + 1.) / float(N), 1.8), dt = t1 - last; vec3 P = uEye + d * (last + dt * j); last = t1;
      if (P.y < -.5) break;
      vec2 soil = vec2(P.x, P.z - uS);
      float n = vn(soil * .16 + vec2(uT * .13, P.y * .35));
      float h = max(P.y, 0.);
      float rho = .0021 * exp(-h / 1.7) * (.25 + 1.5 * n) + .00062 * exp(-h / 11.);
      rho *= 1. - .85 * uClear;
      // dust hanging in the lane behind the truck
      float past = P.z * uDir;
      if (past > 2.) rho += uSpray * .034 * exp(-pow(abs(P.x-pathX(P.z)),2.) * .22) * exp(-h * .95) * smoothstep(2., 7., past) * exp(-past * .05) * (.3 + 1.4 * n);
      float lit = P.y < CROP ? shaft(P) : 1.;
      float k = exp(-rho * dt);
      L += T * (1. - k) * (S * lit + A); T *= k;
    }
    return vec4(L, T);
  }`;

type Uniforms = Record<string, THREE.IUniform>;
type Lod = { geo: THREE.BufferGeometry; lo: number; hi: number; rows: number; stride: number };

const PLANT_VERT = /* glsl */ `#define OCT 3
  ${NOISE}${FIELD_SKY}${FIELD_LIGHT}
  attribute vec3 slot; uniform float uWake, uRear; uniform vec3 uCam, uAir;
  varying vec3 vN, vW; varying vec2 vLeaf; varying vec4 vR; varying vec3 vP;
  #ifndef DETAIL
    varying vec2 vLit;
  #endif
  #ifndef MAIZE
    attribute vec3 color; varying vec3 vC;
  #endif
  void main(){
    float n = floor((uCam.z + mix(BACK, HI + 3., uRear) - uS) / (${GAP} * STRIDE)) * STRIDE - slot.y * STRIDE, id = mod(n, 4093.);
    // every level of detail derives the same plant from the same seed, so nothing moves when it swaps
    vec4 r = vec4(h21(vec2(id, slot.z)), h21(vec2(id + 17.3, slot.z + 91.)), h21(vec2(slot.z + 5., id * 1.37)), h21(vec2(id * .73 + 3., slot.z * 2.1)));
    float x = slot.x + (r.x - .5) * .15, z = n * ${GAP} + (r.y - .5) * ${GAP} * .7 + uS;
    float d = length(vec3(x, 1.2, z) - uCam), pick = d + (r.z - .5) * LO * .22;
    float lim = LASTONE > .5 ? HI * (.80 + .20 * r.w) : HI;
    gl_Position = vec4(2., 2., 2., 1.); vN = vW = vP = vec3(0.); vLeaf = vec2(0.); vR = r;
    #ifndef DETAIL
      vLit = vec2(0.);
    #endif
    #ifndef MAIZE
      vC = color;
    #endif
    if (uS-z+.055*x > 138. || pick < LO || pick >= lim || r.w < .035 || crossing(vec2(x, z)) < 1.7) return;
    vec4 c0 = projectionMatrix * viewMatrix * vec4(x, 1.2, z, 1.);
    if (c0.w < -1.6 || abs(c0.x) > c0.w * 1.08 + 3.2) return;
    vec2 soil = vec2(x, z - uS);
    float hill = abs(x) > 16. ? (fbm(soil * vec2(.009, .013)) - .42) * 19. * smoothstep(16., 180., abs(x)) : 0.;
    // vigour varies over metres as soil does, and from plant to plant
    float s = (.86 + .20 * vn(soil * .16) + .13 * (r.z - .5)) * (uLane > .5 ? mix(.86, 1., smoothstep(.0, .7, abs(x) - uLane)) : 1.);
    float a = r.x * 6.2832 + r.y * 9., ca = cos(a), sa = sin(a);
    vec3 q = position * vec3(WIDE, 1., WIDE) * s, m = normal; vP = position;
    q.xz = mat2(ca, sa, -sa, ca) * q.xz; m.xz = mat2(ca, sa, -sa, ca) * m.xz;
    float h = position.y * .5, reach = length(position.xz);
    // leaves droop by age; the whole plant leans a little
    q.y -= reach * reach * (.10 + .42 * r.w) * (1.15 - h * .5);
    q.xz += (r.zw - .5) * .17 * h * h * 2.;
    float g = vn(vec2(x * .06 - uT * .55, (z - uS) * .05 + uT * .3));
    float w = (g * g * .30 + .035 * sin(uT * 2.7 + r.w * 20.) * (.4 + g)) * h * h;
    q.x -= w; q.z += w * .35;
    #ifndef FAR
      q.y += .022 * sin(uT * (4. + 3. * r.x) + position.x * 9. + r.y * 40.) * reach * (.3 + g);
    #endif
    float off = uLane > .5 ? x : x - pathX(z);
    float wake = uWake * exp(-pow(abs(z * uDir - 5.) * .13, 2.)) * exp(-max(abs(off) - max(uLane, 1.4), 0.) * .55);
    q.z += uDir * wake * h * h * .5; q.x += sign(off) * wake * h * h * .36 + wake * sin(uT * 17. + r.w * 30.) * h * .06;
    // air pushed down by the drone when it comes low over the crop
    vec2 below = vec2(x, z) - uAir.xz;
    float push = smoothstep(9., 4.5, uAir.y) * exp(-dot(below, below) * .045) * h * h;
    q.xz += push * (normalize(below + .001) * .30 + .07 * sin(uT * 15. + r.w * 30.)); q.y -= push * .10;
    if ((uLane < .5 || uTurnDistance > 0. && x > 0.) && z > -3.4) {
      float lateral = x-pathX(z);
      float hit = (1.-smoothstep(1.06,1.64,abs(lateral)))*smoothstep(-3.4,-1.5,z);
      float crush = hit*(1.-.12*smoothstep(3.,8.,z));
      float bend = q.y*crush;
      q.x += sign(lateral)*bend*(.22+.22*r.w);
      q.z -= bend*.72;
      q.y *= 1.-.95*crush;
      m = normalize(m+vec3(0.,crush*.7,-crush*.4));
      vR.w = max(vR.w, .8+.2*crush); vR.z = max(vR.z, crush); // broken stalks show their pale undersides
    }
    q += vec3(x, hill, z); vW = q; vN = m; vLeaf = uv;
    #ifndef DETAIL
      // past the first rows a leaf is a few pixels wide: light it per vertex
      vLit = vec2(canopySun(q), canopySky(q));
    #endif
    gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.);
  }`;

const PLANT_FRAG = /* glsl */ `#define OCT 3
  ${NOISE}${FIELD_SKY}${FIELD_LIGHT}
  varying vec3 vN, vW; varying vec2 vLeaf; varying vec4 vR; varying vec3 vP;
  #ifndef DETAIL
    varying vec2 vLit;
  #endif
  #ifdef MAIZE
    uniform sampler2D leafColor, leafNormal;
  #else
    varying vec3 vC;
  #endif
  void main(){
    vec3 V = vW - cameraPosition; float dist = length(V); V /= dist;
    vec3 n = normalize(vN); if (dot(n, V) > 0.) n = -n;
    float whole = 1.;
    #ifdef DETAIL
      // Cut-out: wind tears and insect holes, most of them out towards the tips. The edge is softened across a pixel for the multisampler.
      { vec3 k = vP * vec3(52., 34., 52.) + vR.x * 40.; float bite = vn(k.xy + k.z) * .62 + vn(k.zy * .55 + 7.) * .38 + .13 * smoothstep(.12, .5, length(vP.xz)) - 2. * step(length(vP.xz), .07) - 2. * step(1.98, vP.y);
        whole = clamp((.83 - bite) / max(fwidth(bite), 1e-3) + .5, 0., 1.); if (whole < .05) discard; }
    #endif
    float r = length(vP.xz), tassel = smoothstep(2.0, 2.06, vP.y), stalk = (1. - smoothstep(.016, .026, r)) * (1. - tassel);
    vec3 leaf;
    #ifdef MAIZE
      leaf = texture2D(leafColor, vLeaf).rgb * vec3(.40, .37, .42);
      #ifdef DETAIL
        vec2 veins = texture2D(leafNormal, vLeaf).xy * 2. - 1.;
        vec3 dx = cross(dFdy(vW), n), dy = cross(n, dFdx(vW));
        vec3 T = dx * dFdx(vLeaf.x) + dy * dFdy(vLeaf.x), B = dx * dFdx(vLeaf.y) + dy * dFdy(vLeaf.y);
        n = normalize(n + .6 * (1. - tassel) * (veins.x * T + veins.y * B) * inversesqrt(max(1e-12, max(dot(T, T), dot(B, B)))));
      #endif
    #else
      leaf = vC;
    #endif
    // young leaves are yellower, old low ones dry to straw from the tip
    leaf *= mix(vec3(.80, .92, .86), vec3(1.30, 1.08, .78), vR.z);
    float dry = clamp((1. - smoothstep(.25, .95, vP.y)) * .75 + smoothstep(.80, 1., vR.w) * smoothstep(.10, .42, r) * .8, 0., 1.);
    vec3 alb = mix(leaf, vec3(.235, .165, .070) * (.7 + .5 * vR.x), dry);
    alb = mix(alb, vec3(.115, .150, .040), stalk * .85);
    alb = mix(alb, mix(vec3(.30, .215, .085), vec3(.22, .13, .075), vR.y), tassel);
    vec3 S = sunCol(), A = ambCol(), H = normalize(uSun - V);
    #ifdef DETAIL
      float sun = canopySun(vW + n * .03), sky = canopySky(vW);
    #else
      float sun = vLit.x, sky = vLit.y;
    #endif
    float nl = max(dot(n, uSun), 0.), tl = max(dot(-n, uSun), 0.), nv = max(dot(n, -V), .02);
    vec3 c = alb * S * sun * nl;
    // a leaf passes almost as much light as it reflects, shifted towards yellow-green
    vec3 through = alb * vec3(1.25, 1.55, .42) * (1. - stalk * .9);
    c += through * S * sun * tl * (.62 + .55 * pow(max(dot(V, uSun), 0.), 4.));
    c += alb * (A * sky * (.66 + .34 * n.y) + canopyBounce(vW, .5 - .5 * n.y) * 2.1);
    // waxy cuticle: GGX for the sun, Fresnel for the sky
    float rough = mix(.40, .75, max(dry, tassel)), a2 = rough * rough * rough * rough, nh = max(dot(n, H), 0.), q = nh * nh * (a2 - 1.) + 1.;
    float F = .036 + .964 * pow(1. - max(dot(H, -V), 0.), 5.), k = rough * rough * .5;
    c += S * sun * nl * a2 / (3.14159 * q * q) * F * .25 / ((nl * (1. - k) + k) * (nv * (1. - k) + k));
    c += A * sky * (.03 + .5 * pow(1. - nv, 5.)) * (.5 + .5 * n.y) * (1. - .6 * dry);
    // the side of the old pass that faces us stands in its own shade, the sun being behind it
    if (uDir < 0.) c *= mix(mix(.10, .62, smoothstep(1.0, 2.1, vP.y)), 1., smoothstep(2.0, 4.4, crossing(vW.xz)));
    c = fogged(c, V, dist);
    gl_FragColor = vec4(c, whole);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** Curved, tapering blades for the verge: three segments each, seven to a clump. */
export function grassGeometry() {
  const r = rng(446), P: number[] = [], Nn: number[] = [], K: number[] = [], I: number[] = [];
  for (let j = 0; j < 7; j++) {
    const a = r() * 6.283, x0 = 0.1 * (r() - 0.5), z0 = 0.1 * (r() - 0.5), h = 0.22 + 0.34 * r(), lean = 0.08 + 0.22 * r(), w = 0.0045 + 0.0045 * r(), t = r();
    const dx = Math.cos(a), dz = Math.sin(a), b = P.length / 3;
    for (let k = 0; k <= 3; k++) {
      const f = k / 3, o = lean * f * f, y = h * (f - 0.22 * f * f), hw = w * (1 - f * f * 0.95);
      for (const s of [-1, 1]) {
        P.push(x0 + dx * o - dz * hw * s, y, z0 + dz * o + dx * hw * s);
        Nn.push(-dx * 0.8, 0.5, -dz * 0.8);
        K.push(f, t);
      }
      if (k) I.push(b + k * 2 - 2, b + k * 2 - 1, b + k * 2, b + k * 2 - 1, b + k * 2 + 1, b + k * 2);
    }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(Nn, 3));
  g.setAttribute("blade", new THREE.Float32BufferAttribute(K, 2));
  g.setIndex(I);
  return g;
}

/** Distances at which the plant swaps to a lighter copy, and how far instances reach. */
export const reach = (tier: Tier) =>
  tier.name === "high" ? { near: 11, mid: 27, far: 96, rows: [15, 34, 74], strides: [1, 1, 2] }
  : tier.name === "mid" ? { near: 7, mid: 18, far: 64, rows: [9, 22, 44], strides: [1, 1, 2] }
  : { near: 5, mid: 13, far: 42, rows: [6, 15, 28], strides: [1, 2, 3] };

export async function plantField(scene: THREE.Scene, tier: Tier, u: Uniforms, standIn: (full: boolean) => THREE.BufferGeometry) {
  const [a, b, c] = await Promise.all([loadLocal("corn"), loadLocal("corn-mid"), loadLocal("corn-far")]);
  const geo = (m: Awaited<ReturnType<typeof loadLocal>>) => {
    let g: THREE.BufferGeometry | undefined;
    if (m) eachMesh(m.model, (x) => (g ??= x.geometry));
    return g;
  };
  const near = geo(a), mid = geo(b) ?? near, far = geo(c) ?? mid, supplied = !!near;
  const maps: Uniforms = {};
  if (supplied) {
    const [leafColor, leafNormal] = await Promise.all([loadTexture("/models/local/maize-albedo.jpeg"), loadTexture("/models/local/maize-normal.png", false)]);
    for (const t of [leafColor, leafNormal]) {
      t.flipY = false;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = tier.name === "high" ? 8 : 4;
    }
    maps.leafColor = { value: leafColor };
    maps.leafNormal = { value: leafNormal };
  }
  const R = reach(tier);
  const lods: Lod[] = [
    { geo: near ?? standIn(true), lo: 0, hi: R.near, rows: R.rows[0]!, stride: R.strides[0]! },
    { geo: mid ?? standIn(false), lo: R.near, hi: R.mid, rows: R.rows[1]!, stride: R.strides[1]! },
    { geo: far ?? standIn(false), lo: R.mid, hi: R.far, rows: R.rows[2]!, stride: R.strides[2]! },
  ];
  let plants = 0;
  const culls: ((cam: THREE.Camera, S: number, closed: boolean, rear: boolean) => void)[] = [], VP = new THREE.Matrix4();
  lods.forEach((l, k) => {
    const back = Math.min(l.hi, 9), count = Math.ceil((l.hi + back + 3) / (GAP * l.stride));
    // Keep the original row IDs and extend the near band on the passenger side during the turn.
    const extra = k === 0 ? 14 : 0;
    const live = new THREE.InstancedBufferAttribute(new Float32Array((l.rows * 2 + extra) * count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const g = new THREE.InstancedBufferGeometry();
    for (const name of ["position", "normal", "uv", "color"]) {
      const at = l.geo.getAttribute(name);
      if (at) g.setAttribute(name, at);
    }
    g.setIndex(l.geo.getIndex());
    g.setAttribute("slot", live);
    g.instanceCount = 0;
    plants += l.rows * 2 * count;
    // Each frame, hand the GPU only plants in this distance band that the camera can see.
    // The vertex shader jitters the distance by up to 11% of LO, not
    // HI. Keep a margin beyond the maximum 0.112 m root displacement.
    const margin = l.lo*.11 + .2;
    const lo = Math.max(l.lo-margin,0)**2, hi = (l.hi+margin)**2, step = GAP*l.stride;
    culls.push((cam, S, closed, rear) => {
      const e = VP.elements, to = live.array as Float32Array, { x: cx, y: cy, z: cz } = cam.position;
      const z0 = Math.floor((cz + (rear ? l.hi + 3 : back) - S) / step) * step + S, dy = (1.2 - cy) ** 2;
      // Below the tassels the first rows hide everything behind them.
      const rows = Math.min(l.rows, Math.ceil(10 + Math.abs(cx)/ROW + 90 * Math.max(0, Math.min(1, (cy - 2) / 1.2))));
      const right = rows + (S > 70 ? Math.min(extra, Math.max(0, Math.ceil((cx+l.hi+margin-EDGE)/ROW)-rows)) : 0);
      let m = 0;
      // nearest plants first, so the depth test can drop what stands behind them
      for (let j = 0; j < count; j++) {
        const n = rear ? count - 1 - j : j, z = z0 - n * step, dz = (z - cz) ** 2 + dy;
        if (dz > hi || S-z > 142.) continue;
        for (let i = 0; i < right; i++)
          for (let s = i < rows ? -1 : 1; s < 2; s += 2) {
            const x = s * (closed ? (i + 0.5) * ROW : EDGE + 0.14 + i * ROW), d = (x - cx) ** 2 + dz;
            if (d < lo || d > hi || S-z+.055*x > 138.2) continue;
            // Conservative interior of the harvested strip, including root jitter.
            if (S > 0 && Math.abs(x-REAPER.x) < REAPER.half - .25 && z < cross - 4) continue;
            const w = e[3]! * x + e[7]! * 1.2 + e[11]! * z + e[15]!;
            if (w < -1.6 || Math.abs(e[0]! * x + e[4]! * 1.2 + e[8]! * z + e[12]!) > w * 1.08 + 3.3) continue;
            to[m++] = x;
            to[m++] = n;
            to[m++] = i * 2 + (s > 0 ? 1 : 0);
          }
      }
      g.instanceCount = m / 3;
      live.clearUpdateRanges();
      live.addUpdateRange(0, m);
      live.needsUpdate = true;
    });
    const f = (x: number) => x.toFixed(2);
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, alphaToCoverage: tier.post && k === 0, uniforms: { ...u, ...maps }, vertexShader: PLANT_VERT, fragmentShader: PLANT_FRAG,
      defines: {
        LO: f(l.lo), HI: f(l.hi), BACK: f(back), STRIDE: f(l.stride), LASTONE: k === 2 ? "1." : "0.", WIDE: f(k === 2 ? 1.3 : 1.08),
        ...(supplied ? { MAIZE: "" } : {}), ...(k === 0 ? { DETAIL: "" } : k === 2 ? { FAR: "" } : {}), ...(tier.post ? {} : { FLATFOG: "" }),
      },
    }));
    mesh.frustumCulled = false;
    mesh.name = `corn-${k}`;
    scene.add(mesh);
  });

  // ---------- verge grass ----------
  const r = rng(907), g = grassGeometry(), roots: number[] = [];
  for (let j = 0; j < 5200 * tier.density; j++) {
    const k = Math.pow(r(), 0.7);
    roots.push((j % 2 ? 1 : -1) * (2.55 + 1.65 * k), r() * 46, r(), r());
  }
  const blades = new THREE.InstancedBufferAttribute(new Float32Array(roots),4).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("root",blades);
  const frustum = new THREE.Frustum(), clump = new THREE.Sphere(new THREE.Vector3(),1.6);
  culls.push((cam,S,closed)=>{
    grass.visible = !closed;
    if (closed) return;
    frustum.setFromProjectionMatrix(VP);
    const end=cam.position.z+4;
    let count=0;
    for (let i=0; i<roots.length; i+=4) {
      const x=roots[i]!, y=roots[i+1]!, z=y+S+46*Math.floor((end-y-S)/46);
      clump.center.set(x,.3,z);
      if (Math.abs(z-end)>.002 && Math.abs(z-end+46)>.002 && !frustum.intersectsSphere(clump)) continue;
      blades.setXYZW(count++,x,y,roots[i+2]!,roots[i+3]!);
    }
    g.instanceCount=count;
    if(count){
      blades.clearUpdateRanges();
      blades.addUpdateRange(0,count*4);
      blades.needsUpdate=true;
    }
  });
  g.instanceCount = roots.length / 4;
  const grass = new THREE.Mesh(g, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: u, defines: tier.post ? {} : { FLATFOG: "" },
    vertexShader: `#define OCT 3\n${NOISE}${FIELD_SKY}${FIELD_LIGHT}
      attribute vec4 root; attribute vec2 blade; uniform vec3 uCam; uniform float uWake; varying vec3 vN, vW; varying vec3 vK;
      void main(){
        float z = uCam.z + 4. - mod(uCam.z + 4. - root.y - uS, 46.), ax = abs(root.x);
        float grow = (1. - smoothstep(26., 44., uCam.z - z)) * smoothstep(2.4, 3.5, ax) * (.55 + 1.05 * vn(vec2(root.x * 1.3, (z - uS) * .55)));
        float a = root.z * 6.283, ca = cos(a), sa = sin(a); vec3 q = position * vec3(1.5, 1., 1.5); q.xz = mat2(ca, sa, -sa, ca) * q.xz;
        vec3 m = normal; m.xz = mat2(ca, sa, -sa, ca) * m.xz;
        q *= step(uS-z,138.) * grow * (.55 + .8 * root.w) * smoothstep(1.2, 2.4, crossing(vec2(root.x, z)));
        float bend = blade.x * blade.x;
        q.x += bend * (.05 * sin(uT * 2.3 + root.y * .7 + root.x * 3.) + sign(root.x) * .16 * uWake * exp(-pow((z * uDir - 4.) * .16, 2.)));
        q += vec3(root.x, 0., z); vW = q; vN = m; vK = vec3(blade, root.w);
        gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); }`,
    fragmentShader: `#define OCT 3\n${NOISE}${FIELD_SKY}${FIELD_LIGHT} varying vec3 vN, vW; varying vec3 vK;
      void main(){
        vec3 V = vW - cameraPosition; float dist = length(V); V /= dist; vec3 n = normalize(vN); if (dot(n, V) > 0.) n = -n;
        vec3 alb = mix(vec3(.060, .088, .022), vec3(.29, .215, .095), clamp(vK.y * .75 + vK.x * .35 + (vK.z - .5) * .5, 0., 1.));
        float sun = canopySun(vW), foot = mix(.28, 1., smoothstep(0., .55, vK.x));
        vec3 S = sunCol(); float nl = max(dot(n, uSun), 0.), tl = max(dot(-n, uSun), 0.);
        vec3 c = alb * foot * (S * sun * (nl * .8 + tl * .75 + .10) + ambCol() * canopySky(vW) * 1.25 + canopyBounce(vW, .5) * 1.4);
        gl_FragColor = vec4(fogged(c, V, dist), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  grass.frustumCulled = false;
  scene.add(grass);

  // ---------- pollen and dust motes: only visible where a shaft of sun catches them ----------
  const mr = rng(77), MN = Math.round(900 * tier.density), motes = new THREE.BufferGeometry();
  motes.setAttribute("position", new THREE.BufferAttribute(Float32Array.from({ length: MN * 3 }, mr), 3));
  const pollen = new THREE.Points(motes, new THREE.ShaderMaterial({
    uniforms: { ...u, uPx: { value: tier.dpr } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `#define OCT 3\n${NOISE}${FIELD_SKY}${FIELD_LIGHT} uniform vec3 uCam; uniform float uPx; varying vec3 vL;
      void main(){
        vec3 box = vec3(13., 4.6, 26.), q = position * box;
        q.x += uT * .22 + .5 * sin(uT * .5 + position.y * 40.); q.y += .35 * sin(uT * .37 + position.x * 60.); q.z += uS + .4 * sin(uT * .43 + position.x * 33.);
        q.x = mod(q.x, box.x) - box.x * .5; q.y = mod(q.y, box.y) + .1; q.z = uCam.z + .5 - mod(uCam.z + .5 - q.z, box.z);
        vec4 mv = viewMatrix * vec4(q, 1.); float z = max(-mv.z, .1), mu = dot(normalize(q - cameraPosition), uSun);
        float glow = .10 + .9 * pow(max(mu, 0.), 5.);
        vL = sunCol() * canopySun(q) * glow * smoothstep(.6, 2.2, z) * smoothstep(26., 12., z) * .55;
        gl_PointSize = uPx * clamp(15. * (.4 + fract(position.x * 91.)) / z, 1., 5.); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: "varying vec3 vL; void main(){ float r = length(gl_PointCoord * 2. - 1.); gl_FragColor = vec4(vL * (1. - smoothstep(.2, 1., r)), 1.); }",
  }));
  pollen.frustumCulled = false;
  pollen.renderOrder = 6;
  scene.add(pollen);
  /** closed: the crop covers the road as well */
  const previous = new THREE.Matrix4();
  let lastS = NaN, lastRear = false, lastClosed = false;
  let cross = -1e4;
  const cull = (cam: THREE.Camera, S: number, closed: boolean, rear: boolean, reaper = -1e4) => {
    cross = reaper;
    VP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    // Wind and wake animate on the GPU. A stationary view needs no new instance uploads.
    if (S === lastS && rear === lastRear && closed === lastClosed && previous.equals(VP)) return;
    previous.copy(VP);
    lastS = S; lastRear = rear; lastClosed = closed;
    for (const f of culls) f(cam, S, closed, rear);
  };
  return { plants, supplied, cull };
}
