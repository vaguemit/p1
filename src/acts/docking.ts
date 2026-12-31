/**
 * The supplied Ranger backs its stern port onto the front port of the supplied Endurance.
 * Both turn together about the dock axis, as the station never stops spinning.
 * Every movement is a function of scroll, so it plays the same in both directions.
 */
import { cue, passes } from "@/stage/cues";
import * as THREE from "three";
import { DecalGeometry } from "three/examples/jsm/geometries/DecalGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { shake, weather } from "./effects";
import { PORT } from "./endurance";
import { NOISE, Rail, clamp, eachMesh, ramp, rng, window4 } from "./kit";
import { AXLE, STERN } from "./ranger";
import { CUT } from "./separation";
import { spin } from "./spin";
import type { Tier } from "@/stage/tier";

const TOUCH = .885, LOCK = .965;
/** Between these marks we look from the Ranger's back at the port ahead. */
const NEAR = .69, WIDE = .795;

// Dock axis is Z, contact plane at zero, station on -Z, Ranger on +Z.
const RAIL = new Rail([
  { p: CUT, pos: [-33,14,52], at: [0,-1,8] },
  { p: .72, pos: [-22,9,34], at: [0,-.8,6.5] },
  { p: .85, pos: [-14.4,4.8,17], at: [0,-.5,4] },
  { p: .93, pos: [-11.4,3.6,12.6], at: [0,-.3,2.6] },
  { p: 1, pos: [-27,11,33], at: [0,-1,-1] },
]);

const PLUME = {
  vertexShader: "varying vec2 v; varying float vF; void main(){ v = uv; vec4 e = modelViewMatrix * vec4(position, 1.); vec3 n = normalize(normalMatrix * normal); vF = abs(dot(n, normalize(e.xyz))); gl_Position = projectionMatrix * e; }",
  fragmentShader: `uniform float uGo, uT; varying vec2 v; varying float vF; void main(){
    float flutter = .8 + .2 * sin(uT * 71. + v.y * 19.); float a = uGo * flutter * pow(clamp(1. - v.y, 0., 1.), 1.7) * smoothstep(0., .8, vF) * smoothstep(0., .05, v.y);
    gl_FragColor = vec4(vec3(.72,.84,1.) * a * .75, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`,
};

/** Burn marks: a dark core, streaks blown outwards, and the brown edge heat leaves in paint. Multiplies what is beneath. */
const SCORCH = {
  vertexShader: "varying vec2 v; varying vec3 vP; void main(){ v = uv * 2. - 1.; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
  fragmentShader: `#define OCT 3
    ${NOISE} varying vec2 v; varying vec3 vP; void main(){
    float seed = dot(floor(vP * .5), vec3(7., 13., 29.)), r = length(v), a = atan(v.y, v.x);
    float streak = vn(vec2(a * 4.4 + seed, r * 1.5)) * .6 + vn(vec2(a * 11. + seed, r * 3.)) * .4, patchy = fbm(v * 5. + seed);
    float soot = smoothstep(.95, .1, r + .62 * (streak - .5) + .3 * (patchy - .5)) * smoothstep(1., .8, r), brown = smoothstep(.0, .3, soot) * (1. - smoothstep(.3, .8, soot));
    gl_FragColor = vec4(mix(vec3(1.), vec3(.15, .13, .12), soot * .86) * mix(vec3(1.), vec3(.93, .78, .6), brown * .6), 1.);
  }`,
};

/** The same mesh with only the triangles that reach into a ball round a point: a decal has no use for the rest. */
function closeTo(mesh: THREE.Mesh, at: THREE.Vector3, r: number) {
  const P = mesh.geometry.getAttribute("position"), I = mesh.geometry.getIndex(), keep: number[] = [];
  const c = at.clone().applyMatrix4(mesh.matrixWorld.clone().invert()), s = new THREE.Vector3().setFromMatrixScale(mesh.matrixWorld);
  const far = r / Math.min(s.x, s.y, s.z), side = new Uint8Array(P.count);
  // which way out of the box round the ball each corner lies: three on one side means the triangle misses it
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i) - c.x, y = P.getY(i) - c.y, z = P.getZ(i) - c.z;
    side[i] = (x > far ? 1 : x < -far ? 2 : 0) | (y > far ? 4 : y < -far ? 8 : 0) | (z > far ? 16 : z < -far ? 32 : 0);
  }
  for (let i = 0, n = I ? I.count : P.count; i < n; i += 3) {
    const a = I ? I.getX(i) : i, b = I ? I.getX(i + 1) : i + 1, d = I ? I.getX(i + 2) : i + 2;
    if (!(side[a]! & side[b]! & side[d]!)) keep.push(a, b, d);
  }
  if (!keep.length) return null;
  const g = new THREE.BufferGeometry();
  for (const [name, values] of Object.entries(mesh.geometry.attributes)) g.setAttribute(name, values);
  const near = new THREE.Mesh(g.setIndex(keep));
  near.matrixWorld.copy(mesh.matrixWorld);
  return near;
}

