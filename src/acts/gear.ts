/**
 * The Ranger's landing gear, folding on the pins of the supplied model.
 *
 * Four legs. The front pair hang from the wings and swing down, out and back into line from bays
 * beside the cabin. The rear pair drop from bays ahead of the engines and unfold at the knee, with
 * a piston that keeps the foot in hand. The model comes with the legs down only: the folded
 * position, the bays and their doors are ours, fitted to the space inside its hull.
 *
 * Everything is worked out from three numbers: how far the gear is down, how high the hull is, and
 * how it leans. A foot hangs until the ground reaches it, then stays where it touched while the leg
 * above gives way. So each leg meets the ground in its own time, and the same scroll position always
 * gives the same pose.
 */
import * as THREE from "three";
import { clamp, lerp, loadLocal, ramp } from "./kit";

/** How far a leg hangs below its loaded length, in metres, before it takes any weight. */
export const HANG = .16;
const UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0), ONE = new THREE.Vector3(1, 1, 1);
/** Folded: the front ankle against its pin (outward, up, forward), and the rear leg's angles from straight ahead. */
const TUCK = new THREE.Vector3(-.805, .273, 1.72), FOLD = { leg: .052, shin: -2.466 };

type Leg = {
  rear: boolean; side: number; delay: number;
  /** Pins on the model as supplied: hull, knee, ankle, and the two ends of the piston. */
  pin: THREE.Vector3; knee: THREE.Vector3; ankle: THREE.Vector3; top?: THREE.Vector3; heel?: THREE.Vector3;
  bones: Record<string, THREE.Bone>;
  /** Where the foot stands in the hull's own space, and how far it is pushed up, 0 hanging to 1 at rest and beyond. */
  at: THREE.Vector3; load: number;
};

/** Doors of the front bays shut again behind the leg; those of the rear stay open around it. */
const DOORS = [["a0_long", 1], ["a0_foot", 1], ["a1_long", 1], ["a1_foot", 1], ["b0_in", 0], ["b0_out", 0], ["b1_in", 0], ["b1_out", 0]] as const;

