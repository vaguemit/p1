/** The last minute of the climb, seen from cameras bolted to the hull: the burn, the empty stage letting go, and the edge of the air. */
import * as THREE from "three";
import { SMOKE } from "./effects";
import { STAGING } from "@/stage/types";
import { NOISE, clamp, lerp, ramp, rng } from "./kit";
import type { assembly } from "./parts";

type Parts = ReturnType<typeof assembly>;
const TONE = "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n";
const iron = 0x353a40, steel = 0x878b8b, chalk = 0xebe9df, dark = 0x171a22, brass = 0x8a7450;

/** An open collar: dark bore, stiffened floor and a flange full of bolts. It only shows once the stages part. */
export function collar({ part, tube }: Parts, y: number, h: number) {
  part(new THREE.CylinderGeometry(4.15, 4.15, h, 48, 1, true), dark, 0, y + h / 2, 0);
  const bore = new THREE.CylinderGeometry(3.92, 3.92, h, 48, 3, true), index = bore.getIndex()!, n = bore.getAttribute("normal");
  for (let i = 0; i < index.count; i += 3) { const a = index.getX(i); index.setX(i, index.getX(i + 1)); index.setX(i + 1, a); }
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), 0, -n.getZ(i));
  part(bore, iron, 0, y + h / 2, 0);
  part(new THREE.CircleGeometry(3.92, 48).rotateX(-Math.PI / 2), dark, 0, y + .03, 0);
  for (let i = 0; i < 20; i++) part(new THREE.BoxGeometry(.09, .34, 3.1).translate(0, 0, 2.3).rotateY(i * Math.PI / 10), steel, 0, y + .2, 0);
  tube(0, y, 0, .75, .7, steel, .5);
  part(new THREE.RingGeometry(3.7, 4.2, 64).rotateX(-Math.PI / 2), brass, 0, y + h - .01, 0);
  for (let i = 0; i < 48; i++) { const a = i * Math.PI / 24; tube(3.95 * Math.cos(a), y + h - .01, 3.95 * Math.sin(a), .075, .09, dark); }
}

/** Stiffeners, cable tunnels and blisters along the second stage. */
export function stringers({ part, tube }: Parts) {
  tube(0, 30.72, 0, 4.18, 4.5, dark);
  for (let i = 0; i < 30; i++) part(new THREE.BoxGeometry(.46, 4.5, .16).translate(0, 0, 4.2).rotateY(i * Math.PI / 15), chalk, 0, 32.97, 0);
  for (let i = 0; i < 58; i++) part(new THREE.BoxGeometry(.17, 3.7, .17).translate(0, 0, 4.2).rotateY(i * Math.PI / 29), i % 2 ? chalk : steel, 0, 42.8, 0);
  for (const a of [-.62, .74, 2.5, 3.8]) {
    const x = 4.2 * Math.sin(a), z = 4.2 * Math.cos(a);
    tube(x, 35.6, z, .42, 4.4, chalk);
    part(new THREE.SphereGeometry(.42, 16, 10), chalk, x, 35.6, z);
    part(new THREE.SphereGeometry(.42, 16, 10), chalk, x, 40, z);
  }
  for (const [a, y, r] of [[.24, 37.2, .5], [-.22, 39.4, .3], [.36, 46.6, .3]] as const)
    part(new THREE.SphereGeometry(r, 16, 10).scale(1, 1.7, .55).translate(0, 0, y > 45 ? 3.65 : 4.1).rotateY(a), chalk, 0, y, 0);
}

/** Red letters painted down the side of the stack. */
export function lettering(word: string) {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 160;
  const g = c.getContext("2d")!;
  g.fillStyle = "#a5231b"; g.font = "700 150px Jost, Futura, Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(word, 512, 86, 1000);
  // flaked by the cold
  const r = rng(77); g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 900; i++) { g.globalAlpha = r() * .8; g.fillRect(r() * 1024, r() * 160, 1 + r() * 9, 1 + r() * 2); }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const geo = new THREE.CylinderGeometry(4.172, 4.172, 13, 12, 1, true, -.21, .42), uv = geo.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 1 - uv.getY(i), uv.getX(i));
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, transparent: true, roughness: .7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  return mesh;
}

