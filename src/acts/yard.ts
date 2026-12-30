/**
 * What grows and lies about in the farmhouse yard: unmown grass, taller weeds along the walls,
 * stones beside the drive and a few fallen boards. Everything is placed once from a fixed seed.
 */
import * as THREE from "three";
import type { Tier } from "@/stage/tier";
import { grassGeometry } from "./field";
import { rng } from "./kit";
import { weather } from "./effects";

type Uniforms = Record<string, THREE.IUniform>;
const HOUSE = -27;

/** The low sun stands behind the house, so its two roofs lie across the yard. Needs uSun; 1 is full shade. */
export const HOUSE_SHADE = /* glsl */ `
  float roof(float x){ return x < .8 ? 6.3 * smoothstep(-11.8, -11.3, x) : max(4.2, 12.8 - 1.12 * abs(x - 6.)) * smoothstep(11.8, 11.3, x); }
  float houseShade(vec3 P){
    float t = (P.z - ${(HOUSE - 3).toFixed(1)}) / max(-uSun.z, .1); if (P.z < ${(HOUSE - 3).toFixed(1)}) return 0.;
    float soft = .12 + .012 * t, over = roof(P.x + uSun.x * t) - P.y - uSun.y * t;
    return smoothstep(-soft, soft, over);
  }`;

/** Shingles laid in staggered courses: each split its own shade, some lost, moss where the damp stays. */
const SHINGLES = `
  float course = vAt.y / .15, row = floor(course), side = (abs(face.x) > abs(face.z) ? vAt.z : vAt.x) / .30 + row * .5 + .6 * h21(vec2(row, 3.)), slat = floor(side);
  float seen = 1. - smoothstep(.12, .45, max(fwidth(course), fwidth(side)));
  float own = h21(vec2(slat, row)), gapY = smoothstep(0., .16, fract(course)), gapX = smoothstep(0., .05, fract(side)) * smoothstep(1., .95, fract(side));
  float lost = step(.965, h21(vec2(slat + 40., row * 1.7))), moss = smoothstep(.52, .70, grime(vAt * .9, face)), dust_ = grime(vAt * 2.7 + 9., face);
  vec3 wood = mix(vec3(.105,.088,.074), vec3(.27,.235,.20), mix(.45, own, seen)) * (.72 + .56 * dust_);
  wood = mix(wood, vec3(.115,.125,.055), moss * .62); wood = mix(wood, vec3(.040,.033,.028), lost * seen);
  wood *= mix(.80, .42 + .58 * gapY * gapX, seen);
  diffuseColor.rgb = wood; roughnessFactor = .96; metalnessFactor = 0.;
  normal = rough3(normal, seen * (.012 * fract(course) + .006 * own - .010 * lost));`;

