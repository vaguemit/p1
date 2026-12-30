/**
 * The rocket's upper stage reaches orbit with the supplied Ranger on its nose, lets it go,
 * and the Ranger flies on to the Endurance. Everything is a function of scroll.
 * The stack points along +Z. The joint between the stage and the Ranger is the origin.
 */
import { cue, passes } from "@/stage/cues";
import * as THREE from "three";
import { shake, weather } from "./effects";
import { Rail, clamp, ramp, rng, window4 } from "./kit";
import { assembly } from "./parts";
import { AXLE, ENGINES, STERN } from "./ranger";
import type { Tier } from "@/stage/tier";

/** Engine off, joint opens, the shot turns to look ahead, the docking begins. */
let heard = 0;
export const CUTOFF = .13, FREE = .235, AHEAD = .43, CUT = .6;

const BESIDE = new Rail([
  { p: 0, pos: [-108,20,-74], at: [0,-4,0] },
  { p: .12, pos: [-44,9.5,-9], at: [0,-1.2,-3] },
  { p: .20, pos: [-21,6.2,8.5], at: [0,-.4,.6] },
  { p: .27, pos: [-14.6,4.4,8.8], at: [0,0,1.6] },
  { p: .34, pos: [-16.5,5.2,18], at: [0,0,3.6] },
  { p: AHEAD, pos: [-15,6.4,31], at: [.5,0,4] },
]);
const BEHIND = new Rail([
  { p: AHEAD, pos: [6.6,4.6,-19], at: [1.2,-1.2,30] },
  { p: .52, pos: [8.2,4.4,-21], at: [.4,-.4,30] },
  { p: CUT, pos: [13.5,5.6,-23], at: [-3,.4,30] },
]);

const GAS = {
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  vertexShader: "varying vec2 v; varying float vF; void main(){ v = uv; vec4 e = modelViewMatrix * vec4(position, 1.); vec3 n = normalize(normalMatrix * normal); vF = abs(dot(n, normalize(e.xyz))); gl_Position = projectionMatrix * e; }",
  fragmentShader: `uniform float uGo, uT; uniform vec3 uHot, uCool; varying vec2 v; varying float vF; void main(){
    float flutter = .9 + .1 * sin(uT * 53. + v.y * 23.), a = uGo * flutter * pow(clamp(v.y, 0., 1.), 2.6) * smoothstep(0., .85, vF);
    gl_FragColor = vec4(mix(uCool, uHot, pow(v.y, 7.)) * a, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`,
};

/** The top of the rocket seen in the liftoff: tank, open skirt with one bell, and the adapter. */
function upperStage(tier: Tier) {
  const { tube, part, build } = assembly();
  const chalk = 0xebe9df, dark = 0x171a22, steel = 0x878b8b, iron = 0x353a40;
  const shell = (a: number, b: number, y: number, h: number, tint: number) => part(new THREE.CylinderGeometry(a,b,h,64,1,true),tint,0,y+h/2,0);
  tube(0,-10.4,0,2.82,7.6,chalk);
  shell(2.82,2.82,-11.9,1.5,dark);
  part(new THREE.CylinderGeometry(2.74,2.74,1.5,48,1,true).scale(-1,1,1),iron,0,-11.15,0);
  // the adapter is hollow: a wall, its lining and the dish of springs at the bottom
  shell(1.95,2.82,-2.8,2.56,0xcfcbc4);
  part(new THREE.CylinderGeometry(1.86,2.7,2.56,48,1,true).scale(-1,1,1),iron,0,-1.52,0);
  part(new THREE.CircleGeometry(2.66,40).rotateX(-Math.PI/2),dark,0,-2.72,0);
  part(new THREE.TorusGeometry(1.92,.075,8,64).rotateX(Math.PI/2),steel,0,-.16,0);
  part(new THREE.TorusGeometry(.62,.07,8,40).rotateX(Math.PI/2),steel,0,-1.1,0);
  for (let i = 0; i < 6; i++) {
    const a = i*Math.PI/3, rod = new THREE.CylinderGeometry(.045,.045,2,6).rotateZ(.58).translate(1.15,0,0).rotateY(a);
    part(rod,steel,0,-1.75,0);
    tube(1.62*Math.cos(a+.5),-1.3,1.62*Math.sin(a+.5),.085,1.0,steel);
  }
  for (const y of [-10.4,-7.7,-5.2,-2.94]) tube(0,y,0,2.86,.10,steel);
  for (let i = 0; i < 4; i++) {
    const a = i*Math.PI/2;
    part(new THREE.CylinderGeometry(2.835,2.835,1.9,12,1,true,a-.34,.68),dark,0,-6.4,0);
    part(new THREE.BoxGeometry(.2,7.2,.16).translate(0,0,2.86).rotateY(a+.8),steel,0,-6.6,0);
    part(new THREE.BoxGeometry(.62,.9,.34).translate(0,0,2.92).rotateY(a+.42),iron,0,-3.7,0); // attitude jets
  }
  const bell = Array.from({ length: 14 }, (_, i) => { const t = i/13; return new THREE.Vector2(.30+1.12*Math.pow(t,.62),-10.9-3.1*t); });
  part(new THREE.LatheGeometry(bell,40),0x5b5652,0,0,0);
  part(new THREE.LatheGeometry(bell.slice().reverse().map(q => new THREE.Vector2(q.x-.05,q.y)),40),0x2a2624,0,0,0);
  for (let i = 1; i < 6; i++) { const q = bell[i*2]!; part(new THREE.TorusGeometry(q.x+.02,.028,6,40).rotateX(Math.PI/2),steel,0,q.y,0); }
  const mesh = build();
  weather(mesh.material, "stage", {}, `
    float metal = smoothstep(.12,.2,vColor.r)*(1.-smoothstep(.45,.6,vColor.r)), ring = atan(vAt.x,vAt.z), streak = fbm(vec2(ring*17.,vAt.y*.3)), tone = grime(vAt*1.4,face);
    vec2 seam = abs(fract(vec2(ring*3.8197,vAt.y*.42))-.5); float line = smoothstep(.484,.496,max(seam.x,seam.y))*step(-10.4,vAt.y)*step(vAt.y,-.2)*step(1.9,length(vAt.xz));
    metalnessFactor = mix(.02,.85,metal); roughnessFactor = mix(.52,.36,metal) + .2*(tone-.5);
    diffuseColor.rgb *= (.80+.26*tone)*(1.-.36*line)*(1.-.24*smoothstep(.45,.8,streak)); normal = rough3(normal,-.003*line);
    // the climb has scorched the skirt and streaked the paint above it
    float soot = smoothstep(-7.6,-11.2,vAt.y+1.8*(streak-.5)); diffuseColor.rgb *= 1.-.62*soot; roughnessFactor = mix(roughnessFactor,.9,soot*.7);`);
  if (tier.name === "low") mesh.castShadow = mesh.receiveShadow = false;
  const stage = new THREE.Group();
  mesh.rotation.x = Math.PI/2;
  stage.add(mesh);
  return stage;
}