/** The Earth from the top of the air. Needs NOISE. up: away from its centre; height: in Earth radii. */
export const BELOW = /* glsl */ `
  uniform vec3 uUp, uSunAt; uniform float uHeight, uDrift, uBlue;
  float puffs(vec2 q, float far){
    float big = fbm(q * 34. + 3.), mid = fbm(q * 150. + big * 5.), fine = mix(fbm(q * 620. + mid * 3.), .5, far);
    return big * .50 + mid * .38 + fine * .26;
  }
  vec3 below(vec3 d, vec3 space){
    vec3 o = uUp * (1. + uHeight); float b = dot(o, d), disc = b * b - (dot(o, o) - 1.);
    float graze = sqrt(max(dot(o, o) - b * b, 0.)) - 1.;
    vec3 air = mix(vec3(.10, .30, .62), vec3(.09, .34, .86), uBlue);
    vec3 above = space + air * (1.5 * exp(-max(graze, 0.) / .0055) + .26 * exp(-max(graze, 0.) / .021)) * smoothstep(.10, -.12, b);
    if (b > 0. || disc < 0.) return above;
    float t = -b - sqrt(disc); vec3 n = o + d * t, X = normalize(cross(uUp, vec3(.31, .2, .93))), Z = cross(X, uUp);
    vec2 q = vec2(dot(n, X), dot(n, Z)) + vec2(uDrift, uDrift * .3);
    float far = smoothstep(.04, .16, t), k = puffs(q, far), toSun = puffs(q + vec2(dot(uSunAt, X), dot(uSunAt, Z)) * .0011, far);
    float cover = smoothstep(.555, .66, k), relief = clamp(.62 + (k - toSun) * 7., 0., 1.4);
    float land = fbm(q * 21. + 9.), ridges = fbm(q * 260. + land * 6.);
    vec3 ground = mix(vec3(.105, .112, .170), vec3(.235, .215, .235), smoothstep(.4, .62, land)) * (.62 + .7 * ridges);
    ground = mix(ground, mix(vec3(.004, .040, .125), vec3(.020, .115, .250), smoothstep(.35, .7, land)), uBlue);
    ground *= 1. - .42 * smoothstep(.55, .64, puffs(q + vec2(dot(uSunAt, X), dot(uSunAt, Z)) * .0024, far)); // shadows of the clouds
    vec3 cloud = mix(vec3(.40, .40, .50), vec3(1.16, 1.07, .94), clamp(relief, 0., 1.));
    vec3 c = mix(ground, cloud, cover);
    c = mix(c, mix(vec3(.40, .42, .54), vec3(.16, .44, .88), uBlue), 1. - exp(-t * mix(5., 3.6, uBlue)));
    return mix(c, above, smoothstep(.0006, 0., disc));
  }`;

/** The fire behind the last engine, seen down the length of the stack, and the gas that bursts from the joint. */
export function exhaust(uniforms: Record<string, THREE.IUniform>, size = 1, thin = 0) {
  const uGo = { value: 0 }, uPuff = { value: 0 }, quad = new THREE.PlaneGeometry(2, 2);
  const sheet = (body: string, extra: Record<string, THREE.IUniform>, size: number, adding = false) => {
    const m = new THREE.Mesh(quad, new THREE.ShaderMaterial({
      uniforms: { ...uniforms, ...extra }, transparent: true, depthWrite: false, blending: adding ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `varying vec2 q; void main(){ q = position.xy; vec4 e = modelViewMatrix * vec4(0., 0., 0., 1.); e.xy += position.xy * ${size.toFixed(1)}; gl_Position = projectionMatrix * e; }`,
      fragmentShader: `#define OCT 4\n${NOISE}${SMOKE} uniform float time, uGo; varying vec2 q; void main(){ ${body} ${TONE} }`,
    }));
    m.frustumCulled = false; m.renderOrder = 12;
    return m;
  };
  const fire = sheet(`float r = length(q), a = atan(q.y, q.x), n = fbm(vec2(a * 2.1, r * 3. - time * 1.4)), m = fbm(q * 5. + vec2(0., -time * .9) + n);
    float lobe = smoothstep(.62 + .34 * n, .10, r * (1.05 - .3 * m)), core = exp(-r * r * 22.);
    vec3 c = mix(vec3(1.5, .52, .20), vec3(5.2, 3.6, 2.2), smoothstep(.15, .85, lobe * (.55 + .8 * m))) + vec3(9., 7.4, 5.4) * core;
    gl_FragColor = vec4(c, clamp(lobe * (.45 + .8 * m) + core, 0., 1.) * uGo * ${(1 - .55 * thin).toFixed(2)});`, { uGo }, 17 * size);
  const veil = sheet(`float r = length(q), n = fbm(q * 2.6 + time * .12); gl_FragColor = vec4(vec3(1., .82, .62) * (.085 * exp(-r * r * 5.) + .045 * exp(-r * 2.5)) * (.7 + .6 * n) * uGo * smoothstep(1., .6, r), 1.);`, { uGo }, 62 * size, true);
  const gas = sheet(`float r = length(q); if (r > 1. || uGo <= 0. || uGo >= 1.) discard; float n = fbm(q * 3. + uGo * 1.5); vec3 s = smoke(clamp(q * .5 + .5, 0., 1.), .2 + .7 * uGo);
    float ring = smoothstep(.0, .35, uGo * 1.25 - abs(r - uGo * .8) * 1.2) * smoothstep(1., .6, r); gl_FragColor = vec4(mix(vec3(.62, .60, .66), vec3(1.5, 1.38, 1.2), s.r + .4 * (n - .4)), ring * s.g * (.4 + n) * pow(1. - uGo, 1.4) * 1.5);`, { uGo: uPuff }, 17);
  return { fire, veil, gas, uGo, uPuff };
}

