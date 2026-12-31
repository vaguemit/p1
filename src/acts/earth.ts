/**
 * The chase uses one world-space field throughout. The truck stays at the origin
 * and the world slides past by `S` metres, so wheels, dust and ground can never disagree.
 */
import * as THREE from "three";
import { CLIMB, LEAVE, chaseTime, homeTime, type ActFactory } from "@/stage/types";
import { cue, passes } from "@/stage/cues";
import { Ropes, SMOKE, coated, loadCloth, loadSmoke, punch, shake, weather } from "./effects";
import { ladderRack } from "./chase";
import { Grade, NOISE, mapNoise, mapped, noiseTable, readyNoise, Pointer, Rail, bake, clamp, disposeAll, drift, eachMesh, lerp, lightFrom, loadLocal, loadModel, makeRenderer, offset, ramp, retire, rng, steps, window4 } from "./kit";
import { readAway } from "./files";
import { HOUSE_SHADE, plantYard } from "./yard";
import { createDeparture, type Departure } from "./departure";
import { createLakeside } from "./lakeside";
import { REAPER, TRACK, FIELD_LIGHT, FIELD_SKY, bakeAir, fogGLSL, grassGeometry, plantField, reach } from "./field";

const ROAD = 2.75, EDGE = 3.95, TOP = 2.0;
/** The hour at which the farmhouse hands over to the chase, and where its sun then stands (radians up, and clockwise from -z). */
/** Where the farmhouse's last shot ends and the chase's first begins: up in the open sky, as pitch, turn from the lane, roll and lens. */
const OVERHEAD_SKY = { up: Math.atan2(6.2, Math.hypot(3.4, 3)), round: Math.atan2(3.4, 3), roll: -.16, fov: 58 };
const DAWN = .95, sunUp = (day: number) => lerp(lerp(.42, .13, clamp(day)), -.03, clamp(day - 1)), sunAt = (day: number) => lerp(1.25, .42, clamp(day));
const sunward = (out: THREE.Vector3, el: number, az: number) => out.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
/** The chase's own hour. */
const NOON = { el: .36, az: .92 };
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
    vec3 inscatter = hazeCol(V)*vec3(.95,.934,.88) + vec3(.17,.12,.07)*pow(max(dot(V,uSun),0.),6.);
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

const OLD_PAINT = /* glsl */ `
  vec3 k = abs(face); vec2 lay = k.x > max(k.y, k.z) ? vAt.zy : k.y > k.z ? vAt.xz : vAt.xy; // laid out along the panel
  float side = 1. - smoothstep(.5, .8, k.y), low = smoothstep(1.05, .35, vAt.y);
  float broad = stain(vAt * 1.25 + 3., face), flake = grime(vAt * 4.3 + 9., face), fine = fbm(lay * 23.), run = wide(vec2(lay.x * 3.4 + .5 * broad, lay.y * .7 + 4.)); // rain stains a hand wide, not brushed lines
  // chalked white under years of brown field dirt. Rain has pulled it into streaks, and the white still reads through it everywhere
  vec3 paint = mix(vec3(.50,.475,.415), vec3(.66,.635,.565), smoothstep(.36, .62, broad));
  float film = clamp(.70 + 2.1 * (.47 - broad) + side * 1.5 * (run - .46) + .5 * (fine - .5), .16, 1.);
  paint = mix(paint, mix(vec3(.120,.098,.070), vec3(.185,.150,.105), smoothstep(.42, .66, flake)), film * .88) * (.86 + .3 * fine);
  // wear starts at the sills, the wheel arches and the edges of the bed and bonnet
  float arch = smoothstep(.36, .0, abs(length(vec2(abs(vAt.z) - 1.86, vAt.y - .46)) - .56)), wear = flake + .22 * (fine - .5) + .13 * low + .10 * arch * side + .035 * (1. - side);
  float peel = smoothstep(.582, .650, wear), rust = smoothstep(.540, .60, wear + .12 * (fine - .5)), lip = smoothstep(.503, .528, wear) * (1. - peel);
  float below = side * smoothstep(.40, .62, run); if (below > .004) below *= smoothstep(.53, .64, grime((vAt + vec3(0., .16, 0.)) * 4.3 + 9., face) + .13 * low);
  vec3 steel = mix(vec3(.175,.128,.100), vec3(.105,.082,.070), fine), oxide = mix(vec3(.125,.044,.018), vec3(.33,.135,.045), smoothstep(.3, .7, fine));
  paint = mix(paint, vec3(.66,.64,.58), lip * .45); // the lifted rim still shows clean white
  // long scrapes along the doors
  float scrape = side * smoothstep(.75, 1., vAt.y); if (scrape > 0.) scrape *= .6 * smoothstep(.72, .80, vn(vec2(lay.x * 3., lay.y * 90.))) * smoothstep(.64, .74, vn(lay * vec2(2.1, 6.) + 17.));
  paint = mix(paint, vec3(.62,.60,.55), scrape * .32);
  paint = mix(paint, oxide * 1.1, below * .8);
  // It left the factory white. Soot and soil have greyed it unevenly, and where hands, rain and corn
  // have rubbed the film thin the old white shows, yellowed and never clean.
  float rubbed = smoothstep(.465, .60, broad * .50 + flake * .34 + fine * .16);
  paint = mix(paint, vec3(.098,.084,.066), mix(.72, .12, rubbed));
  paint = mix(paint, vec3(.60,.570,.490) * (.80 + .28 * fine), rubbed * .46);
  paint *= vec3(.90, .765, .63); // the open sky fills every shaded side with blue; aged paint is yellower than that
  paint = mix(paint, mix(steel, oxide, rust), peel);
  float dust = clamp(.13 + low * (.70 + .9 * broad) + .55 * smoothstep(.45, 1., face.y) * smoothstep(.36, .62, flake + .2 * fine), 0., .85);
  diffuseColor.rgb = mix(paint, vec3(.290,.212,.132), dust * .9);
  roughnessFactor = mix(mix(.62, .9, film), .96, max(dust, peel)); metalnessFactor = 0.; // bare spots are primer and rust, never mirrors
  normal = rough3(normal, .0011 * lip - .0014 * peel + .0009 * rust * fine);`;

/** The tyres, in the wheel's own frame: an off-road tread, a moulded sidewall, and the road packed into both. */
const RUBBER = /* glsl */ `
  float r = length(vAt.yz), turn = atan(vAt.y, vAt.z) * 9.55, across = vAt.x * 26.; // 60 blocks around, about 4 cm wide
  float px = fwidth(across) + fwidth(vAt.y * 26.) + fwidth(vAt.z * 26.), near = smoothstep(1.1, .25, px);
  float shoulder = smoothstep(.350, .368, r), row = floor(across), stagger = .5 * mod(row, 2.);
  vec2 cell = abs(fract(vec2(turn + stagger + .22 * sin(across * 3.1), across)) - .5);
  float groove = max(smoothstep(.36, .44, cell.x), smoothstep(.39, .46, cell.y)) * shoulder * near;
  float ribs = smoothstep(.30, .40, abs(fract(turn * 1.5) - .5)) * smoothstep(.325, .335, r) * (1. - shoulder) * near, rings = smoothstep(.0045, .001, min(abs(r - .318), abs(r - .272))) * near;
  float soil = grime(vAt * 6., face), packed = clamp(.30 + .55 * groove + .55 * (soil - .4) + .25 * shoulder, 0., .92);
  bool tyre = r > .235;
  vec3 rubber = mix(vec3(.020,.020,.021), vec3(.040,.038,.036), soil) * (1. - .55 * groove) * (1. + .35 * rings);
  if (tyre) { diffuseColor.rgb = mix(rubber, vec3(.245,.178,.112) * (.72 + .5 * soil), packed * .80); roughnessFactor = .93; normal = rough3(normal, -.0065 * groove + .0022 * ribs + .0016 * rings); }`;

export const createEarth: ActFactory = (canvas, tier) => farm(canvas, tier, false);
export const createHome: ActFactory = (canvas, tier) => farm(canvas, tier, true);

