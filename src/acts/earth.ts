/**
 * The chase uses one world-space field throughout. The truck stays at the origin
 * and the world slides past by `S` metres, so wheels, dust and ground can never disagree.
 */
import * as THREE from "three";
import type { ActFactory } from "@/stage/types";
import { Ropes, SMOKE, coated, loadCloth, loadSmoke, weather } from "./effects";
import { Grade, NOISE, Pointer, Rail, clamp, disposeAll, drift, eachMesh, lerp, lightFrom, loadLocal, loadModel, makeRenderer, offset, ramp, retire, rng, steps, window4 } from "./kit";
import { readAway } from "./files";
import { TRACK, FIELD_LIGHT, FIELD_SKY, bakeAir, fogGLSL, plantField, reach } from "./field";

const ROAD = 2.75, EDGE = 3.95, TOP = 2.0;
const SKY = /* glsl */ `
  uniform float uT, uDay; uniform vec3 uSun;
  vec3 three(vec3 a, vec3 b, vec3 c){ return uDay < 1. ? mix(a, b, uDay) : mix(b, c, uDay - 1.); }
  vec3 hazeCol(vec3 d){
    float s = .5 + .5 * dot(normalize(vec3(d.x, 0., d.z) + 1e-5), normalize(vec3(uSun.x, 0., uSun.z)));
    vec3 day = mix(vec3(.38,.50,.66), vec3(.62,.66,.70), s);
    vec3 gold = mix(vec3(.38,.30,.30), vec3(1.25,.60,.20), s * s);
    vec3 dusk = mix(vec3(.030,.040,.075), vec3(.34,.115,.055), s * s * s);
    return three(day, gold, dusk);
  }
  // Single scattering through an exponential atmosphere. Zenith optical
  // depths from the red/green/blue Rayleigh coefficients and aerosol haze.
  vec3 daylight(vec3 d) {
    float mu = clamp(dot(d,uSun),-1.,1.);
    vec3 air = vec3(.046,.108,.265);
    float aerosol = .065;
    vec3 tau = air + aerosol;
    float optical = inversesqrt(max(d.y,0.)*max(d.y,0.)+.0016);
    vec3 transmission = exp(-tau*optical);
    vec3 incident = vec3(1.,.972,.936)*exp(-tau*.46/max(.08,uSun.y));
    float rayleigh = .05968*(1.+mu*mu);
    float mie = .07958*(1.-.76*.76)/pow(1.+.76*.76-1.52*mu,1.5);
    vec3 scatter = (air*rayleigh + aerosol*mie)/tau;
    vec3 c = 17.*incident*scatter*(1.-transmission);
    c += vec3(.098,.118,.145)*(1.-transmission);
    c += 19.*incident*transmission*smoothstep(.99996,.99999,mu);
    return c;
  }
  vec3 skyCol(vec3 d){
    float y = max(d.y, 0.);
    vec3 zen = three(vec3(.028,.145,.35), vec3(.085,.15,.30), vec3(.004,.009,.026));
    vec3 c = mix(hazeCol(d), zen, 1. - exp(-y * three(vec3(4.4), vec3(3.8), vec3(4.6)).x));
    float m = max(dot(d, uSun), 0.);
    c += three(vec3(1.,.92,.8), vec3(1.6,.75,.25), vec3(.5,.14,.05)) * (pow(m, 12.) * .15 + pow(m, 3200.) * 8. * step(uDay, 1.9));
    if (uDay < .5) c = mix(daylight(d),c,.26+.53*exp(-y*13.));
    // thin high cloud, only really visible once the light turns
    vec2 p = d.xz / (y + .12); float n = fbm(p * vec2(.5, 1.6) + uT * .004);
    c = mix(c, three(vec3(.75,.78,.82), vec3(1.5,.62,.26), vec3(.22,.07,.06)), smoothstep(.5, .85, n) * smoothstep(.02, .2, y) * smoothstep(.95, .3, y) * three(vec3(.12), vec3(.6), vec3(.55)).x);
    return c;
  }`;
const LIGHT = /* glsl */ `
  vec3 sunCol(){ return three(vec3(1.5,1.32,1.02), vec3(2.3,1.02,.36), vec3(.10,.045,.04)); }
  vec3 ambCol(){ return three(vec3(.36,.44,.52), vec3(.27,.25,.31), vec3(.030,.042,.085)); }
  // Integrate extinction along the view ray in a low layer of field dust.
  vec3 fogged(vec3 c, vec3 V, float dist){
    if (uDay >= .5) return mix(c,hazeCol(V),1.-exp(-pow(dist*three(vec3(.00047),vec3(.0019),vec3(.0024)).x,1.25)));
    float dh = max(-5.,V.y*dist*.16);
    float column = dist*exp(-cameraPosition.y*.16)*(abs(dh)<.002 ? 1.-dh*.5 : (1.-exp(-dh))/dh);
    float tau = .00049*dist + .00128*column;
    vec3 inscatter = hazeCol(V)*vec3(.95,.934,.88) + vec3(.42,.295,.16)*pow(max(dot(V,uSun),0.),6.);
    return mix(c,inscatter,1.-exp(-tau));
  }`;

function cornGeometry(full: boolean) {
  const P: number[] = [], C: number[] = [], Nn: number[] = [], I: number[] = [];
  const r = rng(full ? 4 : 9);
  const quadStrip = (pts: THREE.Vector3[][], col: (t: number) => THREE.Color) => {
    const b = P.length / 3, w = pts[0]!.length;
    pts.forEach((row, i) =>
      row.forEach((q, j) => {
        P.push(q.x, q.y, q.z);
        const a = pts[Math.min(i + 1, pts.length - 1)]![j]!, z = pts[Math.max(i - 1, 0)]![j]!;
        const e = row[Math.min(j + 1, w - 1)]!, f = row[Math.max(j - 1, 0)]!;
        const n = a.clone().sub(z).cross(e.clone().sub(f)).normalize();
        if (n.y < 0) n.negate();
        Nn.push(n.x, n.y, n.z);
        const c = col(i / (pts.length - 1));
        C.push(c.r, c.g, c.b);
      }),
    );
    for (let i = 0; i < pts.length - 1; i++)
      for (let j = 0; j < w - 1; j++) {
        const k = b + i * w + j;
        I.push(k, k + 1, k + w, k + 1, k + w + 1, k + w);
      }
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const stem = new THREE.Color(0.19, 0.3, 0.06), leaf = new THREE.Color(0.075, 0.19, 0.022), tip = new THREE.Color(0.23, 0.34, 0.06);
  if (full) {
    const ring = (y: number, w: number) => [0, 1, 2, 3].map((k) => V(Math.cos((k * Math.PI * 2) / 3) * w, y, Math.sin((k * Math.PI * 2) / 3) * w));
    quadStrip([ring(0, 0.017), ring(1.1, 0.013), ring(2.05, 0.006)], () => stem);
  }
  const n = full ? 9 : 5;
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1), y0 = full ? 0.3 + u * 1.5 : 0.35 + u * 1.3;
    const a = i * 2.8 + (r() - 0.5) * 0.7, len = (0.62 + r() * 0.3) * (1 - u * 0.3) * (full ? 1 : 1.15), wide = full ? 0.04 : 0.085;
    const up = 0.62 + r() * 0.35 + u * 0.3, seg = full ? 5 : 2;
    const rows: THREE.Vector3[][] = [];
    for (let k = 0; k <= seg; k++) {
      const t = k / seg, x = len * t * (1 - 0.12 * t), y = y0 + len * (up * t - 1.02 * t * t), w = wide * Math.pow(Math.sin(Math.PI * Math.min(0.97, 0.16 + 0.84 * t)), 0.7);
      const dx = Math.cos(a), dz = Math.sin(a);
      const at = (s: number, h: number) => V(dx * x - dz * s, y + h, dz * x + dx * s);
      rows.push(full ? [at(-w, w * 0.45), at(0, 0), at(w, w * 0.45)] : [at(-w, 0), at(w, 0)]);
    }
    quadStrip(rows, (t) => leaf.clone().lerp(tip, t * 0.55 + u * 0.25));
  }
  // tassel
  const tas = new THREE.Color(0.25, 0.235, 0.085);
  for (let i = 0; i < (full ? 5 : 2); i++) {
    const a = i * 1.26, k = full ? 0.006 : 0.009, s = i ? 0.1 : 0.02;
    quadStrip([[V(-k, 1.95, 0), V(k, 1.95, 0)], [V(Math.cos(a) * s - k * 0.4, 2.24, Math.sin(a) * s), V(Math.cos(a) * s + k * 0.4, 2.24, Math.sin(a) * s)]], () => tas);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(Nn, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
  g.setIndex(I);
  return g;
}

/** The supplied maize plant, wearing our leaf colours, in the layout the corn shader expects. */
function suppliedCorn(m: THREE.Group, inst: THREE.InstancedBufferAttribute) {
  let src: THREE.BufferGeometry | undefined;
  eachMesh(m, (x) => (src ??= x.geometry));
  if (!src) return null;
  const pos = src.getAttribute("position"), col = new Float32Array(pos.count * 3);
  const stem = new THREE.Color(0.19, 0.3, 0.06), leaf = new THREE.Color(0.075, 0.19, 0.022), tip = new THREE.Color(0.25, 0.33, 0.07), tas = new THREE.Color(0.3, 0.25, 0.1), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), r = Math.hypot(pos.getX(i), pos.getZ(i));
    if (y > 2.02) c.copy(tas);
    else if (r < 0.02) c.copy(stem);
    else c.copy(leaf).lerp(tip, clamp(r * 1.3 + (y - 1) * 0.12));
    c.toArray(col, i * 3);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", pos);
  g.setAttribute("uv", src.getAttribute("uv"));
  g.setAttribute("normal", src.getAttribute("normal"));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setIndex(src.getIndex());
  g.setAttribute("inst", inst);
  g.instanceCount = inst.count;
  return g;
}