/** One climb for every shot: how far the ship has leaned over, how high it is, and how deep the blue has become. */
export function altitude(x: number, up: THREE.Vector3) {
  const lean = (10 + 63 * Math.pow(x, 1.4)) * Math.PI / 180;
  up.set(-.06, Math.cos(lean), Math.sin(lean)).normalize();
  return { height: .011 + .016 * x, blue: .56 + .38 * ramp(x, 0, 1) };
}

/** Moves the empty stage and the hull camera. x runs 0 to 1 over the three shots. */
export function onHull(x: number, t: number, cam: THREE.PerspectiveCamera, lower: THREE.Object3D, thrust: number) {
  const wide = clamp((1.25 - cam.aspect) / .8), tremble = (k: number) => k * thrust * (Math.sin(t * 61) + .6 * Math.sin(t * 97 + 1));
  cam.up.set(0, 0, 1);
  if (x < STAGING.part) {
    const k = x / STAGING.part;
    lower.position.set(0, 0, 0); lower.rotation.set(0, 0, 0);
    cam.position.set(.25 + tremble(.006), lerp(49.4, 47.6, k), lerp(6.0, 5.7, k) + tremble(.008));
    cam.fov = lerp(47, 52, k) + 16 * wide;
    cam.lookAt(-.1, 12, lerp(3.1, 2.7, k));
  } else if (x < STAGING.away) {
    const k = (x - STAGING.part) / (STAGING.away - STAGING.part), fall = 1.2 * k + 30 * k * k;
    lower.position.set(.9 * k + 3.4 * k * k, -fall, 1.4 * k + 9.4 * k * k);
    lower.rotation.set(.10 * k + .34 * k * k, .5 * k, -.12 * k);
    cam.position.set(-.55 + tremble(.004), lerp(44.2, 43.4, k), lerp(5.75, 6.0, k) + tremble(.005));
    cam.fov = lerp(50, 47, k) + 16 * wide;
    cam.lookAt(.5, 14, lerp(3.3, 4.6, k));
  } else {
    const k = (x - STAGING.away) / (1 - STAGING.away);
    cam.position.set(tremble(.003), lerp(38.6, 38.2, k), lerp(6.5, 6.9, k) + tremble(.004));
    cam.fov = lerp(46, 44, k) + 14 * wide;
    cam.lookAt(0, 16, lerp(2.6, 3.2, k));
    cam.rotateZ(lerp(-.10, -.16, k));
    const far = lerp(74, 150, 1 - (1 - k) ** 2);
    lower.position.set(lerp(.5, -2.5, k), -far, lerp(1, 6, k));
    lower.rotation.set(lerp(.55, 1.05, k), .6 + k, lerp(-.2, -.55, k));
  }
  cam.updateProjectionMatrix();
}
export const flash = (x: number) => ramp(x, STAGING.part - .004, STAGING.part) * (1 - ramp(x, STAGING.part, STAGING.part + .05));
