/** What the chase adds to the farm: the pipe rack over the pickup's bed, and the dust that swallows the lens. */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { SMOKE } from "./effects";
import { NOISE, ramp } from "./kit";

/** A welded ladder rack. It sits on the supplied truck without changing it. Front of the truck is +z. */
export function ladderRack(shadows: boolean) {
  const bars: THREE.BufferGeometry[] = [], Y = new THREE.Vector3(0, 1, 0);
  const bar = (a: number[], b: number[], r = .027) => {
    const A = new THREE.Vector3(...a as [number, number, number]), d = new THREE.Vector3(...b as [number, number, number]).sub(A);
    const g = new THREE.CylinderGeometry(r, r, d.length() + r, 7, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize()));
    g.translate(A.x + d.x / 2, A.y + d.y / 2, A.z + d.z / 2);
    bars.push(g);
  };
  for (const s of [-1, 1]) {
    bar([.86 * s, 1.22, -2.62], [.80 * s, 2.30, -2.86]);
    bar([.86 * s, 1.22, -.72], [.80 * s, 2.32, -.58]);
    bar([.80 * s, 2.30, -2.86], [.80 * s, 2.33, .55]);
    bar([.80 * s, 2.33, .55], [.70 * s, 2.23, .98]);
    bar([.86 * s, 1.24, -1.66], [.80 * s, 2.31, -2.30], .02);
    bar([.80 * s, 2.06, -2.80], [.80 * s, 2.08, -.62], .018);
  }
  for (const [y, z] of [[2.30, -2.86], [2.31, -1.72], [2.32, -.58], [2.33, .55]]) bar([-.80, y!, z!], [.80, y!, z!]);
  bar([-.70, 2.23, .98], [.70, 2.23, .98]);
  const rack = new THREE.Mesh(mergeGeometries(bars)!, new THREE.MeshStandardMaterial({ color: 0x1b2026, roughness: .62, metalness: .5 }));
  bars.forEach((g) => g.dispose());
  rack.castShadow = rack.receiveShadow = shadows;
  rack.name = "rack";
  return rack;
}

/** Places where dust closes over the lens: [where, peak, how early it comes, how long it hangs]. */
const GUSTS: [number, number, number, number][] = [
  [.200, 1, .014, .026], // the truck goes by, inches away
  [.603, 1, .013, .014], // into the crop
  [.652, .85, .008, .010],
  [.692, .85, .008, .010],
  [.780, .9, .010, .012],
  [.861, 1, .022, .014], // out of the crop, blind, and into the open
];
export const gust = (p: number) => GUSTS.reduce((most, [at, peak, before, after]) =>
  Math.max(most, peak * (p < at ? ramp(p, at - before, at - before * .12) : 1 - ramp(p, at + after * .12, at + after))), 0);

/** One sheet across the lens, thick at the wheels and lit from the sun's side, that rolls with the road. */
export function dustVeil(uniforms: Record<string, THREE.IUniform>) {
  const veil = { value: 0 };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uVeil: veil, uShape: { value: 1.78 } }, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: "varying vec2 vQ; void main(){ vQ = position.xy; gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: `#define OCT 4\n${NOISE}${SMOKE} uniform float uVeil, uS, uT, uShape; varying vec2 vQ;
      void main(){
        vec2 q = vec2(vQ.x * uShape, vQ.y), run = vec2(uS * .11 + uT * .06, uS * .03 - uT * .04);
        // two depths of cloud, the nearer one larger and faster
        float bend = fbm(q * .7 - run * .6), a = fbm(q * vec2(1.1, 1.3) + run + bend * 1.3), b = fbm(q * vec2(2.6, 3.1) + run * 1.9 - bend);
        vec3 puff = smoke(abs(fract(q * .16 + run * .07 + .3 * bend) * 2. - 1.) * .8 + .1, .6);
        float body = .62 * a + .26 * b + .34 * puff.g * (1. - .4 * b), low = .20 * (-vQ.y) + .10 * vQ.x;
        float k = clamp(uVeil * 1.30 - .62 + (body - .42) * 1.9 + low * (1. - .5 * uVeil), 0., 1.) * smoothstep(0., .18, uVeil);
        k = max(k, smoothstep(.93, 1., uVeil)); // shut only for the instant of the cut; the truck shows through either side of it
        // backlit: the thin edges burn pale gold, the thick middle goes brown
        float lit = clamp(.42 + .42 * vQ.y + .20 * vQ.x + (b - .45) * 1.1 + (a - .45) * .7, 0., 1.);
        vec3 c = mix(vec3(.235,.165,.100), vec3(.72,.55,.35), lit) + vec3(.55,.43,.27) * pow(lit, 4.) * .7;
        gl_FragColor = vec4(c, k);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 30;
  mesh.visible = false;
  return {
    mesh,
    set(amount: number, shape: number) {
      veil.value = amount;
      (mesh.material as THREE.ShaderMaterial).uniforms.uShape!.value = shape;
      mesh.visible = amount > .004;
    },
  };
}