export async function loadGear(model: THREE.Object3D, legs: THREE.Object3D | undefined) {
  const asset = await loadLocal("gear");
  if (!asset) return undefined;
  const named: Record<string, THREE.MeshStandardMaterial> = {};
  model.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.name) named[m.name] = m; });
  asset.model.updateMatrixWorld(true);

  // One skeleton for every part, so the whole gear is three draw calls.
  const bones: THREE.Bone[] = [], byName: Record<string, THREE.Bone> = {}, home: Record<string, THREE.Vector3> = {};
  const heap: Record<string, { at: number[]; n: number[]; skin: number[]; index: number[] }> = {};
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(), local = new THREE.Matrix4(), back = new THREE.Matrix4();
  asset.model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.parent) return;
    const pivot = mesh.parent.name ? mesh.parent : mesh, name = pivot.name, k = bones.length, bone = new THREE.Bone();
    home[name] = new THREE.Vector3().setFromMatrixPosition(pivot.matrixWorld);
    bone.position.copy(home[name]!);
    bone.name = "gear_" + name;
    bones.push(bone);
    byName[name] = bone;
    const skin = (mesh.material as THREE.Material).name, to = (heap[skin] ??= { at: [], n: [], skin: [], index: [] }), base = to.at.length / 3;
    local.multiplyMatrices(back.makeTranslation(-home[name]!.x, -home[name]!.y, -home[name]!.z), mesh.matrixWorld);
    nm.getNormalMatrix(local);
    const P = mesh.geometry.getAttribute("position"), N = mesh.geometry.getAttribute("normal"), I = mesh.geometry.getIndex()!;
    for (let i = 0; i < P.count; i++) {
      to.at.push(...v.fromBufferAttribute(P, i).applyMatrix4(local).toArray());
      to.n.push(...v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray());
      to.skin.push(k, 0, 0, 0);
    }
    for (let i = 0; i < I.count; i++) to.index.push(base + I.getX(i));
    mesh.geometry.dispose();
  });

  const root = new THREE.Group(), skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
  root.name = "gear";
  root.add(...bones);
  const skins: Record<string, THREE.SkinnedMesh> = {};
  const finish: Record<string, THREE.Material | undefined> = { gold: (legs as THREE.Mesh | undefined)?.material as THREE.Material, black: named.black, bay: new THREE.MeshBasicMaterial({ name: "bay", color: 0x020202 }) };
  for (const [skin, to] of Object.entries(heap)) {
    const g = new THREE.BufferGeometry(), count = to.at.length / 3, weight = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) weight[i * 4] = 1;
    g.setAttribute("position", new THREE.Float32BufferAttribute(to.at, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(to.n, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    g.setAttribute("skinIndex", new THREE.Uint8BufferAttribute(to.skin, 4));
    g.setAttribute("skinWeight", new THREE.BufferAttribute(weight, 4));
    g.setIndex(to.index);
    const mesh = new THREE.SkinnedMesh(g, finish[skin] ?? new THREE.MeshStandardMaterial());
    mesh.name = "gear_" + skin;
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.frustumCulled = false;
    root.add(mesh);
    skins[skin] = mesh;
  }
  legs?.removeFromParent();

  const kit = (id: string): Leg => {
    const rear = id[0] === "b", side = home[id + "_strut"]!.x < 0 ? -1 : 1, mine: Leg["bones"] = {};
    for (const part of ["strut", "shank", "shin", "foot", "barrel", "rod"]) if (byName[`${id}_${part}`]) mine[part] = byName[`${id}_${part}`]!;
    return {
      rear, side, delay: (rear ? .05 : 0) + (side > 0 ? .035 : 0), bones: mine, at: new THREE.Vector3(), load: 0,
      pin: home[id + "_strut"]!, knee: home[id + "_shank"]!, ankle: home[id + "_foot"]!, top: home[id + "_barrel"], heel: home[id + "_rod"],
    };
  };
  const all = ["a0", "a1", "b0", "b1"].map(kit);
  const doors = DOORS.map(([name, shuts]) => {
    const front = name[0] === "a", side = home[name + "door"]!.x < 0 ? -1 : 1, out = name.endsWith("_out") ? -side : side;
    // the hinge edge runs fore and aft; the long door's follows the folded strut
    const hinge = name.endsWith("long") ? new THREE.Vector3(-.24 * side, 0, .477).normalize() : new THREE.Vector3(0, 0, 1);
    return { bone: byName[name + "door"]!, hinge, turn: -out, shuts: !!shuts, front, delay: (front ? 0 : .05) + (side > 0 ? .035 : 0), wide: front ? 1.75 : 1.5 };
  });

  const hull = new THREE.Matrix4(), hullInv = new THREE.Matrix4(), level = new THREE.Quaternion(), q = new THREE.Quaternion(), droop = new THREE.Quaternion();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), knee = new THREE.Vector3(), ankle = new THREE.Vector3(), ground = new THREE.Vector3(), top = new THREE.Vector3(), heel = new THREE.Vector3();
  /** Angle in the plane the rear leg folds in: 0 straight ahead, down is negative. */
  const bearing = (d: THREE.Vector3) => Math.atan2(d.y, d.z);
  /** A hydraulic ram: eases off its stop, runs, slows, and comes to the lock with a small knock. */
  const ram = (x: number) => { const k = clamp(x); return k * k * k * (k * (k * 6 - 15) + 10); };
  const knock = (x: number) => x <= 0 || x >= 1 ? 0 : Math.exp(-5 * x) * Math.sin(x * 16);

  /**
   * down: 0 folded with the doors shut, 1 locked. body: the hull as it stands, moved and leaning.
   * lift: height of the craft over the place where it stands.
   */
  function set(down: number, body: THREE.Object3D, lift: number) {
    root.visible = down > 0; // shut in behind closed doors there is nothing to see
    if (!root.visible) { for (const leg of all) leg.load = 0; return; }
    body.updateMatrix();
    hullInv.copy(hull.copy(body.matrix)).invert();
    level.setFromRotationMatrix(hullInv);
    let open = false;
    for (const d of doors) {
      const k = clamp((down - d.delay) / .9), away = d.shuts ? ram(k / .2) * (1 - ram((k - .70) / .22)) : ram(k / .2);
      open ||= away > 0;
      d.bone.quaternion.setFromAxisAngle(d.hinge, d.turn * (d.wide * away + .05 * knock((k - .2) / .3)));
    }
    if (skins.bay) skins.bay.visible = open;
    for (const leg of all) {
      const k = clamp((down - leg.delay) / .9), swing = ram((k - .12) / .56), ext = clamp(ram((k - .66) / .22) + .10 * knock((k - .88) / .12)), { bones: m, pin } = leg;
      // where the foot hangs, and where the ground holds it
      a.copy(leg.ankle).addScaledVector(UP, -HANG * ext);
      ground.copy(leg.ankle);
      ground.y -= lift;
      ground.applyMatrix4(hullInv);
      const press = ground.y - a.y, held = swing < 1 ? 0 : ramp(press, -.004, .05);
      leg.load = swing < 1 ? 0 : clamp(press / HANG, 0, 2);
      ankle.copy(a);
      if (press > 0 && swing >= 1) ankle.set(lerp(a.x, ground.x, held), ground.y, lerp(a.z, ground.z, held));
      const sag = (1 - held) * (leg.rear ? .10 : .16) * ram((k - .3) / .4);
      droop.setFromAxisAngle(RIGHT, sag);
      m.foot!.quaternion.copy(droop).slerp(level, held);

      if (!leg.rear) {
        // one ram-jointed strut: the sleeve at its end slides, the foot turns on the same pin
        b.copy(leg.ankle).sub(pin);
        const long = b.length();
        a.copy(ankle).sub(pin);
        let reach = a.length();
        if (swing < 1) {
          a.copy(TUCK).setX(TUCK.x * leg.side);
          reach = lerp(a.length(), long, swing);
          const from = a.normalize(), to = b.clone().normalize(), angle = from.angleTo(to), s = Math.sin(angle);
          a.set(0, 0, 0).addScaledVector(from.clone(), Math.sin((1 - swing) * angle) / s).addScaledVector(to, Math.sin(swing * angle) / s).multiplyScalar(reach);
        }
        q.setFromUnitVectors(b.normalize(), knee.copy(a).normalize());
        m.strut!.quaternion.copy(q);
        m.shank!.quaternion.copy(q);
        m.shank!.position.copy(pin).add(a);
        m.foot!.position.copy(m.shank!.position);
        leg.at.copy(m.foot!.position);
        continue;
      }
      const upper = b.copy(leg.knee).sub(pin).length(), restLeg = bearing(b), lower = b.copy(leg.ankle).sub(leg.knee).length(), restShin = bearing(b);
      let turn: number, shin: number, slide = 0;
      if (swing < 1) {
        turn = lerp(FOLD.leg, restLeg, swing);
        shin = lerp(FOLD.shin, restShin, swing);
      } else {
        // two links and a sleeve: the knee bends under load, and the sleeve runs out when the leg hangs
        a.copy(ankle).sub(pin);
        const far = Math.hypot(a.y, a.z), line = bearing(a);
        slide = Math.max(0, far - (upper + lower) * .9985);
        const one = upper + slide, bend = Math.acos(clamp((one * one + far * far - lower * lower) / (2 * one * far), -1, 1));
        turn = line - bend;
        b.set(0, Math.sin(turn) * one, Math.cos(turn) * one);
        shin = Math.atan2(a.y - b.y, a.z - b.z);
      }
      knee.set(pin.x, pin.y + Math.sin(turn) * (upper + slide), pin.z + Math.cos(turn) * (upper + slide));
      m.strut!.quaternion.setFromAxisAngle(RIGHT, restLeg - turn);
      m.shank!.quaternion.copy(m.strut!.quaternion);
      m.shank!.position.copy(knee);
      m.shin!.position.copy(knee);
      m.shin!.quaternion.setFromAxisAngle(RIGHT, restShin - shin);
      m.foot!.position.set(pin.x, knee.y + Math.sin(shin) * lower, knee.z + Math.cos(shin) * lower);
      leg.at.copy(m.foot!.position);
      // the piston spans the shank and the foot, whatever they do
      if (leg.top && leg.heel) {
        top.copy(leg.top).sub(leg.knee).applyQuaternion(m.shank!.quaternion).add(knee);
        heel.copy(leg.heel).sub(leg.ankle).applyQuaternion(m.foot!.quaternion).add(m.foot!.position);
        q.setFromUnitVectors(a.copy(leg.heel).sub(leg.top).normalize(), b.copy(heel).sub(top).normalize());
        m.barrel!.position.copy(top);
        m.barrel!.quaternion.copy(q);
        m.rod!.position.copy(heel);
        m.rod!.quaternion.copy(q);
      }
    }
  }
  for (const bone of bones) bone.scale.copy(ONE);
  return { root, legs: all, set };
}
export type Gear = NonNullable<Awaited<ReturnType<typeof loadGear>>>;
