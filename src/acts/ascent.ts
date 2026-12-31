/**
 * What the rocket leaves behind and flies through: its smoke column, the cloud deck, and the
 * vapour that flashes around the shoulder near the speed of sound. Heights are fixed to the
 * ground, so scrolling back runs all of it backwards.
 */
import * as THREE from "three";
import type { Tier } from "@/stage/tier";
import { BLACKBODY, SMOKE } from "./effects";
import { NOISE, rng } from "./kit";

type Uniforms = Record<string, THREE.IUniform>;
const TONE = "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n";

const puffs = (count: number, r: () => number, m: THREE.ShaderMaterial) => {
  const g = new THREE.PlaneGeometry(1, 1);
  g.setAttribute("seed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, (_, i) => (i % 4 ? r() : (i / 4 + r()) / count)), 4));
  const mesh = new THREE.InstancedMesh(g, m, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
};

export function ascent(tier: Tier, u: Uniforms) {
  const r = rng(4407), few = tier.name === "low";
  // ---------- the column: each puff belongs to one height and starts to swell once the engines pass it ----------
  const column = puffs(few ? 46 : tier.name === "mid" ? 70 : 96, r, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    vertexShader: `uniform float time, lift; attribute vec4 seed; varying vec2 coord; varying vec4 state;
      void main(){
        float y = 6. + seed.x * 250., past = lift + 3. - y, grown = 1. - exp(-max(past, 0.) * .016);
        vec3 c = vec3((seed.y - .5) * (3. + grown * 15.) + grown * grown * 16., y - grown * 9., (seed.z - .5) * (3. + grown * 15.));
        vec4 e = modelViewMatrix * vec4(c, 1.); e.xy += position.xy * (8. + 30. * grown);
        coord = uv * 2. - 1.; state = vec4(grown, seed.w, seed.z, smoothstep(0., 9., past) * smoothstep(7., 26., -e.z) * (1. - smoothstep(150., 260., lift)));
        gl_Position = state.w > .003 ? projectionMatrix * e : vec4(2., 2., 2., 1.); }`,
    fragmentShader: `#define OCT 3
      ${NOISE}${SMOKE}${BLACKBODY} varying vec2 coord; varying vec4 state; uniform float time;
      void main(){
        float d = dot(coord, coord); if (d >= 1.) discard;
        float a = state.y * 6.283 + time * .03 * (state.z - .5); vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * coord;
        float n = fbm(coord * 2.7 + state.yz * 37. + time * .05); q += (n - .5) * .3;
        vec3 s = smoke(clamp(q * .5 + .5, 0., 1.), .3 + .6 * fract(state.y * 5.3 + time * .012));
        float body = smoothstep(.04, .55, s.g * (.6 + .85 * n)) * smoothstep(1., .45, d);
        float light = clamp(.35 + .75 * s.r + .30 * coord.x + .22 * coord.y + (n - .5) * .6, 0., 1.);
        vec3 c = mix(vec3(.17, .18, .21), vec3(.98, .88, .76), light) + blackbody(1700.) * .10 * exp(-state.x * 11.) * s.g;
        gl_FragColor = vec4(c, body * state.w * mix(.8, .5, state.x));
        ${TONE} }`,
  }));
  // ---------- cloud deck: banks the camera climbs through ----------
  const deck = puffs(few ? 22 : 46, r, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    vertexShader: `uniform float time, lift; attribute vec4 seed; varying vec2 coord; varying vec4 state;
      void main(){
        float a = seed.y * 6.283, far = 34. + 150. * seed.z; vec3 c = vec3(cos(a) * far, 178. + seed.x * 215., sin(a) * far);
        vec4 e = modelViewMatrix * vec4(c, 1.); float big = 46. + 60. * seed.w; e.xy += position.xy * vec2(big * 1.7, big);
        coord = uv * 2. - 1.; state = vec4(seed.w, seed.z, seed.y, smoothstep(9., 48., -e.z) * mix(.35, 1., smoothstep(85., 125., -e.z)) * smoothstep(62., 105., lift) * (1. - smoothstep(230., 330., lift)));
        gl_Position = state.w > .003 ? projectionMatrix * e : vec4(2., 2., 2., 1.); }`,
    fragmentShader: `#define OCT 4
      ${NOISE} varying vec2 coord; varying vec4 state;
      void main(){
        float d = dot(coord, coord); if (d >= 1.) discard;
        float n = fbm(coord * vec2(2.3, 1.7) + state.xy * 53.), m = fbm(coord * 5.1 + n * 1.6 + state.z * 31.);
        float a = smoothstep(.34, .80, n * .72 + m * .40) * smoothstep(1., .25, d); vec3 c = mix(vec3(.36, .40, .47), vec3(1.05, .95, .84), clamp(.45 + .6 * (m - .3) + .35 * coord.y, 0., 1.));
        gl_FragColor = vec4(c, a * state.w * .34);
        ${TONE} }`,
  }));
  // ---------- vapour cone: air squeezed over the shoulder drops below its dew point for a moment ----------
  const uCone = { value: 0 };
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 15, 9, few ? 32 : 64, 8, true), new THREE.ShaderMaterial({
    uniforms: { ...u, uCone }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `uniform float time, uCone; varying vec3 at; varying float edge;
      void main(){ vec3 q = position; float v = 1. - uv.y; q.xz *= mix(1., .82 + .18 * uCone, v) * (1. + .05 * v * sin(time * 23. + uv.x * 25.)); at = vec3(uv.x, v, 0.);
        vec4 e = modelViewMatrix * vec4(q, 1.); edge = abs(dot(normalize(normalMatrix * normal), normalize(e.xyz))); gl_Position = projectionMatrix * e; }`,
    fragmentShader: `#define OCT 3
      ${NOISE} uniform float time, uCone; varying vec3 at; varying float edge;
      void main(){ float n = fbm(vec2(abs(at.x - .5) * 34., at.y * 3.5 - time * 7.)); float a = uCone * smoothstep(0., .12, at.y) * pow(max(1. - at.y, 0.), 1.2) * smoothstep(.25, .75, n + .25) * mix(.95, .30, edge);
        gl_FragColor = vec4(mix(vec3(.80, .84, .90), vec3(1.5, 1.42, 1.3), n), min(1., a * 1.5));
        ${TONE} }`,
  }));
  cone.position.y = 41.5;
  cone.frustumCulled = false;
  cone.renderOrder = 2;
  return { column, deck, cone, uCone };
}
