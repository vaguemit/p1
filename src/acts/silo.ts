/**
 * The bunker the rocket stands in: a concrete shaft sunk in the plain, lit by rings of lamps, with two
 * leaves of armoured concrete that slide apart over it. The shaft floor is at 0 and the ground at GROUND.
 */
import * as THREE from "three";
import { assembly } from "./parts";
import { rng } from "./kit";

export const GROUND = 88, SHAFT = 26;
/** Where the flame ducts come up beside the shaft. */
export const DUCTS = [[-34, -66], [20, -70]] as const;
const LEVELS = 8, FIRST = 7.4, RISE = 11.2; // the lamp rings, metres
const concrete = 0x8d8a84, iron = 0x353a40, steel = 0x878b8b, ochre = 0xb98a2c, dark = 0x171a22;

/**
 * Below ground only what the mouth lets in counts: the sun where a line to it clears the rim, a little of the
 * sky, and the lamps on the wall. `sun` is the direction to the sun.
 */
export function buried<M extends THREE.MeshStandardMaterial>(mat: M, sun: THREE.Vector3, power: { value: number }): M {
  const before = mat.onBeforeCompile, L = sun.toArray().map((v) => v.toFixed(5)).join(",");
  mat.onBeforeCompile = (s, r) => {
    before.call(mat, s, r);
    s.uniforms.uLamps = power;
    s.fragmentShader = s.fragmentShader
      .replace("void main() {", `uniform float uLamps;
        float sunny(vec3 w){ if (w.y > ${GROUND}. - .02) return 1.; vec3 l = vec3(${L}); return smoothstep(${SHAFT}.4, ${SHAFT - 1}., length(w.xz + l.xz * (${GROUND}. - w.y) / l.y)); }
        vec3 lamplight(vec3 w, vec3 n){
          float r = length(w.xz), wall = smoothstep(19., 25., r), step_ = (w.y - ${FIRST}) / ${RISE}, dy = abs(fract(step_ + .5) - .5) * ${RISE};
          float each = .5 + .5 * cos(atan(w.z, w.x) * 16.); vec2 out_ = w.xz / max(r, .01);
          float near = exp(-dy * .62) * (.28 + 1.5 * each * each), open = .34 + .30 * max(dot(n.xz, out_), 0.) + .16 * n.x + .08 * n.y;
          return vec3(1., .80, .56) * uLamps * mix(open, .10 + near, wall);
        }
        void main() {`)
      .replace("#include <lights_fragment_begin>", THREE.ShaderChunk.lights_fragment_begin.replace("getDirectionalLightInfo( directionalLight, directLight );", "getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= sunny(vWorld);"))
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        { float deep = (1. - smoothstep(${GROUND - 34}., ${GROUND}.5, vWorld.y)), sunk = step(vWorld.y, ${GROUND}. - .02);
          vec3 face_ = inverseTransformDirection(geometryNormal, viewMatrix);
          float sky_ = mix(1., mix(.42, .05, deep), sunk);
          reflectedLight.indirectDiffuse *= sky_; reflectedLight.indirectSpecular *= mix(sky_, 1., .10);
          reflectedLight.indirectDiffuse += sunk * diffuseColor.rgb * lamplight(vWorld, face_); }`);
  };
  return mat;
}

export function* silo(high: boolean) {
  const { box, part, tube, build } = assembly(), r = rng(618);
  const around = (n: number, at: (a: number, i: number) => void) => { for (let i = 0; i < n; i++) at(i / n * Math.PI * 2, i); };
  const placed = (g: THREE.BufferGeometry, a: number, far: number, y: number, tint: number) => part(g.translate(far, 0, 0).rotateY(-a), tint, 0, y, 0);

  // ---------- the shaft: wall, ribs, walkways, and what runs up the wall ----------
  const inward = (radius: number, h: number, seg = 96) => { const g = new THREE.CylinderGeometry(radius, radius, h, seg, 1, true); g.scale(-1, 1, 1); g.index!.array.reverse(); g.computeVertexNormals(); return g; };
  part(new THREE.CylinderGeometry(SHAFT, SHAFT, GROUND + .4, 96, 1, true).scale(-1, 1, 1), concrete, 0, GROUND / 2 + .2, 0);
  part(new THREE.CylinderGeometry(SHAFT + 1, SHAFT + 1, 1.2, 64), concrete, 0, -.6, 0);
  for (let i = 0; i < LEVELS; i++) {
    const y = FIRST + i * RISE - 1.5;
    if (y > GROUND - 4) continue;
    // a ledge, its rail, and the brackets under it
    part(new THREE.RingGeometry(23.4, SHAFT, 72).rotateX(-Math.PI / 2), steel, 0, y, 0);
    part(new THREE.RingGeometry(23.4, SHAFT, 72).rotateX(Math.PI / 2), iron, 0, y - .24, 0);
    part(inward(23.4, .24, 72), iron, 0, y - .12, 0);
    part(new THREE.CylinderGeometry(23.4, 23.4, .24, 72, 1, true), iron, 0, y - .12, 0);
    for (const up of high ? [.55, 1.1] : [1.1]) part(new THREE.TorusGeometry(23.5, .035, 4, 72).rotateX(Math.PI / 2), ochre, 0, y + up, 0);
    around(36, (a) => placed(new THREE.BoxGeometry(.06, 1.1, .06), a, 23.5, y + .55, ochre));
    around(24, (a) => placed(new THREE.BoxGeometry(2.4, .9, .16).rotateZ(.32), a + .13, 24.9, y - .72, iron));
    yield;
  }
  // pipes and cable trays, in uneven groups
  for (let i = 0, a = .4; i < 26; i++) {
    a += r() < .3 ? .55 : .035;
    const w = .10 + .22 * r() * r();
    part(new THREE.CylinderGeometry(w, w, GROUND - 6, 8, 1, true), [steel, iron, 0x724735, 0x9b988f][i % 4]!, Math.cos(a) * (SHAFT - .5), GROUND / 2 - 1, Math.sin(a) * (SHAFT - .5));
  }
  // doors in the wall at every level, and the ducts at the foot
  for (let i = 0; i < LEVELS - 1; i++) for (const a of [2.15, 5.0]) placed(new THREE.BoxGeometry(.3, 3.1, 3), a + i * .02, SHAFT - .12, FIRST + i * RISE + .1, dark);
  for (const a of [Math.PI / 2, -Math.PI / 2]) {
    placed(new THREE.BoxGeometry(.5, 9, 17), a, SHAFT - .5, 4.4, dark);
    placed(new THREE.BoxGeometry(.8, 1, 19), a, SHAFT - .6, 9.4, ochre);
  }
  yield;
  const shaft = build();
  yield;
  shaft.castShadow = false;

  // ---------- the lamps ----------
  for (let i = 0; i < LEVELS; i++) {
    const y = FIRST + i * RISE;
    if (y < GROUND - 1) around(16, (a) => placed(new THREE.BoxGeometry(.16, .30, 1.5), a, SHAFT - .22, y, 0xffffff));
  }
  yield;
  const strips = build();
  yield;
  strips.castShadow = strips.receiveShadow = false;
  strips.material.emissive.setRGB(6.5, 4.7, 2.9);

  // ---------- at ground level: the collar, the tracks, the ducts, and a few low buildings ----------
  part(new THREE.CylinderGeometry(SHAFT + 3, SHAFT + 3.6, 1.3, 96, 1, true), concrete, 0, GROUND + .65, 0);
  part(new THREE.RingGeometry(SHAFT, SHAFT + 3, 96).rotateX(-Math.PI / 2), concrete, 0, GROUND + 1.3, 0);
  part(new THREE.CylinderGeometry(SHAFT, SHAFT, 1.7, 96, 1, true).scale(-1, 1, 1), concrete, 0, GROUND + .6, 0);
  for (const s of [-1, 1]) for (const z of [-21, 0, 21]) {
    const from = Math.sqrt(SHAFT * SHAFT - z * z) + 1;
    box(s * (from + 78) / 2, GROUND + 1.25, z, 78 - from, .5, 1.1, iron);
    box(s * (from + 78) / 2, GROUND + 1.55, z, 78 - from, .16, .3, steel);
  }
  for (const [x, z] of DUCTS) {
    box(x, GROUND + 1.6, z - 7, 21, 3.2, 1.6, concrete); box(x, GROUND + 1.6, z + 7, 21, 3.2, 1.6, concrete);
    box(x - 10, GROUND + 1.6, z, 1.6, 3.2, 14, concrete); box(x + 10, GROUND + 1.6, z, 1.6, 3.2, 14, concrete);
    box(x, GROUND + .3, z, 19, .3, 13, dark);
    for (let i = -8; i <= 8; i += 2) box(x + i, GROUND + 2.8, z, .3, .5, 13, iron);
  }
  for (const [x, z, w, h, d] of [[-92, 6, 26, 5, 15], [-88, 34, 15, 3.6, 11], [94, -26, 22, 4.6, 13], [-60, -92, 34, 6, 14]] as const) {
    box(x, GROUND + h / 2, z, w, h, d, 0x9a958b); box(x, GROUND + h + .25, z, w + 1, .5, d + 1, iron);
    for (let i = -w / 2 + 2.5; i < w / 2 - 1; i += 3.4) box(x + i, GROUND + h * .55, z + d / 2, 1.8, 1.2, .2, dark);
    box(x + w * .3, GROUND + h + 1.3, z, 2.4, 2, 2.4, steel);
  }
  // a fence round it all
  for (let i = 0; i < 88; i++) { const a = i / 88 * Math.PI * 2; tube(Math.cos(a) * 128, GROUND, Math.sin(a) * 128, .09, 3, steel); }
  for (const y of [1, 2, 2.95]) part(new THREE.TorusGeometry(128, .035, 3, 88).rotateX(Math.PI / 2), steel, 0, GROUND + y, 0);
  yield;
  const yard = build();
  yield;

  // ---------- the two leaves ----------
  const leaves = [-1, 1].map((s) => {
    box(0, 0, 0, 28, 3, 57, 0x7f7c77);
    box(s * 1.2, 1.7, 0, 22, .5, 50, 0x6d6a66);
    for (let i = -4; i <= 4; i++) box(0, 1.8, i * 6, 25, .7, .5, iron);
    // the warning stripes along the edge that meets the other leaf
    for (let i = 0; i < 28; i++) box(-s * 13.6, 1.53, -27.5 + i * 2.04, .9, .12, 1.02, i % 2 ? dark : ochre);
    for (let i = 0; i < 28; i++) box(-s * 14.02, 0, -27.5 + i * 2.04, .06, 2.9, 1.02, i % 2 ? dark : ochre);
    for (const z of [-21, 0, 21]) for (const x of [-10, -3.4, 3.4, 10]) part(new THREE.CylinderGeometry(.7, .7, .7, 16).rotateX(Math.PI / 2), steel, x, -1.4, z);
    return build();
  });
  /** How far the doors stand open, 0 to 1. */
  const open = (k: number) => leaves.forEach((m, i) => m.position.set((i ? 1 : -1) * (14.05 + 30.5 * k), GROUND + 3.75, 0));
  open(1);

  const ground = new THREE.Mesh(new THREE.RingGeometry(SHAFT + 2, 900, 96, 8).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8a7f6c, roughness: .95 }));
  ground.position.y = GROUND;
  ground.receiveShadow = true;
  const group = new THREE.Group();
  group.add(shaft, strips, yard, ground, ...leaves);
  return { group, shaft, strips, yard, ground, leaves, open };
}

/** Bare concrete: the marks of the boards it was cast in, joints, and what has run down it. */
export const CAST = `
  float bare = step(vColor.r, .34) * step(.2, vColor.r) * step(abs(vColor.r - vColor.g), .03);
  float ring = atan(vWorld.z, vWorld.x) * 26., broad = fbm(vWorld.xz * .07 + vWorld.y * .05), fine = stain(vWorld * 1.3, face);
  vec2 tile = abs(fract(vec2(up > .6 ? vWorld.x / 6. : ring / 5.1, (up > .6 ? vWorld.z : vWorld.y) / 3.733)) - .5);
  float seam = smoothstep(.482, .496, max(tile.x, tile.y)), run_ = up > .6 ? 0. : smoothstep(.46, .80, wide(vec2(ring * .55, vWorld.y * .045)));
  vec3 wall = diffuseColor.rgb * (.72 + .5 * fine) * (.82 + .34 * broad) * (1. - .42 * seam) * (1. - .46 * run_);
  wall = mix(wall, vec3(.20, .098, .045), run_ * smoothstep(.55, .8, fine) * .35);
  diffuseColor.rgb = mix(diffuseColor.rgb * (.75 + .4 * fine), wall, bare); metalnessFactor = mix(.35, 0., bare); roughnessFactor = mix(.52, .90, bare);
  diffuseColor.rgb *= 1. - .62 * heat * smoothstep(34., 2., vWorld.y);`;

/** Slabs round the mouth, then dust and stubble as far as the haze. */
export const PLAIN = `
  vec2 q = vWorld.xz, joint = abs(fract(q / 7.5) - .5); float r = length(q), broad = fbm(q * .021), fine = fbm(q * 1.1), gap = smoothstep(.484, .497, max(joint.x, joint.y));
  float slab = 1. - smoothstep(70., 80., r + 26. * (broad - .5)), road = 1. - smoothstep(4.4, 5.6, abs(q.x * .86 - q.y * .5 - 9. * sin(r * .012)) + 1.6 * (fine - .5)); road *= step(0., q.x * .5 + q.y * .86);
  float row = .5 + .5 * sin(q.x * 2.1 + 1.4 * broad), far = smoothstep(260., 90., length(vWorld - cameraPosition));
  vec3 soil = mix(vec3(.225, .165, .105), vec3(.36, .285, .175), fine) * (.72 + .6 * broad), dry = mix(vec3(.30, .235, .115), vec3(.43, .35, .19), fine) * mix(1., .62 + .6 * row, far);
  vec3 plain = mix(soil, dry, smoothstep(.40, .60, broad + .25 * (fine - .5)));
  vec3 stone = vec3(.31, .30, .285) * (.62 + .6 * fine) * (1. - .5 * gap * smoothstep(210., 80., length(vWorld - cameraPosition)));
  stone = mix(stone, vec3(.30, .235, .15), smoothstep(.52, .72, broad + .22 * fine) * .7);
  diffuseColor.rgb = mix(mix(plain, vec3(.40, .34, .26) * (.75 + .4 * fine), road), stone, slab);
  diffuseColor.rgb *= 1. - .72 * heat * smoothstep(58., 27., r + 14. * (fine - .5)); metalnessFactor = 0.; roughnessFactor = .93; normal = rough3(normal, fine * .05 * far);`;
