/** The supplied Ranger: one finish for every shot, and the points other craft attach to. */
import * as THREE from "three";
import { weather } from "./effects";
import { eachMesh, loadLocal } from "./kit";
import type { Nozzles } from "./plume";
import type { Tier } from "@/stage/tier";

/** The stern port faces -Z this far behind the middle, and this high above the feet. */
export const STERN = 6, AXLE = 1.31;
/** Middle of each engine pair at the stern. */
export const ENGINES = [[-1.16, 1.25], [1.16, 1.25]] as const;
/** The outlets as the supplied model has them: boxes .76 by .48 m and .8 m deep, with a vane across the middle. */
export const OUTLETS: Nozzles = {
  at: ENGINES.map(([x, y]) => [x, y, -5.76] as const), half: [.39, .235], box: true, long: 15, wide: 3.6, deep: .72,
  hot: 0xd4e4ff, cool: 0x6c93e6, power: .85, light: [22, 5],
};

const PAINTED = /^(hull|white|black|wing)$/;

/** wear: replaces the finish for scenes with their own weather. */
export async function loadRanger(tier: Tier, wear?: { name: string; uniforms: Record<string, THREE.IUniform>; body: string }) {
  const asset = await loadLocal("ranger");
  if (!asset) throw new Error("Ranger model unavailable");
  const { model } = asset, legs = model.getObjectByName("ranger_legs"), done = new Set<THREE.Material>();
  const plain = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  plain.colorSpace = THREE.SRGBColorSpace;
  plain.needsUpdate = true;
  if (legs) legs.visible = !!wear; // drawn up in flight
  eachMesh(model, (_, mat) => {
    if (done.has(mat)) return;
    done.add(mat);
    if (mat.map) mat.map.anisotropy = tier.name === "high" ? 8 : 2;
    if (mat.name === "glass") mat.envMapIntensity = 1.6;
    if (mat.name === "black" || mat.name === "wing") mat.color.multiplyScalar(1.5); // carbon tiles, not a hole in the picture
    if (!PAINTED.test(mat.name)) return;
    // The bare panels get a plain white picture. It changes nothing to look at, and lets them share the hull's shader:
    // a large one, slow to build on a phone.
    if (!mat.map) mat.map = plain;
    if (wear) weather(mat, wear.name, wear.uniforms, wear.body);
    else weather(mat, tier.name === "high" ? "ranger-skin" : "ranger-light", {}, tier.name !== "high" ? `
      float tone = vn(vAt.xz * 1.7 + vAt.y); diffuseColor.rgb *= .82 + .24 * tone; roughnessFactor = clamp(roughnessFactor + .2 * tone - .1, .16, 1.);` : `
      // tiles in courses, each a slightly different age, with dirt drawn back along the airflow
      vec2 course = vec2(vAt.x * 1.9, vAt.z * 1.25); course.x += .5 * step(1., mod(floor(course.y), 2.)); vec2 cell = abs(fract(course) - .5);
      float aa = fwidth(course.x) + fwidth(course.y), joint = smoothstep(.488 - aa, .496, max(cell.x, cell.y)) * smoothstep(.35, .06, aa), age = h21(floor(course));
      float tone = grime(vAt * 1.1, face), drawn = fbm(vec2(vAt.x * 9. + vAt.y * 5., vAt.z * .55)), stern = smoothstep(-3.6, -5.9, vAt.z);
      diffuseColor.rgb *= (.80 + .22 * tone + .08 * age) * (1. - .30 * joint) * (1. - .30 * smoothstep(.44, .74, drawn)) * (1. - .45 * stern * smoothstep(.3, .7, tone));
      roughnessFactor = clamp(roughnessFactor + .26 * (tone - .5) + .1 * age, .2, 1.); normal = rough3(normal, -.0016 * joint);`);
  });
  return { model, legs };
}
