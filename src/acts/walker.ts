/** The supplied robot on foot. Its slabs swing in pairs from the hip, and the planted pair never slides. */
import * as THREE from "three";

const HIP = 1.12, STRIDE = 0.62;

export function walker(model: THREE.Object3D) {
  const joints: THREE.Bone[] = [];
  for (let i = 0; i < 4; i++) {
    const slab = model.getObjectByName("slab_" + i);
    if (!slab) break;
    const joint = new THREE.Bone();
    joint.position.copy(slab.position);
    slab.position.set(0, 0, 0);
    model.add(joint);
    joint.add(slab);
    joints.push(joint);
  }
  const root = new THREE.Group();
  root.add(model);
  return {
    root,
    /** Stand `gone` metres along a straight line from `from`, heading `yaw`, on ground at height `y`. */
    pose(from: THREE.Vector2, yaw: number, gone: number, y: number) {
      const n = Math.floor(gone / STRIDE), f = gone / STRIDE - n, angle = Math.asin(((0.5 - f) * STRIDE) / HIP), up = Math.sin(Math.PI * f);
      root.position.set(from.x + Math.sin(yaw) * gone, y + HIP * Math.cos(angle) - HIP, from.y + Math.cos(yaw) * gone);
      root.rotation.set(0, yaw, up * (n % 2 ? 0.02 : -0.02));
      joints.forEach((joint, i) => {
        const planted = (i === 0 || i === 3) === (n % 2 === 0);
        joint.rotation.x = planted ? -angle : angle;
        joint.position.y = HIP + (planted ? 0 : up * 0.1);
      });
    },
  };
}
