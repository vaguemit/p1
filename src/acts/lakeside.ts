/**
 * Where the field ends: a grassy headland above a lake. Everything here is laid out in the field's own soil
 * metres (x across the rows, "along" down them, counted from where the crop starts), so it stands still
 * while the truck comes up to it. The bank, the grass and the water all read the one height function below.
 */
import * as THREE from "three";
import type { Tier } from "@/stage/tier";
import { NOISE, rng } from "./kit";
import { FIELD_LIGHT, FIELD_SKY } from "./field";

/** Where the truck comes to rest, and how far below it the water lies. */
const STAND = 10.8, WATER = 13.4;

const LAND = /* glsl */ `
  const float LAKE = ${WATER.toFixed(1)};
  // the brow of the bank: a blunt headland, furthest out in front of the truck
  float brow(float x){ float a = x - ${STAND.toFixed(1)}; return 157.4 - 9.5 * smoothstep(5., 44., abs(a + 3.)) + 1.5 * sin(x * .13 + .6) + 2.6 * (vn(vec2(x * .21, 3.)) - .5) + .9 * (vn(vec2(x * .83, 9.)) - .5); }
  /** Height of the bank. Level where the truck runs, rolling beside it, then over the brow and down to the shore. */
  float bank(vec2 q){
    float d = q.y - brow(q.x), off = smoothstep(2.2, 9., abs(q.x - ${STAND.toFixed(1)})), in_ = smoothstep(138.5, 144., q.y);
    float roll = (fbm(q * .085) - .47) * 1.5 * off + (vn(q * .62) - .5) * .13 * (.35 + .65 * off) + (vn(q * 2.1) - .5) * .035;
    float fall = smoothstep(-3.2, 21., d), steep = smoothstep(.5, 6., d) * (1. - smoothstep(14., 23., d));
    float gully = vn(vec2(q.x * .19, q.y * .035 + 4.)) * .65 + vn(vec2(q.x * .47, q.y * .06)) * .35;
    return in_ * roll * (1. - .8 * fall) - fall * (LAKE + .1) - max(d - 21., 0.) * .09 - steep * (gully - .30) * 4.6;
  }
  float farShore(float x){ return 392. + 46. * sin(x * .0072 + .8) + 60. * (vn(vec2(x * .011, 2.)) - .5) + 12. * (vn(vec2(x * .06, 5.)) - .5) + 560. * smoothstep(70., 620., x) - 90. * smoothstep(-60., -420., x) * step(x, -60.); }
`;

