/**
 * Rocket engines burning in a vacuum. With no air to hold it together the exhaust opens
 * out like a bell as soon as it leaves the nozzle and thins to nothing: no smoke, no
 * trail, no shock diamonds. Real time, two draw calls for any number of nozzles.
 *
 * Three transparent shells lie inside each other: the bright root, the visible jet, and
 * the faint veil of gas thrown almost sideways. A hot plate at the back of each nozzle
 * glows with the heat of the walls, which outlasts the thrust.
 */
import * as THREE from "three";
import { NOISE } from "./kit";

export type Nozzles = {
  /** Middle of each nozzle's mouth, in the craft's own metres. They all blow along -Z, or +Z with forward. */
  at: readonly (readonly [number, number, number])[];
  /** Half width and half height of the mouth. */
  half: readonly [number, number];
  /** The mouth is a rounded box, not a circle. */
  box?: boolean;
  forward?: boolean;
  /** How far the jet can be seen at full thrust, and how many mouth widths it opens by. */
  long: number; wide: number;
  /** How deep the hot plate lies behind the mouth, and its size against the mouth. */
  deep: number; plate?: number;
  hot: number; cool: number; power?: number;
  /** Light thrown back on the craft: reach in metres and strength. 0 for none. */
  light?: readonly [reach: number, power: number];
};

const VERTEX = /* glsl */ `
  attribute float shell; uniform vec2 uHalf; uniform float uBox, uLong, uWide, uGo;
  varying float vS, vF, vShell; varying vec2 vRound;
  void main(){
    float s = position.z, reach = shell < .5 ? .34 : shell < 1.5 ? 1. : .52, open = shell < .5 ? .34 : shell < 1.5 ? 1. : 2.5;
    vec2 c = position.xy, box = c / pow(pow(abs(c.x), 8.) + pow(abs(c.y), 8.), .125);
    float mean = (uHalf.x + uHalf.y) * .5, span = uLong * reach * (.45 + .55 * uGo), swell = mean * uWide * open * (.6 + .4 * uGo);
    vec2 from = mix(c, box, uBox * (1. - smoothstep(0., .4, s))) * uHalf * (shell < .5 ? .82 : 1.);
    vec4 at = vec4(from + c * swell * pow(s, .62), -s * span, 1.);
    vec3 n = normalize(vec3(c, swell * .62 * pow(max(s, .03), -.38) / span));
    #ifdef USE_INSTANCING
      at = instanceMatrix * at;
    #endif
    vec4 e = modelViewMatrix * at;
    vS = s; vShell = shell; vRound = c; vF = abs(dot(normalize(normalMatrix * n), normalize(e.xyz)));
    gl_Position = projectionMatrix * e;
  }`;
