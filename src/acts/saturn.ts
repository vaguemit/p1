/** Saturn from the supplied model: oblate planet, ring sheet and a moon. */
import * as THREE from "three";
import { NOISE } from "./kit";
import type { Tier } from "@/stage/tier";

export const R = 80; // planet radius in scene units
const AXIS = new THREE.Vector3(0,1,0);
const TONE = "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n";

// Everything is lit in planet radii around the planet's centre, so the planet
// shades the rings and the rings shade the planet from the same two shapes.
const COMMON = /* glsl */ `
  uniform vec3 uCentre, uAxis, uSun; uniform sampler2D tBands;
  // The model lays the strip from the outer edge (0) to the inner edge (1).
  vec4 dust(float r){ return textureLod(tBands, vec2(.5, clamp((2.376 - r) / 1.127, 0., 1.)), 0.); }
  float cover(float r, vec4 d){ return smoothstep(.17, .92, d.a) * smoothstep(1.245, 1.262, r) * (1. - smoothstep(2.355, 2.376, r)); }
  // Sunlight left behind the flattened globe, with the soft edge its air gives it.
  float past(vec3 q){
    vec3 a = q + uAxis * dot(q, uAxis) * .075, s = normalize(uSun + uAxis * dot(uSun, uAxis) * .075);
    float along = dot(a, s); return along > 0. ? 1. : smoothstep(.965, 1.03, length(a - s * along)); }
`;

export type SaturnMaps = { atlas: THREE.Texture; bump: THREE.Texture | null; bands: THREE.Texture; moon: THREE.Texture | null };