export function docking(scene: THREE.Scene, craft: { lander: THREE.Group; station: THREE.Group; port: THREE.Group | null }, tier: Tier) {
  const rig = new THREE.Group(), { lander, station } = craft, seat = new THREE.Group(), free = new THREE.Group();
  station.position.z = -1.12 - PORT; // its port face meets the back of the collar
  // the Ranger hangs from its own port, so tilting it pivots about the seal
  lander.position.set(0,-AXLE,STERN+1.3);
  seat.add(lander);
  rig.add(station,free);
  free.add(seat);

  // ---------- burn marks beside the jets, as their own decals ----------
  if (tier.name !== "low") {
    rig.updateMatrixWorld(true);
    const marks = (root: THREE.Object3D, on: RegExp, spots: [number,number,number,number,number,number][]) => {
      const parts: THREE.BufferGeometry[] = [], back = root.matrixWorld.clone().invert(), at = new THREE.Vector3(), turn = new THREE.Euler();
      for (const [x,y,z,yaw,roll,size] of spots) for (const id of root.getObjectsByProperty("isMesh",true) as THREE.Mesh[]) {
        if (!on.test(id.name) && !on.test(id.parent?.name ?? "") || !/_mat$|^m\d/.test((id.material as THREE.Material).name)) continue;
        const near = closeTo(id, at.set(x,y,z).applyMatrix4(root.matrixWorld), Math.hypot(size,size,1.5)/2);
        if (!near) continue;
        const g = new DecalGeometry(near, at, turn.set(0,yaw,roll,"YXZ"), new THREE.Vector3(size,size,1.5));
        if (g.attributes.position!.count) parts.push(g.applyMatrix4(back));
      }
      const all = parts.length ? mergeGeometries(parts) : null;
      for (const g of parts) g.dispose();
      if (!all) return;
      const mesh = new THREE.Mesh(all, new THREE.ShaderMaterial({ ...SCORCH, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
        blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }));
      mesh.renderOrder = 1;
      root.add(mesh);
    };
    const q = Math.PI/2;
    marks(station, /^ring_m/, [[-1.0,.45,8.3,-q,.9,1.6],[1.0,-.5,8.0,q,2.6,1.7]]);
  }

  // ---------- hulls ----------
  const uChill = { value: 0 }, panes = new Set<THREE.Material>();
  eachMesh(lander, (mesh, mat) => {
    mesh.castShadow = mesh.receiveShadow = true;
    if (mat.name !== "glass" || tier.name === "low" || panes.has(mat)) return;
    panes.add(mat);
    // Cabin windows: frost grows in from cold spots during the drift, then breath mists the pane and beads.
    weather(mat, "cold-glass", { uChill }, `
        // laid out along the pane itself, so nothing stretches
        vec3 T = normalize(cross(vec3(.02, 1., .01), face)), B = cross(face, T); vec2 q = vec2(dot(vAt, T), dot(vAt, B));
        float broad = fbm(q * 2.3 + 4.), fern = broad * .62 + .38 * fbm(q * vec2(21., 9.) + broad * 7.);
        float frost = smoothstep(.70 - .20 * uChill, .80 - .16 * uChill, fern);
        float mist = smoothstep(.40, .74, fbm(q * 1.9 + 11.) + .16 * uChill) * uChill * (1. - frost);
        vec2 cell = q * 46., id = floor(cell), off = fract(cell) - .5 - (vec2(h21(id + 3.), h21(id + 5.)) - .5) * .5; float size = .10 + .26 * h21(id + 7.);
        float near = smoothstep(.42, .16, max(fwidth(cell.x), fwidth(cell.y))), bead = smoothstep(size, size * .5, length(off)) * step(h21(id), .55) * mist * near;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.17,.20,.23), .5 * mist * (1. - bead)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.50,.57,.63), .62 * frost);
        roughnessFactor = mix(mix(roughnessFactor, .34, mist * (1. - bead)), .66, frost); normal = rough3(normal, .0014 * bead + .001 * frost * fern);
        totalEmissiveRadiance += vec3(1.,.62,.32) * (.006 + .012 * mist * (1. - .6 * bead));`);
  });
  const full = tier.name === "high", light = `
    float wear = vn(vAt.xy * 2.1 + vAt.z * 1.7); diffuseColor.rgb *= .84 + .26 * wear; roughnessFactor = clamp(roughnessFactor + .2 * wear - .1, .16, 1.);`;
  eachMesh(station, (mesh) => { mesh.castShadow = mesh.receiveShadow = true; });

  // ---------- ports ----------
  const cream = new THREE.MeshStandardMaterial({ color: 0xb9ab90, metalness: .3, roughness: .5 });
  weather(cream, full ? "collar" : "collar-light", {}, !full ? light : `
    vec2 hull = vec2(atan(vAt.z,vAt.x)*2.54648,vAt.y*2.6), seam = abs(fract(hull+.5)-.5);
    float joint = 1.-smoothstep(.006,.014+fwidth(hull.y),min(seam.x,seam.y)), age = grime(vAt*5.,face);
    diffuseColor.rgb *= (.76+.26*age)*(1.-.5*joint); roughnessFactor += .24*age; normal = rough3(normal,-.0012*joint-.0007*age);`);
  const seal = new THREE.MeshStandardMaterial({ color: 0x20242a, metalness: .6, roughness: .42 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9b9a96, metalness: .9, roughness: .34 });
  const guide = new THREE.MeshStandardMaterial({ color: 0x120c06, emissive: 0xff8a2a, emissiveIntensity: 2.4 });
  const rims: THREE.Object3D[] = [];
  const bolt = new THREE.CylinderGeometry(.024,.024,.05,6);
  const makePort = (source: THREE.Group | null, back: number, depth: number) => {
    const side = new THREE.Group();
    if (source) {
      side.add(source);
      const rim = source.getObjectByName("Petal_Rim");
      if (rim) rims.push(rim);
      eachMesh(source, (mesh, mat) => { mesh.castShadow = mesh.receiveShadow = true; mat.metalness = .42; mat.roughness = .5; });
    }
    const turned: [number,number,number,number,THREE.Material][] = [
      [.80,.80,-.56,.10,seal], [.86,.86,-.66,.10,cream], [.875,.875,-.735,.035,guide], [.86,back,-.75-depth/2,depth,cream],
    ];
    if (!source) turned.push([.72,.78,-.25,.5,steel]);
    for (const [a,b,y,h,mat] of turned) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(a,b,h,tier.name === "low" ? 32 : 64), mat);
      ring.position.y = y;
      ring.castShadow = ring.receiveShadow = mat !== guide;
      side.add(ring);
    }
    const bolts = new THREE.InstancedMesh(bolt, steel, 28), m = new THREE.Matrix4();
    for (let i = 0; i < 28; i++) bolts.setMatrixAt(i, m.makeTranslation(.79*Math.cos(i*Math.PI/14),-.5,.79*Math.sin(i*Math.PI/14)));
    side.add(bolts);
    return side;
  };
  const second = craft.port?.clone() ?? null;
  const berth = makePort(craft.port, 1.24, .45), probe = makePort(second, .56, .62);
  berth.rotation.x = Math.PI/2;
  probe.rotation.x = -Math.PI/2;
  probe.rotateY(Math.PI/3); // petals of one side fall between those of the other
  rig.add(berth);
  seat.add(probe);
  // braces carry the docking load from the collar into the plate round the Ranger's port
  const brace = new THREE.CylinderGeometry(.035,.035,1,8), up = new THREE.Vector3(0,1,0);
  for (const x of [-1,1]) for (const y of [-1,1]) {
    const a = new THREE.Vector3(x*.6,y*.55,.75), b = new THREE.Vector3(x*.52,y*.40,1.36), rod = new THREE.Mesh(brace,steel);
    rod.position.copy(a).lerp(b,.5);
    rod.scale.y = a.distanceTo(b);
    rod.quaternion.setFromUnitVectors(up,b.sub(a).normalize());
    rod.castShadow = true;
    seat.add(rod);
  }

  // ---------- attitude jets: short cones of cold gas ----------
  const uT = { value: 0 }, cone = new THREE.CylinderGeometry(.34,.035,1.7,20,1,true).translate(0,.85,0);
  cone.setAttribute("uv", new THREE.Float32BufferAttribute(Array.from({ length: cone.attributes.position!.count }, (_, i) => [0, cone.attributes.position!.getY(i)/1.7]).flat(), 2));
  const jets = ([[-1,5.1],[1,5.1],[-1,-4.75],[1,-4.75]] as const).map(([x,z]) => {
    const go = { value: 0 }, jet = new THREE.Mesh(cone, new THREE.ShaderMaterial({ ...PLUME, uniforms: { uGo: go, uT }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    jet.position.set(x*(z > 0 ? 1.16 : 1.86),1.38,z);
    jet.rotation.z = -x*Math.PI/2;
    jet.renderOrder = 14;
    lander.add(jet);
    return { jet, go, x, z };
  });

  // ---------- ice shaken off the seal at first contact ----------
  const FLAKES = tier.name === "low" ? 40 : 110, r = rng(41), uAge = { value: 0 }, uPx = { value: 720 };
  const flakes = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    uniforms: { uAge, uPx, uT }, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 seed; uniform float uAge, uPx, uT; varying float vA; void main(){
      float a = seed.x * 6.28318, go = (1. - exp(-uAge * 2.2)) * (.5 + 2.6 * seed.y); vec3 d = vec3(cos(a), sin(a), (seed.z - .5) * .9);
      vec4 e = modelViewMatrix * vec4(d * (.80 + go), 1.); float px = (.012 + .03 * seed.w * seed.w) * projectionMatrix[1][1] * uPx * .5 / -e.z;
      // flat crystals flash as they tumble
      vA = step(.001, uAge) * (1. - smoothstep(.55, 1., uAge)) * min(1., px * px) * (.3 + .7 * pow(abs(sin(uT * (1. + 3. * seed.z) + go * 9. + seed.w * 40.)), 6.));
      gl_PointSize = clamp(px * 2., 1.5, 9.); gl_Position = projectionMatrix * e; }`,
    fragmentShader: `varying float vA; void main(){ vec2 q = gl_PointCoord * 2. - 1.; float d = abs(q.x) * .8 + abs(q.y); if (d > 1.) discard; gl_FragColor = vec4(vec3(1.25,1.3,1.35), vA * smoothstep(1., .5, d));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  }));
  flakes.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(FLAKES*3),3));
  flakes.geometry.setAttribute("seed", new THREE.BufferAttribute(Float32Array.from({ length: FLAKES*4 }, () => r()),4));
  flakes.frustumCulled = false;
  flakes.renderOrder = 15;
  rig.add(flakes);

  rig.visible = false;
  scene.add(rig);

  const at = new THREE.Vector3(), pos = new THREE.Vector3(), axis = new THREE.Vector3(0,0,1);
  /** Sideways error still to be flown out, before contact. */
  let heard = 0;
  const error = (p: number) => 1 - clamp((p - CUT) / (TOUCH - CUT));
  const lateral = (p: number) => { const e = error(p); return { x: 1.5*e*e*Math.cos(e*5.2), y: -.95*e*e*Math.cos(e*4.1+.5), roll: .42*(1-ramp(p,.62,.81)) }; };

  return {
    rig, lander, station,
    /** Which of the shots is running, for the lens to know about the cuts. */
    shot: (p: number) => p < NEAR ? 0 : p < WIDE ? 1 : 2,
    /** From here on the Ranger has taken up the turn, and we ride with it: the ship is still and the sky goes round. */
    riding: (p: number) => p >= NEAR,
    update(p: number, cam: THREE.PerspectiveCamera, time: number, pixels: number) {
      rig.visible = p >= CUT;
      if (!rig.visible) return 0;
      uT.value = time;
      uPx.value = pixels;
      if (passes(heard, p, TOUCH)) cue("clunk", .8);
      if (passes(heard, p, LOCK - .012)) cue("lock", 1);
      heard = p;
      const e = error(p), now = lateral(p), lock = ramp(p,LOCK-.03,LOCK);
      // Closing speed falls with distance, then the soft-capture ring takes up the last of it and rings down.
      const k = clamp((p - TOUCH) / (LOCK - TOUCH)), settle = p > TOUCH ? .085 * Math.exp(-4.6*k) * Math.cos(k*15) * (1-lock) : .085;
      seat.position.set(now.x, now.y, 21*Math.pow(e,1.9) + settle + .014);
      seat.rotation.set(.085*e*Math.cos(e*6) + (p > TOUCH ? .011*Math.exp(-4*k)*Math.sin(k*17)*(1-lock) : 0), -.13*e*Math.cos(e*4.4), now.roll);
      for (const rim of rims) rim.position.y = .045*(1-ramp(p,TOUCH-.01,TOUCH+.03)) - .06*lock;

      // Each jet answers the error it can push against, judged from the next moment's motion.
      const soon = lateral(p + .004), push = (soon.x - now.x) * 60, twist = (soon.roll - now.roll) * 26;
      for (const { jet, go, x, z } of jets) {
        const want = -x*push + (z > 0 ? 1 : -1)*x*twist;
        const beat = .5 + .5*Math.sin(p*240 + z*2 + x);
        const was = go.value;
        go.value = clamp(want*1.5 - .1) * smooth(beat) * (1 - ramp(p,TOUCH-.03,TOUCH-.005));
        jet.visible = go.value > .01;
        if (was < .25 && go.value >= .25) cue("puff", .5 + .5*go.value, Math.sign(x)*.35);
      }
      // the Ranger's soft collar shortens under load and swells to keep its volume
      const press = p > TOUCH ? .16 * Math.exp(-4.6*k) * Math.abs(Math.cos(k*15)) * ramp(p,TOUCH,TOUCH+.006) + .05*lock : 0;
      probe.scale.set(1 + press*.32, 1 - press, 1 + press*.32);
      uChill.value = ramp(p,.62,.9);
      uAge.value = clamp((p - TOUCH) / .1);
      flakes.visible = uAge.value > 0 && uAge.value < 1;

      // The Endurance never stops turning. The Ranger comes in level, then takes up the same turn and flies out what is left of the error.
      const riding = p >= NEAR, turned = spin();
      rig.rotation.z = turned;
      free.rotation.z = riding ? 0 : -turned;
      guide.emissive.setHex(lock > .9 ? 0x46e6b4 : 0xff8a2a);
      guide.emissiveIntensity = lock > .9 ? 2.2 : 1.1 + 1.6*Math.pow(Math.max(0,Math.sin(time*3.1)),6);

      const v = RAIL.sample(p), tall = clamp((1.1-cam.aspect)/.6), back = 1 + 1.45*tall;
      // a tall screen centres the Ranger, a wide one shares the frame with the station
      at.set(v[3]!,v[4]!,v[5]! + 2.5*tall*ramp(p,.66,.85));
      pos.set(v[0]!,v[1]!,v[2]!).sub(at).multiplyScalar(back).add(at);
      if (p >= NEAR && p < WIDE) {
        // over the Ranger's own back, down its axis to the ring it must meet
        const k = (p-NEAR)/(WIDE-NEAR), z = seat.position.z;
        pos.set(-2.3+.5*k,2.45-.3*k,z+7.4-.8*k+3*tall);
        at.set(.5-.3*k,-.1,Math.min(z*.35,2)-.6);
      }
      if (riding) {
        pos.applyAxisAngle(axis,turned);
        at.applyAxisAngle(axis,turned);
        cam.up.applyAxisAngle(axis,turned);
      }
      cam.position.copy(pos);
      cam.lookAt(at);
      cam.up.set(0,1,0);
      // the thud reaches the camera as a tremble that dies with the rebound
      const s = shake(time,window4(p,TOUCH-.002,TOUCH+.004,TOUCH+.01,TOUCH+.045),.0035);
      cam.rotateY(s.x); cam.rotateX(s.y); cam.rotateZ(s.roll);
      cam.updateMatrixWorld();
      return pos.distanceTo(at);
    },
  };
}
const smooth = (x: number) => x*x*(3-2*x);
