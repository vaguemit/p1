/**
 * The supplied Endurance: one finish for every shot it appears in, and its
 * passage through the wormhole. The ship turns as one body about Z. Its front
 * port sits on that axis, the main engines face the same way.
 */
import * as THREE from "three";
import { weather } from "./effects";
import { clamp, eachMesh, lerp, loadLocal, ramp } from "./kit";
import { engines, type Nozzles } from "./plume";
import { AXLE, OUTLETS, STERN } from "./ranger";
import { spin } from "./spin";
import type { Tier } from "@/stage/tier";

/** Where the front port's face lies along the axis, in the model's own metres. */
export const PORT = 10.09;
/** The main drive in the supplied model: three bells in each of four modules of the wheel. */
export const DRIVE: Nozzles = {
  at: ([[-11.58,18.91],[-10.26,18.29],[-11.53,17.4],[11.06,19.67],[9.74,18.91],[11.01,18.15],[-11.25,-16.92],[-10.02,-17.77],[-11.44,-18.44],[11.06,-16.55],[9.74,-17.3],[11.06,-18.06]] as const).map(([x,y]) => [x,y,4.62] as const),
  half: [.52,.52], forward: true, long: 30, wide: 5, deep: .85, hot: 0xd4e4ff, cool: 0x6c93e6, power: .6, light: [70,260],
};

export async function loadEndurance(tier: Tier): Promise<THREE.Group> {
  const asset = await loadLocal("ring");
  if (!asset) throw new Error("Endurance model unavailable");
  const done = new Set<THREE.Material>();
  eachMesh(asset.model, (_, mat) => {
    if (done.has(mat)) return;
    done.add(mat);
    if (mat.name === "lamp") mat.emissiveIntensity = 4;
    if (mat.map) mat.map.anisotropy = tier.name === "high" ? 8 : 2;
    // years outside: impact pits, panels bleached unevenly, edges rubbed to bare metal
    // Below the high tier two noise samples stand in for the full set, as on the lander.
    if (/^m\d/.test(mat.name)) weather(mat, tier.name === "high" ? "hull" : "hull-light", {}, tier.name !== "high" ? `
      float tone = .62 * vn(vAt.xy * .9 + vAt.z * .7) + .38 * vn(vAt.zy * vec2(1.3, 5.) + vAt.x * 4.);
      diffuseColor.rgb *= .74 + .46 * tone; roughnessFactor = clamp(roughnessFactor + (tone - .5) * .5, .2, 1.);` : `
      float tone = grime(vAt * .55, face), pit = smoothstep(.70, .90, .72 * grime(vAt * 7., face) + .28 * grime(vAt.yzx * 23. + 5., face.yzx)), line = grime(vAt * vec3(6., .7, 6.), face);
      diffuseColor.rgb *= .80 + .42 * tone; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30,.295,.29), .45 * smoothstep(.60, .74, line)); diffuseColor.rgb *= 1. - .5 * pit;
      roughnessFactor = clamp(roughnessFactor + (tone - .5) * .5 - .2 * smoothstep(.60, .74, line), .2, 1.); normal = rough3(normal, -.012 * pit);`);
  });
  return asset.model;
}

/** Scroll mark at which the ship's middle meets the mouth. */
const ENTER = .6;
/** Until here the camera rides on the hull beside the docked Ranger. */
export const HULL = .24;
/** Radius of the mouth in metres. The ship is 48 m across. */
const MOUTH = 118;

/** How far the camera is from the middle of the mouth, in mouth radii. The sky shader uses the same curve. */
const smooth = (x: number) => x * x * (3 - 2 * x);
const away = (p: number, gate: THREE.Vector2) =>
  lerp(1 / Math.sin(Math.atan(Math.min(gate.x, gate.y) * .43)), 1, smooth(clamp((p * p * 1.12 + .06) / .9)));

/**
 * Flies the ship from beside the camera into the mouth and out over the far
 * sky. Past the mouth, light from the hull reaches us through the throat, so
 * each vertex is drawn where its bent ray arrives: seen from n radii outside,
 * a point l radii inside shrinks towards the axis by (n+l)/(n+l+nl).
 */