export const createEarth: ActFactory = (canvas, tier) => farm(canvas, tier, false);
export const createHome: ActFactory = (canvas, tier) => farm(canvas, tier, true);

function farm(canvas: Parameters<ActFactory>[0], tier: Parameters<ActFactory>[1], home: boolean): ReturnType<ActFactory> {
  let shot = 0;
  const renderer = makeRenderer(canvas, tier);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(40, 1, 0.12, 6000);
  const pointer = new Pointer();
  let p = home ? 0.8 : 0, W = 1, H = 1, T = 0, lastS = 0, spin = 0;

  const u = {
    uT: { value: 0 }, uDay: { value: 0 }, uSun: { value: new THREE.Vector3(0.8, 0.45, -0.25).normalize() },
    uS: { value: 0 }, uHouse: { value: -1000 }, uCam: { value: new THREE.Vector3() },
    uTurnDistance: { value: -100 }, uAir: { value: new THREE.Vector3() }, uTurn: { value: 0 }, uWake: { value: 0 },
    tAir: { value: null as THREE.Texture | null }, uInvVP: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() }, uFwd: { value: new THREE.Vector3(0, 0, -1) },
    tSmoke: { value: null as THREE.Texture | null },
  };
  let slid = 0, washing: Ropes | null = null;
  // The chase has its own sky, light and fog (field.ts). The farmhouse keeps the originals.
  const grade = new Grade(renderer, tier, home ? undefined : { glsl: fogGLSL(tier), uniforms: u });
  const sky_ = home ? SKY : FIELD_SKY, light_ = home ? LIGHT : FIELD_LIGHT;
  const crop: Record<string, string> = home ? {} : { FIELD: "", ...(tier.post ? {} : { FLATFOG: "" }) };
  const span = reach(tier);
  let airRT: THREE.WebGLRenderTarget | null = null, field: Awaited<ReturnType<typeof plantField>> | null = null;

  // ---------- sky, hills, stars ----------
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
    uniforms: u, side: THREE.BackSide, depthWrite: false,
    vertexShader: "varying vec3 vD; void main(){ vD = position; vec4 q = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = q.xyww; }",
    defines: crop,
    fragmentShader: `#define OCT 4\n${NOISE}${sky_} varying vec3 vD;
      void main(){ vec3 d = normalize(vD); vec3 c = skyCol(d);
        // Layered banks of wind-sheared cloud, fixed in sky space.
        #ifdef FIELD
        if (d.y > 0.) {
          vec2 wind = d.xz / (d.y + .115) * vec2(1.12, 2.6) + vec2(uT*.007, 0.);
          float billow = fbm(wind);
          float cloud = smoothstep(.43,.74,billow + .18*(fbm(wind*3.4)-.5));
            // Lit by the same sun: thin edges glow, thick middles shade themselves.
            float thick = fbm(wind + uSun.xz * .16), rim = pow(max(dot(d, uSun), 0.), 6.);
            vec3 body = mix(vec3(1.02,.97,.90), vec3(.50,.56,.66), smoothstep(.42,.80,thick)) + vec3(.75,.58,.36) * rim * (1. - cloud * .6);
            c = mix(c, body, cloud * .62 * smoothstep(.01,.16,d.y));
        }
        #endif
        // Neither shot reaches the stellar fade (uDay >= 1.35).
        if (d.y > .05) {
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }
        float az = atan(d.x, -d.z);
        float hills = .006 + .036*fbm(vec2(az*6.,1.)) + .005*vn(vec2(az*95.,5.));
        vec3 mist = hazeCol(d);
        c = mix(c, mist*.67, 1.-smoothstep(hills-.001,hills+.001,d.y));
        float hedge = .002 + .011*vn(vec2(az*22.,3.)) + .003*vn(vec2(az*138.,3.));
        float trees = smoothstep(.32,.63,vn(vec2(az*31.,8.)));
        float crown = vn(vec2(az*340.,d.y*324.));
        hedge += trees*(.002+.006*crown) + .0015*vn(vec2(az*990.,2.));
        c = mix(c, mist*(.34+.085*crown+.05*vn(d.xy*610.)) + vec3(.006,.009,.001), 1.-smoothstep(hedge-.001,hedge+.001,d.y));
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  dome.frustumCulled = false;
  // The sky comes last of the solid things and, in the chase, the ground after the crop:
  // both are then only shaded where they show.
  dome.renderOrder = 2;
  scene.add(dome);

  // ---------- ground: road, verge, corn canopy; one strip that follows the camera ----------
  const xs = [-1400, -700, -400, -240, -150, -95, -60, -38, -24, -14, -8, -5, -EDGE - 0.02, -EDGE, -3.3, -ROAD, -1.4, 0, 1.4, ROAD, 3.3, EDGE, EDGE + 0.02, 5, 8, 14, 24, 38, 60, 95, 150, 240, 400, 700, 1400];
  const zs: number[] = [];
  for (let i = 0; i <= 150; i++) zs.push(30 - 1.1 * i * Math.pow(1.034, i));
  const gp: number[] = [], gi: number[] = [];
  for (const z of zs) for (const x of xs) gp.push(x, Math.abs(x) > EDGE ? 1 : 0, z);
  for (let j = 0; j < zs.length - 1; j++)
    for (let i = 0; i < xs.length - 1; i++) {
      const a = j * xs.length + i;
      gi.push(a, a + 1, a + xs.length, a + 1, a + xs.length + 1, a + xs.length);
    }
  const gg = new THREE.BufferGeometry();
  gg.setAttribute("position", new THREE.Float32BufferAttribute(gp, 3));
  gg.setIndex(gi);
  const YARD = /* glsl */ `float yard(vec2 q){ vec2 d = abs(q - vec2(0., uHouse - 6.)) - vec2(23., 36.); return smoothstep(3., 0., max(d.x, d.y)); }`;
  const lift = home ? (tier.density < 0.5 ? "14., 33." : tier.name === "mid" ? "22., 48." : "29., 64.") : `${(span.far * 0.5).toFixed(1)}, ${(span.far * 0.86).toFixed(1)}`;
  const ground = new THREE.Mesh(gg, new THREE.ShaderMaterial({
    uniforms: u, side: THREE.DoubleSide, defines: crop,
    vertexShader: `#define OCT 3\n${NOISE} uniform float uS, uHouse; uniform vec3 uCam; varying vec3 vW; varying float vTop, vLift; ${YARD}
      void main(){ vec3 q = position; q.z += uCam.z; float far = smoothstep(${lift}, length(q.xz - uCam.xz)); vLift = far;
        float flat_ = yard(q.xz); vTop = q.y;
        vec2 soil = vec2(q.x, q.z - uS);
        float hill = (fbm(soil * vec2(.009,.013)) - .42) * 19. * smoothstep(16., 180., abs(q.x));
        float canopy = .80 + .21 * vn(soil * .25) + .055 * sin(q.x*8.267);
        far *= canopy;
        // Ease the canopy down beside the lane. The outermost rows are live stalks.
        if (uHouse < -100.) far *= smoothstep(3.94,5.44,abs(q.x));
        q.y = q.y * mix(.02, ${TOP.toFixed(2)}, far) * (1. - flat_) + hill; vW = q; gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); }`,
    fragmentShader: `#define OCT 4\n${NOISE}${sky_}${light_} uniform float ${home ? "uS, " : ""}uHouse; uniform vec3 uAir; varying vec3 vW; varying float vTop, vLift; ${YARD}
      // the road in relief: worn ruts, a grassy crown, stones and washed-out grooves
      float relief(vec2 q){ float t = abs(abs(q.x) - .88 + .16*(vn(vec2(q.y*.14,2.))-.5)); return .42 * smoothstep(.06,.34,t) + .34 * vn(q * vec2(13.,11.)) + .24 * vn(q * vec2(31.,27.)); }
      void main(){
        vec3 V = vW - cameraPosition; float dist = length(V); V /= dist;
        vec2 q = vec2(vW.x, vW.z - uS); float ax = abs(q.x), px = max(fwidth(q.x), 1e-4), pz = max(fwidth(q.y), 1e-4);
        vec3 S = sunCol(), A = ambCol();
        float cave = 1.;
        // Follow the view down into the relief close by, so stones and rut edges cover what is behind them.
        if (${tier.name === "low" ? "false" : "ax < 3.4 && dist < 30. && V.y < 0."}) {
          const float K = ${tier.name === "high" ? 8 : 5}.; float deep = .075 * smoothstep(30., 14., dist) * smoothstep(3.4, 2.7, ax), lift = 1., was = 0., h = 0.; vec2 d = V.xz / max(-V.y, .14) * deep / K;
          for (int i = 0; i < ${tier.name === "high" ? 8 : 5}; i++) { h = relief(q); if (h > lift) break; was = lift - h; lift -= 1. / K; q += d; }
          float over = max(h - lift, 0.); q -= d * over / max(over + was, 1e-3); h = relief(q);
          cave = mix(1., clamp(.62 + .62 * h - 1.1 * max(relief(q + uSun.xz * .07) - h, 0.), .3, 1.25), smoothstep(0., .03, deep)); ax = abs(q.x);
        }
        // road
        float track = abs(ax - .88 + .16*(vn(vec2(q.y*.14,2.))-.5));
        float rut = 1.-smoothstep(.085,.29,track);
        float gravel = mix(.5, vn(q * vec2(34., 26.)), smoothstep(.05, .012, max(px, pz * .3))), broad = fbm(q * vec2(.9, .16));
        vec3 dirt = mix(vec3(.16,.095,.055), vec3(.39,.254,.155), broad) * (.54 + .89 * gravel) * mix(.86, 1.26, rut);
        float grooves = vn(vec2(track*42., q.y*.83));
        dirt *= 1. + (grooves-.5)*.42*rut*(1.-smoothstep(.01,.05,px));
        dirt *= cave;
        dirt *= 1.-.43*smoothstep(.68,.87,vn(q*vec2(5.,6.)))*(1.-smoothstep(.04,.23,pz));
        // verge grass
        float tuft = fbm(q * vec2(3.1, 2.2)); float fine = mix(.5, vn(q * vec2(40., 13.)), smoothstep(.05, .01, px));
        vec3 grass = mix(vec3(.105,.125,.032), vec3(.27,.235,.075), tuft) * (.55 + .8 * fine);
        float edge = smoothstep(${(ROAD - 0.35).toFixed(2)}, ${(ROAD + 0.35).toFixed(2)}, ax + (tuft - .5) * .9);
        vec3 alb = mix(dirt, grass, edge);
        float nl = max(uSun.y, .03) * 1.15 + .22;
        // corn canopy: rows, plants, and broad patches, each fading to its average before it can alias
        float corn = smoothstep(${(EDGE - 0.05).toFixed(2)}, ${(EDGE + 0.05).toFixed(2)}, ax) * smoothstep(.02, .3, vTop) * (1. - yard(vW.xz));
        if (corn > 0.) {
        #ifdef FIELD
          // No canopy contribution below the first visible layer.
          vec3 floor_ = mix(vec3(.105,.070,.042), vec3(.235,.170,.085), smoothstep(.52,.78, vn(q * vec2(9., 6.)))) * (.55 + .7 * vn(q * 31.));
          if (vLift <= .35) alb = mix(alb, floor_, corn);
          else {
        #endif
        float rowNoise = vn(q * vec2(.46,.09)) - .5;
        float row = mix(.5, .5 + .5 * cos(q.x * 8.267 + rowNoise*1.65), 1. - smoothstep(.07,.29,px));
        float plant = mix(.5, vn(q * vec2(5.2, 4.4)), smoothstep(.3, .07, max(px, pz * .4)));
        float leafy = mix(.5, vn(q * vec2(17., 15.)), smoothstep(.09, .02, max(px, pz * .4)));
        float patch_ = fbm(q * vec2(.012, .0045) + 7.);
        float band = fbm(q * vec2(.006, .022) + vec2(2., 19.));
        vec3 can = mix(vec3(.028,.038,.004), vec3(.113,.137,.012), clamp(row * .24 + plant * .53 + leafy * .31, 0., 1.)) * mix(.54, 1.46, patch_);
        can = mix(can, vec3(.088,.097,.011) * mix(.8, 1.25, patch_), smoothstep(60., 700., dist) * .65);
        can *= mix(vec3(.58,.65,.57), vec3(1.78,1.5,.9), smoothstep(.29,.67,band));
        // Row relief and the seed pattern stay pinned to the same soil at all heights.
        float gust = vn(q * vec2(.092,.043) - vec2(uT*.26,0.));
        float comb = .5 + .5*cos(q.x*8.26735 + 1.65*rowNoise + .52*gust);
        float grain = mix(.5, vn(q*vec2(3.,2.9)), 1.-smoothstep(.16,.58,max(px,pz)));
        float blade = mix(.5, .28*grain + .72*comb,1.-smoothstep(.08,.36,px));
        float crown = clamp(.54*blade + .68*grain - .16,0.,1.);
        can *= mix(vec3(.42,.48,.36),vec3(1.28,1.12,.82),crown) * (.79+.24*gust);
        // Long furrows need anisotropic filtering. Keep cross-row contrast
        // while averaging the individual stalks along the viewing direction.
        float breakup = vn(vec2(q.x*2.65, q.y*.66));
        float tuftLight = mix(.5, breakup, 1.-smoothstep(.36,1.8,pz));
        float clumps = vn(vec2(q.x*.79,q.y*.19) + 9.);
        // Filter along each row separately. Small irregular leaf glints survive
        // at grazing angles without making the distant canopy a striped plane.
        float ripples = vn(q*vec2(5.8,1.9)+vec2(2.*gust,clumps));
        float tops = vn(q*vec2(11.3,4.2)+vec2(gust,2.*ripples));
        float motes = mix(.5,tops,1.-smoothstep(.24,.98,pz));
        float tissue = mix(.5,ripples,1.-smoothstep(.7,2.8,pz));
        can *= .44 + 1.06*smoothstep(.18,.83,motes*.51+tissue*.49);
        can += vec3(.135,.114,.019)*smoothstep(.6,.87,motes)*(.28+blade);
        can *= mix(.41,1.,smoothstep(.1,1.,vTop));
        float shade = mix(.58,1.48,smoothstep(.18,.82,tuftLight*.66+clumps*.34));
        can *= shade * mix(.48,1.04,smoothstep(5.,32.,dist));
        can = mix(can, can*vec3(1.06,1.15,1.12), smoothstep(18.,65.,dist));
        can += vec3(.034,.027,.004)*pow(crown,4.)*smoothstep(8.,28.,dist);
        #ifdef FIELD
          float lum = dot(can, vec3(.30,.59,.11));
          can = mix(can, lum * vec3(.80,1.13,.34), .72) * mix(.92, 1.06, patch_);
          can = mix(floor_, can, smoothstep(.35,.85,vLift));
        #endif
        alb = mix(alb, can, corn);
        #ifdef FIELD
          }
        #endif
        }
        #ifndef FIELD
          vec2 trail = vW.xz - vec2(13.1,-16.);
          float tracks = abs(abs(trail.y + .64*trail.x + .011*trail.x*trail.x)-1.4);
          float wear = (1.-smoothstep(.12,.42,tracks+.12*(tuft-.5)))*smoothstep(-9.,-3.,trail.x);
          alb = mix(alb,dirt*.74,wear*.67);
          alb *= 1.-.67*exp(-dot(trail,trail*vec2(.104,.21)));
        #endif
        // the crop's own shadow across the verge and road
        float reach = ${TOP.toFixed(1)} * abs(uSun.x) / max(uSun.y, .1), side = sign(uSun.x) * q.x;
        float sh = smoothstep(${EDGE.toFixed(2)} - reach - .35, ${EDGE.toFixed(2)} - reach + .35, side + (vn(vec2(q.y * 2.6, 1.)) - .5) * .9) * (1. - corn) * (1. - yard(vW.xz)) * step(side, ${EDGE.toFixed(2)});
        #ifdef FIELD
          vec3 at = vec3(vW.x, .04, vW.z);
          sh = 1. - canopySun(at);
          float inCrop = corn * (1. - smoothstep(.35,.85,vLift));
          sh = mix(sh, 0., corn * smoothstep(.35,.85,vLift));
          if (inCrop > 0.) A = A * mix(1., canopySky(at), inCrop) + canopyBounce(at, 0.) * .5 * inCrop;
          if (uTurnDistance > 0. && vW.z > -3. && q.x < -2.7) {
            float lane = abs(q.x-pathX(vW.z));
            float tire = 1.-smoothstep(.10,.24,abs(lane-.88)+.055*(fine-.5));
            float rolled = (1.-smoothstep(1.1,1.6,lane))*smoothstep(-3.,-.6,vW.z);
            alb = mix(alb,mix(mix(grass,dirt,.4),dirt*.54,tire),rolled);
            sh *= 1.-rolled*.62;
          }
        #endif
        // Dry granular dirt with shallow relief and a broad GGX grazing highlight.
        vec3 c = alb * (S * nl * (1. - sh * .86) + A);
        if (ax < 3.6 && dist < 90.) {
          float rough = clamp(.91-.23*rut+.08*(broad-.5),.58,1.);
          vec3 N = normalize(vec3((gravel-.5)*.37 + (grooves-.5)*rut*.14,1.,(fine-.5)*.22));
          vec3 H = normalize(uSun-V);
          float a2 = pow(rough,4.);
          float denom = pow(max(dot(N,H),0.),2.)*(a2-1.)+1.;
          float D = a2/(3.14159*denom*denom);
          float F = .035+.965*pow(1.-max(dot(H,-V),0.),5.);
          float k = (rough+1.)*(rough+1.)*.125;
          float nv = max(0.,dot(N,-V)), ns = max(0.,dot(N,uSun));
          float vis = .25/(mix(nv,1.,k)*mix(ns,1.,k));
          vec3 diffuse = alb*(A + S*(.15+ns*1.18)*(1.-sh*.86));
          vec3 glint = S*ns*D*F*vis*(1.-sh);
          c = mix(c,diffuse+glint,(1.-edge)*(1.-smoothstep(35.,90.,dist)));
        }
        // Project the moving wing, body and tail along the sun vector.
        vec2 rel = vW.xz - uAir.xz + uSun.xz * max(0.,uAir.y-vW.y)/max(.1,uSun.y);
        float wing = (1.-smoothstep(5.5,7.,abs(rel.x)))*(1.-smoothstep(.12,.92,abs(rel.y)));
        float body = (1.-smoothstep(.1,.6,abs(rel.x)))*(1.-smoothstep(${home ? ".9,2.2" : "2.6,3.7"},abs(rel.y)));
        c *= 1.-.46*max(wing,body)*(1.-smoothstep(8.,22.,uAir.y));
        // low sun glows through the leaves
        c += corn * ${home ? "1." : "smoothstep(.35,.85,vLift)"} * vec3(.20,.24,.04) * S * pow(max(dot(V, uSun), 0.), 5.) * .55;
        // Diffuse occlusion along the foundation, including on the low tier.
        vec2 wall = max(abs(vW.xz - vec2(0., uHouse)) - vec2(10., 4.), 0.);
        c *= 1. - .62 * exp(-dot(wall,wall)*.38);
        c = fogged(c, V, dist);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  ground.frustumCulled = false;
  ground.renderOrder = 1;
  scene.add(ground);

  // ---------- corn: rows are fixed in x, and wrap endlessly in z ----------
  const cornMat = new THREE.ShaderMaterial({
    uniforms: u, side: THREE.DoubleSide,
    defines: {},
    vertexShader: `#define OCT 3\n${NOISE} attribute vec4 inst; attribute vec3 color; uniform float uT, uS, uHouse, uWake, uTurn; uniform vec3 uCam; varying vec3 vC, vN, vW; varying float vH; varying vec2 vLeaf; ${YARD}
      void main(){
        float back = mix(BACK, SPAN - BACK, uTurn), z = inst.y + uS; z = uCam.z + back - mod(uCam.z + back - z, SPAN);
        float d = length(vec2(inst.x, z) - uCam.xz), k = smoothstep(0., 4., min(uCam.z + back - z, z - uCam.z - back + SPAN));
        #ifdef FARSET
          k *= smoothstep(NEAR - 5., NEAR + 1., d);
          // Feather the ends of the rendered rows at different distances.
          float fringe = SPAN * (.66 + .20*inst.w);
          k *= 1. - smoothstep(fringe - SPAN*.31, fringe, d);
          k *= 1. - smoothstep(OUTER*.64,OUTER,abs(inst.x));
        #else
          k *= 1. - smoothstep(NEAR - 1., NEAR + 5., d);
        #endif
        k *= 1. - step(.4, yard(vec2(inst.x, z)));
        if (k <= .001) { gl_Position = vec4(2.,2.,2.,1.); return; }
        float a = inst.z * 6.283, s = (.84 + .29 * fract(inst.z * 7.3)) * k; float ca = cos(a), sa = sin(a);
        vec3 q = position * s; q.xz = mat2(ca, sa, -sa, ca) * q.xz; vec3 n = normal; n.xz = mat2(ca, sa, -sa, ca) * n.xz;
        // gusts roll across the field; each plant lags a little, and the truck pulls air along
        float g = vn(vec2(inst.x * .06 - uT * .55, (z - uS) * .05 + uT * .3)); float h = position.y * .5;
        float w = (g * g * .34 + .05 * sin(uT * 3.1 + inst.w * 20.) * (.4 + g)) * h * h;
        q.x += (.16*inst.w-.08)*h*h - w * s;
        q.y += .12*sin(inst.w*51.+position.y*3.)*length(position.xz); q.z += w * .35 * s;
        float wake = uWake * exp(-pow(abs(z - 5.) * .13, 2.)) * exp(-(abs(inst.x) - ${EDGE.toFixed(1)}) * .55);
        q.z += wake * h * h * .55; q.x += sign(inst.x) * wake * h * h * .4 + wake * sin(uT * 17. + inst.w * 30.) * h * .07;
        q += vec3(inst.x, 0., z); vW = q; vN = n; float dry = smoothstep(.64,.98,inst.w)*.62 + .35*(1.-h);
        vC = color * mix(vec3(.56,.57,.33),vec3(1.16,.62,.26),dry) * (.63 + .67 * inst.z); vH = position.y; vLeaf = uv;
        gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); }`,
    fragmentShader: `#define OCT 3\n${NOISE}${SKY}${LIGHT} varying vec3 vC, vN, vW; varying float vH; varying vec2 vLeaf;
      #ifdef MAIZE
        uniform sampler2D leafColor, leafNormal;
      #endif
      void main(){ vec3 V = vW - cameraPosition; float dist = length(V); V /= dist; vec3 n = normalize(vN); if (dot(n, V) > 0.) n = -n;
        vec3 pigment = vC;
        #ifdef MAIZE
          vec3 albedo = texture2D(leafColor,vLeaf).rgb;
          vec2 veins = texture2D(leafNormal,vLeaf).xy*2.-1.;
          vec3 dx = cross(dFdy(vW), n), dy = cross(n, dFdx(vW));
          vec3 T = dx*dFdx(vLeaf.x) + dy*dFdy(vLeaf.x);
          vec3 B = dx*dFdx(vLeaf.y) + dy*dFdy(vLeaf.y);
          n = normalize(n + .52*(veins.x*T + veins.y*B)*inversesqrt(max(1e-12,max(dot(T,T),dot(B,B)))));
          pigment *= mix(vec3(1.),clamp(albedo*vec3(4.,2.7,10.),.38,2.2),.78*(1.-smoothstep(1.91,2.09,vH)));
        #endif
        float depth = smoothstep(.1, 2.1, vH); float occ = mix(.10, 1., depth * depth);
        float nl = max(dot(n, uSun), 0.), tr = max(dot(-n, uSun), 0.);
        vec3 S = sunCol() * mix(.12, 1., smoothstep(.35, 1.75, vH));
        vec3 c = pigment * (S * (nl * .95 + .12) + ambCol() * occ * (.7 + .4 * n.y));
        c += pigment * vec3(1.32, 1.25, .46) * S * tr * (.45 + .9 * pow(max(dot(V, uSun), 0.), 3.));
        // Warm soil bounce below the leaves, cool sky reflection on the waxy side.
        c += pigment * vec3(.26,.164,.056) * (.5-.5*n.y) * (.37+.63*depth);
        float fresnel = .028+.972*pow(1.-clamp(dot(-V,n),0.,1.),5.);
        c += S * (.015+.18*fresnel) * pow(max(dot(reflect(V, n), uSun), 0.), 19.) * occ;
        #ifdef FARSET
          float fade = smoothstep(SPAN*.24,SPAN*.70,dist);
          c = mix(c, vec3(.073,.087,.009) * (.38 + .94*depth), fade*.54);
        #endif
        c = fogged(c, V, dist); gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const cornSets: THREE.Mesh[] = [];
  // The yard and wrap tests are per stalk, not per vertex. Compact the
  // instance list once per camera change, keeping the seed order intact.
  const selectRows: (() => void)[] = [];
  const farmVP = new THREE.Matrix4(), lastFarmVP = new THREE.Matrix4();
  const farmFrustum = new THREE.Frustum(), bounds = new THREE.Sphere(new THREE.Vector3(), 2.6);
  const NEAR = tier.name === "high" ? 13 : tier.name === "mid" ? 10 : 8;
  const sow = (full: boolean) => {
    const span = full ? NEAR + 14 : tier.name === "high" ? 102 : tier.name === "mid" ? 75 : 48, back = full ? 8 : 10;
    const rows = full ? (tier.name === "high" ? 10 : 6) : tier.name === "high" ? 39 : tier.name === "mid" ? 30 : 21, gap = full ? 0.21 : 0.38 / Math.max(0.7, tier.density);
    const r = rng(full ? 1 : 2), a: number[] = [];
    for (let i = 0; i < rows; i++)
      for (const s of [-1, 1])
        for (let z = 0; z < span; z += gap) a.push(s * (EDGE + 0.12 + i * 0.76 + (r() - 0.5) * 0.12), z + (r() - 0.5) * gap * 0.7, r(), r());
    const g = cornGeometry(full);
    g.setAttribute("inst", new THREE.InstancedBufferAttribute(new Float32Array(a), 4));
    g.instanceCount = a.length / 4;
    const m = cornMat.clone();
    m.uniforms = u;
    m.defines = { SPAN: span.toFixed(1), BACK: back.toFixed(1), NEAR: NEAR.toFixed(1), OUTER: (EDGE + rows * .76).toFixed(1), ...(full ? {} : { FARSET: "" }) };
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    scene.add(mesh);
    cornSets.push(mesh);
  };
  if (home) {
    sow(true);
    sow(false);
  }

  // ---------- dust: each puff belongs to one metre of road, so it stays where it was thrown up ----------
  const DN = Math.round(230 * Math.max(0.4, tier.density));
  const dg = new THREE.InstancedBufferGeometry();
  dg.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  dg.setIndex([0, 1, 2, 0, 2, 3]);
  const dr = rng(3);
  dg.setAttribute("seed", new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: DN * 4 }, (_, i) => (i % 4 === 0 ? Math.floor(i / 4) / DN : dr()))), 4));
  dg.instanceCount = DN;
  const dust = new THREE.Mesh(dg, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, defines: crop,
    vertexShader: `${TRACK} attribute vec4 seed; uniform float uS, uT, uWake; varying vec2 vQ; varying float vA, vK; varying vec3 vW;
      void main(){ float L = 62.; float behind = mod(uS - seed.x * L, L); float age = behind / L; // 0 at the wheels
        vec3 c = vec3((step(.5, seed.y) * 2. - 1.) * .8 + (seed.z - .5) * (.4 + age * 4.5), .12 + age * (1.3 + seed.w * 1.7), 1.7 + behind);
        c.x += pathX(c.z) - age * age * 4.; float size = .28 + age * 3.4 * (.6 + seed.w * .6);
        vA = smoothstep(0., .03, age) * pow(1. - age, 1.7) * uWake; vQ = position.xy; vK = seed.w + seed.z; vW = c;
        vec4 mv = viewMatrix * vec4(c, 1.); float near = smoothstep(.4, 3.4, -mv.z); vA *= near; mv.xy += position.xy * size; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `#define OCT 3\n${NOISE}${sky_}${light_}${SMOKE} varying vec2 vQ; varying float vA, vK; varying vec3 vW;
      void main(){ float r = length(vQ); if (r > 1.) discard; vec3 V = normalize(vW - cameraPosition);
        float w = vK * 9.; vec3 sm = smoke(mat2(cos(w), sin(w), -sin(w), cos(w)) * vQ * .5 + .5, .4 + .55 * fract(vK * 3. + uT * .05)); float a = sm.g * smoothstep(1., .5, r) * vA * 1.35;
        vec3 c = vec3(.50,.375,.25) * (sunCol() * (.42 + .3 * vQ.y * .5 + 1.5 * pow(max(dot(V, uSun), 0.), 5.)) + ambCol() * 1.1);
        #ifdef FIELD
          c = vec3(.46,.355,.245) * (sunCol() * canopySun(vW) * (.30 + .16 * vQ.y + .95 * pow(max(dot(V, uSun), 0.), 5.)) + ambCol() * .75);
        #endif
        c *= .55 + .85 * sm.r;
        gl_FragColor = vec4(c, a * .30);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  dust.frustumCulled = false;
  dust.renderOrder = 5;
  scene.add(dust);

  if (!home) {
    // Chaff entrained in the pickup wake. Seed in road space so a pause,
    // reverse scrub or change of refresh rate cannot restart the burst.
    const litter = new THREE.InstancedBufferGeometry();
    litter.setAttribute("position",new THREE.Float32BufferAttribute([-.5,0,0, .5,0,0, 0,2,.45],3));
    const count = Math.round(240*tier.density);
    litter.setAttribute("seed",new THREE.InstancedBufferAttribute(Float32Array.from({length:count*4},dr),4));
    litter.instanceCount = count;
    const chaff = new THREE.Mesh(litter,new THREE.ShaderMaterial({
      uniforms: u, side: THREE.DoubleSide,
      vertexShader: `${TRACK} uniform float uS,uWake; attribute vec4 seed; varying vec3 tint;
        void main(){
          float d = mod(uS + seed.x*22.,22.);
          float age = d/22., phase = seed.y*6.283 + d*1.64;
          float arc = 4.*age*(1.-age);
          float side = seed.z>.5 ? 1. : -1.;
          vec3 lift = vec3(side*(.88+seed.w*1.35*arc)-age*age*2.,
            .045 + arc*seed.y*1.66 + .13*arc*sin(phase*.43), 1.72 + d);
          lift.x += pathX(lift.z);
          float cut = smoothstep(2.9,4.8,-lift.x);
          lift.y += cut*arc*(.8+seed.z);
          vec3 q = position * (.013+.039*seed.z)*arc*uWake*(1.+cut*2.1);
          q.xy = mat2(cos(phase),sin(phase),-sin(phase),cos(phase))*q.xy;
          q.yz = mat2(cos(d),sin(d),-sin(d),cos(d))*q.yz;
          tint = mix(vec3(.41,.27,.058),vec3(.38,.49,.067),cut)*(.54+.5*sin(phase));
          gl_Position = projectionMatrix*viewMatrix*vec4(q+lift,1.);
        }`,
      fragmentShader: `varying vec3 tint;
        void main(){
          gl_FragColor = vec4(tint,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    chaff.frustumCulled = false;
    scene.add(chaff);
  }

  // ---------- light for the models ----------
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  const hemi = new THREE.HemisphereLight(0x9fc4ee, 0x5a5a28, 0.5);
  scene.add(sun, sun.target, hemi);
  if (tier.name === "high") {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    const c = sun.shadow.camera;
    c.left = c.bottom = -16;
    c.right = c.top = 16;
    c.near = 1;
    c.far = 90;
    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.6, color: 0x0a0806 }));
    catcher.rotation.x = -Math.PI / 2;
    catcher.position.set(0, 0.012, home ? -10 : 0);
    catcher.receiveShadow = true;
    catcher.name = "catcher";
    scene.add(catcher);
  }
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 6.6), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: "varying vec2 vUv; void main(){ float r = length(pow(abs(vUv), vec2(2.4))); gl_FragColor = vec4(.02,.014,.01, (1.-smoothstep(.45,1., r)) * .84); }",
  }));
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.02;
  scene.add(blob);

  const truck = new THREE.Group(), drone = new THREE.Group(), house = new THREE.Group();
  scene.add(truck, drone, house);
  const part: Record<string, THREE.Object3D> = {};
  const glow: THREE.MeshStandardMaterial[] = [];
  let wheelR = 0.38, bodyY = 0;

  // ---------- staging ----------
  // The camera falls back from the drone to pick up the truck, then cranes up.
  const drive = (x: number) => home ? 0 : x * (96 + 24 * x);
  const cruise = (x: number) => home ? 0 : lerp(12, 16, ramp(x, 0, 0.3));
  const rail = new Rail([
    { p: 0, pos: [-1.8, 11.2, 33], at: [0.1, 2.55, -33], fov: 41 },
    { p: 0.09, pos: [-2.45, 9.3, 27], at: [-0.1, 2.6, -26], fov: 42, roll: -.012 },
    { p: 0.19, pos: [-2.7, 6.1, 18.6], at: [0, 2.35, -15], fov: 43 },
    { p: 0.29, pos: [-0.85, 3.4, 13.2], at: [0, 1.9, -10], fov: 42 },
    { p: 0.42, pos: [0.55, 1.45, 10], at: [0, 1.45, -6], fov: 41 },
    { p: 0.56, pos: [2.06, 1.48, 9.6], at: [-0.3, 1.73, -3.1], fov: 43, roll: .011 },
    { p: 0.68, pos: [2.13, 3.25, 9.7], at: [0, 1.3, -5], fov: 46 },
    { p: 0.8, pos: [-1.35, 6.4, 13], at: [-0.6, 1.55, -7], fov: 46 },
    { p: 0.86, pos: [-2.7, 7.7, 14], at: [-1.8, 2.25, -9], fov: 46 },
    { p: 0.91, pos: [-3.8, 7.8, 14], at: [-6.4, 7.8, -32], fov: 42 },
    { p: 1, pos: [-7, 10, 14], at: [-26, 23, -52], fov: 39 },
  ]);
  const shift = steps([[0, 0], [0.19, 0], [0.26, 0.105], [0.36, 0.105], [0.48, -0.08], [0.59, -0.08], [0.71, 0], [1, 0]]);
  const fwd = new THREE.Vector3();
  const cA = new THREE.Color(), cB = new THREE.Color();
  const tri = (out: THREE.Color, d: number, ...[a,b,c]: [number,number,number]) => (d < 1 ? out.set(a).lerp(cB.set(b), d) : out.set(b).lerp(cB.set(c), d - 1));

  let combine: THREE.Group | undefined;
  function pose(dt: number, t: number) {
    T += cruise(p) * dt;
    const X = drive(p), S = X + T;
    const dS = S - lastS;
    slid = dS;
    lastS = S;
    const v = clamp(Math.abs(dS) / Math.max(dt, 1e-3) / 17);
    u.uT.value = t;
    u.uS.value = S;
    const turn = home ? -100 : drive(p) - drive(.54);
    u.uTurnDistance.value = turn;
    if (combine && !home) {
      combine.position.z = S - 82;
      combine.visible = combine.position.z < 12;
    }
    if (dt === 0) u.uWake.value = cruise(p) / 17;
    else u.uWake.value += (Math.max(v, cruise(p) / 17) - u.uWake.value) * (1 - Math.exp(-dt * 1.6));
    u.uHouse.value = home ? -27 : -10000;
    const day = home ? lerp(1.12, 0.78, shot) : 0.08;
    u.uDay.value = day;
    // the sun slides from high right to low, ahead of us
    const el = home ? lerp(lerp(0.42, 0.13, clamp(day)), -0.03, clamp(day - 1)) : .36, az = home ? lerp(1.25, .42, clamp(day)) : .92;
    u.uSun.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));

    // truck: wheels turn with the ground, body rides on springs a beat behind the bumps
    spin -= dS / wheelR;
    for (const k of ["wheel_FL", "wheel_FR", "wheel_RL", "wheel_RR"]) {
      const o = part[k];
      if (!o) continue;
      o.rotation.x = -spin;
      if (k[6] === "F") o.rotation.order = "YXZ", (o.rotation.y = 0.05 * Math.sin(S * 0.035));
    }
    const bump = (s: number) => Math.sin(s * 0.9) * 0.4 + Math.sin(s * 2.17 + 1) * 0.3 + Math.sin(s * 0.31 + 2) * 0.5;
    const go = u.uWake.value;
    const f = clamp(turn / 30);
    const yaw = Math.atan(8.8 * 6 * f * (1-f) / 30);
    truck.position.x = -8.8*ramp(turn,0,30) + .22*Math.sin(S*.021)*go*(1-f);
    truck.rotation.y = Math.PI + yaw + .012*Math.cos(S*.021)*go;
    blob.position.x = truck.position.x;
    blob.rotation.z = yaw;
    const offroad = ramp(turn,9,16);
    truck.position.y = offroad*(.036+.026*Math.sin(S*2.4)+.012*Math.sin(S*4.1));
    const b = part.truck_body;
    if (b) {
      b.position.y = bodyY + bump(S - 1.2) * 0.007 * go + Math.sin(t * 38) * 0.0012;
      b.rotation.x = (bump(S) - bump(S - 2.6)) * 0.002 * go - 0.02 * window4(p, 0.66, 0.7, 0.72, 0.76);
      b.rotation.z = Math.sin(S * 0.55 + 0.6) * 0.012 * go + .045*Math.sin(2*Math.PI*f) + offroad*.022*Math.sin(S*1.9);
    }
    // Shallow descending S-turn, passing close enough to read the wing planform.
    const chase = ramp(p, 0, .31), leave = ramp(p, .69, 1);
    const bank = .33*Math.cos(p*10.3+.32) + .12*Math.sin(t*.48) + .32*leave;
    const narrow = 1 - ramp(W/H,.5,1.45);
    drone.position.set(
      truck.position.x + (3.65*Math.sin(9*p+.7) + Math.sin(t*.4)*.45)*(1-.7*narrow) - leave*42,
      lerp(15.7, 5.84, chase) + .81*window4(p,.45,.54,.62,.72) + Math.sin(t*.57+1)*.22 + leave*26,
      lerp(-29, -13, chase) + Math.sin(t*.33)*.77 - leave*85 - narrow*21,
    );
    drone.rotation.set(.075 - .15*chase - .12*leave, Math.PI - .51*Math.cos(9*p+.7) + leave*.5, bank, "YXZ");
    u.uAir.value.copy(drone.position);
    if (home) u.uAir.value.y = 100;
    drone.visible = !home;
    house.position.set(0, 0, u.uHouse.value);
    house.visible = home;
    if (home) {
      truck.position.z = -3.6;
      blob.position.z = -3.6;
    }
    for (const m of glow) m.emissiveIntensity = lerp(0.1, 3.4, ramp(day, 1.0, 1.55)) * (m.name === "tail" ? 1.2 : 1);

    sun.position.copy(u.uSun.value).multiplyScalar(42);
    sun.position.y = Math.max(sun.position.y, 2.2);
    sun.target.position.set(home ? 0 : truck.position.x, 0, home ? -12 : 0);
    sun.position.add(sun.target.position);
    sun.color.copy(tri(cA, day, 0xfff1dc, 0xffa050, 0xff6a3a));
    sun.intensity = day < 1 ? lerp(3.3, 3.6, day) : lerp(3.6, 0.1, day - 1);
    hemi.color.copy(tri(cA, day, 0x9fc4ee, 0xa08aa8, 0x33486e));
    hemi.intensity = !home ? 1.03 : day < 1 ? 0.7 : lerp(0.7, 0.35, day - 1);
    scene.environmentIntensity = day < 1 ? lerp(1, 0.75, day) : lerp(0.75, 0.1, day - 1);
  }

  // These two shots always start with the same environment. Load the
  // original half floats and keep the live bake for unsupported browsers.
  async function cachedLight() {
    const bytes = (await readAway(home ? "/light/home.hdrz" : "/light/earth.hdrz"))?.bytes;
    const size = 768*1024*8;
    if (!bytes || bytes.byteLength !== size + (home ? 0 : 512*256*8)) return false;
    const texture = (offset:number,w:number,h:number) => {
      const t = new THREE.DataTexture(new Uint16Array(bytes,offset,w*h*4),w,h,THREE.RGBAFormat,THREE.HalfFloatType);
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      return t;
    };
    const env = texture(0,768,1024);
    env.mapping = THREE.CubeUVReflectionMapping;
    scene.environment = env;
    if (!home) {
      const air = texture(size,512,256);
      air.wrapS = THREE.RepeatWrapping;
      u.tAir.value = air;
    }
    return true;
  }
  async function prepareLight() {
    pose(0, 0);
    if (process.env.NEXT_PUBLIC_BAKE_LIGHTING !== "1" && await cachedLight()) return;
    if (home) u.uDay.value = .6;
    else {
      airRT = await bakeAir(renderer, u.uSun.value);
      u.tAir.value = airRT.texture;
    }
    const es = new THREE.Scene();
    const em = new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, toneMapped: false,
      vertexShader: "varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: `#define OCT 3\n${NOISE}${sky_} varying vec3 vD; void main(){
          // Pre-filtered sky and one diffuse bounce from the lane and field.
          vec3 d = normalize(vD);
          vec2 at = d.xz * (2.4/max(-d.y,.02));
          vec3 soil = mix(vec3(.245,.16,.088),vec3(.081,.10,.017),smoothstep(2.6,4.,abs(at.x)));
          vec3 ground = soil*(.85+.53*max(dot(normalize(vec3(d.x,1.,d.z)),uSun),0.));
          gl_FragColor = vec4(mix(ground,min(skyCol(d),vec3(4.)),smoothstep(-.04,.035,d.y)),1.);
        }` });
    const eb = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), em);
    es.add(eb);
    await lightFrom(renderer, scene, es);
    if (process.env.NEXT_PUBLIC_BAKE_LIGHTING === "1") {
      const save = (rt: THREE.WebGLRenderTarget, name: string) => {
        const pixels = new Uint16Array(rt.width*rt.height*4);
        renderer.readRenderTargetPixels(rt,0,0,rt.width,rt.height,pixels);
        const bytes = new Uint8Array(pixels.buffer);
        let data="";
        for(let i=0;i<bytes.length;i+=16384) data+=String.fromCharCode(...bytes.subarray(i,i+16384));
        Object.assign(window,{ [name]: [rt.width,rt.height,btoa(data)] });
      };
      save(scene.userData.lit, "lightPixels");
      if (airRT) save(airRT, "airPixels");
    }
    eb.geometry.dispose();
    retire(renderer, em);
  }

  const warm = new THREE.Vector3();
  grade.movers = home ? [] : [{ body: truck, r: 3.4 }, { body: drone, r: 9 }];
  grade.reach = 0.6;
  grade.sun = u.uSun.value;
  return {
    async load(onProgress) {
      // The shaders already in the scene compile while the models download.
      const smoke = home ? null : loadSmoke();
      let done = 0;
      const tick = <T,>(q: Promise<T>) => q.then((x) => (onProgress(++done * .16), x));
      const assets = Promise.all([
        tick(loadLocal("truck", "truck").then((x) => x!.model)), tick(home ? Promise.resolve(new THREE.Group()) : loadModel("drone")), tick(home ? loadLocal("house", "house").then((x) => x!.model) : Promise.resolve(new THREE.Group())),
        home ? tick(loadLocal("corn")) : null,
        home ? null : tick(plantField(scene, tier, u, cornGeometry)),
        smoke, loadLocal("combine"),
      ] as const);
      grade.prepare(scene, cam);
      const [[tm, dm, hm, maize, plants, texture, machine]] = await Promise.all([assets, prepareLight()]);
      if (machine) {
        combine = machine.model;
        combine.scale.setScalar(5.85);
        combine.rotation.y = home ? -.94 : -.22;
        combine.position.set(home ? 13.1 : 6.7, .015, home ? -16 : -82);
        eachMesh(combine, (mesh,mat) => {
          mesh.castShadow = mesh.receiveShadow = tier.name === "high";
          mat.metalness = .16;
          mat.roughness = .64;
        });
        scene.add(combine);
      }
      if (texture) u.tSmoke.value = texture;
      if (home) {
        if (maize && cornSets[0]) {
          // twice the leaves of ours, so half the plants
          const old = cornSets[0].geometry, all = old.getAttribute("inst"), few: number[] = [];
          for (let i = 0; i < all.count; i += 2) few.push(all.getX(i), all.getY(i), all.getZ(i), all.getW(i));
          const g = suppliedCorn(maize.model, new THREE.InstancedBufferAttribute(new Float32Array(few), 4));
          if (g) {
            cornSets[0].geometry = g;
            old.dispose();
          }
        }
        cornSets.forEach((mesh,index) => {
          const g = mesh.geometry as THREE.InstancedBufferGeometry;
          const inst = g.getAttribute("inst") as THREE.InstancedBufferAttribute;
          const source = inst.array.slice();
          const defines = (mesh.material as THREE.ShaderMaterial).defines;
          const width = Number(defines.SPAN), back = Number(defines.BACK);
          inst.setUsage(THREE.DynamicDrawUsage);
          selectRows.push(() => {
            const end = cam.position.z + lerp(back,width-back,u.uTurn.value);
            let n = 0;
            for (let i=0; i<source.length; i+=4) {
              const x=source[i]!, y=source[i+1]!;
              const z=y+width*Math.floor((end-y)/width);
              // Allow for floating point wrap at either end of the span.
              if (end-z<.001 || z-end+width<.001) continue;
              if (Math.abs(x)<23 && Math.abs(z-u.uHouse.value+6)<36) continue;
              const d2=(x-cam.position.x)**2+(z-cam.position.z)**2;
              if (index===0 ? d2>(NEAR+5.01)**2 : d2<(NEAR-5.01)**2) continue;
              bounds.center.set(x,1.1,z);
              if (!farmFrustum.intersectsSphere(bounds)) continue;
              inst.setXYZW(n++,x,y,source[i+2]!,source[i+3]!);
            }
            g.instanceCount=n;
            if (n) {
              inst.clearUpdateRanges();
              inst.addUpdateRange(0,n*4);
              inst.needsUpdate=true;
            }
          });
        });
      } else {
        field = plants!;
      }
      truck.add(tm);
      dm.scale.setScalar(1.14);
      drone.add(dm);
      house.add(hm);
      for (const g of [tm, dm, hm]) g.traverse((o) => { if (o.name) part[o.name] = o; });
      for (const g of [truck, drone, house])
        eachMesh(g, (m, mat) => {
          m.castShadow = m.receiveShadow = tier.name === "high" && g !== drone;
          if (g === drone && mat.isMeshStandardMaterial && mat.map) {
            // The baked maps carry the worn paint; leave them alone.
            mat.envMapIntensity = 1.05;
          }
          if (mat.map) mat.map.anisotropy = 8;
          if (mat.emissive && mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.01 && !glow.includes(mat)) glow.push(mat);
        });
      // Lacquer over the pickup's own red, dulled by road dust that climbs from the sills.
      const lacquer = new Map<THREE.Material, THREE.MeshStandardMaterial>();
      eachMesh(truck, (m, mat) => {
        if (mat.name !== "paint" && mat.name !== "chrome") return;
        if (!lacquer.has(mat)) {
          const next = tier.name === "low" ? mat : mat.name === "paint" ? coated(mat, { clearcoat: 1, clearcoatRoughness: 0.09 }) : coated(mat, { anisotropy: 0.5 });
          lacquer.set(mat, mat.name === "paint" ? weather(next, "paint", {}, `
            float low = smoothstep(1.15, .35, vWorld.y), dirt = clamp(low * (.35 + 1.1 * grime(vAt * 2.3, face)) + .35 * smoothstep(.5, .75, grime(vAt * 5.1, face)) * smoothstep(.3, 1., up), 0., .85);
            float scratch = smoothstep(.93, .97, vn(vec2(vAt.z * 3. + vAt.y * 2., vAt.y * 160.))) * smoothstep(.55, .7, vn(vAt.zy * 2.2)) * .35;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30,.215,.14), dirt * .75); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42), scratch);
            roughnessFactor = mix(roughnessFactor, .95, dirt);`) : weather(next, "chrome", {}, `
            float film = smoothstep(.9, .3, vWorld.y) * (.3 + .7 * grime(vAt * 3.7, face)) * .6; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30,.215,.14), film); roughnessFactor = mix(roughnessFactor, .9, film); metalnessFactor *= 1. - film;`));
          if (next !== mat) mat.dispose();
        }
        m.material = lacquer.get(mat)!;
      });
      if (home) {
        eachMesh(house, (_, mat) => {
          if (mat.name === "wall" || mat.name === "frames") weather(mat, "boards", {}, `
            // sun-cracked paint lifting off the boards, and rain streaks below every ledge
            float flake = grime(vAt * 2.6, face) + .22 * (vn(vec2(vAt.x + vAt.z, vAt.y * 9.) * 4.) - .5), bare = smoothstep(.56, .66, flake + .16 * smoothstep(2.2, .4, vAt.y));
            float streak = fbm(vec2((vAt.x + vAt.z) * 5., vAt.y * .5));
            diffuseColor.rgb *= 1. - .26 * smoothstep(.42, .8, streak); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.21,.165,.125) * (.7 + .6 * vn(vec2((vAt.x + vAt.z) * 40., vAt.y * 3.))), bare * .55);
            roughnessFactor = mix(roughnessFactor, .97, bare); normal = rough3(normal, .006 * (1. - bare) * smoothstep(.5, .62, flake));`);
        });
        // ---------- washing on the line: the sheets play a cloth simulation, the rope hangs by its own ----------
        const hang = await loadCloth({ uT: u.uT }, { uniforms: { uDay: u.uDay, uSun: u.uSun }, head: `#define OCT 3\n${NOISE}${SKY}${LIGHT}`, body: `
          vec3 V = vW - cameraPosition; float dist = length(V); V /= dist; vec3 n = normalize(vN); if (dot(n, V) > 0.) n = -n;
          float weave = .93 + .07 * vn(vU * vec2(260., 190.)), hem = 1. - .16 * smoothstep(.03, .02, min(min(vU.x, 1. - vU.x), vU.y));
          // thin linen: what falls on the far side glows through
          vec3 c = uTint * weave * hem * (sunCol() * (.85 * max(dot(n, uSun), 0.) + .62 * max(dot(-n, uSun), 0.) * vec3(1.,.93,.80)) + ambCol() * (.8 + .3 * n.y) + sunCol() * vec3(.05,.045,.018) * (1. - n.y));
          gl_FragColor = vec4(fogged(c, V, dist), 1.);` });
        const wood = new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 0.95 }), A = new THREE.Vector3(-20.6, 2.25, -19.5), B = new THREE.Vector3(-12.9, 2.25, -21.5);
        for (const q of [A, B]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 2.4, 8), wood);
          post.position.set(q.x, 1.15, q.z);
          post.castShadow = tier.name === "high";
          scene.add(post);
        }
        washing = new Ropes(1, 14, 0.012, new THREE.MeshStandardMaterial({ color: 0xb9ad98, roughness: 0.9 }));
        washing.add(A, B, 1.004);
        washing.settle(() => {});
        scene.add(washing.mesh);
        const across = Math.atan2(-(B.z - A.z), B.x - A.x);
        [0xf4efe4, 0xdfe6ea, 0xc98d74, 0xf1ece0].forEach((tint, i) => {
          const sheet = hang(tint, i * 0.27), f = 0.14 + i * 0.235;
          sheet.position.lerpVectors(A, B, f);
          sheet.position.y -= 0.02 + 0.31 * 4 * f * (1 - f);
          sheet.rotation.y = across;
          sheet.scale.set(1.02, i === 2 ? 0.8 : 1.3, 1.1);
          scene.add(sheet);
        });
      }
      bodyY = part.truck_body?.position.y ?? 0;
      const w = part.wheel_FL;
      if (w) {
        const bb = new THREE.Box3().setFromObject(w);
        wheelR = (bb.max.y - bb.min.y) / 2;
      }
      lastS = drive(p);
      pose(0, 0);
      onProgress(.82);
      await grade.warm(scene, cam);
      onProgress(1);
    },
    setProgress(x) {
      shot = x;
      p = home ? 0.8 : x;
    },
    resize(w, h) {
      W = w;
      H = h;
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      grade.resize(w, h);
    },
    frame(dt, t) {
      pointer.step(dt);
      pose(dt, t);
      const open = home ? 1 : 0.75, d = drift(t, 0.005 * open);
      const shake = (0.00022+.0016*ramp(p,.615,.68)) * u.uWake.value * window4(p, 0.16, 0.24, 0.76, 0.88);
      rail.apply(cam, p, { x: d.x - pointer.x * 0.02 * open + shake * Math.sin(t * 31), y: d.y - pointer.y * 0.012 * open + shake * Math.sin(t * 37 + 1) });
      if (home) {
        // Dolly from the lane to the porch, the truck passing across the foreground.
        const s = ramp(shot, 0, 1);
        cam.position.set(lerp(-0.8, -4.4, s), lerp(2.1, 1.65, s), lerp(14, -4, s));
        cam.fov = 44 + 31 * clamp(1.2 - cam.aspect);
        cam.lookAt(lerp(0, 1, s), lerp(8.1, 4.1, s), -26);
        cam.updateProjectionMatrix();
      }
      if (!home && p > .54) {
        const follow = ramp(p,.54,.62);
        const turn = clamp(u.uTurnDistance.value/30);
        const lag = 4*turn*(1-turn);
        const narrow = clamp(1.2-cam.aspect);
        cam.position.x += truck.position.x + lag*(1.9-1.3*narrow);
        cam.position.y += follow*(.65 + .85*lag);
        cam.rotateY(lag*(.17-.074*narrow));
        cam.rotateX(-(.13+.056*ramp(p,.67,.8))*follow*(1-ramp(p,.86,.94)));
      }
      if (!home && cam.aspect < 1) {
        cam.position.z += 3.6 * clamp((1 - cam.aspect) * 2) * window4(p, 0.19, 0.3, 0.76, 0.88);
        cam.updateMatrixWorld();
      }
      offset(cam, W, H, home ? 0.13 * ramp(shot, 0.5, 0.72) : shift(p));
      u.uCam.value.copy(cam.position);
      cam.getWorldDirection(fwd);
      u.uTurn.value = ramp(fwd.z, -0.75, 0.75);
      if (!home) {
        u.uEye.value.copy(cam.position);
        u.uFwd.value.copy(fwd);
        cam.updateMatrixWorld();
        u.uInvVP.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse);
        field?.cull(cam, u.uS.value);
      } else {
        farmVP.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
        if (!lastFarmVP.equals(farmVP)) {
          lastFarmVP.copy(farmVP);
          farmFrustum.setFromProjectionMatrix(farmVP);
          for (const select of selectRows) select();
        }
      }
      dust.visible = u.uWake.value > 0.01;
      washing?.step(dt, (_, out) => out.set(0.9 * Math.sin(t * 1.3) + 0.6 * Math.sin(t * 2.9), 0, 1.1 * Math.sin(t * 1.7 + 1)));
      const g = grade.u;
      (g.uDrift!.value as THREE.Vector3).set(0, 0, slid);
      // hot air over the lane, and behind the drone's engine
      g.uMirage!.value = home ? 0.25 : 0.55;
      if (!home) {
        grade.haze(0, cam, warm.set(0, 0.35, 3.2).applyMatrix4(drone.matrixWorld), [2.2, 0.9]);
        grade.haze(1, cam, warm.set(truck.position.x-.76,.37,2.6), [.56,.34*u.uWake.value]);
      }
      grade.shine(cam, u.uSun.value, home ? 0.05 : 0.02, home ? 0.045 : 0.03);
      g.uHalation!.value = home ? 0.1 : 0.05;
      g.uFade!.value = 0;
      g.uExposure!.value = lerp(1.0, 1.08, clamp(u.uDay.value));
      g.uBloom!.value = lerp(0.12, 0.34, clamp(u.uDay.value));
      g.uVignette!.value = lerp(0.18, 0.29, open);
      g.uSat!.value = home ? 1 : 0.94;
      g.uGrain!.value = 0.006;
      (g.uGain!.value as THREE.Color).setRGB(1.0, 0.99, home ? 0.955 : 1.0);
      g.uFocus!.value = Math.max(2, cam.position.distanceTo(truck.position) - 2.3);
      if (home) g.uFocus!.value = cam.position.distanceTo(house.position);
      g.uAperture!.value = home ? 0.12 : 0.16 * window4(p, 0.22, 0.28, 0.6, 0.66);
      grade.render(scene, cam, t);
    },
    dispose() {
      pointer.dispose();
      airRT?.dispose();
      retire(renderer, cornMat);
      grade.dispose();
      disposeAll(renderer, scene);
    },
  };
};