const FRAGMENT = /* glsl */ `
  #define OCT 2
  ${NOISE}
  uniform float uGo, uT, uPower; uniform vec3 uHot, uCool; varying float vS, vF, vShell; varying vec2 vRound;
  void main(){
    float along = clamp(vS, 0., 1.), thin = 1. - along, face = clamp(vF, .22, 1.);
    // unevenness born in the chamber is carried straight out, and stretches as the gas speeds up
    float knots = vn(vRound * 2.6 + vec2(sqrt(along) * 7. - uT * 9., uT * 1.3)), threads = vn(vec2(vRound.x * 9. + vRound.y * 5., vRound.y * 9. - vRound.x * 4.) + vec2(uT * .7, vS * 1.5));
    float body = vShell < .5 ? 1.5 * thin * thin : vShell < 1.5 ? .62 * pow(thin, 2.6) * (.62 + .5 * knots + .34 * threads) : .11 * pow(thin, 3.2) * (.5 + threads);
    // the eye looks through more gas in the middle of a shell than at its edge
    float a = uGo * uPower * body * pow(face, vShell < .5 ? 1.2 : 1.9) * (.94 + .06 * sin(uT * 61. + vS * 17.));
    vec3 c = mix(uCool, uHot, vShell < .5 ? .35 + .65 * thin : pow(thin, 7.));
    gl_FragColor = vec4(c * a, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
const PLATE = /* glsl */ `
  #define OCT 2
  ${NOISE}
  uniform float uGo, uT, uHeat, uBox; uniform vec3 uHot; varying vec2 v;
  void main(){
    vec2 q = abs(v); float edge = mix(length(v), pow(pow(q.x, 6.) + pow(q.y, 6.), .1667), uBox); if (edge > 1.) discard;
    float mottle = .7 + .6 * vn(v * 3. + vec2(0., uT * 2.)), heat = uHeat * (1. - .45 * edge * edge) * mottle;
    // glowing metal: dull red first, then orange, then the white of the flame behind it
    vec3 c = vec3(1.5, .16, .02) * smoothstep(.02, .5, heat) + vec3(1.2, .75, .28) * smoothstep(.35, 1., heat);
    c += uHot * uGo * (1. - .55 * edge) * (.9 + .1 * sin(uT * 47.));
    gl_FragColor = vec4(c * smoothstep(1., .86, edge), 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** Three nested shells of unit size: around in x and y, along in z. */
function shells(round: number, along: number) {
  const g = new THREE.BufferGeometry(), at: number[] = [], shell: number[] = [], index: number[] = [];
  for (let k = 0; k < 3; k++) for (let i = 0; i <= along; i++) for (let j = 0; j <= round; j++) {
    const a = j / round * Math.PI * 2, s = Math.pow(i / along, 1.7);
    at.push(Math.cos(a), Math.sin(a), s);
    shell.push(k);
    if (i < along && j < round) {
      const o = k * (along + 1) * (round + 1) + i * (round + 1) + j;
      index.push(o, o + 1, o + round + 1, o + 1, o + round + 2, o + round + 1);
    }
  }
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute("shell", new THREE.Float32BufferAttribute(shell, 1));
  g.setIndex(index);
  return g;
}

export function engines(o: Nozzles, uT: { value: number }, light?: THREE.PointLight) {
  const root = new THREE.Group(), many = o.at.length, way = o.forward ? -1 : 1;
  const tint = (c: number, k: number) => ({ value: new THREE.Color(c).multiplyScalar(k) });
  const u = {
    uGo: { value: 0 }, uHeat: { value: 0 }, uT, uHalf: { value: new THREE.Vector2(...o.half) }, uBox: { value: o.box ? 1 : 0 },
    uLong: { value: o.long }, uWide: { value: o.wide }, uPower: { value: o.power ?? 1 }, uHot: tint(o.hot, 2.4), uCool: tint(o.cool, .9),
  };
  const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
  const jet = new THREE.InstancedMesh(shells(o.at.length > 4 ? 20 : 32, 10), new THREE.ShaderMaterial({ ...add, side: THREE.DoubleSide, uniforms: u, vertexShader: VERTEX, fragmentShader: FRAGMENT }), many);
  const plate = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...add, side: THREE.DoubleSide, uniforms: u, fragmentShader: PLATE,
    vertexShader: "varying vec2 v; void main(){ v = position.xy; vec4 at = vec4(position, 1.);\n#ifdef USE_INSTANCING\nat = instanceMatrix * at;\n#endif\ngl_Position = projectionMatrix * modelViewMatrix * at; }" }), many);
  const m = new THREE.Matrix4(), big = o.plate ?? 1, mid = new THREE.Vector3();
  o.at.forEach(([x, y, z], i) => {
    jet.setMatrixAt(i, m.makeScale(1, 1, way).setPosition(x, y, z));
    plate.setMatrixAt(i, m.makeScale(o.half[0] * big, o.half[1] * big, 1).setPosition(x, y, z + way * o.deep));
    mid.add(new THREE.Vector3(x, y, z));
  });
  jet.frustumCulled = plate.frustumCulled = false;
  jet.renderOrder = 14;
  plate.renderOrder = 13;
  root.add(jet, plate);
  mid.divideScalar(many).z -= way * o.long * .16;
  return {
    root,
    /** thrust 0..1. heat 0..1 is how hot the nozzle still is; it cools long after the flame has gone. */
    set(thrust: number, heat = thrust) {
      u.uGo.value = thrust;
      u.uHeat.value = heat;
      jet.visible = thrust > .004;
      plate.visible = heat > .02 || thrust > .004;
      // one lamp, kept in the scene at all times, serves whichever engine is burning
      if (light && o.light) {
        if (thrust > .004) {
          light.userData.lit = jet;
          root.updateWorldMatrix(true, false);
          light.position.copy(mid).applyMatrix4(root.matrixWorld);
          light.color.set(o.hot);
          light.distance = o.light[0];
          light.intensity = o.light[1] * thrust * (.94 + .06 * Math.sin(u.uT.value * 43));
        } else if (light.userData.lit === jet) light.intensity = 0;
      }
    },
    /** For the first draw, so the shaders are ready. */
    warm() { jet.visible = plate.visible = true; },
  };
}