export function passage(scene: THREE.Scene, model: THREE.Group, ranger: THREE.Group, lamp?: THREE.PointLight) {
  const uT = { value: 0 }, own = engines(OUTLETS, uT, lamp);
  ranger.add(own.root);
  const body = new THREE.Group(), centre = { value: new THREE.Vector3() }, touch = { value: new THREE.Vector4(0, 0, 1, 0) };
  ranger.position.set(0, -AXLE, PORT + STERN);
  model.add(ranger);
  body.add(model);
  scene.add(body);
  const done = new Set<THREE.Material>();
  eachMesh(model, (mesh, mat) => {
    mesh.frustumCulled = false;
    if (done.has(mat)) return;
    done.add(mat);
    const wear = mat.onBeforeCompile, key = mat.customProgramCacheKey();
    mat.onBeforeCompile = (s, r) => {
      wear.call(mat, s, r);
      s.uniforms.uMouth = centre;
      s.vertexShader = s.vertexShader.replace("void main() {", "uniform vec3 uMouth; varying float vThroat;\nvoid main() {")
        .replace("#include <project_vertex>", `#include <project_vertex>
          { // the camera never moves in this chapter, so view space is world space
            float far = length(uMouth); vec3 axis = uMouth / far, rel = mvPosition.xyz - uMouth;
            float along = dot(rel, axis) / ${MOUTH}.; vec3 side = rel / ${MOUTH}. - axis * along;
            float l = along + sqrt(max(0., 1. - dot(side, side))), n = max(far / ${MOUTH}. - 1., 0.); vThroat = l;
            if (l > 0.) {
              side *= (n + l) / (n + l + n * l);
              float a = .55 * l / (1. + l) * min(n, 1.), c = cos(a), z = sin(a); side = side * c + cross(axis, side) * z;
              mvPosition.xyz = uMouth + (axis * along + side) * ${MOUTH}.; gl_Position = projectionMatrix * mvPosition;
            }
          }`);
      // light piles up where the mouth crosses the hull; beyond it the glass-blue of the throat lies over everything
      s.fragmentShader = s.fragmentShader.replace("void main() {", "varying float vThroat;\nvoid main() {")
        .replace("#include <opaque_fragment>", `{ float rim = exp(-abs(vThroat) * 60.), within = smoothstep(0., .5, vThroat) * smoothstep(3., .8, vThroat);
          outgoingLight = mix(outgoingLight, outgoingLight * vec3(.50,.68,1.02) + vec3(.004,.012,.026), .8 * within) + vec3(.42,.68,1.) * rim * (.55 + 2.2 * outgoingLight); }
          #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => key + "passage";
  });
  const start = new THREE.Vector3(), end = new THREE.Vector3(), hold = new THREE.Vector3(), way = new THREE.Vector3(), axis = new THREE.Vector3(), mid = new THREE.Vector3();
  const facing = new THREE.Quaternion(), swing = new THREE.Quaternion(), whole = new THREE.Quaternion(), pose = new THREE.Euler(.20, -.88, .12, "YXZ");
  const from = new THREE.Vector2(), to = new THREE.Vector2(), aim = new THREE.Vector2(), at = new THREE.Vector2();
  const eye = new THREE.Vector3(), mark = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), seat = new THREE.Matrix4();
  const dock = () => { ranger.position.set(0, -AXLE, PORT + STERN); ranger.quaternion.identity(); own.set(0); };
  return {
    body, touch, warm: () => own.warm(),
    /** Still a long way off: a bright grain crossing the stars towards a small flaw in them. */
    adrift(k: number, t: number, gate: THREE.Vector2) {
      dock();
      centre.value.set(0, 0, -1e5);
      touch.value.w = 0;
      body.scale.setScalar(1);
      body.position.set(lerp(.62, .06, k) * gate.x, lerp(-.13, .02, k) * gate.y, -1).multiplyScalar(lerp(1500, 2050, k));
      body.rotation.set(-.3, .75, .1, "YXZ");
      model.rotation.z = spin();
    },
    /**
     * Out in the new system. Call after update(1): from there we fly up to the ship without a cut, the Ranger
     * slips off the port along the axis it was docked on, still carrying the ship's turn, then burns for the planet.
     */
    depart(k: number, t: number, gate: THREE.Vector2) {
      const tall = clamp((1.2 - gate.x / gate.y) / .7), e = smooth(clamp(k / .40)), on = clamp((k - .40) / .60);
      uT.value = t;
      centre.value.set(0, 0, -1e5);
      touch.value.w = 0;
      const from = -body.position.z, far = from * Math.pow(lerp(84, 185, tall) / from, e) + 34 * on * on;
      aim.set(body.position.x, body.position.y).divideScalar(from).lerp(at.set(lerp(.36, .10, tall) * gate.x, lerp(.10, .26, tall) * gate.y), e);
      aim.x += .10 * gate.x * on * on;
      body.position.set(aim.x, aim.y, -1).multiplyScalar(far);
      body.quaternion.slerp(facing.setFromEuler(pose), e);
      whole.multiplyQuaternions(body.quaternion, model.quaternion);
      if (on <= 0) return;
      // Springs give it a slow push. The engines light once it is clear, and from then on it only gains speed.
      axis.set(0, 0, 1).applyQuaternion(body.quaternion);
      start.copy(axis).multiplyScalar(PORT + STERN).add(body.position);
      mid.copy(axis).multiplyScalar(40).add(start);
      end.set(-.47 * gate.x, -.52 * gate.y, -1).multiplyScalar(640);
      const s = .09 * ramp(on, 0, .55) + .91 * Math.pow(clamp((on - .32) / .68), 2.6), n = 1 - s;
      hold.set(0, 0, 0).addScaledVector(start, n * n).addScaledVector(mid, 2 * n * s).addScaledVector(end, s * s);
      way.set(0, 0, 0).addScaledVector(start, -2 * n).addScaledVector(mid, 2 * n - 2 * s).addScaledVector(end, 2 * s).normalize();
      facing.multiplyQuaternions(swing.setFromUnitVectors(axis, way), whole);
      hold.add(way.set(0, -AXLE, 0).applyQuaternion(facing)).sub(body.position);
      whole.invert();
      ranger.position.copy(hold.applyQuaternion(whole));
      ranger.quaternion.multiplyQuaternions(whole, facing);
      own.set(ramp(on, .32, .42));
    },
    update(p: number, t: number, gate: THREE.Vector2) {
      dock();
      body.scale.setScalar(1);
      const D = away(p, gate), n = D - 1, still = 1 - ramp(p, 0, .74);
      to.set(.19 * gate.x * still, -.04 * still);
      centre.value.set(to.x * D, to.y * D, -D).multiplyScalar(MOUTH);
      // It starts close by. Constant ratios of distance read as constant speed.
      if (p < HULL) {
        // From between two modules of the wheel, the camera lying on its side: one of them roofs the picture, the
        // hub is at the left edge, and the docked Ranger reaches out from it towards the mouth. The ship is still, so the sky turns. A tall screen stays
        // upright instead and looks down the nose, which leaves the Ranger below the mouth.
        const k = p / HULL, tall = clamp((1.3 - gate.x / gate.y) / .8);
        eye.set(lerp(-17, -6, tall), lerp(lerp(18.7, 19.15, k), 12, tall), lerp(lerp(-1.1, -.45, k), 9 + k, tall));
        mark.set(lerp(-1, 6, tall), lerp(2, -3.5, tall), lerp(34, 28, tall));
        up.set(1 - tall, lerp(.7, 1, tall), 0).normalize();
        seat.lookAt(eye, mark, up);
        seat.setPosition(eye).invert().decompose(body.position, body.quaternion, body.scale);
        model.rotation.z = 0;
        touch.value.w = 0;
        return;
      }
      const near = .86 / Math.min(1, gate.x / gate.y * .75), e = Math.pow(clamp((p - HULL) / (ENTER - HULL)), 1.15), q = clamp((p - ENTER) / (1 - ENTER));
      // Beyond the mouth a thing s radii away looks as small as one at s + n(s - n) would without the throat. Setting
      // that apparent distance directly keeps the ship a small, readable ring instead of losing it in the bright core.
      const seen = lerp(n, 7.4, 1 - Math.pow(1 - clamp(q / .5), 1.6)), s = p < ENTER ? Math.pow(near, 1 - e) * Math.pow(n, e) : (seen + n * n) / (1 + n);
      from.set(-.56 * gate.x, -.30 * gate.y);
      // It goes in beside the bright core, over the dark dust lanes, where its outline reads.
      aim.set(-.40, -.27).multiplyScalar(1 / Math.max(s, D * .72));
      // Once through, it passes below the core and climbs to the right, over the dark between the clouds.
      aim.x = lerp(Math.max(aim.x, -.42 * gate.x), .46 * gate.x, ramp(q, .02, .42)); // a narrow screen keeps it in view
      aim.y = lerp(aim.y, -.40 * gate.y, ramp(q, 0, .16)) + .72 * gate.y * ramp(q, .16, .46);
      if (p > ENTER) aim.multiplyScalar(seen / s);
      aim.add(to);
      at.copy(from).lerp(aim, 1 - Math.pow(1 - e, 1.6));
      body.position.set(at.x * s, at.y * s, -s).multiplyScalar(MOUTH);
      // It banks in, then lines its axis up with the mouth.
      const turn = 1 - ramp(p, .05, .56);
      body.rotation.set(-.16 - .42 * turn, .22 + .62 * turn, .12 * turn, "YXZ");
      model.rotation.z = spin();
      // the mouth ripples outwards from the hull while the ship is passing through it
      const through = (p - ENTER) / .1;
      touch.value.set(at.x, at.y, 24 / MOUTH / Math.max(n, .2), through > -.35 && through < 1.6 ? Math.exp(-2.2 * Math.max(0, through)) * ramp(through, -.35, .1) : 0);
    },
  };
}