export function separation(scene: THREE.Scene, craft: { ranger: THREE.Group; endurance: THREE.Group }, tier: Tier) {
  const rig = new THREE.Group(), stage = upperStage(tier), ship = new THREE.Group(), far = new THREE.Group();
  craft.ranger.position.set(0,-AXLE,0);
  ship.add(craft.ranger);
  far.add(craft.endurance);
  craft.endurance.position.set(0,0,0);
  rig.add(stage,ship,far);
  scene.add(rig);

  // ---------- exhaust ----------
  const uT = { value: 0 }, plume = (near: number, wide: number, long: number, hot: number, cool: number, to: THREE.Object3D, x: number, y: number, z: number) => {
    const go = { value: 0 }, colour = (c: number, k: number) => ({ value: new THREE.Color(c).multiplyScalar(k) });
    const m = new THREE.Mesh(new THREE.CylinderGeometry(near,wide,long,36,1,true).translate(0,-long/2,0).rotateX(Math.PI/2),
      new THREE.ShaderMaterial({ ...GAS, uniforms: { uGo: go, uT, uHot: colour(hot,2.6), uCool: colour(cool,.42) } }));
    m.position.set(x,y,z);
    m.renderOrder = 14;
    to.add(m);
    return { m, go };
  };
  const main = [plume(1.2,7.5,30,0xffd9a8,0x5a78c8,stage,0,0,-13.7), plume(.7,2.6,11,0xfff0d8,0xff9a52,stage,0,0,-13.4)];
  const own = ENGINES.map(([x,y]) => plume(.26,.9,5.2,0xdfeaff,0x4a7cff,ship,x,y-AXLE,-STERN));

  // ---------- the clamp band springs apart in two halves ----------
  const band = [0,1].map(i => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(2.0,.09,8,48,Math.PI*.98), new THREE.MeshStandardMaterial({ color: 0x9b9a96, metalness: .9, roughness: .34 }));
    const pivot = new THREE.Group();
    m.rotation.z = i ? Math.PI/2 : -Math.PI/2;
    m.castShadow = true;
    pivot.add(m);
    rig.add(pivot);
    return pivot;
  });

  // ---------- gas and flakes of ice and paint thrown out of the joint ----------
  const COUNT = tier.name === "low" ? 70 : 220, PUFFS = tier.name === "low" ? 14 : 34, r = rng(77), uAge = { value: 0 }, uPx = { value: 720 };
  const spray = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    uniforms: { uAge, uPx, uT }, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 seed; uniform float uAge, uPx, uT; varying float vA, vSoft; void main(){
      vSoft = step(float(gl_VertexID), ${PUFFS}. - .5); float a = seed.x * 6.28318, go = uAge * (1.5 + 13. * seed.y * seed.y); vec3 d = vec3(cos(a), sin(a), (seed.z - .5) * mix(.7, .25, vSoft));
      if (vSoft > .5) go = 5.5 * (1. - exp(-uAge * 5.)) * (.5 + .5 * seed.y);
      vec4 e = modelViewMatrix * vec4(d.xy * (1.9 + go), d.z * go - .1, 1.); float size = mix(.012 + .045 * seed.w * seed.w * seed.w, .5 + 7. * uAge * (.4 + seed.w), vSoft), px = size * projectionMatrix[1][1] * uPx * .5 / -e.z;
      float glint = .3 + .7 * pow(abs(sin(uT * (1. + 3. * seed.z) + uAge * 30. * seed.y + seed.w * 40.)), 6.);
      vA = step(.0005, uAge) * mix(glint * (1. - smoothstep(.6, 1., uAge)), .10 * pow(1. - uAge, 3.) * smoothstep(0., .02, uAge), vSoft) * min(1., px * px);
      gl_PointSize = clamp(px * 2., 1.5, mix(5., 700., vSoft)); gl_Position = projectionMatrix * e; }`,
    fragmentShader: `varying float vA, vSoft; void main(){ vec2 q = gl_PointCoord * 2. - 1.; float flake = abs(q.x) * .8 + abs(q.y), r = dot(q, q); if ((vSoft > .5 ? r : flake) > 1.) discard;
      gl_FragColor = vec4(mix(vec3(1.25,1.3,1.35), vec3(.86,.93,1.05), vSoft), vA * mix(.7 * smoothstep(1., .1, flake), (1. - r) * (1. - r), vSoft));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  }));
  spray.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(COUNT*3),3));
  spray.geometry.setAttribute("seed", new THREE.BufferAttribute(Float32Array.from({ length: COUNT*4 }, () => r()),4));
  spray.frustumCulled = false;
  spray.renderOrder = 15;
  rig.add(spray);

  const at = new THREE.Vector3();
  return {
    rig, ship, stage, far,
    /** Moves everything and the camera. Returns what the shadows should centre on. */
    update(p: number, t: number, cam: THREE.PerspectiveCamera, pixels: number) {
      if (passes(heard, p, FREE)) cue("clunk", .7);
      heard = p;
      rig.visible = p < CUT;
      if (!rig.visible) return null;
      uT.value = t;
      uPx.value = pixels;
      const ahead = p >= AHEAD;
      stage.visible = !ahead;
      far.visible = ahead;
      // the springs push once, then both drift apart at a constant speed
      const s = Math.max(0, p - FREE) / (AHEAD - FREE), gone = s - .05*(1 - Math.exp(-s/.05));
      const burn = 1 - ramp(p,CUTOFF-.015,CUTOFF+.012);
      ship.position.set(0,0,ahead ? 0 : STERN + 11*gone);
      stage.position.set(-.5*gone,-2.2*gone,-15*gone);
      stage.rotation.set(-.20*gone,.13*gone,.5*gone);
      for (const { m, go } of main) { go.value = burn; m.visible = burn > .004; }
      band.forEach((b,i) => {
        const k = i ? 1 : -1;
        b.visible = !ahead;
        b.position.set(k*9*gone,1.5*gone*k,-3*gone);
        b.rotation.set(2.6*gone,k*5.5*gone,.9*gone);
      });
      uAge.value = clamp((p - FREE) / .14);
      spray.visible = !ahead && uAge.value > 0 && uAge.value < 1;

      // It burns ahead, coasts, and turns its stern to the port it will meet.
      const thrust = window4(p,AHEAD-.02,AHEAD+.01,.50,.525);
      for (const { m, go } of own) { go.value = ahead ? thrust : 0; m.visible = go.value > .01; }
      const flip = ahead ? ramp(p,.535,CUT) : 0;
      ship.rotation.set(-.16*Math.sin(Math.PI*flip), Math.PI*flip, ahead ? .10*Math.sin((p-AHEAD)*22) : 0, "YXZ");
      const near = clamp((p - AHEAD) / (CUT - AHEAD));
      far.position.set(-2.2,1.2,1).multiplyScalar(1500*Math.pow(.105,Math.pow(near,.85)));
      far.position.set(far.position.z*-.075,far.position.z*.03,far.position.z);
      craft.endurance.rotation.set(0,Math.PI,.32*t + 2.4*p);
      far.rotation.set(.12,-.34,0);

      const v = (ahead ? BEHIND : BESIDE).sample(p), tall = clamp((1.1-cam.aspect)/.6), back = 1 + (ahead ? .5 : 1.15)*tall;
      at.set(v[3]!,v[4]!,v[5]!);
      if (ahead) cam.position.set(v[0]!*(1-.8*tall),v[1]!,v[2]!).multiplyScalar(back);
      else cam.position.set(v[0]!,v[1]!,v[2]!).sub(at).multiplyScalar(back).add(at);
      cam.lookAt(at);
      const k = shake(t, .35*burn + window4(p,FREE-.001,FREE+.004,FREE+.008,FREE+.04) + .16*(ahead ? thrust : 0), .0032);
      cam.rotateY(k.x); cam.rotateX(k.y); cam.rotateZ(k.roll);
      cam.updateMatrixWorld();
      return ahead ? ship.position : at;
    },
  };
}