export function buildSaturn(model: THREE.Group, maps: SaturnMaps, sun: THREE.Vector3, tier: Tier) {
  const group = new THREE.Group(), globe = new THREE.Group();
  const u = {
    uCentre: { value: group.position }, uAxis: { value: AXIS }, uSun: { value: sun },
    tBands: { value: maps.bands }, uTurn: { value: 0 }, uClose: { value: 0 },
  };
  for (const t of [maps.atlas, maps.bump, maps.moon]) if (t) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = tier.name === "high" ? 8 : tier.name === "mid" ? 4 : 1;
  }
  const vertex = /* glsl */ `varying vec3 vP, vN; varying vec2 vU; uniform vec3 uCentre;
    void main(){ vec4 w = modelMatrix * vec4(position, 1.); vP = (w.xyz - uCentre) / ${R.toFixed(1)}; vN = normalize(mat3(modelMatrix) * normal); vU = uv; gl_Position = projectionMatrix * viewMatrix * w; }`;

  const planet = new THREE.ShaderMaterial({
    uniforms: { ...u, tAtlas: { value: maps.atlas }, tBump: { value: maps.bump ?? maps.atlas } }, vertexShader: vertex,
    fragmentShader: `${COMMON} uniform float uClose; uniform sampler2D tAtlas, tBump; varying vec3 vP, vN; varying vec2 vU;
      void main(){
        vec3 n = normalize(vN), V = normalize(cameraPosition - vP * ${R.toFixed(1)} - uCentre);
        // cloud tops stand slightly proud of the bands between them
        float h = texture2D(tBump, vU).r; vec3 px = dFdx(vP), py = dFdy(vP);
        vec3 g = (cross(py, n) * dFdx(h) + cross(n, px) * dFdy(h)) / max(abs(dot(px, cross(py, n))), 1e-9);
        n = normalize(n - clamp(g * .006, -.25, .25));
        float day = dot(n, uSun), lit = smoothstep(-.09, .32, day) * max(day + .05, 0.);
        float t = -dot(vP, uAxis) / dot(uSun, uAxis), r = length(vP + uSun * t);
        if (t > 0.) { vec4 d = dust(r); lit *= 1. - .78 * cover(r, d); }
        vec3 c = texture2D(tAtlas, vU).rgb * vec3(1.04,.90,.76) * mix(vec3(1.), vec3(1.42,1.12,1.14), uClose);
        // sunlight scattered off the rings fills the night side near the equator
        float ringshine = .006 * exp(-pow(dot(vP, uAxis) * 2.6, 2.));
        float edge = pow(1. - max(dot(n, V), 0.), 3.);
        vec3 col = c * (1.34 * lit + ringshine + .0006) + vec3(.44,.36,.22) * edge * smoothstep(-.12, .6, day) * .8;
        // light bent through the high haze keeps a thin warm line past the terminator
        col += vec3(.52,.27,.10) * pow(edge, 1.6) * smoothstep(-.34, -.02, day) * (1. - smoothstep(-.02, .3, day)) * .5;
        gl_FragColor = vec4(col, 1.); ${TONE} }`,
  });

  const sheet = new THREE.ShaderMaterial({
    uniforms: u, vertexShader: vertex, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    fragmentShader: `#define OCT 3
      ${NOISE}${COMMON} uniform float uTurn, uClose; varying vec3 vP, vN; varying vec2 vU;
      void main(){
        float r = length(vP - uAxis * dot(vP, uAxis)); vec4 d = dust(r); float a = cover(r, d);
        if (a < .004) discard;
        vec3 V = normalize(vP * ${R.toFixed(1)} + uCentre - cameraPosition);
        // Hundreds of fine ringlets, each layer gone once it is finer than a pixel, with faint clumps trailing along them.
        vec3 e = normalize(cross(uAxis, vec3(0.,0.,1.))), f = cross(uAxis, e);
        float turn = atan(dot(vP, f), dot(vP, e)), w = fwidth(r);
        float broad = vn(vec2(r * 23., 3.)), mid = mix(.5, vn(vec2(r * 96., 7.)), 1. - smoothstep(.004, .010, w)), thin = mix(.5, vn(vec2(r * 430., 11.)), 1. - smoothstep(.0009, .0024, w)), hair = mix(.5, vn(vec2(r * 1700., turn * 9.)), 1. - smoothstep(.0002, .0006, w));
        float body = .50 + .42 * broad + .50 * (mid - .5) + .50 * (thin - .5) + .30 * (hair - .5) + .35 * pow(mid, 8.);
        a *= clamp(.62 + .8 * (thin - .3) + .5 * (mid - .4), .25, 1.);
        // seen at a slant the sheet closes up; edge-on to the light it dims
        float slant = abs(dot(V, uAxis)), thick = 1. - pow(1. - min(a * .94, .985), .55 + .3 / max(slant, .12));
        float forward = pow(max(dot(V, uSun), 0.), 5.);
        vec3 col = d.rgb * vec3(.86,.70,.55) * mix(vec3(1.), vec3(2.25,1.85,2.35), uClose) * body * (.004 + .92 * past(vP) * (.80 + .35 * forward));
        gl_FragColor = vec4(col, thick * clamp(body, .35, 1.)); ${TONE} }`,
  });

  const rock = new THREE.ShaderMaterial({
    uniforms: { uSun: u.uSun, tMoon: { value: maps.moon ?? maps.atlas } },
    vertexShader: "varying vec3 vN; varying vec2 vU; void main(){ vN = normalize(mat3(modelMatrix) * normal); vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: `uniform vec3 uSun; uniform sampler2D tMoon; varying vec3 vN; varying vec2 vU; void main(){ float d = dot(normalize(vN), uSun); gl_FragColor = vec4(texture2D(tMoon, vU).rgb * (1.25 * smoothstep(-.02, .12, d) * max(d, 0.) + .01), 1.); ${TONE} }`,
  });

  const moon = new THREE.Group();
  for (const node of model.children.slice()) {
    const part = node as THREE.Mesh | THREE.Points, old = part.material as THREE.Material;
    part.frustumCulled = false;
    if (node.name === "planet") { part.material = planet; globe.add(node); }
    else if (node.name === "sheet") { part.material = sheet; part.renderOrder = 11; globe.add(node); }
    else if (node.name === "enceladus") { part.material = rock; moon.add(node); }
    else part.geometry.dispose();
    old.dispose();
  }
  // the model's pole is +Z
  globe.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1), AXIS);
  globe.scale.setScalar(R);
  group.add(globe);
  const root = new THREE.Group();
  root.add(group, moon);
  root.visible = false;
  const spin = new THREE.Quaternion(), still = globe.quaternion.clone();
  return {
    root,
    moon,
    /** The planet stays at the origin with its rings level. turn 0..1 carries the clouds round. close 0..1 brings up the rose tint of the near view. */
    update(turn: number, close = 0) {
      u.uClose.value = close;
      u.uTurn.value = turn;
      globe.quaternion.copy(still).multiply(spin.setFromAxisAngle(POLE, .16*turn));
    },
  };
}
const POLE = new THREE.Vector3(0,0,1);
