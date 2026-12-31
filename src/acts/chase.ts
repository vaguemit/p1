/** What the chase adds to the farm: the pipe rack over the pickup's bed. */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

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