export function createLakeside(uniforms: Record<string, THREE.IUniform>, tier: Tier, defines: Record<string, string>) {
  const group = new THREE.Group(), own = { uTruck: { value: new THREE.Vector3(0, 0, 0) } }, u = { ...uniforms, ...own };
  const head = `#define OCT 4\n${NOISE}${FIELD_SKY}${FIELD_LIGHT}${LAND}`, tone = `
        #include <tonemapping_fragment>
        #include <colorspace_fragment>`;
  const mid = tier.name !== "low", high = tier.name === "high";
  const add = (g: THREE.BufferGeometry, m: THREE.Material, order = 0) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    group.add(mesh);
    return mesh;
  };
  /** A grid from (0,0) to (1,1), bent into place by a function of both. */
  const sheet = (nx: number, ny: number, at: (u: number, v: number) => [number, number]) => {
    const p = new Float32Array((nx + 1) * (ny + 1) * 3), index: number[] = [];
    for (let j = 0, k = 0; j <= ny; j++) for (let i = 0; i <= nx; i++, k += 3) {
      const [x, along] = at(i / nx, j / ny);
      p[k] = x; p[k + 1] = 0; p[k + 2] = along;
      if (i < nx && j < ny) { const a = j * (nx + 1) + i, b = a + nx + 1; index.push(a, a + 1, b, a + 1, b + 1, b); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setIndex(index);
    return g;
  };
  // how the sun falls on the ground, and the truck's own shadow, laid along the light
  const LIT = /* glsl */ `
    uniform vec3 uTruck; uniform vec3 uCam;
    float truckShade(vec3 w){
      float s = 0.;
      for (int i = 0; i < 3; i++){
        float h = float(i) * .72 + .15; vec2 r = w.xz - uTruck.xy + uSun.xz / max(uSun.y, .1) * max(h - w.y, 0.);
        float c = cos(uTruck.z), n = sin(uTruck.z); r = vec2(c * r.x - n * r.y, n * r.x + c * r.y);
        vec2 e = abs(r) - (i < 2 ? vec2(1.02, 2.95) : vec2(.8, 1.1));
        s = max(s, 1. - smoothstep(-.16, .10 + .12 * h, max(e.x, e.y)));
      }
      return s;
    }`;

  // ---------- the bank ----------
  const bankMat = new THREE.ShaderMaterial({
    uniforms: u, defines, side: THREE.DoubleSide,
    vertexShader: `${head} varying vec3 vW, vN; varying float vFall;
      void main(){ vec2 q = position.xz; float h = bank(q), e = .35;
        vN = normalize(vec3(h - bank(q + vec2(e, 0.)), e, -(h - bank(q + vec2(0., e))))); // along runs away from us, -z
        vFall = q.y - brow(q.x); vW = vec3(q.x, h, uS - q.y); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
    fragmentShader: `${head}${LIT} varying vec3 vW, vN; varying float vFall;
      void main(){
        vec3 V = vW - cameraPosition; float dist = length(V); V /= dist;
        vec2 q = vec2(vW.x, uS - vW.z); float near = 1. - smoothstep(9., 46., dist);
        if (q.y < 138. - .055 * q.x + .0) discard;
        float patch_ = fbm(q * .16), broad = vn(q * .047 + 8.), tuft = vn(q * vec2(5.1, 4.3)), fine = mix(.5, vn(q * 19.), near);
        // dry grass, bleached on the crowns and greener in the hollows, worn through to soil
        vec3 straw = mix(vec3(.235,.172,.072), vec3(.42,.325,.155), .55 * tuft + .45 * fine), green = vec3(.125,.135,.045) * (.7 + .6 * tuft);
        vec3 c = mix(straw, green, .55 * smoothstep(.50, .72, broad + .25 * (patch_ - .5)));
        vec3 soil = mix(vec3(.185,.120,.068), vec3(.36,.255,.155), .6 * fine + .4 * vn(q * 2.7)) ;
        float bare = smoothstep(.55, .66, patch_ + .16 * (tuft - .5)), slope = 1. - normalize(vN).y;
        bare = max(bare * .8, smoothstep(.16, .42, slope + .16 * (patch_ - .5)));
        c = mix(c, soil, bare);
        // layers of clay showing in the gullies, and a pale shore where the water has been
        float bed = vn(vec2(vW.y * 2.3 + .7 * vn(q * .3), 4.)); c = mix(c, mix(vec3(.30,.215,.135), vec3(.47,.375,.262), bed), smoothstep(.24, .50, slope) * .75);
        float wet = smoothstep(-LAKE + .55, -LAKE + .05, vW.y); c = mix(c, vec3(.50,.435,.33), smoothstep(-LAKE + 2.1, -LAKE + .7, vW.y) * .8); c *= 1. - .48 * wet;
        // the truck's own way through: grass pressed flat, soil turned up under the wheels
        float lane = abs(vW.x - pathX(vW.z)), done = smoothstep(-1.6, -.9, vW.z - uTruck.y);
        float tyre = (1. - smoothstep(.13, .27, abs(lane - .88) + .07 * (tuft - .5))) * done, skid = 1. - smoothstep(9., 13., abs(q.y - 146.));
        c = mix(c, soil * mix(.80, .55, skid), tyre * (.55 + .4 * skid)); c *= 1. - .12 * (1. - smoothstep(1., 1.5, lane)) * done;
        vec3 N = normalize(normalize(vN) + vec3(tuft - .5, 0., fine - .5) * (.55 * near + .10));
        float nl = max(dot(N, uSun), 0.), sh = truckShade(vW) * (1. - smoothstep(30., 60., dist));
        float hollow = .72 + .28 * smoothstep(.15, .6, .6 * tuft + .4 * fine);
        c *= sunCol() * nl * (1. - .93 * sh) + ambCol() * (.55 + .45 * N.y) * hollow * (1. - .45 * sh);
        c += straw * sunCol() * .16 * pow(max(dot(V, uSun), 0.), 4.) * (1. - bare); // the low light through the blades
        gl_FragColor = vec4(fogged(c, V, dist), 1.);${tone} }`,
  });
  const spread = (k: number, wide: number) => { const a = k * 2 - 1; return STAND + Math.sign(a) * (Math.abs(a) * 14 + Math.pow(Math.abs(a), 2.6) * wide); };
  add(sheet(high ? 210 : mid ? 160 : 90, high ? 110 : mid ? 84 : 52, (a, b) => [spread(a, 210), 137.2 + 26 * b + 44 * b * b * b]), bankMat);

  // ---------- the far side: eroded bluffs over a pale beach, and higher ground behind ----------
  const farMat = new THREE.ShaderMaterial({
    uniforms: u, defines, side: THREE.DoubleSide,
    vertexShader: `${head} varying vec3 vW; varying vec2 vQ; varying float vH, vUp;
      float far_(vec2 q){ float d = q.y - farShore(q.x), up = smoothstep(4., 46., d);
        float gully = vn(vec2(q.x * .045, d * .006 + 2.)) * .6 + vn(vec2(q.x * .13, d * .012)) * .4;
        return -LAKE - .6 + .05 * max(d, 0.) * step(d, 14.) + up * (19. + 13. * fbm(vec2(q.x * .006, 7.))) - up * (1. - smoothstep(60., 130., d)) * gully * 13. + smoothstep(120., 900., d) * (96. * fbm(q * .0021) + 4.); }
      void main(){ vec2 q = vec2(position.x, farShore(position.x) + position.z); float h = far_(q);
        vUp = h - far_(q + vec2(5., 0.)); vH = h + LAKE; vQ = vec2(q.x, position.z); vW = vec3(q.x, h, uS - q.y); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
    fragmentShader: `${head} varying vec3 vW; varying vec2 vQ; varying float vH, vUp;
      void main(){
        vec3 V = vW - cameraPosition; float dist = length(V); V /= dist;
        float n = fbm(vQ * vec2(.05, .03)), scrub = smoothstep(.52, .66, fbm(vQ * vec2(.09, .045) + 3.) + .02 * -vUp);
        vec3 c = mix(vec3(.135,.112,.054), vec3(.225,.178,.098), n); c = mix(c, vec3(.045,.052,.022), scrub * smoothstep(2., 7., vH) * .85);
        c = mix(vec3(.36,.31,.235), c, smoothstep(.7, 2.4, vH + 1.2 * (n - .5)));
        c *= .42 + 1.0 * clamp(.5 + vUp * .20, 0., 1.); // one side of every gully is lit
        c *= sunCol() * .62 + ambCol() * .8;
        gl_FragColor = vec4(fogged(c, V, dist * .82), 1.);${tone} }`,
  });
  add(sheet(mid ? 260 : 140, mid ? 26 : 16, (a, b) => [(a * 2 - 1) * 520 + Math.pow(a * 2 - 1, 5) * 2300 + STAND, -6 + 70 * b + 1500 * b * b * b]), farMat);

  // ---------- the water ----------
  const lakeMat = new THREE.ShaderMaterial({
    uniforms: u, defines,
    vertexShader: `${head} varying vec3 vW; void main(){ vW = vec3(position.x, -LAKE, uS - position.z); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
    fragmentShader: `${head} varying vec3 vW;
      // slope of the surface: long wind waves under two sizes of chop, each fading before it can shimmer
      vec2 slope(vec2 q, float d, float px){
        vec2 w = vec2(.35, 1.) , s = vec2(0.); float e = .12;
        float a = smoothstep(1.3, .25, px * .5), b = smoothstep(1.2, .2, px * 1.7), k = smoothstep(1.1, .2, px * 5.);
        vec2 p = q * vec2(.34, .62) + w * uT * .42; s += (vec2(vn(p + vec2(e, 0.)), vn(p + vec2(0., e))) - vn(p)) / e * .085 * a;
        p = q * vec2(1.25, 2.1) - vec2(.3, -.8) * uT * .9; s += (vec2(vn(p + vec2(e, 0.)), vn(p + vec2(0., e))) - vn(p)) / e * .075 * b;
        ${mid ? "if (k > 0.) { p = q * vec2(4.1, 6.3) + vec2(.5, .9) * uT * 1.7; s += (vec2(vn(p + vec2(e, 0.)), vn(p + vec2(0., e))) - vn(p)) / e * .075 * k; }" : ""}
        return s * (.55 + .9 * vn(q * .021 + uT * .03)); // cat's-paws: the wind comes down in patches
      }
      void main(){
        vec3 V = vW - cameraPosition; float dist = length(V); V /= dist;
        vec2 q = vec2(vW.x, uS - vW.z); float px = max(fwidth(q.x), fwidth(q.y)), shore = q.y - brow(q.x) - 20.5, across = farShore(q.x) - q.y;
        vec2 s = slope(q, dist, px); vec3 N = normalize(vec3(-s.x, 1., s.y));
        float grain = smoothstep(.25, 2.5, px); // what is too small to see still roughens the mirror
        vec3 R = reflect(V, normalize(mix(N, vec3(0., 1., 0.), grain * .5))); R.y = abs(R.y) + .10 + .12 * grain; R = normalize(R);
        float f = .02 + .98 * pow(clamp(1. - max(dot(-V, N), 0.), 0., 1.), 5.); f *= .82 - .40 * grain;
        vec3 sky = air(R);
        // the far bluffs stand in the water as a dark, broken band
        float up = R.y / max(length(R.xz), .05) * max(across, 0.); sky = mix(vec3(.17,.140,.088), sky, smoothstep(12., 32., up + 14. * (vn(q * vec2(.09, .5)) - .5)));
        float depth = clamp(min(shore, across * .5) / 15., 0., 1.);
        vec3 body = mix(vec3(.105,.170,.140), vec3(.006,.058,.088), 1. - exp(-depth * 3.6)); body = mix(body, vec3(.30,.26,.18), exp(-max(shore, 0.) * .75) * .7);
        vec3 c = mix(body * (sunCol() * .34 + ambCol() * .5), sky, f);
        // the sun, broken up by every facet that faces it
        vec3 H = normalize(uSun - V); float tilt = max(dot(H, normalize(vec3(-s.x * 1.5, 1., s.y * 1.5))), 0.), rough = mix(260., 46., grain);
        c += sunCol() * pow(tilt, rough) * (2.1 - 1.2 * grain) * (.35 + 1.3 * vn(q * 3.1 + uT * 1.3)) * smoothstep(0., .2, f + .12);
        // it laps at the shore, and leaves a line of foam
        float lap = shore + .55 * sin(uT * .8 + q.x * .13) + 1.3 * (vn(q * vec2(.6, .9)) - .5);
        float foam = smoothstep(.55, .0, abs(lap - .4)) * .75 + smoothstep(.35, .0, abs(lap - 2.7)) * .35 * vn(q * 1.7);
        c = mix(c, vec3(.72,.70,.64) * (sunCol() * .32 + ambCol() * .4), clamp(foam, 0., 1.) * smoothstep(.36, .62, vn(q * 4.7 + uT * .2) + .2) * (1. - grain));
        gl_FragColor = vec4(fogged(c, V, dist * .8), 1.);${tone} }`,
  });
  add(sheet(1, 1, (a, b) => [STAND + (a * 2 - 1) * 4200, 158 + 2600 * b]), lakeMat);

  // ---------- grass, thickest where nobody drives ----------
  const blades = tier.name === "low" ? 2600 : high ? 9000 : 4600, r = rng(83), seeds = new Float32Array(blades * 4), P: number[] = [], K: number[] = [];
  for (let i = 0; i < blades; i++) {
    const far = Math.pow(r(), .75), a = (r() * 2 - 1);
    seeds.set([STAND + a * (5 + 30 * far), 139 + r() * 22.5, r(), r()], i * 4);
  }
  for (let b = 0; b < (mid ? 7 : 4); b++) {
    const a = b * 2.4, lean = .10 + .30 * ((b * .618) % 1), tall = .62 + .38 * ((b * .381) % 1), cx = Math.cos(a), cz = Math.sin(a), k = P.length / 3, w = .009;
    for (const [t, half] of [[0, w], [.55, w * .8], [1, .0015]] as const) for (const s of [-1, 1]) P.push(cx * (.02 + lean * t * t) - cz * half * s, tall * t * (1 - .18 * lean * t), cz * (.02 + lean * t * t) + cx * half * s);
    K.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4, k + 3, k + 5, k + 4);
  }
  const grassG = new THREE.InstancedBufferGeometry();
  grassG.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  grassG.setIndex(K);
  grassG.setAttribute("seed", new THREE.InstancedBufferAttribute(seeds, 4));
  grassG.instanceCount = blades;
  const grass = add(grassG, new THREE.ShaderMaterial({
    uniforms: u, defines, side: THREE.DoubleSide,
    vertexShader: `${head} attribute vec4 seed; varying vec3 vW; varying vec2 vT;
      uniform vec3 uTruck; uniform float uWake;
      void main(){ vec2 q = seed.xy; float z = uS - q.y; vec3 at = vec3(q.x, bank(q), z); float d = distance(at, cameraPosition);
        gl_Position = vec4(2., 2., 2., 1.); vW = at; vT = vec2(0.);
        float thick = vn(q * .33 + 5.), edge = q.y - brow(q.x);
        if (q.y < 138.6 - .055 * q.x || edge > 4. || d < .9 || thick + .35 * seed.w < .46) return;
        float lane = abs(q.x - pathX(z)), run = (1. - smoothstep(.95, 1.35, lane)) * smoothstep(-2.9, -1.4, z - uTruck.y), tall = (.20 + .34 * seed.z) * (.55 + .8 * thick);
        float a = seed.w * 6.283, h = position.y; vec3 p = position; p.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.xz;
        p.xz *= 1. + .9 * run; p.y *= mix(1., .16, run); p *= tall * vec3(1.5, 1., 1.5);
        p.xz *= 1. + smoothstep(8., 30., d) * 1.2; // a blade narrower than a pixel is drawn wider, not lost
        float gust = vn(q * .11 - vec2(uT * .55, uT * .2)); p.xz += vec2(-.75, .35) * (gust * .55 + .07 * sin(uT * 3.1 + seed.w * 40.)) * h * h * tall * (1. - run);
        // the air the truck pushes, felt as it goes by
        p.xz += sign(q.x - uTruck.x) * vec2(.6, .2) * uWake * exp(-abs(z - uTruck.y - 3.) * .3 - max(lane - 1.2, 0.) * .7) * h * h * tall;
        vT = vec2(h, seed.z); vW = at + p; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
    fragmentShader: `${head}${LIT} varying vec3 vW; varying vec2 vT;
      void main(){ vec3 V = vW - cameraPosition; float dist = length(V); V /= dist;
        vec3 c = mix(vec3(.30,.215,.085), vec3(.56,.44,.225), vT.y); c = mix(c, vec3(.20,.21,.07), step(.72, fract(vT.y * 7.3)) * .7);
        c *= .30 + .85 * smoothstep(0., .75, vT.x);
        float sh = truckShade(vW), back = pow(max(dot(V, uSun), 0.), 3.);
        c *= sunCol() * (.62 + 1.1 * back) * (1. - .9 * sh) + ambCol() * .8 * (1. - .4 * sh);
        gl_FragColor = vec4(fogged(c, V, dist), 1.);${tone} }`,
  }));

  // ---------- stones, half sunk ----------
  const count = tier.name === "low" ? 40 : 130, rock = new THREE.IcosahedronGeometry(1, mid ? 2 : 1), rockG = new THREE.InstancedBufferGeometry(), at = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const side = r() < .5 ? -1 : 1, down = r() < .45;
    at.set([STAND + side * (1.9 + 26 * r() * r()), down ? 158 + r() * 20 : 140 + r() * 17, r(), .035 + .24 * Math.pow(r(), 5) + (down ? .10 * r() : 0)], i * 4);
  }
  // one pale boulder by the brow, where the eye goes past the truck
  at.set([STAND + 5.4, 153.2, .37, .36], 0);
  at.set([STAND + 6.3, 152.4, .71, .17], 4);
  rockG.setAttribute("position", rock.getAttribute("position"));
  rockG.setAttribute("seed", new THREE.InstancedBufferAttribute(at, 4));
  rockG.instanceCount = count;
  add(rockG, new THREE.ShaderMaterial({
    uniforms: u, defines,
    vertexShader: `${head} attribute vec4 seed; varying vec3 vW; varying float vS;
      void main(){ vec3 p = position; float a = seed.z * 40.; p *= .55 + .62 * vn(p.xy * 1.9 + a) + .42 * vn(p.zy * 2.7 - a); p.y -= .22 * vn(p.xz * 3.1 + a); p.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.xz; p *= vec3(1.25, .72, .95) * seed.w;
        vS = seed.z; vW = vec3(seed.x, bank(seed.xy) + seed.w * .02, uS - seed.y) + p; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
    fragmentShader: `${head}${LIT} varying vec3 vW; varying float vS;
      void main(){ vec3 V = vW - cameraPosition; float dist = length(V); V /= dist; vec3 N = normalize(cross(dFdx(vW), dFdy(vW)));
        vec2 q = vec2(vW.x + vW.y, uS - vW.z); vec3 c = mix(vec3(.17,.150,.120), vec3(.34,.305,.25), vS) * (.72 + .5 * vn(q * 9.)); c = mix(c, vec3(.20,.18,.10), smoothstep(.58, .74, vn(q * 17.)) * .5);
        c *= sunCol() * max(dot(N, uSun), 0.) * (1. - .9 * truckShade(vW)) + ambCol() * (.5 + .5 * N.y);
        gl_FragColor = vec4(fogged(c, V, dist), 1.);${tone} }`,
  }));
  rock.setIndex(null);

  return {
    group,
    /** Draw it only while it can be seen: the water from the turn on, the grass once the truck is nearly out. */
    set(seen: boolean, close: boolean, x: number, yaw: number) {
      group.visible = seen;
      grass.visible = close;
      own.uTruck.value.set(x, 0, yaw);
    },
  };
}