export function plantYard(scene: THREE.Scene, house: THREE.Object3D, tier: Tier, { u, glsl }: { u: Uniforms; glsl: string }) {
  const r = rng(7215), roots: number[] = [], want = Math.round(6400 * tier.density);
  for (let guard = 0; roots.length < want * 4 && guard < want * 8; guard++) {
    const wall = guard % 6 === 0;
    const x = wall ? -11.6 + 23.2 * r() : -21 + 42 * r();
    const z = wall ? HOUSE + 2.75 + 0.55 * r() * r() : HOUSE + 3 + 33 * r() ** 0.8;
    if (Math.abs(x) < 2.75 + 0.5 * r() && !(wall && Math.abs(x) > 1.2)) continue; // the drive
    if (((x - 13.1) / 5) ** 2 + ((z + 16) / 3.4) ** 2 < 1) continue; // under the combine
    roots.push(x, z, r(), wall ? 1 + r() : r());
  }
  const g = grassGeometry();
  g.setAttribute("root", new THREE.InstancedBufferAttribute(new Float32Array(roots), 4));
  g.instanceCount = roots.length / 4;
  const grass = new THREE.Mesh(g, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: u,
    vertexShader: `#define OCT 3\n${glsl} ${HOUSE_SHADE}
      attribute vec4 root; attribute vec2 blade; varying vec3 vN, vW, vK; varying float vS;
      void main(){
        float weed = step(1., root.w), k = fract(root.w), patchy = vn(root.xy * .34) * .6 + vn(root.xy * 1.1 + 4.) * .4;
        float tall = mix(.30 + 1.05 * patchy * (.5 + k), 1.0 + .9 * k, weed), d = length(vec3(root.x, .2, root.y) - cameraPosition);
        float a = root.z * 6.283, ca = cos(a), sa = sin(a), wide = 1.4 + .055 * d;
        vec3 q = position * vec3(wide, tall, wide), m = normal; q.xz = mat2(ca, sa, -sa, ca) * q.xz; m.xz = mat2(ca, sa, -sa, ca) * m.xz;
        float gust = vn(vec2(root.x * .10 - uT * .6, root.y * .08 + uT * .25)), bend = blade.x * blade.x * tall;
        q.x -= bend * (.17 * gust * gust + .025 * sin(uT * 3.1 + root.z * 40.)); q.z += bend * .06 * gust;
        q *= smoothstep(4.6, 7., d); // never across the lens
        q += vec3(root.x, 0., root.y); vW = q; vN = m; vK = vec3(blade, k); vec2 reaper = (q.xz - vec2(13.1, -16.) + uSun.xz * .8 / max(uSun.y, .12)) * vec2(.2, .17); vS = max(houseShade(q), .9 * smoothstep(1.15, .7, length(reaper)));
        gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); }`,
    fragmentShader: `#define OCT 3\n${glsl} varying vec3 vN, vW, vK; varying float vS;
      void main(){
        vec3 V = vW - cameraPosition; float dist = length(V); V /= dist; vec3 n = normalize(vN); if (dot(n, V) > 0.) n = -n;
        vec3 leaf = mix(vec3(.13,.145,.035), vec3(.34,.27,.105), smoothstep(.25, .95, vK.z * .6 + vK.y * .5)) * (.75 + .5 * vK.y);
        float lit = 1. - vS, low = .25 + .75 * vK.x; vec3 S = sunCol() * lit;
        vec3 c = leaf * (S * (.30 + .55 * max(dot(n, uSun), 0.)) * low + ambCol() * low * 1.35);
        c += leaf * vec3(1.25, 1.1, .45) * S * low * (.22 + .85 * pow(max(dot(V, uSun), 0.), 4.)); // the sun shows through
        gl_FragColor = vec4(fogged(c, V, dist), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  grass.frustumCulled = false;
  scene.add(grass);

  // ---------- stones along the drive, half sunk ----------
  const stone = new THREE.IcosahedronGeometry(1, 1), at = stone.getAttribute("position"), v = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i);
    v.multiplyScalar(0.80 + 0.26 * Math.sin(v.x * 5.1 + v.y * 3.7) * Math.sin(v.z * 4.3 + 1));
    at.setXYZ(i, v.x, v.y * 0.62, v.z);
  }
  stone.computeVertexNormals();
  const count = Math.round(150 * Math.max(0.5, tier.density));
  const stones = new THREE.InstancedMesh(stone, new THREE.MeshStandardMaterial({ roughness: 0.96 }), count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const size = 0.018 + 0.085 * r() ** 4;
    v.set((r() < 0.5 ? -1 : 1) * (2.2 + 0.9 * r() + 2.2 * r() ** 5), size * 0.22, HOUSE + 4 + 31 * r());
    m.compose(v, q.setFromEuler(e.set(r() * 0.5, r() * 6.3, r() * 0.5)), s.set(size * (0.8 + 0.6 * r()), size, size));
    stones.setMatrixAt(i, m);
    stones.setColorAt(i, c.setRGB(0.20, 0.165, 0.13).multiplyScalar(0.65 + 0.8 * r()));
  }
  // ---------- boards that came off the porch ----------
  const boards = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.024, 0.14, 6, 1, 1), new THREE.MeshStandardMaterial({ color: 0x6d6153, roughness: 0.95 }), 6);
  weather(boards.material as THREE.MeshStandardMaterial, "loose-boards", {}, `
    float ring = fbm(vec2(vWorld.x * 1.6 + vWorld.z, (vWorld.z - vWorld.x * .3) * 42.)); diffuseColor.rgb *= .55 + .85 * ring; normal = rough3(normal, .003 * ring);`);
  ([[-7.4, 0.035, -21.9, 2.1, 0.5, 0], [-7.0, 0.065, -21.6, 1.7, 0.86, 0.018], [-8.3, 0.035, -21.2, 1.3, -0.3, 0], [4.6, 0.035, -22.6, 1.9, 0.12, 0], [5.0, 0.06, -22.5, 1.5, -0.24, 0.02], [-3.6, 0.03, -19.4, 1.1, 1.2, 0]] as const)
    .forEach(([x, y, z, long, turn, tip], i) => boards.setMatrixAt(i, m.compose(v.set(x, y, z), q.setFromEuler(e.set(0, turn, tip)), s.set(long, 1, 1))));
  for (const o of [stones, boards]) {
    o.castShadow = o.receiveShadow = tier.name === "high";
    o.frustumCulled = false;
    scene.add(o);
  }
  house.traverse((o) => {
    const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (mat?.name === "roof") weather(mat, "shingles", {}, SHINGLES);
  });
}