function farm(canvas: Parameters<ActFactory>[0], tier: Parameters<ActFactory>[1], home: boolean): ReturnType<ActFactory> {
  let shot = 0;
  const renderer = makeRenderer(canvas, tier);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(40, 1, 0.12, 6000);
  const pointer = new Pointer();
  let p = home ? 0.8 : 0, W = 1, H = 1, lastS = 0, spray = 0;

  const u = {
    uT: { value: 0 }, uDay: { value: 0 }, uSun: { value: new THREE.Vector3(0.8, 0.45, -0.25).normalize() },
    uS: { value: 0 }, uHouse: { value: -1000 }, uCam: { value: new THREE.Vector3() }, uRear: { value: 0 },
    uTurnDistance: { value: -1e4 }, uLane: { value: EDGE }, uDir: { value: 1 }, uCross: { value: 0 }, uSpray: { value: 0 }, uClear: { value: 0 }, uAir: { value: new THREE.Vector3() }, uTurn: { value: 0 }, uWake: { value: 0 },
    tAir: { value: null as THREE.Texture | null }, uDawn: { value: 0 }, uInvVP: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() }, uFwd: { value: new THREE.Vector3(0, 0, -1) },
    tSmoke: { value: null as THREE.Texture | null }, tNoise: noiseTable.u, tBroad: noiseTable.broad,
  };
  const tabled = !home && tier.name !== "high";
  let slid = 0, washing: Ropes | null = null;
  // The chase has its own sky, light and fog (field.ts). The farmhouse keeps the originals.
  const grade = new Grade(renderer, tier, home ? undefined : { glsl: tabled ? mapped(fogGLSL(tier)) : fogGLSL(tier), uniforms: u });
  const sky_ = home ? SKY : FIELD_SKY, light_ = home ? LIGHT : FIELD_LIGHT;
  const crop: Record<string, string> = home ? {} : { FIELD: "", ...(tier.post ? {} : { FLATFOG: "" }) };
  const span = reach(tier);
  let airRT: THREE.WebGLRenderTarget | null = null, dawnRT: THREE.WebGLRenderTarget | null = null, noonAir: THREE.Texture | null = null, noonLight: THREE.Texture | null = null, field: Awaited<ReturnType<typeof plantField>> | null = null;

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
            c = mix(c, body, cloud * .62 * (1. - uDawn) * smoothstep(.01,.16,d.y));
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
  const YARD = /* glsl */ `float yard(vec2 q){ vec2 d = abs(q - vec2(0., uHouse - 6.)) - vec2(23., 36.), e = abs(q - vec2(-5.6, uHouse + 30.)) - vec2(3.2, 3.); return smoothstep(3., 0., min(max(d.x, d.y), max(e.x, e.y))); }`;
  const liftRange = home ? (tier.density < 0.5 ? "14., 33." : tier.name === "mid" ? "22., 48." : "29., 64.") : `${(span.far * 0.5).toFixed(1)}, ${(span.far * 0.86).toFixed(1)}`;
  const ground = new THREE.Mesh(gg, new THREE.ShaderMaterial({
    uniforms: u, side: THREE.DoubleSide, defines: crop,
    vertexShader: `#define OCT 3\n${NOISE} uniform float uHouse, uRear; uniform vec3 uCam; varying vec3 vW; varying float vTop, vLift; ${YARD}
      ${home ? TRACK : FIELD_SKY + FIELD_LIGHT}
      void main(){ vec3 q = position; q.z = uCam.z + q.z * (1. - 2. * uRear); if (uLane < .5) q.y = 1.; float far = smoothstep(${liftRange}, length(q.xz - uCam.xz)); vLift = far;
        float flat_ = yard(q.xz); vTop = q.y;
        vec2 soil = vec2(q.x, q.z - uS);
        float hill = (fbm(soil * vec2(.009,.013)) - .42) * 19. * smoothstep(16., 180., abs(q.x));
        float canopy = .80 + .21 * vn(soil * .25) + .055 * sin(q.x*8.267);
        far *= canopy;
        // Ease the canopy down beside the lane. The outermost rows are live stalks.
        if (uHouse < -100. && uLane > .5) far *= smoothstep(3.94,5.44,abs(q.x));
        #ifdef FIELD
          // Keep the narrow swath off the moving, low-resolution terrain mesh.
          float shore = -soil.y + .055*q.x;
          far *= 1.-smoothstep(134.,138.,shore);
          far *= smoothstep(1.4,4.4,crossing(q.xz));
        #endif
        q.y = q.y * mix(.02, ${TOP.toFixed(2)}, far) * (1. - flat_) + hill; vW = q; gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); }`,
    fragmentShader: `#define OCT 4\n${NOISE}${sky_}${light_} uniform float ${home ? "uS, " : ""}uHouse; uniform vec3 uAir; varying vec3 vW; varying float vTop, vLift; ${YARD} ${home ? HOUSE_SHADE : ""}
      // the road in relief: worn ruts, a grassy crown, stones and washed-out grooves
      float relief(vec2 q){ float t = abs(abs(q.x) - .88 + .16*(vn(vec2(q.y*.14,2.))-.5)); return .42 * smoothstep(.06,.34,t) + .34 * vn(q * vec2(13.,11.)) + .24 * vn(q * vec2(31.,27.)); }
      ${noiseTable.on ? "uniform sampler2D tBroad; float fbm4(vec2 p){ return textureLod(tBroad, p / 64. + .5, 0.).r; }" : "float fbm4(vec2 p){ return fbm(p); }"}
      // noise that fades to its average before it can alias, and is not looked up once it has
      float calm(vec2 q, float k){ return k > 0. ? mix(.5, vn(q), k) : .5; }
      vec2 clodN = vec2(0.); float clodH = 0.;
      float clods(vec2 g){ return .62 * vn(g * 5.3) + .26 * vn(g * 14.) + .12 * vn(g * 37.); }
      vec3 pebble(vec2 g){ vec2 i = floor(g), f = fract(g) - .5; float k = h21(i); vec2 o = (vec2(h21(i + 7.), h21(i + 19.)) - .5) * .5; float d = length((f - o) * vec2(1., 1.3)), r = .04 + .20 * k * k;
        return step(.74, h21(i + 3.)) * vec3(1. - smoothstep(r * .8, r, d), k * .6 + .4 * (1. - d / max(r, .01)), 0.); }
      void main(){
        vec3 V = vW - cameraPosition; float dist = length(V); V /= dist;
        vec2 q = vec2(vW.x, vW.z - uS); float ax = abs(q.x)
        #ifdef FIELD
          + (uLane < .5 ? 60. : 0.)
        #endif
          , px = max(fwidth(q.x), 1e-4), pz = max(fwidth(q.y), 1e-4);
        vec3 S = sunCol(), A = ambCol();
        float cave = 1.;
        // Follow the view down into the relief close by, so stones and rut edges cover what is behind them.
        if (${tier.name === "low" ? "false" : "ax < 3.4 && dist < 30. && V.y < 0."}) {
          const float K = ${tier.name === "high" ? 8 : 5}.; float deep = .075 * smoothstep(30., 14., dist) * smoothstep(3.4, 2.7, ax), lift = 1., was = 0., h = 0.; vec2 d = V.xz / max(-V.y, .14) * deep / K;
          for (int i = 0; i < ${tier.name === "high" ? 8 : 5}; i++) { h = relief(q); if (h > lift) break; was = lift - h; lift -= 1. / K; q += d; }
          float over = max(h - lift, 0.); q -= d * over / max(over + was, 1e-3); h = relief(q);
          cave = mix(1., clamp(.62 + .62 * h - 1.1 * max(relief(q + uSun.xz * .07) - h, 0.), .3, 1.25), smoothstep(0., .03, deep)); ax = abs(q.x);
        }
        // Closed canopy far from any track hides the road, the verge and the soil: leave them out.
        bool top = false;
        #ifdef FIELD
          float cross_ = crossing(vW.xz), dry = uDir > 0. ? headland(q) : -1.;
          if (dry > .35) discard; // from here on it is the headland, which has a ground of its own
          bool wheels = (uLane < .5 || uTurnDistance > 0. && q.x > 2.7) && vW.z > -3.;
          top = ax > ${(EDGE + 0.05).toFixed(2)} && vTop >= .3 && vLift >= .85 && dry < -2. && cross_ > 2.4 && !(wheels && abs(q.x-pathX(vW.z)) < 1.65);
        #endif
        float rut = 0., gravel = .5, broad = .5, grooves = .5, tuft = .5, fine = .5, edge = 1.; vec3 dirt = vec3(0.), grass = vec3(0.);
        if (!top) {
        // road
        float track = abs(ax - .88 + .16*(vn(vec2(q.y*.14,2.))-.5));
        rut = 1.-smoothstep(.085,.29,track);
        gravel = calm(q * vec2(34., 26.), smoothstep(.05, .012, max(px, pz * .3))); broad = fbm(q * vec2(.9, .16));
        dirt = mix(vec3(.16,.095,.055), vec3(.39,.254,.155), broad) * (.54 + .89 * gravel) * mix(.86, 1.26, rut);
        grooves = vn(vec2(track*42., q.y*.83));
        dirt *= 1. + (grooves-.5)*.42*rut*(1.-smoothstep(.01,.05,px));
        dirt *= cave;
        // from the air the road is pale, sun-bleached dust
        #ifdef FIELD
        if (uDir < 0.) dirt = mix(dirt, vec3(.60,.49,.30) * (.62 + .5 * gravel) * mix(.88, 1.1, rut), .8 * smoothstep(6., 16., cameraPosition.y));
        #endif
        dirt *= 1.-.43*smoothstep(.68,.87,vn(q*vec2(5.,6.)))*(1.-smoothstep(.04,.23,pz));
        // verge grass
        tuft = fbm(q * vec2(3.1, 2.2)); fine = calm(q * vec2(40., 13.), smoothstep(.05, .01, px));
        grass = mix(vec3(.105,.125,.032), vec3(.27,.235,.075), tuft) * (.55 + .8 * fine);
        edge = smoothstep(${(ROAD - 0.35).toFixed(2)}, ${(ROAD + 0.35).toFixed(2)}, ax + (tuft - .5) * .9);
        }
        vec3 alb = mix(dirt, grass, edge);
        float nl = max(uSun.y, .03) * 1.15 + .22;
        // corn canopy: rows, plants, and broad patches, each fading to its average before it can alias
        float corn = smoothstep(${(EDGE - 0.05).toFixed(2)}, ${(EDGE + 0.05).toFixed(2)}, ax) * smoothstep(.02, .3, vTop) * (1. - yard(vW.xz));
        #ifdef FIELD
          float cut_ = 1. - smoothstep(1.35, 2.15, cross_);
          corn *= 1.-smoothstep(-1.,0.,dry);
          if(dry > -1.) alb = mix(alb, mix(dirt,grass,.60)*vec3(1.,.87,.70)*(.52+.48*tuft)*(.80+.34*broad),smoothstep(-1.,0.,dry));
          // what the harvester leaves: pale chopped straw in the lines of the old rows
          float drill = abs(fract(vW.x / .76) - .5) * 2.;
          vec3 stubble = uDir > 0. ? mix(vec3(.235,.18,.095), vec3(.13,.095,.052), smoothstep(.3,.9,drill) * (1. - .6 * pz)) * (.45 + .95 * tuft) : vec3(.034,.036,.016) * (.5 + tuft);
          cut_ *= 1. - smoothstep(-2.5,-.5,dry); alb = mix(alb, stubble, cut_ * step(${EDGE.toFixed(2)}, ax)); corn *= 1. - cut_;
        #endif
        if (corn > 0.) {
        #ifdef FIELD
          // No canopy contribution below the first visible layer.
          vec3 floor_ = top ? vec3(0.) : mix(vec3(.105,.070,.042), vec3(.235,.170,.085), smoothstep(.52,.78, vn(q * vec2(9., 6.)))) * (.55 + .7 * vn(q * 31.));
          if (vLift <= .35) alb = mix(alb, floor_, corn);
          else {
        #endif
        float rowNoise = vn(q * vec2(.46,.09)) - .5;
        float row = mix(.5, .5 + .5 * cos(q.x * 8.267 + rowNoise*1.65), 1. - smoothstep(.07,.29,px));
        float plant = calm(q * vec2(5.2, 4.4), smoothstep(.3, .07, max(px, pz * .4)));
        float leafy = calm(q * vec2(17., 15.), smoothstep(.09, .02, max(px, pz * .4)));
        float patch_ = fbm4(q * vec2(.012, .0045) + 7.);
        float band = fbm4(q * vec2(.006, .022) + vec2(2., 19.));
        vec3 can = mix(vec3(.028,.038,.004), vec3(.113,.137,.012), clamp(row * .24 + plant * .53 + leafy * .31, 0., 1.)) * mix(.54, 1.46, patch_);
        can = mix(can, vec3(.088,.097,.011) * mix(.8, 1.25, patch_), smoothstep(60., 700., dist) * .65);
        can *= mix(vec3(.58,.65,.57), vec3(1.78,1.5,.9), smoothstep(.29,.67,band));
        // Row relief and the seed pattern stay pinned to the same soil at all heights.
        float gust = vn(q * vec2(.092,.043) - vec2(uT*.26,0.));
        float comb = .5 + .5*cos(q.x*8.26735 + 1.65*rowNoise + .52*gust);
        float grain = calm(q*vec2(3.,2.9), 1.-smoothstep(.16,.58,max(px,pz)));
        float blade = mix(.5, .28*grain + .72*comb,1.-smoothstep(.08,.36,px));
        float crown = clamp(.54*blade + .68*grain - .16,0.,1.);
        can *= mix(vec3(.42,.48,.36),vec3(1.28,1.12,.82),crown) * (.79+.24*gust);
        // Long furrows need anisotropic filtering. Keep cross-row contrast
        // while averaging the individual stalks along the viewing direction.
        float tuftLight = calm(vec2(q.x*2.65, q.y*.66), 1.-smoothstep(.36,1.8,pz));
        float clumps = vn(vec2(q.x*.79,q.y*.19) + 9.);
        // Filter along each row separately. Small irregular leaf glints survive
        // at grazing angles without making the distant canopy a striped plane.
        float ripples = pz < 2.8 ? vn(q*vec2(5.8,1.9)+vec2(2.*gust,clumps)) : .5;
        float motes = calm(q*vec2(11.3,4.2)+vec2(gust,2.*ripples), 1.-smoothstep(.24,.98,pz));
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
        #ifdef FIELD
          if (uDir < 0.) can *= mix(.22, 1., smoothstep(2.0, 5.2, cross_));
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
          // Close by, the lane is baked clay: clods and crumbs, half-buried pebbles, dark packed ruts, grass on the crown.
          float close_ = (1. - corn) * (1. - smoothstep(14., 34., dist)) * (1. - smoothstep(.03, .14, px));
          if (close_ > 0.) {
            vec2 g = vW.xz; float bare = 1. - edge;
            clodH = clods(g); vec2 e = vec2(.022, 0.);
            clodN = vec2(clodH - clods(g + e.xy), clodH - clods(g + e.yx)) * close_ * bare;
            float patch_ = fbm(g * vec2(.62, .41) + 3.), crumb = smoothstep(.40, .78, clodH);
            vec3 clay = mix(vec3(.150,.099,.062), vec3(.415,.305,.195), clamp(.62 * patch_ + .62 * clodH - .06, 0., 1.));
            clay *= mix(.60, 1.12, crumb) * mix(1., .74, rut);
            vec3 stone = pebble(g * 7.) + pebble(g * 15. + 31.) * .8;
            clay = mix(clay, vec3(.30,.255,.205) * (.55 + .9 * stone.y), clamp(stone.x, 0., 1.) * .85);
            float weeds = smoothstep(.55, .70, vn(g * vec2(2.4, 1.1) + 8.) + .25 * (tuft - .5) - .5 * smoothstep(.25, .7, abs(ax)));
            clay = mix(clay, grass * .92, weeds * .8 * step(vW.z, 90.));
            alb = mix(alb, clay, close_ * bare * .94);
          }
        #endif
        // the crop's own shadow across the verge and road
        float reach = ${TOP.toFixed(1)} * abs(uSun.x) / max(uSun.y, .1), side = sign(uSun.x) * q.x;
        float sh = smoothstep(${EDGE.toFixed(2)} - reach - .35, ${EDGE.toFixed(2)} - reach + .35, side + (vn(vec2(q.y * 2.6, 1.)) - .5) * .9) * (1. - corn) * (1. - yard(vW.xz)) * step(side, ${EDGE.toFixed(2)});
        #ifdef FIELD
          vec3 at = vec3(vW.x, .04, vW.z);
          sh = top ? 0. : 1. - canopySun(at);
          float inCrop = corn * (1. - smoothstep(.35,.85,vLift));
          sh = mix(sh, 0., max(smoothstep(-1.,0.,dry),corn * smoothstep(.35,.85,vLift)));
          if (inCrop > 0.) A = A * mix(1., canopySky(at), inCrop) + canopyBounce(at, 0.) * .5 * inCrop;
          if (wheels && !top) {
            float lane = abs(q.x-pathX(vW.z));
            float tire = 1.-smoothstep(.10,.24,abs(lane-.88)+.055*(fine-.5));
            float rolled = (1.-smoothstep(1.1,1.6,lane))*smoothstep(-3.,-.6,vW.z);
            alb = mix(alb,mix(mix(grass,dirt,.4),dirt*.54,tire),rolled);
            sh *= 1.-rolled*.62;
          }
        #endif
        ${home && tier.name !== "high" ? "sh = max(sh, (1. - corn) * houseShade(vec3(vW.x, .02, vW.z)));" : ""}
        // Dry granular dirt with shallow relief and a broad GGX grazing highlight.
        vec3 c = alb * (S * nl * (1. - sh * .86) + A);
        if (ax < 3.6 && dist < 90.) {
          float rough = clamp(.91-.23*rut+.08*(broad-.5),.58,1.);
          vec3 N = normalize(vec3((gravel-.5)*.37 + (grooves-.5)*rut*.14 + clodN.x*5.5,1.,(fine-.5)*.22 + clodN.y*5.5));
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
    vertexShader: `#define OCT 3\n${NOISE} attribute vec4 inst; attribute vec3 color; uniform float uT, uS, uHouse, uWake, uTurn; uniform vec3 uCam, uAir; varying vec3 vC, vN, vW; varying float vH; varying vec2 vLeaf; ${YARD}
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
        float wake = uWake * exp(-pow(abs(z - uAir.z) * .13, 2.)) * exp(-(abs(inst.x) - ${EDGE.toFixed(1)}) * .55);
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
  // The dry weeds between the lane and the corn, the same as along the lane of the chase.
  const weeds: THREE.Mesh[] = [];
  if (home) {
    sow(true);
    sow(false);
    const r = rng(907), LONG = 14, tuftMat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: u,
      vertexShader: `#define OCT 3\n${NOISE} attribute vec4 root; attribute vec2 blade; uniform float uT, uWake; uniform vec3 uCam, uAir; varying vec3 vN, vW, vK;
        void main(){
          float ax = abs(root.x), grow = (1. - smoothstep(26., 44., abs(uCam.z - root.y))) * smoothstep(2.4, 3.5, ax) * smoothstep(7., 13., root.y) * (.55 + 1.05 * vn(vec2(root.x * 1.3, root.y * .55)));
          float a = root.z * 6.283, ca = cos(a), sa = sin(a); vec3 q = position * vec3(1.5, 1., 1.5); q.xz = mat2(ca, sa, -sa, ca) * q.xz;
          vec3 m = normal; m.xz = mat2(ca, sa, -sa, ca) * m.xz;
          q *= grow * (.55 + .8 * root.w);
          float bend = blade.x * blade.x;
          q.x += bend * (.05 * sin(uT * 2.3 + root.y * .7 + root.x * 3.) + sign(root.x) * .16 * uWake * exp(-pow((root.y - uAir.z) * .16, 2.)));
          q += vec3(root.x, 0., root.y); vW = q; vN = m; vK = vec3(blade, root.w);
          gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); }`,
      fragmentShader: `#define OCT 3\n${NOISE}${SKY}${LIGHT} varying vec3 vN, vW, vK;
        void main(){
          vec3 V = vW - cameraPosition; float dist = length(V); V /= dist; vec3 n = normalize(vN); if (dot(n, V) > 0.) n = -n;
          vec3 alb = mix(vec3(.060, .088, .022), vec3(.29, .215, .095), clamp(vK.y * .75 + vK.x * .35 + (vK.z - .5) * .5, 0., 1.));
          // the corn on the sunny side throws its shadow over them, ragged along the top
          float side = sign(uSun.x) * vW.x, shade = ${TOP.toFixed(1)} - (${EDGE.toFixed(2)} - side) * max(uSun.y, .03) / max(abs(uSun.x), .05) + (vn(vec2(vW.z * 2.6, 1.)) - .5) * .9;
          float sun = mix(.10, 1., smoothstep(shade - .3, shade + .3, vW.y)), foot = mix(.28, 1., smoothstep(0., .55, vK.x));
          float nl = max(dot(n, uSun), 0.), tl = max(dot(-n, uSun), 0.);
          vec3 c = alb * foot * (sunCol() * sun * (nl * .8 + tl * .75 + .10) + ambCol() * 1.05);
          gl_FragColor = vec4(fogged(c, V, dist), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    for (let z = 7; z < 105; z += LONG) {
      const g = grassGeometry(), roots: number[] = [];
      for (let j = 0; j < 1580 * tier.density * (tier.name === "high" ? 1 : .6); j++) roots.push((j % 2 ? 1 : -1) * (2.55 + 1.65 * Math.pow(r(), .7)), z + r() * LONG, r(), r());
      g.setAttribute("root", new THREE.InstancedBufferAttribute(new Float32Array(roots), 4));
      g.instanceCount = roots.length / 4;
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .4, z + LONG / 2), 8.6);
      const strip = new THREE.Mesh(g, tuftMat);
      strip.userData.z = z + LONG / 2;
      scene.add(strip);
      weeds.push(strip);
    }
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
    vertexShader: `${TRACK} attribute vec4 seed; uniform float uT, uSpray; varying vec2 vQ; varying float vA, vK; varying vec3 vW;
      void main(){ // From the air the trail hangs over the road for a hundred metres and leans away downwind.
        float far = step(uDir, 0.), L = mix(62., 128., far); float behind = mod(uDir * uS - seed.x * L, L); float age = behind / L; // 0 at the wheels
        vec3 c = vec3((step(.5, seed.y) * 2. - 1.) * .8 + (seed.z - .5) * (.4 + age * 4.5), .12 + age * (1.9 + seed.w * 2.3) * (1. + .78 * far), uDir * (1.7 + behind));
        // One puff in three is grit that clings to the turning wheels before it lets go.
        float grit = step(seed.w, .33) * (1. - far);
        c.z = mix(c.z, uDir * (1.5 + behind * .10), grit); c.y = mix(c.y, .10 + .5 * age * seed.z, grit);
        c.x += pathX(c.z) - age * age * mix(4., 13., far); float size = mix(.34 + age * mix(5.0, 6.2, far) * (.6 + seed.w * .6), .16 + .75 * age, grit);
        vA = smoothstep(0., .03, age) * pow(1. - age, 1.7) * uSpray * mix(1.3, 1.6, max(far, grit)) * (uLane < .5 ? .85 : 1.); vQ = position.xy; vK = seed.w + seed.z; vW = c;
        vec4 mv = viewMatrix * vec4(c, 1.); float near = smoothstep(.4, 3.4, -mv.z); vA *= near; mv.xy += position.xy * size; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `#define OCT 3\n${NOISE}${sky_}${light_}${SMOKE} varying vec2 vQ; varying float vA, vK; varying vec3 vW;
      void main(){ float r = length(vQ); if (r > 1.) discard; vec3 V = normalize(vW - cameraPosition);
        float w = vK * 9.; vec3 sm = smoke(mat2(cos(w), sin(w), -sin(w), cos(w)) * vQ * .5 + .5, .4 + .55 * fract(vK * 3. + uT * .05)); float a = sm.g * smoothstep(1., .5, r) * vA * 1.35;
        vec3 c = vec3(.50,.375,.25) * (sunCol() * (.42 + .3 * vQ.y * .5 + 1.5 * pow(max(dot(V, uSun), 0.), 5.)) + ambCol() * 1.1);
        #ifdef FIELD
          c = vec3(.46,.355,.245) * (sunCol() * canopySun(vW) * (.30 + .16 * vQ.y + .95 * pow(max(dot(V, uSun), 0.), 5.)) + mix(ambCol(), vec3(1.16, .98, .76) * dot(ambCol(), vec3(.333)), .8) * (.75 + .75 * uClear)); // shade lit by the soil, not the blue sky
        #endif
        c *= .55 + .85 * sm.r;
        gl_FragColor = vec4(c, a * ${home ? ".40" : "(.56 + .40 * uClear)"});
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
    litter.setAttribute("position",new THREE.Float32BufferAttribute([-.2,0,0, .2,0,0, .05,2.4,.55],3));
    const count = Math.round(460*tier.density);
    litter.setAttribute("seed",new THREE.InstancedBufferAttribute(Float32Array.from({length:count*4},dr),4));
    litter.instanceCount = count;
    const chaff = new THREE.Mesh(litter,new THREE.ShaderMaterial({
      uniforms: u, side: THREE.DoubleSide,
      vertexShader: `${TRACK} uniform float uWake; attribute vec4 seed; varying vec3 tint;
        void main(){
          float d = mod(uDir*uS + seed.x*22.,22.);
          float age = d/22., phase = seed.y*6.283 + d*1.64;
          float arc = 4.*age*(1.-age);
          float side = seed.z>.5 ? 1. : -1.;
          vec3 lift = vec3(side*(.88+seed.w*1.35*arc)-age*age*2.,
            .045 + arc*seed.y*1.66 + .13*arc*sin(phase*.43), uDir*(1.72 + d));
          float cut = uLane < .5 ? 1. : smoothstep(2.9,4.8,pathX(lift.z));
          // half of what is torn off in the crop flies from the front bumper, up over the hood
          float bow = cut*step(.5,fract(seed.w*7.3));
          lift.z -= uDir*bow*4.7;
          lift.x += pathX(lift.z) - side*bow*.35;
          lift.y += cut*arc*(.8+seed.z) + bow*(.9*smoothstep(0.,.06,age)+arc*.7);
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
    renderer.shadowMap.type = THREE.PCFShadowMap;
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = home ? .07 : .045; // the low sun grazes the doors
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
    // the soft shade of the body, and the dark patch where each tyre presses on the ground
    fragmentShader: `varying vec2 vUv; void main(){
      vec2 q = vUv * vec2(1.55, 3.3); float r = length(pow(abs(vUv), vec2(2.4))), body = (1. - smoothstep(.40, 1., r)) * .74;
      vec2 front = (abs(q - vec2(0., -1.84)) - vec2(.81, 0.)) * vec2(1., 1.), rear = abs(q - vec2(0., 1.635)) - vec2(.96, 0.);
      float tyre = max(1. - smoothstep(.05, 1., length(front / vec2(.21, .36))), 1. - smoothstep(.05, 1., length(rear / vec2(.34, .36))));
      gl_FragColor = vec4(.018,.013,.010, 1. - (1. - body) * (1. - .80 * tyre)); }`,
  }));
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.02;
  scene.add(blob);

  const truck = new THREE.Group(), drone = new THREE.Group(), house = new THREE.Group();
  scene.add(truck, drone, house);
  const part: Record<string, THREE.Object3D> = {};
  const glow: THREE.MeshStandardMaterial[] = [];
  let wheelR = 0.38, bodyY = 0, leaving: Departure | undefined, went = -1, was = 0, eased = 0, angle = -1;
  const lamps = { head: 0, tail: 0, brake: 0, back: { value: 0 } };

  // ---------- staging ----------
  // The camera falls back from the drone to pick up the truck, then cranes up.
  // Integrate a linear deceleration over the last stretch, then hold.
  const drive = (x: number) => {
    const d = Math.min(x,.90), brake = clamp((x-.90)/.07);
    return home ? 0 : d*(128+32*d) + 185.6*.07*brake*(1-.5*brake);
  };
  // The morning clears above us (to CLEAR) while the drone goes over (from RISE to FLYBY), and we come down out of the sky
  // to meet the truck head on (to AIR). From there on we travel with it.
  const RISE = .010, CLEAR = .070, FLYBY = .098, AIR = .235, PLOUGH = .692, TURN = .515;
  const DEEP = .692, OVERHEAD = .736;
  const BESIDE = .519, BEHIND = .556;
  const CUTS = [.165, AIR, .375, .486, BESIDE, BEHIND, .652, DEEP, OVERHEAD, .848];
  const HEADON = 1, FOLLOW = 2, WHEEL = 3, THREAT = 4, SIDE = 5, LEAVING = 6, INSIDE = 7, WAKE = 8, BREACH = 9, OPEN = 10;
  let view = -1;
  let take = -1;
  const AXLES = 3.47, spring: [number,number][] = [[0,0],[0,0],[0,0]]; // heave, pitch, roll and their speeds
  const rail = new Rail([
    // the drone's own view of it, then down to the road to meet the truck head on, until it is past us
    { p: 0, pos: [38, 33, 43], at: [-3.5, 0, -4.5], fov: 37 },
    { p: FLYBY, pos: [38, 33, 43], at: [-3.5, 0, -4.5], fov: 37 },
    { p: .130, pos: [31, 27, 37], at: [-3, 0, -2.5], fov: 37 },
    { p: .163, pos: [10, 9, 24], at: [-1, 1.6, 0], fov: 35 },
    { p: .194, pos: [2.55, 1.2, 15.5], at: [-.2, 1.2, 0], fov: 31, roll: .012 },
    { p: .222, pos: [2.05, .85, 5.2], at: [.2, 1.05, 0], fov: 44, roll: .02 },
    { p: AIR - .0001, pos: [1.75, .98, 2.5], at: [.35, 1.02, -.4], fov: 50, roll: .02 },
    // the same side of it: its door fills the frame, it pulls away from us, and the drone comes over our shoulder
    { p: AIR, pos: [-1.8, .98, .3], at: [-.75, 1.06, -3.4], fov: 50, roll: -.02 },
    { p: .262, pos: [-1.2, 1.9, 8.5], at: [0, 1.7, -9], fov: 44 },
    { p: .295, pos: [1.0, 3.4, 13.2], at: [0, 1.9, -10], fov: 42 },
    { p: .34, pos: [-.55, 1.6, 10.4], at: [0, 1.5, -6], fov: 41 },
    // beside the rear wheel
    { p: .402, pos: [2.5, .62, 5.6], at: [-1.1, .86, -3], fov: 41, roll: .014 },
    { p: .462, pos: [2.62, .46, 3.7], at: [-.7, .78, -3], fov: 45, roll: .02 },
    // it falls back and swings across behind the tail, and past the cab the machine has the road
    { p: .482, pos: [2.0, .95, 6.4], at: [-.95, 1.15, -6], fov: 42, roll: .012 },
    { p: .503, pos: [-.7, 1.85, 9.8], at: [-1.5, 1.7, -12], fov: 36 },
    { p: BESIDE - .0001, pos: [-1.2, 1.75, 8.7], at: [-1.6, 1.6, -12], fov: 37, roll: -.01 },
    // the front wheels go over
    { p: BESIDE, pos: [3.25, .65, -2.5], at: [-.4, .70, -1.75], fov: 52 },
    { p: BEHIND - .0001, pos: [3.55, .73, -5.0], at: [-.25, .84, -1.2], fov: 50, roll: .02 },
    // behind it as the head of the machine goes by, and up, until there is one dark wake through a sea of leaves
    { p: BEHIND, pos: [1.6, 1.95, 9.5], at: [-1.3, 1.43, -3.9], fov: 44.5 },
    { p: .580, pos: [1.2, 2.1, 9.2], at: [-.7, 1.5, -3.5], fov: 46, roll: -.012 },
    { p: .606, pos: [-.6, 3.9, 11.4], at: [.5, 1.4, -3.5], fov: 47, roll: -.015 },
    { p: .634, pos: [-3.6, 8.2, 15.2], at: [1.4, 1.4, -3.6], fov: 47 },
    { p: .6519, pos: [-4.0, 8.0, 14.4], at: [1.5, 1.5, -4], fov: 47, roll: .015 },
    // down among the plants ahead of it: leaves, then the truck coming through them, and over us
    { p: .652, pos: [1.5, 1.6, -12.4], at: [0, 1.35, 0], fov: 38, roll: -.015 },
    { p: .664, pos: [1.7, 3.35, -10.6], at: [0, 1.25, 0], fov: 36, roll: -.015 },
    { p: .682, pos: [1.0, 3.1, -7.4], at: [0, 1.35, 0], fov: 44, roll: -.02 },
    { p: .6919, pos: [.45, 2.55, -4.2], at: [0, 1.6, 0], fov: 56, roll: -.03 },
    // deep in it now, corn to every side: high behind, one furrow running up the picture to the truck
    { p: DEEP, pos: [2.3, 8.0, 24.5], at: [-1.4, -1.0, -6], fov: 40, roll: .012 },
    { p: .716, pos: [1.9, 7.2, 20.6], at: [-1.2, -1.2, -7], fov: 40.5 },
    // and on without a cut: up, until it looks straight down on the path the truck leaves, and down again behind it as the light opens ahead
    { p: .737, pos: [.9, 12.4, 14.6], at: [-.5, -.3, -2.8], fov: 41, roll: .02 },
    { p: .757, pos: [0, 19, 8.6], at: [0, 0, 1.2], fov: 41, roll: .04 },
    { p: .775, pos: [0, 17, 8.2], at: [0, 0, .4], fov: 42, roll: -.01 },
    { p: .806, pos: [.3, 7.2, 12.4], at: [0, 1.4, -6], fov: 46 },
    { p: .830, pos: [.5, 2.7, 8.4], at: [0, 1.5, -6], fov: 49, roll: .02 },
    { p: .8479, pos: [.4, 1.9, 6.4], at: [0, 1.35, -4], fov: 50 },
    // outside, facing the wall of corn, before it breaks
    { p: .848, pos: [7.0, .82, -14.5], at: [.4, 1.6, -3], fov: 40, roll: -.012 },
    { p: .868, pos: [7.8, .82, -9.4], at: [.1, 1.5, -.6], fov: 39 },
    { p: .886, pos: [9.2, .86, -2.6], at: [0, 1.45, -.3], fov: 39 },
    { p: .906, pos: [8.2, 1.0, 3.2], at: [0, 1.40, -1.2], fov: 42 },
    // in behind it, low, as the brakes go on: water on both sides, nowhere left to go
    { p: .926, pos: [3.4, 1.9, 6.6], at: [-.2, 1.5, -5], fov: 42, roll: .03 },
    { p: .946, pos: [-1.3, 2.2, 9.2], at: [.35, 1.45, -5], fov: 43, roll: .022 },
    // it settles, and we draw back from it until it is a small thing on the edge of a great deal of water
    { p: .966, pos: [-4.4, 4.3, 14.6], at: [1.2, 1.2, -14], fov: 43 },
    { p: .980, pos: [-5.6, 5.4, 17.6], at: [1.6, 2.6, -20], fov: 42 },
    // the drone has not stopped; the look goes up after it, and leaves the ground
    { p: 1, pos: [-5.9, 5.9, 18.4], at: [2.0, 14.2, -20], fov: 41 },
  ], home ? undefined : [AIR, BESIDE, BEHIND, .652, DEEP, .848], .011);
  const shift = steps([[0, 0], [AIR, 0], [.262, .1], [.34, .1], [.405, -.1], [.470, -.1], [.503, 0], [1, 0]]);
  const fwd = new THREE.Vector3();
  const cA = new THREE.Color(), cB = new THREE.Color();
  const tri = (out: THREE.Color, d: number, ...[a,b,c]: [number,number,number]) => (d < 1 ? out.set(a).lerp(cB.set(b), d) : out.set(b).lerp(cB.set(c), d - 1));

  const lift: number[] = [];
  const wheels = ["wheel_FL","wheel_FR","wheel_RL","wheel_RR"];
  let combine: THREE.Group | undefined;
  const lakeside = home ? undefined : createLakeside(u, tier, crop);
  if (lakeside) scene.add(lakeside.group);
  const reaper: { wheels: [THREE.Object3D, number][]; reel?: THREE.Object3D } = { wheels: [] };
  function pose(dt: number, t: number) {

    const next = home ? 1 : p < AIR ? 0 : p < PLOUGH ? 1 : 2, cut = (next === 0) !== (take === 0) || take < 0, dir = next === 0 ? -1 : 1;
    take = next;
    const X = drive(p), S = dir * X;
    const dS = cut ? 0 : S - lastS;
    const seen = home ? 0 : CUTS.reduce((n, c) => n + (p >= c ? 1 : 0), 0);
    const angled = shot < LEAVE.cut ? 0 : shot < LEAVE.lane ? 1 : 2;
    // some shots run into the next: from the wheel to behind the tail, and from deep in the corn to overhead
    const joined = Math.max(seen, view) <= THREAT || Math.min(seen, view) === WAKE && Math.max(seen, view) === BREACH;
    if (cut || (seen !== view && !joined) || (home && angled !== angle)) grade.cut();
    angle = angled;
    view = seen;
    u.uDir.value = dir;
    // the lane has fallen away behind once the truck is deep in the crop
    const closed = view === WAKE || view === BREACH;
    u.uLane.value = closed ? 0 : EDGE;
    slid = dS;
    lastS = S;
    const v = clamp(Math.abs(dS) / Math.max(dt, 1e-3) / 17);
    u.uT.value = t;
    u.uS.value = S;
    const turn = take !== 0 && !home ? X - drive(TURN) : -1e4;
    u.uTurnDistance.value = turn;
    // the harvester works steadily towards us, and is alongside just as the truck has swung clear of its head
    const met = REAPER.pace * (turn - REAPER.meet);
    u.uCross.value = home || closed ? -1e4 : take === 0 ? S - 10 : met;
    if (combine && !home) {
      combine.position.set(REAPER.x, .015, met);
      combine.visible = take !== 0 && !closed && met < 90;
      // its wheels roll the ground it covers, and the reel sweeps the crop in a little faster than it drives
      const gone = turn * (REAPER.pace - 1);
      for (const [o, r] of reaper.wheels) o.rotation.x = gone / r;
      if (reaper.reel) reaper.reel.rotation.x = gone * 2.4 + t * .9 * u.uWake.value;
    }
    const speed = dt && !cut ? v : 0;
    u.uWake.value = dt && !cut ? lerp(u.uWake.value,speed,1-Math.exp(-dt*13)) : 0;
    // Dust hangs in the air while the scroll rests: less of it, and it thins once the truck has stopped.
    const hanging = home ? 0 : .62 * (1 - .55*ramp(p,.955,1)) + 1.0*window4(p,.87,.895,.95,.985);
    spray = dt && !cut ? Math.max(speed, hanging, spray*Math.exp(-dt*2.8)) : hanging;
    u.uSpray.value = spray;
    u.uHouse.value = home ? -27 : -10000;
    // the chase opens in the farmhouse's own sky, and the morning clears while we lie looking up at it
    const opening = !home && p < CLEAR, clearing = ramp(p, .004, CLEAR);
    const day = home ? angled === 0 ? lerp(1.12, .92, ramp(shot, 0, LEAVE.cut)) : angled === 1 ? .84 : lerp(1.0, DAWN, ramp(shot, LEAVE.lane, 1)) : opening ? lerp(DAWN, .08, clearing) : 0.08;
    u.uDay.value = day;
    u.uDawn.value = opening ? 1 - clearing : 0;
    // the sun slides from high right to low, ahead of us
    sunward(u.uSun.value, home ? sunUp(day) : NOON.el, home ? sunAt(day) : NOON.az);

    // truck: wheels turn with the ground, body rides on springs a beat behind the bumps
    const spin = -X / wheelR;
    for (const k of ["wheel_FL", "wheel_FR", "wheel_RL", "wheel_RR"]) {
      const o = part[k];
      if (!o) continue;
      o.rotation.x = -spin;
    }
    const go = u.uWake.value;
    const f = clamp(turn / 30);
    // the same line the shaders draw, the way it points and how tightly it bends where the truck stands
    const line = (z: number) => 10*ramp(turn-z,0,30) + 2.8*ramp(turn-z,25,48) - 2*ramp(turn-z,52,70);
    const heading = (z: number) => Math.atan((line(z-.6)-line(z+.6))/1.2);
    const bend = (heading(-1.7)-heading(1.7))/3.4, pace = 16*go, side = bend*pace*pace; // sideways push, m/s2
    const sliding = clamp(side*.011,-.11,.11);
    const yaw = -heading(0)-sliding;
    truck.position.x = line(0) + (take === 2 ? 0 : .22*Math.sin(S*.021)*go*(1-f));
    truck.rotation.y = (dir > 0 ? Math.PI : 0) + yaw + .012*Math.cos(S*.021)*go;
    blob.position.x = truck.position.x;
    blob.rotation.z = truck.rotation.y;
    const offroad = take === 2 ? 1 : ramp(turn,9,16);
    truck.position.y = offroad*.03;
    // ground height under each wheel, in metres: a washboard road, then furrows and stalks
    const rough = (d: number, x: number) => (.010+.036*offroad)*go*(.5*Math.sin(d*1.9+x*1.3) + .3*Math.sin(d*4.3+x*2.7) + .6*Math.sin(d*.83+x));
    const gone = dir*S;
    lift.length = 0;
    for (const k of wheels) {
      const o = part[k];
      if (!o) continue;
      const at = (o.userData.at ??= o.position.clone()) as THREE.Vector3;
      const h = rough(gone+at.z, at.x);
      lift.push(h);
      o.position.y = at.y + h;
      // inner wheel turns tighter than the outer one; both steer into the slide
      if (k[6] === "F") o.rotation.order = "YXZ", (o.rotation.y = -Math.atan(AXLES*bend/(1+bend*at.x)) + sliding*.7 + .04*Math.sin(S*.035)*go);
    }
    const b = part.truck_body;
    if (b && lift.length === 4) {
      const [fl,fr,rl,rr] = lift as [number,number,number,number];
      // where the springs would come to rest: over the wheels, leaning out of the bend, squatting as it speeds up
      const aim = [(fl+fr+rl+rr)/4, (rl+rr-fl-fr)/2/AXLES - .035*clamp(v-go,-1,1) + .03*window4(turn,8,11,14,20) + .042*window4(turn,-7,-3,2,7) + .052*window4(p,.9,.925,.952,.982), (fl+rl-fr-rr)/2/1.8 - clamp(side*.0078,-.075,.075)];
      if (dt === 0 || cut) spring.forEach((q,i) => { q[0] = aim[i]!; q[1] = 0; });
      else for (let left = Math.min(dt,.05); left > 0; left -= 1/240) spring.forEach((q,i) => {
        const h = Math.min(left,1/240), w = i ? 11.5 : 10; // about 1.7 bounces a second, damped
        q[1] += (w*w*(aim[i]!-q[0]) - .56*w*q[1])*h;
        q[0] += q[1]*h;
      });
      b.position.y = bodyY + spring[0]![0] + Math.sin(t*38)*.0012*go;
      b.rotation.x = spring[1]![0];
      b.rotation.z = spring[2]![0];
    }
    lakeside?.set(take !== 0 && p > .5, p > .74, truck.position.x, truck.rotation.y);
    // Shallow descending S-turn, passing close enough to read the wing planform.
    const chase = ramp(p, .245, .345), leave = ramp(p, .84, 1);
    const bank = .33*Math.cos(p*10.3+.32) + .12*Math.sin(t*.48) + .32*leave;
    const narrow = 1 - ramp(W/H,.5,1.45);
    drone.position.set(
      truck.position.x + (3.65*Math.sin(9*p+.7) + Math.sin(t*.4)*.45)*(1-.7*narrow) + leave*30,
      lerp(10.5, 5.84, chase) + .81*window4(p,.45,.54,.62,.72) + 1.9*ramp(p,.68,.692) + Math.sin(t*.57+1)*.22 + leave*26,
      lerp(27, -13, chase) + Math.sin(t*.33)*.77 - leave*70 - narrow*21 - 17*ramp(p,.68,.692),
    );
    drone.rotation.set(.075 - .15*chase - .12*leave, Math.PI - .51*Math.cos(9*p+.7) - leave*.4, bank, "YXZ");
    drone.scale.setScalar(home ? 1 : take === 0 ? lerp(.62,1,ramp(p,.12,.2)) : 1); // from this height it is a small thing over the field
    if (take === 0) {
      // level beside the truck, over the crop
      const s = (p - .06) / (AIR - .06);
      drone.position.set(lerp(lerp(-13.5, -9.5, s), -5.5, narrow) + .5*Math.sin(t*.4), 5.2 + .3*Math.sin(t*.57), lerp(lerp(14, 16.5, s), 5, narrow) + .6*Math.sin(t*.33)); // low on the left, level with the truck
      drone.rotation.set(-.02, .06*Math.sin(t*.5), .10*Math.sin(t*.48+1), "YXZ");
    }
    const over = p < DEEP ? 0 : window4(p,.712,.742,.775,.81);
    if (over > 0) {
      const s = ramp(p, .74, .78);
      drone.position.lerp(warm.set(truck.position.x + 9.4 - 1.2*s, 5.2, lerp(5.5, -4.5, s)), over);
      drone.rotation.set(lerp(drone.rotation.x,-.02,over), lerp(drone.rotation.y,Math.PI + yaw*.6,over),
        lerp(bank,.16*Math.sin(t*.5) + 8*bend,over), "YXZ");
    }
    if (take === 0 && p < FLYBY) {
      // Heard before it is seen: low over the lens, black against the sky, from right to left.
      const s = lerp(-.6, 1, clamp((p - RISE) / (FLYBY - RISE))); // it starts out of the picture
      drone.position.set(lerp(5.2, -8.5, s) + 32, lerp(8.8, 7.0, s) + .2*Math.sin(t*.7), lerp(1.5, -13, s) + 40);
      drone.rotation.set(.10, Math.PI + .72, .30 + .10*Math.sin(t*.5), "YXZ");
      drone.scale.setScalar(1);
    }
    u.uAir.value.copy(drone.position);
    if (home) depart(dt, t);
    drone.visible = !home && p >= RISE;
    house.position.set(0, 0, u.uHouse.value);
    house.visible = home;
    if (home) for (const m of glow) m.emissiveIntensity = m.name === "tail" ? .12 + .85 * lamps.tail + 3.2 * lamps.brake : m.name === "head" ? .05 + 1.5 * lamps.head : .1 + lamps.head;
    else for (const m of glow) m.emissiveIntensity = (m.name === "tail" ? .1 * (1.2 + 3.4*Math.max(ramp(p,.905,.918), window4(turn,-8,-6,3,6))) : .16);

    sun.position.copy(u.uSun.value).multiplyScalar(42);
    sun.position.y = Math.max(sun.position.y, 2.2);
    sun.target.position.set(home && !angle ? 0 : truck.position.x, 0, !home ? 0 : angle ? truck.position.z : -12 + 8 * ramp(shot, LEAVE.back, LEAVE.stop));
    sun.position.add(sun.target.position);
    sun.color.copy(tri(cA, day, 0xfff1dc, 0xffa050, 0xff6a3a));
    sun.intensity = day < 1 ? lerp(3.3, 3.6, day) : lerp(3.6, 0.1, day - 1);
    hemi.color.copy(tri(cA, day, 0x9fc4ee, 0xa08aa8, 0x33486e));
    hemi.intensity = !home ? lerp(1.03, .7, u.uDawn.value) : day < 1 ? 0.7 : lerp(0.7, 0.35, day - 1);
    scene.environmentIntensity = day < 1 ? lerp(1, 0.75, day) : lerp(0.75, 0.1, day - 1);
  }

  /** The pickup leaves the farm: where it is comes from the scroll, how its body and dust move from the clock. */
  let heard = 0;
  function depart(dt: number, t: number) {
    if (!leaving) return;
    if (passes(heard, shot, LEAVE.start)) cue("crank", .8);
    if (passes(heard, shot, LEAVE.stop + .002)) cue("puff", .5); // the brakes let go
    heard = shot;
    const d = leaving.driven(shot), at = leaving.spot(d), jump = went < 0 || Math.abs(d - went) > 6, S = Math.sin(at.heading), C = Math.cos(at.heading);
    const raw = dt && !jump ? (d - went) / dt * at.way : 0, before = eased;
    went = d;
    was = dt && !jump ? lerp(was, raw, 1 - Math.exp(-dt * 14)) : 0;
    eased = dt && !jump ? lerp(eased, was, 1 - Math.exp(-dt * 5)) : 0;
    if (jump) leaving.clear();
    const push = clamp((was - before) * 5, -7, 7), side = at.bend * was * was, bend = leaving.steer(shot, d);
    // the starter turns, the engine catches and rocks the body, then it settles to an idle
    const running = ramp(shot, LEAVE.start + .016, LEAVE.start + .03), starting = window4(shot, LEAVE.start, LEAVE.start + .008, LEAVE.start + .022, LEAVE.start + .055);
    lamps.head = ramp(shot, LEAVE.start + .036, LEAVE.start + .042);
    lamps.tail = lamps.head;
    lamps.back.value = window4(shot, LEAVE.back - .022, LEAVE.back - .018, LEAVE.stop + .012, LEAVE.stop + .016);
    lamps.brake = Math.max(window4(shot, LEAVE.start - .012, LEAVE.start - .006, LEAVE.back - .008, LEAVE.back + .006), window4(shot, LEAVE.stop - .05, LEAVE.stop - .03, LEAVE.go - .004, LEAVE.go + .004));
    truck.position.set(at.x + S * 1.635, 0, at.z - C * 1.635);
    truck.rotation.y = Math.PI - at.heading;
    blob.position.set(truck.position.x, .02, truck.position.z);
    blob.rotation.z = truck.rotation.y;
    u.uWake.value = clamp(Math.abs(was) / 17);
    u.uAir.value.set(truck.position.x, 100, truck.position.z);
    // each wheel follows the ground it has rolled over, turned by exactly the distance it has covered
    const rut = (q: number, x: number) => clamp(Math.abs(was) / 6) * (.011 * Math.sin(q * 1.9 + x * 1.3) + .008 * Math.sin(q * 4.3 + x * 2.7)) + .012 * Math.sin(q * .9 + x) * ramp(d, 0, 2);
    const hub: number[] = [];
    wheels.forEach((k, i) => {
      const o = part[k];
      if (!o) return;
      const rest = (o.userData.at ??= o.position.clone()) as THREE.Vector3, h = rut(at.rolled[i]!, rest.x);
      hub.push(h);
      o.position.y = rest.y + h;
      o.rotation.order = "YXZ";
      o.rotation.x = at.rolled[i]! / wheelR;
      if (k[6] === "F") o.rotation.y = -Math.atan(AXLES * bend / (1 + bend * rest.x));
    });
    const b = part.truck_body;
    if (b && hub.length === 4) {
      const [fl, fr, rl, rr] = hub as [number, number, number, number];
      const aim = [(fl + fr + rl + rr) / 4, (rl + rr - fl - fr) / 2 / AXLES - .0072 * push, (fl + rl - fr - rr) / 2 / 1.8 - clamp(side * .0105, -.075, .075)];
      if (!dt || jump) spring.forEach((q, i) => { q[0] = aim[i]!; q[1] = 0; });
      else for (let left = Math.min(dt, .05); left > 0; left -= 1 / 240) spring.forEach((q, i) => {
        const h = Math.min(left, 1 / 240), w = i ? 10.5 : 9.5;
        q[1] += (w * w * (aim[i]! - q[0]) - .52 * w * q[1]) * h;
        q[0] += q[1] * h;
      });
      const idle = running * (1 - .6 * clamp(Math.abs(was) / 5));
      b.position.y = bodyY + spring[0]![0] + Math.sin(t * 57) * (.0007 * idle + .0022 * starting);
      b.rotation.x = spring[1]![0] + .0012 * starting * Math.sin(t * 31);
      b.rotation.z = spring[2]![0] + Math.sin(t * 46) * (.0005 * idle + .0068 * starting) + .004 * starting; // the engine twists against its mounts
    }
    leaving.step(dt, d, at, was, lamps.head, starting);
  }

  // These two shots always start with the same environment. Load the
  // original half floats and keep the live bake for unsupported browsers.
  const halves = (bytes: ArrayBuffer, offset: number, w: number, h: number) => {
    const t = new THREE.DataTexture(new Uint16Array(bytes, offset, w*h*4), w, h, THREE.RGBAFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  };
  // While the morning clears, the two skies are mixed into one small map, and only when the mixture changes.
  const morning = new THREE.ShaderMaterial({
    depthTest: false, toneMapped: false, uniforms: { tNoon: { value: null }, tDawn: { value: null }, uMix: { value: 1 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: "varying vec2 vUv; uniform sampler2D tNoon, tDawn; uniform float uMix; void main(){ gl_FragColor = vec4(mix(texture2D(tNoon, vUv).rgb, texture2D(tDawn, vUv).rgb, uMix), 1.); }",
  });
  const clearingScene = new THREE.Scene(), flat = new THREE.Camera();
  let mixedRT: THREE.WebGLRenderTarget | null = null, mixed = -1;
  function clearSky() {
    if (home || !noonAir || !dawnRT) return;
    const k = u.uDawn.value;
    if (!k) return void (u.tAir.value = noonAir);
    if (!mixedRT) {
      mixedRT = new THREE.WebGLRenderTarget(512, 256, { type: THREE.HalfFloatType, depthBuffer: false });
      mixedRT.texture.wrapS = THREE.RepeatWrapping;
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), morning);
      quad.frustumCulled = false;
      clearingScene.add(quad);
      morning.uniforms.tNoon!.value = noonAir;
    }
    if (k !== mixed) {
      mixed = morning.uniforms.uMix!.value = k;
      renderer.setRenderTarget(mixedRT);
      renderer.render(clearingScene, flat);
      renderer.setRenderTarget(null);
    }
    u.tAir.value = mixedRT.texture;
  }
  /** The sky and the light the farmhouse ends in, laid out for the chase, where the lane runs the other way. */
  async function lastLight() {
    dawnRT = new THREE.WebGLRenderTarget(512, 256, { type: THREE.HalfFloatType, depthBuffer: false });
    dawnRT.texture.wrapS = THREE.RepeatWrapping;
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      depthTest: false, toneMapped: false, uniforms: { uT: { value: 0 }, uDay: { value: DAWN }, uSun: { value: sunward(new THREE.Vector3(), sunUp(DAWN), sunAt(DAWN)) } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
      fragmentShader: `#define OCT 4\n${NOISE}${SKY} varying vec2 vUv; void main(){
        float az = (vUv.x - .5) * 6.2831853, y = vUv.y * vUv.y, r = sqrt(1. - y * y);
        gl_FragColor = vec4(min(skyCol(vec3(-sin(az) * r, y, cos(az) * r)), vec3(6.)), 1.); }`,
    }));
    quad.frustumCulled = false;
    await bake(renderer, dawnRT, quad);
    morning.uniforms.tDawn!.value = dawnRT.texture;
  }
  async function cachedLight() {
    const bytes = (await readAway(home ? "/light/home.hdrz" : "/light/earth.hdrz"))?.bytes;
    const size = 768*1024*8;
    if (!bytes || bytes.byteLength !== size + (home ? 0 : 512*256*8)) return false;
    const env = halves(bytes,0,768,1024);
    env.mapping = THREE.CubeUVReflectionMapping;
    scene.environment = env;
    if (!home) {
      const air = halves(bytes,size,512,256);
      air.wrapS = THREE.RepeatWrapping;
      u.tAir.value = air;
    }
    return true;
  }
  async function prepareLight() {
    pose(0, 0);
    const [, cached] = await Promise.all([readyNoise(renderer),
      process.env.NEXT_PUBLIC_BAKE_LIGHTING !== "1" && cachedLight()]);
    if (!home) await lastLight();
    if (cached) {
      noonLight = scene.environment;
      noonAir = u.tAir.value;
      return clearSky();
    }
    // the live bake is of the chase's own hour, whatever the scroll shows
    const hour = home ? u : { ...u, uSun: { value: sunward(new THREE.Vector3(), NOON.el, NOON.az) }, uDawn: { value: 0 } };
    if (home) u.uDay.value = .6;
    else {
      airRT = await bakeAir(renderer, hour.uSun.value);
      u.tAir.value = airRT.texture;
    }
    const es = new THREE.Scene();
    const em = new THREE.ShaderMaterial({ uniforms: hour, side: THREE.BackSide, toneMapped: false,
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
    noonLight = scene.environment;
    noonAir = u.tAir.value;
    clearSky();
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
  const look = new THREE.Vector3();
  grade.movers = home ? [{ body: truck, r: 3.4 }] : [{ body: truck, r: 3.4 }, { body: drone, r: 9 }];
  grade.reach = 0.6;
  grade.sun = u.uSun.value;
  return {
    async load(onProgress) {
      // The shaders already in the scene compile while the models download.
      const smoke = loadSmoke();
      const cloth = home ? loadCloth({ uT: u.uT }, { uniforms: { uDay: u.uDay, uSun: u.uSun }, head: `#define OCT 3\n${NOISE}${SKY}${LIGHT}`, body: `
          vec3 V = vW - cameraPosition; float dist = length(V); V /= dist; vec3 n = normalize(vN); if (dot(n, V) > 0.) n = -n;
          float weave = .93 + .07 * vn(vU * vec2(260., 190.)), hem = 1. - .16 * smoothstep(.03, .02, min(min(vU.x, 1. - vU.x), vU.y));
          // thin linen: what falls on the far side glows through
          vec3 c = uTint * weave * hem * (sunCol() * (.85 * max(dot(n, uSun), 0.) + .62 * max(dot(-n, uSun), 0.) * vec3(1.,.93,.80)) + ambCol() * (.8 + .3 * n.y) + sunCol() * vec3(.05,.045,.018) * (1. - n.y));
          gl_FragColor = vec4(fogged(c, V, dist), 1.);` }) : null;
      let done = 0;
      const tick = <T,>(q: Promise<T>) => q.then((x) => (onProgress(++done * .16), x));
      const assets = Promise.all([
        tick(loadLocal("truck", "truck").then((x) => x!.model)), tick(home ? Promise.resolve(new THREE.Group()) : loadModel("drone")), tick(home ? loadLocal("house", "house").then((x) => x!.model) : Promise.resolve(new THREE.Group())),
        home ? tick(loadLocal("corn")) : null,
        home ? null : tick(plantField(scene, tier, u, cornGeometry)),
        smoke, loadLocal("combine"), cloth,
      ] as const);
      mapNoise(scene);
      grade.prepare(scene, cam);
      const [[tm, dm, hm, maize, plants, texture, machine, linen]] = await Promise.all([assets, prepareLight()]);
      if (machine) {
        combine = machine.model;
        combine.scale.setScalar(1);
        if (!home) {
          // give the wheels and the reel their own axles, so that they can turn
          combine.updateMatrixWorld(true);
          const turning: THREE.Object3D[] = [];
          combine.traverse((o) => { if (/^(Wheel_(FL|FR|BL|BR)|Body_3)_Textures/.test(o.name)) turning.push(o); });
          for (const o of turning) {
            const box = new THREE.Box3().setFromObject(o), axle = new THREE.Group();
            box.getCenter(axle.position);
            combine.add(axle);
            axle.updateMatrixWorld(true);
            axle.attach(o);
            if (o.name.startsWith("Wheel")) reaper.wheels.push([axle, (box.max.y - box.min.y) / 2 * 7]);
            else reaper.reel = axle;
          }
        }
        combine.scale.setScalar(home ? 5.85 : 7);
        combine.rotation.y = home ? -.94 : 0;
        combine.position.set(home ? 13.1 : REAPER.x, .015, home ? -16 : -116);
        eachMesh(combine, (mesh,mat) => {
          mesh.castShadow = mesh.receiveShadow = tier.name === "high";
          mat.metalness = .16;
          mat.roughness = .64;
          if (!home) mat.color.setRGB(.56,.165,.15);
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
          const outer = Number(defines.OUTER), width = Number(defines.SPAN), back = Number(defines.BACK);
          inst.setUsage(THREE.DynamicDrawUsage);
          selectRows.push(() => {
            const end = cam.position.z + lerp(back,width-back,u.uTurn.value);
            let n = 0;
            for (let i=0; i<source.length; i+=4) {
              const x=source[i]!, y=source[i+1]!;
              const z=y+width*Math.floor((end-y)/width);
              // Allow for floating point wrap at either end of the span.
              if (end-z<.001 || z-end+width<.001) continue;
              if (Math.abs(x)<23 && Math.abs(z-u.uHouse.value+6)<36 || Math.abs(x+5.6)<3.2 && Math.abs(z-u.uHouse.value-30)<3) continue;
              const d2=(x-cam.position.x)**2+(z-cam.position.z)**2;
              if (index===0 ? d2>(NEAR+5.01)**2 : d2<(NEAR-5.01)**2) continue;
              // Beyond the shader's feathered fringe every blade has zero size.
              if (index && (d2 > (width*(.66+.20*source[i+3]!)+.01)**2 || Math.abs(x)>outer+.01)) continue;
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
      if (home) scene.add((leaving = createDeparture(u, `${NOISE}${SKY}${LIGHT}`, tier.density)).group);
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
          if (mat.name === "head" && !home) mat.color.setScalar(.20), mat.roughness = .22; // lamps that are off, behind dusty glass
          if (mat.emissive && mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.01 && !glow.includes(mat)) glow.push(mat);
        });
      // Paint that was white once: chalked by the sun, stained blue-grey, lifting off in flakes down
      // to primer and rust, with road dust climbing from the sills. It hides the model's own red.
      const lacquer = new Map<THREE.Material, THREE.MeshStandardMaterial>();
      let rubber: THREE.MeshStandardMaterial | undefined;
      // Panels first, then what they cover: most of the dark trim is under the bonnet, the floor and the bed,
      // and is skipped before it is shaded once the paint in front of it is there.
      const nearest = ["paint", "chrome", "black"];
      eachMesh(truck, (m, mat) => {
        if (nearest.includes(mat.name)) m.renderOrder = nearest.indexOf(mat.name) - nearest.length;
        if (mat.name === "black" && (m.name + m.parent?.name).includes("wheel_")) {
          rubber ??= weather(Object.assign(mat.clone(), { name: "rubber" }), "tyre", {}, RUBBER);
          m.material = rubber;
          return;
        }
        // moulded trim: matt, with dust settled in it, and far less sheen than bare plastic
        if (mat.name === "black") {
          if (!lacquer.has(mat)) {
            lacquer.set(mat, weather(mat, "old-trim", {}, `float film = clamp(smoothstep(1.2, .3, vAt.y) * .4 + .5 * grime(vAt * 3., face) + .3 * max(up, 0.), 0., 1.); diffuseColor.rgb = mix(diffuseColor.rgb * .8, vec3(.075,.058,.041), film * .45); roughnessFactor = .95;`));
            const base = mat.onBeforeCompile;
            mat.onBeforeCompile = (s, r) => { base.call(mat, s, r); s.fragmentShader = s.fragmentShader.replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularColor *= .3; material.specularColorBlended *= .3;"); };
          }
          return;
        }
        // the lamps have bulbs, bowls and ribbed lenses instead of glowing all over
        if (mat.name === "head" && !lacquer.has(mat)) lacquer.set(mat, weather(mat, "headlamp", {}, `
          vec2 at = vec2(abs(vAt.x), vAt.y); float low = length((at - vec2(.79, 1.005)) * vec2(1., 1.1)), side = length((at - vec2(.935, 1.015)) * vec2(1., 1.1));
          float bowl = exp(-low * low * 420.) + .42 * exp(-side * side * 700.), ribs = .86 + .14 * sin(vAt.x * 520.);
          totalEmissiveRadiance *= (.10 + 3.1 * bowl) * ribs; diffuseColor.rgb *= .55 + .45 * smoothstep(.02, .075, min(low, side)); if (vAt.z < 1.5) totalEmissiveRadiance *= .2;`));
        if (mat.name === "tail" && !lacquer.has(mat)) lacquer.set(mat, weather(mat, "taillamp", { uBack: lamps.back }, `
          float upper = exp(-(vAt.y - 1.255) * (vAt.y - 1.255) * 169.), lower = exp(-(vAt.y - 1.035) * (vAt.y - 1.035) * 225.), high = step(1.6, vAt.y), ribs = .80 + .20 * sin(vAt.y * 620.) * sin(vAt.x * 540.);
          totalEmissiveRadiance *= (.16 + 1.15 * max(upper, .55 * lower) + high) * ribs;
          float white = (1. - high) * smoothstep(1.105, 1.12, vAt.y) * (1. - smoothstep(1.17, 1.185, vAt.y)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42,.40,.38), white * .8);
          totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(1.9,1.75,1.5) * uBack * ribs + totalEmissiveRadiance * .12, white);`));
        if (lacquer.has(mat) && mat.name !== "paint" && mat.name !== "chrome") return;
        if (mat.name !== "paint" && mat.name !== "chrome") return;
        if (!lacquer.has(mat)) {
          const next = tier.name === "low" || mat.name === "paint" ? mat : coated(mat, { anisotropy: 0.5 });
          lacquer.set(mat, mat.name === "paint" ? (next.envMapIntensity = .45, weather(next, "old-paint", {}, OLD_PAINT)) : weather(next, "old-chrome", {}, `
            float film = clamp(.18 + smoothstep(1.1, .3, vAt.y) * .6 + .85 * grime(vAt * 3.7, face), 0., .95), pit = smoothstep(.56, .66, grime(vAt * 8., face));
            diffuseColor.rgb = mix(diffuseColor.rgb * .62, vec3(.23,.175,.12), film * .75); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.17,.066,.026), pit * .8);
            roughnessFactor = mix(max(roughnessFactor, .38), .93, max(film, pit)); metalnessFactor *= 1. - max(film * .9, pit);`));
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
        plantYard(scene, house, tier, { u, glsl: `${NOISE}${SKY}${LIGHT}` });
        // ---------- washing on the line: the sheets play a cloth simulation, the rope hangs by its own ----------
        const hang = linen!;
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
        // a curtain breathing in the open upstairs window
        const curtain = hang(0x6f675b, .43);
        curtain.position.set(9.08, 8.5, -26.99);
        curtain.scale.set(1.05, 1.55, .55);
        scene.add(curtain);
      }
      bodyY = part.truck_body?.position.y ?? 0;
      const rack = ladderRack(tier.name === "high");
      rack.position.y = -bodyY;
      (part.truck_body ?? truck).add(rack);
      const w = part.wheel_FL;
      if (w) {
        const bb = new THREE.Box3().setFromObject(w);
        wheelR = (bb.max.y - bb.min.y) / 2;
      }
      lastS = drive(p);
      pose(0, 0);
      onProgress(.82);
      mapNoise(scene); // the plants arrived since
      await grade.warm(scene, cam);
      onProgress(1);
    },
    setProgress(x) {
      shot = homeTime(x);
      p = home ? 0.8 : chaseTime(x);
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
      clearSky();
      const open = home ? 1 : 0.75, d = drift(t, .005 * open * (home ? 1 : u.uWake.value));
      rail.apply(cam, p, { x: d.x - pointer.x * 0.02 * open, y: d.y - pointer.y * 0.012 * open });
      if (home) {
        const tall = clamp(1.2 - cam.aspect), T = truck.position;
        if (angle === 0) {
          // the farm, as it has always opened; then the truck stirs, and the look goes to it
          const s = ramp(shot, .02, LEAVE.cut), on = .80 * ramp(shot, LEAVE.back - .03, LEAVE.stop - .02);
          cam.position.set(lerp(-.8, 1.7, s), lerp(2.1, 1.7, s), lerp(14, 11.2, s));
          cam.fov = 44 + 31 * tall;
          look.set(lerp(0, T.x, on), lerp(8.1, 1.2, on), lerp(-26, T.z, on));
        } else if (angle === 1) {
          // on the change of lock: low beside the lane, the front wheel winding over, then the truck swings out past us
          const s = (shot - LEAVE.cut) / (LEAVE.lane - LEAVE.cut), near = ramp(s, .1, .9);
          cam.position.set(lerp(3.0, 3.25, near), lerp(.62, .95, near), lerp(8.6, 13.2, near) + 1.5 * tall);
          cam.fov = lerp(40, 50, near) + 26 * tall;
          look.set(lerp(T.x + 1.9, T.x, near), lerp(.75, 1.15, near), lerp(T.z + .4, T.z, near));
        } else {
          // from far down the lane, the farm behind it and the sun coming up; it goes by, and we turn after it
          const s = ramp(shot, LEAVE.lane, .93), turn = ramp(shot, .925, .985);
          // then we climb behind it as it goes, and tip up into the sky the chase opens in
          const c = (shot - 1) / CLIMB, up = ramp(c, -.22, .62), tip = ramp(c, .28, 1);
          cam.position.set(lerp(-2.45, -.9, up), lerp(1.25, 1.55, turn) + 4.6 * up, lerp(50.5, 49.2, s));
          cam.fov = lerp(lerp(31, 45, ramp(shot, .86, .98)) + 24 * tall, OVERHEAD_SKY.fov + 14 * tall, tip);
          // clockwise from the farm, by way of the truck's side
          const a = lerp(lerp(.075, 2.98, turn), Math.PI, up) + OVERHEAD_SKY.round * tip, e = lerp(lerp(Math.atan(.105), .01, turn) - .10 * up, OVERHEAD_SKY.up, tip);
          look.set(cam.position.x + Math.sin(a) * Math.cos(e) * 20, cam.position.y + Math.sin(e) * 20, cam.position.z - Math.cos(a) * Math.cos(e) * 20);
        }
        cam.lookAt(look);
        if (angle === 2) cam.rotateZ(OVERHEAD_SKY.roll * ramp((shot - 1) / CLIMB, .28, 1));
        cam.rotateZ((shot > 1 ? 1 - ramp(shot, 1, 1.03) : 1) * .012 * Math.sin(t * 23) * u.uWake.value * (angle === 1 ? .35 : ramp(shot, .9, .95)));
        cam.updateProjectionMatrix();
      }
      if (take === 0 && p < FLYBY) {
        // on our back in the rows, looking up
        const q = clamp((p - RISE) / (FLYBY - RISE)), s = q * lerp(q, 1, q);
        cam.position.set(32, 1.15, 40);
        cam.lookAt(32 + lerp(3.4, -4.6, s), 1.15 + 6.2, 40 + lerp(-3, -10, s));
        cam.rotateZ(OVERHEAD_SKY.roll);
        cam.fov = OVERHEAD_SKY.fov + 14 * clamp(1.2 - cam.aspect);
        cam.updateProjectionMatrix();
      } else if (!home && p > .488) {
        // swung wide by the turn at first, then settling in directly behind
        const follow = (p < BESIDE ? 0 : ramp(p,TURN,.575)) * (1 - ramp(p,.58,.64)), wide = view === LEAVING ? 1 - ramp(p,.58,.64) : 0;
        const turn = clamp(u.uTurnDistance.value/30);
        const lag = 4*turn*(1-turn)*wide;
        const narrow = clamp(1.2-cam.aspect);
        // the camera at the front wheel stands still beside the lane; the others travel with the truck
        cam.position.x += (view === SIDE ? 0 : truck.position.x * ramp(p, .488, .515)) - lag*(1.9-1.3*narrow);
        cam.position.y += follow*(.65 + .85*lag);
        cam.rotateY(-lag*(.17-.074*narrow));
        cam.rotateX(-.13*follow);
      }
      if (!home && cam.aspect < 1) {
        cam.position.z += 3.6 * clamp((1 - cam.aspect) * 2) * (view === LEAVING ? 1 : view === BREACH ? ramp(p, .785, .825) : view >= FOLLOW && view <= THREAT ? ramp(p, AIR, .3) * (1 - window4(p, .345, .40, .465, .503)) : 0);
        // beside the truck the corn is still close behind, so a tall screen steps away sideways instead
        if (view === OPEN) cam.position.x += 3.4 * clamp((1 - cam.aspect) * 2) * (1 - ramp(p, .895, .918));
        if (view === OPEN) { cam.position.z += 1.1 * clamp((1 - cam.aspect) * 2) * ramp(p, .925, .94); cam.fov += 15 * clamp((1 - cam.aspect) * 2) * ramp(p, .90, .93); cam.updateProjectionMatrix(); }
        if (view === SIDE) { cam.fov += 16 * clamp((1 - cam.aspect) * 2); cam.rotateY(.10 * clamp((1 - cam.aspect) * 2)); cam.updateProjectionMatrix(); }
        cam.updateMatrixWorld();
      }
      if (!home) {
        // the lens opens with speed, and rough ground reaches cameras that ride close to the truck
        const close = view === SIDE || view === INSIDE ? 1 : .25 + .75*(p < AIR ? ramp(p, .14, .18) : window4(p, .345, .39, .47, .503)), s = shake(t, u.uWake.value, .0035*close*(1+ramp(p, .50, BESIDE)));
        cam.rotateY(s.x);
        cam.rotateX(s.y);
        punch(cam, 3*u.uWake.value*u.uWake.value, s.roll);
      }
      offset(cam, W, H, home ? -.10 * window4(shot, LEAVE.lane, LEAVE.lane + .0001, .87, .93) : shift(p));
      u.uCam.value.copy(cam.position);
      cam.getWorldDirection(fwd);
      u.uTurn.value = ramp(fwd.z, -0.75, 0.75);
      u.uRear.value = fwd.z > .5 ? 1 : 0; // looking back, the field is laid out behind instead
      if (!home) {
        u.uEye.value.copy(cam.position);
        u.uFwd.value.copy(fwd);
        cam.updateMatrixWorld();
        u.uInvVP.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse);
        field?.cull(cam, u.uS.value, u.uLane.value < .5, u.uRear.value > 0, u.uCross.value);
      } else {
        farmVP.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
        if (!lastFarmVP.equals(farmVP)) {
          lastFarmVP.copy(farmVP);
          farmFrustum.setFromProjectionMatrix(farmVP);
          for (const select of selectRows) select();
        }
      }
      dust.visible = spray > 0.01;
      washing?.step(dt, (_, out) => out.set(0.9 * Math.sin(t * 1.3) + 0.6 * Math.sin(t * 2.9), 0, 1.1 * Math.sin(t * 1.7 + 1)));
      for (const strip of weeds) strip.visible = Math.abs(strip.userData.z - cam.position.z) < 50;
      const g = grade.u, dawn = u.uDawn.value;
      (g.uDrift!.value as THREE.Vector3).set(0, 0, slid);
      // hot air over the lane, and behind the drone's engine
      g.uMirage!.value = home ? 0.25 : Math.max(.25*dawn, .55*ramp(p,.14,.21));
      if (!home) {
        grade.haze(0, cam, warm.set(0, 0.35, 3.2).applyMatrix4(drone.matrixWorld), [2.2, 0.9]);
        grade.haze(1, cam, warm.set(truck.position.x-.76,.37,2.6*u.uDir.value), [.56,.34*u.uWake.value]);
      }
      grade.shine(cam, u.uSun.value, home ? 0.05 : 0.02*(1-dawn) + .05*ramp(p,.965,1), home ? 0.045 : 0.03*(1-dawn));
      g.uHalation!.value = home ? 0.1 : 0.05 + .05*dawn;
      g.uFade!.value = 0;
      const sky = take === 0 && p < FLYBY;
      g.uExposure!.value = lerp(1.0, 1.08, clamp(u.uDay.value)) - (take === 1 && !home ? .10 * window4(p, .40, .50, .56, .62) : 0) - (home ? 0 : sky ? .30*(1-dawn) : .30*window4(p,.55,.60,.78,.82) + .22*window4(p,.78,.82,.8475,.848) + .30*ramp(p,.915,.945) + (take === 0 ? .2*(1-ramp(p,.13,.2)) : 0));
      g.uBloom!.value = lerp(0.12, 0.34, clamp(u.uDay.value));
      g.uVignette!.value = lerp(0.18, 0.29, lerp(open, 1, dawn)) + (sky ? .16*(1-dawn) : 0);
      g.uSat!.value = home ? 1 : sky ? lerp(.9, 1, dawn) : take === 1 ? .94 : .86; // the two high shots are duller, as from a drone
      g.uGrain!.value = 0.006;
      if (!home) {
        // flying low and fast behind the truck: the crop near the edges rushes past, the truck stays sharp
        g.uStreak!.value = .042 * u.uWake.value * (view === LEAVING ? ramp(p, .59, .63) : view === WAKE || view === BREACH ? 1 - ramp(p, .71, .74) + ramp(p, .80, .835) : 0);
        g.uOcclude!.value = .85;
        g.uBounce!.value = .35;
        u.uClear.value = ramp(p, .85, .92);
        warm.copy(truck.position).setY(1.2).project(cam);
        (g.uStreakAt!.value as THREE.Vector2).set(warm.x * .5 + .5, warm.y * .5 + .5);
      }
      // a colder, deeper sky under the drone; a yellow one over the water at the end
      const gold = home ? 0 : ramp(p, .965, .995);
      if (sky) (g.uGain!.value as THREE.Color).setRGB(lerp(.60, 1, dawn), lerp(.94, .99, dawn), lerp(1.04, .955, dawn));
      else (g.uGain!.value as THREE.Color).setRGB(1 + .04*gold, .99 - .01*gold, home ? .955 : 1 - .24*gold);
      g.uFocus!.value = Math.max(2, cam.position.distanceTo(truck.position) - 2.3);
      if (home) g.uFocus!.value = angle ? Math.max(3, cam.position.distanceTo(truck.position) - 1.5) : lerp(cam.position.distanceTo(house.position), cam.position.distanceTo(truck.position), ramp(shot, LEAVE.back, LEAVE.stop));
      g.uAperture!.value = home ? (angle === 1 ? .035 : .12) : 0.16 * window4(p, 0.22, 0.28, 0.56, 0.62);
      grade.render(scene, cam, t);
    },
    dispose() {
      pointer.dispose();
      airRT?.dispose();
      dawnRT?.dispose();
      mixedRT?.dispose();
      noonAir?.dispose();
      disposeAll(renderer, clearingScene);
      noonLight?.dispose();
      retire(renderer, cornMat);
      grade.dispose();
      disposeAll(renderer, scene);
    },
  };
};
