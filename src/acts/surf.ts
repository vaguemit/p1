/** What moves on the shallow sea: the swell, the water thrown up by feet, and drops leaving the hull. */
import * as THREE from "three";
import { rng } from "./kit";
import type { Tier } from "@/stage/tier";

/** Four trochoidal waves in half a metre of water, where long and short ones travel at nearly the same speed. */
export const SWELL = /* glsl */ `
  vec3 swell(vec2 q, float t, float storm, out vec2 slope){
    vec3 o = vec3(0.); slope = vec2(0.);
    vec2 d[4]; d[0] = vec2(.31,.95); d[1] = vec2(-.42,.91); d[2] = vec2(.78,.63); d[3] = vec2(-.87,.49);
    vec4 k = vec4(.45,.76,1.23,1.96), a = vec4(.046,.030,.017,.010) * (1. + 1.5 * storm);
    for (int i = 0; i < 4; i++) { float f = k[i] * dot(d[i], q) - k[i] * 2.05 * t + float(i) * 1.7, s = sin(f), c = cos(f); o.y += a[i] * s; o.xz += d[i] * a[i] * c * .8; slope += d[i] * a[i] * k[i] * c; }
    return o; }`;

/** Rings that widen with distance, so the water is finest under the camera and still reaches the horizon. */
export function seaGrid(tier: Tier) {
  const around = tier.name === "low" ? 72 : 144, rings = tier.name === "low" ? 60 : 110, reach = 6500;
  const at = new Float32Array((rings * around + 1) * 3), index: number[] = [];
  for (let i = 0; i < rings; i++) {
    const r = 0.35 * Math.pow(reach / 0.35, i / (rings - 1));
    for (let j = 0; j < around; j++) {
      const a = (j / around) * Math.PI * 2, o = (1 + i * around + j) * 3, n = (j + 1) % around;
      at[o] = Math.cos(a) * r;
      at[o + 1] = Math.sin(a) * r;
      if (i === 0) index.push(0, 1 + j, 1 + n);
      else {
        const b = 1 + i * around, c = b - around;
        index.push(c + j, b + j, b + n, c + j, b + n, c + n);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(at, 3));
  g.setIndex(index);
  return g;
}

export const HITS = 4;

/** Drops thrown by each footfall (`hits`: x, z, moment, strength) and running off the hull. */
export function drops(tier: Tier, u: Record<string, THREE.IUniform>) {
  const count = tier.name === "low" ? 160 : tier.name === "mid" ? 360 : 560, r = rng(41);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute("seed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => r()), 4));
  g.setAttribute("slot", new THREE.InstancedBufferAttribute(Float32Array.from({ length: count }, (_, i) => (i % 6 === 5 ? -1 : (i % 6) % HITS)), 1));
  g.instanceCount = count;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 seed; attribute float slot; uniform float uT, uLift, uWet; uniform vec4 uHit[${HITS}]; varying vec2 vQ; varying float vA;
      void main(){ vec3 from, push; float age, on;
        if (slot < 0.) { // off the lowest edges of the hull
          float n = uT * (.5 + .5 * seed.y) + seed.x * 7., turn = floor(n); vec2 s = fract(seed.zw + turn * vec2(.618, .383)); age = fract(n) * .62; on = uWet;
          from = vec3((s.x < .5 ? -1. : 1.) * (1.2 + 1.1 * s.y), 1.02 + uLift, s.x * 9. - 5.); push = vec3(0.);
        } else {
          vec4 hit = uHit[int(slot + .5)]; age = uT - hit.z; on = hit.w; float a = seed.x * 6.2832, up = seed.y * seed.y;
          from = vec3(hit.x + cos(a) * .22, .01, hit.y + sin(a) * .16); push = vec3(cos(a) * (.35 + 1.5 * seed.z), 1. + 2.7 * up, sin(a) * (.35 + 1.5 * seed.z)) * (.55 + .45 * on);
        }
        vec3 q = from + push * age - vec3(0., 4.9 * age * age, 0.), v = push - vec3(0., 9.8 * age, 0.);
        vec4 A = viewMatrix * vec4(q, 1.), B = viewMatrix * vec4(q - v * .016, 1.); vec2 d = A.xy - B.xy; float l = length(d); d = l > 1e-5 ? d / l : vec2(0., 1.);
        float wide = max(.004 + .010 * seed.w * seed.w, -A.z * .0006); vec4 c = (A + B) * .5; c.xy += d * position.y * (l * .5 + wide) + vec2(d.y, -d.x) * position.x * wide;
        vQ = position.xy; vA = min(1., on * 1.6) * .85; bool live = on > .02 && age >= 0. && q.y > -.02 && seed.z < .25 + on;
        gl_Position = live ? projectionMatrix * c : vec4(2., 2., 2., 1.); }`,
    fragmentShader: `uniform float uStorm; varying vec2 vQ; varying float vA; void main(){ float r = length(vQ); if (r > 1.) discard;
      // each drop holds the bright sky upside down
      gl_FragColor = vec4(mix(vec3(.90,.92,.92), vec3(.34,.40,.43), smoothstep(-.7, .5, vQ.y)) * mix(1., .7, uStorm), smoothstep(1., .45, r) * vA);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  }));
  m.frustumCulled = false;
  m.renderOrder = 4;
  return m;
}
