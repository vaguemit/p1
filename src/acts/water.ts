/** Act 2. A lander, its walking companion, and mountains that turn out to be a wave. */
import * as THREE from "three";
import { DESCENT, ENTRY, surfaceTime, type ActFactory } from "@/stage/types";
import { cue } from "@/stage/cues";
import { SMOKE, loadSmoke, punch, shake, weather } from "./effects";
import { HANG, loadGear, type Gear } from "./gear";
import { engines } from "./plume";
import { OUTLETS, loadRanger } from "./ranger";
import { HITS, SWELL, drops, seaGrid } from "./surf";
import { Grade, NOISE, Pointer, Rail, STARS, clamp, disposeAll, drift, eachMesh, lerp, lightFrom, loadLocal, makeRenderer, mapNoise, offset, readyNoise, ramp, retire, rng, steps, warmUp, window4 } from "./kit";

const FLOOR = -0.45;
/** Cuts: wading beside the companion, the horizon, the run back, facing the wave, and climbing over it. */
const CUTS = [0.305, 0.505, 0.665, 0.73, 0.922] as const;
/** On the way down: along the hull until the first mark, then under its feet until the second. */
const HULL = 0.3, UNDER = 0.6;
/** The first foot meets the sea bed here, and the craft stands still at 1. Above the cloud: seen from behind, then from ahead. */
const TOUCH = 0.8, FACING = 0.42;
/** Up there the light falls from high behind; down here it comes in low under the cloud. */
const HIGH_SUN = new THREE.Vector3(-0.52, 0.72, -0.46).normalize();

const SKY = /* glsl */ `
  uniform float uT, uAlt, uStorm;
  uniform vec3 uSun;
  vec3 horizonTint(vec3 d){
    float s = pow(max(dot(normalize(vec3(d.x, .0, d.z)), normalize(vec3(uSun.x, 0., uSun.z))), 0.), 3.);
    return mix(vec3(.43,.45,.445), vec3(.95,.84,.66), s * .85) * mix(1., .74, uStorm);
  }
  vec3 skyCol(vec3 d){
    float y = max(d.y, 0.);
    vec3 hz = horizonTint(d);
    vec3 zen = mix(vec3(.17,.205,.235), vec3(.095,.12,.145), uStorm);
    vec3 c = mix(hz, zen, 1. - exp(-y * 3.6));
    vec2 p = d.xz / (y + .16);
    float n = fbm(p * .62 + vec2(uT * .006, uT * .011));
    float n2 = fbm(p * 1.9 + n * 1.7 - vec2(uT * .014, 0.));
    float cl = smoothstep(.34, .74, n * .72 + n2 * .34);
    float lit = smoothstep(.25, .8, n2);
    float sun = pow(max(dot(d, uSun), 0.), 9.);
    vec3 dark = mix(vec3(.155,.18,.20), vec3(.075,.09,.105), uStorm);
    vec3 light = mix(vec3(.66,.65,.61), vec3(.56,.50,.42), uStorm);
    vec3 cc = mix(dark, light, lit * .72 + sun * .5);
    cc += vec3(1.,.86,.66) * sun * (1. - cl) * 1.2 * (1. - uStorm * .55);
    c = mix(c, cc, cl * smoothstep(.0, .13, y));
    c = mix(hz, c, smoothstep(-.01, .1, d.y));
    return c;
  }
`;

export const createWater: ActFactory = (canvas, tier) => {
  const oct = tier.name === "high" ? 5 : 4;
  const renderer = makeRenderer(canvas, tier);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(36, 1, 0.3, 9000);
  const grade = new Grade(renderer, tier);
  const pointer = new Pointer();
  let p = 0, arrival = 0, entry = 0;

  // ---------- sky ----------
  const shared = {
    uT: { value: 0 },
    uAlt: { value: 0 }, // height over the planet against its radius, above the cloud only
    uFar: { value: 0 },
    uHigh: { value: HIGH_SUN },
    uHeat: { value: 0 },
    uWind: { value: new THREE.Vector3(0, -0.2, 0.98) },
    uCloud: { value: 0 },
    uLand: { value: new THREE.Vector2(0, 0) },
    uStorm: { value: 0 },
    uSun: { value: new THREE.Vector3(-0.42, 0.2, -1).normalize() },
    uEngine: { value: 0 },
    uWash: { value: 0 },
    tSmoke: { value: null as THREE.Texture | null },
    uHit: { value: Array.from({ length: HITS }, () => new THREE.Vector4(0, 0, -99, 0)) },
    uLift: { value: 0 },
    uWet: { value: 1 },
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: shared,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: "varying vec3 vD; void main(){ vD = position; vec4 q = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = q.xyww; }",
    fragmentShader: `#define OCT ${oct}\n${NOISE}${SKY}${STARS}
      uniform float uFar; uniform vec3 uHigh; varying vec3 vD;
      // the planet from above its air: a ball of radius one, seen from uAlt over the top of it
      vec3 above(vec3 d){
        float up = 1. + uAlt, b = d.y * up, near = up * up - 1., disc = b * b - near, air = .0075;
        if (b < 0. && disc > 0.) {
          float t = -b - sqrt(disc); vec3 P = d * t + vec3(0., up, 0.); vec2 q = P.xz + vec2(0., uFar);
          float day = smoothstep(-.12, .55, dot(P, uHigh)), seen = clamp(-dot(d, P), 0., 1.);
          vec2 w = vec2(fbm(q * 5. + 3.1), fbm(q * 5. + 9.7)) - .5;
          float broad = fbm(q * 8.5 + w * 4.2), fine = fbm(q * 38. + w * 14.), px = fwidth(q.x) + fwidth(q.y);
          fine = mix(fine, .5, smoothstep(.012, .05, px));
          float cover = smoothstep(.47, .61, broad * .72 + fine * .32), thick = smoothstep(.50, .80, broad * .7 + fine * .4);
          // each bank throws its shade away from the light
          float shade = smoothstep(.44, .68, fbm(q * 8.5 + w * 4.2 + uHigh.xz * .055) * .80 + .13);
          vec3 sea = vec3(.008,.036,.070) + vec3(.05,.10,.13) * smoothstep(.45, .8, fine) * .16;
          vec3 H = normalize(uHigh - d); sea += vec3(1.,.93,.80) * pow(max(dot(P, H), 0.), 90.) * .55;
          vec3 c = mix(sea * (1. - .45 * shade), vec3(.60,.65,.70) * (.62 + .50 * thick), cover) * day;
          float veil = pow(1. - seen, 5.);
          return mix(c, vec3(.30,.53,.84) * (.10 + .85 * day), clamp(veil * 1.05 + .03, 0., 1.));
        }
        float low = b < 0. ? sqrt(max(up * up - b * b, 1.)) - 1. : uAlt;
        vec3 c = vec3(.002,.003,.006) + (star(d, 60.) * vec3(.9,.95,1.) + star(d, 130.) * .5) * smoothstep(.006, .035, uAlt) * .8;
        return c + vec3(.34,.60,.95) * (exp(-low / air) * .95 + .035 * exp(-low / (air * 5.)));
      }
      void main(){
        vec3 d = normalize(vD);
        vec3 c = uAlt > .0001 ? above(d) : skyCol(d);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), skyMat);
  dome.frustumCulled = false;
  // Drawn after the solid things, so it is only shaded where it shows.
  dome.renderOrder = 10;
  scene.add(dome);

  // low-resolution copy of the sky for reflections: water is rippled, so detail would only alias
  const skyRT = new THREE.WebGLRenderTarget(512, 192, { type: THREE.HalfFloatType });
  skyRT.texture.wrapS = THREE.RepeatWrapping;
  const skyBake = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: shared,
      depthTest: false,
      toneMapped: false,
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
      fragmentShader: `#define OCT 4\n${NOISE}${SKY}
        varying vec2 vUv;
        void main(){ float a = vUv.x * 6.2831853, e = vUv.y * vUv.y * 1.5707963;
          gl_FragColor = vec4(skyCol(vec3(sin(a) * cos(e), sin(e), cos(a) * cos(e))), 1.); }`,
    }),
  );
  skyBake.frustumCulled = false;
  const skyScene = new THREE.Scene();
  skyScene.add(skyBake);
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  // ---------- lights ----------
  const sun = new THREE.DirectionalLight(0xffe6c4, 2.1);
  sun.position.set(-14, 12, -16);
  if (tier.name === "high") {
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 5;
    const c = sun.shadow.camera;
    c.left = c.bottom = -11;
    c.right = c.top = 11;
    c.near = 1;
    c.far = 60;
  }
  const fill = new THREE.DirectionalLight(0x9fc0d6, 0.75);
  fill.position.set(10, 9, 16);
  const lamp = new THREE.PointLight(0xff9a3c, 0, 14, 1.8);
  const burn = new THREE.PointLight(0xffa45a, 0, 60, 1.6);
  scene.add(sun, sun.target, fill, lamp, burn);

  // ---------- planar reflection of solid things ----------
  const mirRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: tier.name === "high" ? 2 : 0 });
  const mirCam = new THREE.PerspectiveCamera();
  mirCam.matrixAutoUpdate = mirCam.matrixWorldAutoUpdate = false;
  const mirMat = new THREE.Matrix4();
  const flip = new THREE.Matrix4().makeScale(1, -1, 1);
  const clip = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.02)];
  // Going from one clipping plane to none makes three work out every material's settings again, twice a
  // frame. So the main view keeps a plane too, one far below everything that never cuts.
  const open = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e6)];
  /** three only takes up a change of planes when it next draws; make it do so before compiling. */
  const planes = (next: THREE.Plane[]) => {
    renderer.clippingPlanes = next;
    renderer.setRenderTarget(mirRT);
    renderer.render(new THREE.Scene(), mirCam);
    renderer.setRenderTarget(null);
  };

  // ---------- shallow sea ----------
  const src = Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0.3));
  // where the companion has just waded: position, and how fresh the churned water still is
  const trail = Array.from({ length: 6 }, () => new THREE.Vector3());
  const seaMat = new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      tSky: { value: skyRT.texture },
      tMir: { value: mirRT.texture },
      uMir: { value: mirMat },
      uSrc: { value: src },
      uTrail: { value: trail },
      uProbe: { value: new THREE.Vector3(0, 0, 0) },
      uWall: { value: new THREE.Vector4(2600, 90, 0, 0) },
    },
    vertexShader: `
      uniform mat4 uMir; uniform float uT, uStorm; varying vec3 vW; varying vec4 vM; varying vec3 vS;
      ${SWELL}
      void main(){ vec4 w = modelMatrix * vec4(position, 1.); vM = uMir * w; float near = exp(-length(position.xy) * .022); vec2 s; vec3 o = swell(w.xz, uT, uStorm, s) * near; w.xyz += o; vW = w.xyz; vS = vec3(s * near, o.y); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `#define OCT 3\n${NOISE}
      uniform float uT, uStorm, uAlt, uEngine, uWash; uniform vec2 uLand; uniform sampler2D tSky, tMir; uniform vec4 uSrc[6]; uniform vec3 uTrail[6]; uniform vec4 uWall, uHit[4]; uniform vec3 uSun, uProbe;
      varying vec3 vW; varying vec4 vM; varying vec3 vS;
      vec3 skyR(vec3 d){ return texture2D(tSky, vec2(atan(d.x, d.z) / 6.2831853, sqrt(max(asin(clamp(d.y, .004, 1.)), 0.) / 1.5707963))).rgb; }
      // height field: wind ripples at three scales, fading out before they can alias
      float hgt(vec2 q, float lod){
        float h = 0.;
        h += (vn(q * .55 + vec2(uT * .22, uT * .13)) - .5) * .085;
        h += (vn(mat2(.8,.6,-.6,.8) * q * 1.7 - vec2(uT * .42, uT * .2)) - .5) * .034 * smoothstep(1.3, .3, lod * 1.7);
        h += (vn(mat2(.3,.95,-.95,.3) * q * 4.6 + vec2(uT * .7, -uT * .5)) - .5) * .0125 * smoothstep(1.1, .2, lod * 4.6);
        h += (vn(q * 12. - vec2(uT * 1.1, uT * .9)) - .5) * .0042 * smoothstep(1.1, .2, lod * 12.);
        return h * (1. + uStorm * 1.1);
      }
      float rings(vec2 q){
        float h = 0.;
        for (int i = 0; i < 6; i++){ if (abs(uSrc[i].z) < .002) continue; float d = length(q - uSrc[i].xy); float r = uSrc[i].w;
          h += uSrc[i].z * sin((d - r) * 11. - uT * 4.6) * exp(-(d - r) * 1.15) * step(r, d) * .013; }
        if (uWash + abs(uLand.y) < .002) return h;
        float d = length(q); h += uWash * sin(d * 3.4 - uT * 15.) * exp(-abs(d - 6.) * .22) * .06;
        // the swell pushed out by four tonnes of craft arriving at once
        float e = d - uLand.x; h += uLand.y * cos(e * 1.9) * exp(-e * e * .22) * .16;
        return h;
      }
      void main(){
        vec3 V = vW - cameraPosition; float dist = length(V); V /= dist;
        vec2 q = vW.xz; float lod = max(fwidth(q.x), fwidth(q.y));
        float e = max(.02, lod);
        float h0 = hgt(q, lod) + rings(q);
        vec3 N = normalize(vec3(h0 - hgt(q + vec2(e, 0.), lod) - rings(q + vec2(e, 0.)), e, h0 - hgt(q + vec2(0., e), lod) - rings(q + vec2(0., e))));
        N = normalize(N / max(N.y, .2) - vec3(vS.x, 0., vS.y)); h0 += vS.z;
        N = normalize(mix(N, vec3(0.,1.,0.), smoothstep(30., 600., dist) * .8));
        vec3 R = reflect(V, N); R.y = abs(R.y) + .003;
        float F = .02 + .98 * pow(1. - max(dot(-V, N), 0.), 5.);
        F = mix(F, .78, smoothstep(.0, .9, F) * .16);
        vec3 refl = skyR(R);
        vec2 muv = vM.xy / vM.w + N.xz * vec2(.42, .9) * min(1., 9. / dist + .06);
        vec4 m = texture2D(tMir, muv);
        // stretch the reflection vertically, as a rippled surface does
        m = (m * 2. + texture2D(tMir, muv + vec2(.0, .008)) + texture2D(tMir, muv - vec2(.0, .012)) + texture2D(tMir, muv + vec2(.003, .02))) / 5.;
        refl = mix(refl, m.rgb / max(m.a, .001), clamp(m.a, 0., 1.));
        // half a metre of silty water over dark sand
        // Snell refraction into water, then wavelength-dependent attenuation.
        vec3 through = refract(V,N,1./1.333);
        float depth = max(.06,.45 + h0);
        float path = depth / max(-through.y,.08);
        vec2 b = q + through.xz * path;
        vec3 sand = mix(vec3(.10,.092,.078), vec3(.17,.155,.125), fbm(b * 1.3)) * (.75 + .5 * vn(b * vec2(2.2, 9.)));
        float ca = pow(1. - abs(vn(b * 2.4 + uT * .35) - vn(b * 2.7 - uT * .3 + 9.)), 9.);
        sand *= 1. + ca * .5;
        vec3 transmittance = exp(-vec3(1.52,.98,.76)*path);
        vec3 body = mix(vec3(.020,.034,.039),sand * .62,transmittance);
        vec3 c = mix(body, refl, F);
        // Sun glitter from the statistics of wave slopes: ripples too small to draw widen
        // the sun's track with distance instead of vanishing or sparkling.
        vec3 Hs = normalize(uSun - V);
        float nh = max(dot(N, Hs), .05), nh2 = nh * nh;
        float slope = .0035 + .011 * smoothstep(.02, 1.2, lod) + .006 * uStorm;
        float facet = exp((nh2 - 1.) / (nh2 * slope)) / (3.14159 * slope * nh2 * nh2);
        float Fs = .02 + .98 * pow(1. - max(dot(Hs, uSun), 0.), 5.);
        c += vec3(1.,.85,.62) * .66 * (1. - exp(-facet * Fs * .10 / max(max(dot(-V, N), 0.) + uSun.y, .12))) * mix(1., .16, smoothstep(12., 260., dist)) * (1. - uStorm * .8);
        // Light that entered the back of a ripple and leaves through its crest.
        c += vec3(.030,.085,.075) * smoothstep(.0, .07, h0) * pow(max(dot(V, uSun), 0.), 3.) * (1. - F) * (1. - uStorm * .6);
        // foam: collars round legs, wind lace, and the ring blown out by the engines
        float lace = fbm(q * 2.6 + N.xz * 3. + vec2(uT * .08, 0.)), f = 0.;
        for (int i = 0; i < 6; i++){ float d = length(q - uSrc[i].xy) - uSrc[i].w;
          f += min(1., uSrc[i].z) * smoothstep(.34, .0, d) * smoothstep(.36, .62, lace + .16 * smoothstep(.2, 0., d)) * step(-.02, d); }
        // the wake: broken foam between the last places it stood, spreading and thinning with age
        if (dist < 60.) for (int i = 0; i < 5; i++) { vec2 a = uTrail[i].xy, b = uTrail[i + 1].xy - a; float s = clamp(dot(q - a, b) / max(dot(b, b), 1e-4), 0., 1.), k = mix(uTrail[i].z, uTrail[i + 1].z, s);
          float w = .30 + .75 * (1. - k); f += k * .8 * smoothstep(w, w * .25, length(q - a - b * s)) * smoothstep(.40, .66, lace + .10 * k); }
        // a ring of froth runs out from every footfall
        if (dist < 40.) for (int i = 0; i < 4; i++) { float age = uT - uHit[i].z; if (age < 4.) { float d = length(q - uHit[i].xy) - .2 - 1.5 * (1. - exp(-age * 1.5)); f += uHit[i].w * exp(-age * 1.2) * (smoothstep(.20, .0, abs(d)) + .5 * smoothstep(.1, -.5, d)) * smoothstep(.38, .62, lace); } }
        // and the crests of a rough swell break
        f += uStorm * smoothstep(.10, .24, vS.z + (lace - .5) * .16) * .8;
        f += smoothstep(.70, .80, fbm(q * vec2(.35, 1.3) + vec2(0., uT * .1)) + uStorm * .08) * .35 * smoothstep(120., 20., dist);
        float dr = length(q); f += uLand.y * smoothstep(1.5, .1, abs(dr - uLand.x + .5)) * smoothstep(.36, .60, lace) * 1.1;
        f += uWash * smoothstep(.42, .7, fbm(vec2(atan(q.x, q.y) * 5., dr * .7 - uT * 5.))) * exp(-abs(dr - 5.) * .28);
        c = mix(c, vec3(.62,.66,.67) * mix(1., .6, uStorm), clamp(f, 0., 1.) * .75);
        // engine light on the surface
        float g = exp(-dot(q, q) * .045);
        c += uEngine * vec3(1.,.50,.18) * g * (.35 + F * 2.2) * (.7 + .3 * lace);
        // the wall takes the light from the water in front of it
        c *= 1. - .55 * uStorm * smoothstep(900., 200., uWall.x) * smoothstep(20., 200., -vW.z);
        // haze to the horizon, thicker in front of the wall
        vec3 hz = skyR(normalize(vec3(V.x, .02, V.z)));
        // thinner when looked through from high above
        float fog = 1. - exp(-pow(dist * .0019 * mix(1., .30, smoothstep(6., 70., cameraPosition.y)), 1.45));
        c = mix(c, hz, fog);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sea = new THREE.Mesh(seaGrid(tier), seaMat);
  sea.frustumCulled = false;
  sea.rotation.x = -Math.PI / 2;
  scene.add(sea);

  // ---------- the wave ----------
  const WU = tier.name === "high" ? 320 : 180;
  const WV = tier.name === "high" ? 110 : 64;
  const wallGeo = new THREE.PlaneGeometry(1, 1, WU, WV);
  const wallMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true,
    uniforms: { ...shared, uWall: seaMat.uniforms.uWall!, tSky: seaMat.uniforms.tSky! },
    vertexShader: `#define OCT 4
${NOISE}
      uniform vec4 uWall; uniform float uT; varying vec3 vW, vN; varying vec2 vS; varying float vH;
      vec3 prof(vec2 s){ // s.x metres along the front, s.y 0 foot .. 1 crest
        float D = uWall.x, H = uWall.y;
        float ridge = .74 + .34 * fbm(vec2(s.x * .0016 + 4.2, 1.7)) + .10 * vn(vec2(s.x * .011 + uT * .02, 3.));
        ridge *= mix(1., .72, smoothstep(300., 1900., abs(s.x)));
        float h = H * ridge, v = s.y;
        float y = h * (v * .35 + .65 * smoothstep(0., 1., v));
        float z = h * 1.25 * pow(max(1. - v, 0.), 2.1) + h * (.14 + .16 * smoothstep(900., 250., D)) * pow(smoothstep(.70, 1., v), 1.6);
        float bump = (fbm(vec2(s.x * .013 + v * .6, v * 3.4 - uT * .035)) - .5) * h * .13 * sin(v * 3.1416);
        float rib = (vn(vec2(s.x * .045, v * 1.6 - uT * .05)) - .5) * h * .035 * smoothstep(.1, .5, v);
        return vec3(s.x, y - 1., -D + z + bump + rib + pow(abs(s.x) * .001, 2.) * D * .28);
      }
      void main(){
        vec2 s = vec2(position.x * (abs(position.x) * 2. + .35) * 5200., position.y + .5);
        vec3 P = prof(s), a = prof(s + vec2(6., 0.)) - P, b = prof(s + vec2(0., .008)) - P;
        vN = normalize(cross(a, b)); vW = P; vS = s; vH = s.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.);
      }`,
    fragmentShader: `#define OCT ${oct}
${NOISE}
      uniform vec4 uWall; uniform float uT, uStorm; uniform vec3 uSun; uniform sampler2D tSky; varying vec3 vW, vN; varying vec2 vS; varying float vH;
      vec3 skyR(vec3 d){ return texture2D(tSky, vec2(atan(d.x, d.z) / 6.2831853, sqrt(max(asin(clamp(d.y, .004, 1.)), 0.) / 1.5707963))).rgb; }
      void main(){
        vec3 V = normalize(vW - cameraPosition); vec3 N = normalize(vN); if (dot(N, V) > 0.) N = -N;
        float H = uWall.y, D = uWall.x;
        vec2 q = vec2(vS.x * .02, vH * H * .02);
        vec2 w = vec2(fbm(q * 1.4 + 3.), fbm(q * 1.4 + 9. - uT * .03));
        float px = fwidth(vS.x);
        // water is drawn up the face: streaks stretched along the slope and sliding upward
        float st = fbm(vec2(vS.x * .055 + w.x * 2.2, vH * H * .011 - uT * .10 + w.y));
        float fine = fbm(vec2(vS.x * .22 + w.y * 3., vH * H * .035 - uT * .26)) ;
        float chop = fbm(vec2(vS.x * .10, vH * H * .12 - uT * .18) + w * 2.);
        // up close it is open sea tipped on end: broken, criss-crossing chop
        vec2 rq = vec2(vS.x + w.x * 14., vH * H * 1.15 - uT * 3.); float r0 = fbm(rq * .23), r1 = fbm(mat2(.76,.65,-.65,.76) * rq * .55 + r0 * 2.), rip = r0 * .62 + r1 * .38, close = smoothstep(1.4, .25, px);
        vec2 slope = vec2(fbm((rq + vec2(1.1, 0.)) * .23) - r0, fbm((rq + vec2(0., 1.1)) * .23) - r0) * 3.4 + vec2(r1 - .5, .5 - r1) * .8;
        N = normalize(N + vec3((fine - .5) * .55, (chop - .5) * .65, 0.) * smoothstep(6., 1., px) * (1. - .6 * close) - vec3(slope.x, slope.y, 0.) * close * .9);
        float F = .02 + .98 * pow(1. - max(dot(-V, N), 0.), 5.);
        vec3 deep = vec3(.022,.030,.034), mid = vec3(.062,.076,.080);
        float threads = 1. - abs(vn(vec2(vS.x * .62 + w.x * 9., vH * H * .030 + uT * .22)) * 2. - 1.); threads = pow(threads, 9.) * smoothstep(2.4, .5, px);
        float scuff = fbm(vec2(vS.x * .34 + w.y * 5., vH * H * .16 - uT * .2));
        vec3 c = mix(deep, mid, smoothstep(.1, .85, vH) * .8 + ((st - .5) * mix(.45, .12, close) + (scuff - .5) * mix(.9, .25, close) + (rip - .5) * close * .42) * smoothstep(.03, .26, vH));
        // sunlight leaking through the thin crest
        float thin = pow(smoothstep(.62, 1., vH), 2.);
        float back = pow(max(dot(V, uSun), 0.), 4.);
        c += vec3(.17,.23,.20) * thin * (.30 + back * 1.5) * (1. - uStorm * .35);
        // every small facet that leans to the low sun flashes
        c += vec3(1.,.93,.80) * pow(max(dot(N, normalize(uSun - V)), 0.), 26.) * mix(smoothstep(.45, .75, scuff) * .55, smoothstep(.46, .66, rip) * 1.1, close) * (1. - uStorm * .45);
        c = mix(c, skyR(reflect(V, N)), F * .55);
        float lace = smoothstep(.56, .70, rip) * smoothstep(.44, .62, fine) * close * .5;
        float veins = lace + (1. - .82 * close) * clamp(smoothstep(.58, .82, scuff * .55 + fine * .55) * .55 + threads * smoothstep(.40, .62, fine) * .8, 0., 1.) * smoothstep(.06, .40, vH);
        float cap = smoothstep(.93 - fine * .16, 1., vH) * .8;
        float foot = vH < .10 ? smoothstep(.10, .0, vH) * smoothstep(.40, .75, fbm(vW.xz * .16 + uT * .1)) * .6 : 0.;
        vec3 foam = mix(vec3(.36,.385,.39), vec3(.80,.76,.68), back * .9) * mix(1., .78, uStorm);
        // from far away nothing on it moves: it could be a mountain range
        float told = smoothstep(2350., 1250., D);
        c = mix(c, foam, clamp(veins * .55 * told + cap * mix(.35, .9, told) + foot * .5 * told, 0., .95));
        vec3 hz = skyR(normalize(vec3(V.x, .035, V.z)));
        float dist = length(vW - cameraPosition);
        float fog = 1. - exp(-dist * .00062);
        fog = max(fog, exp(-vW.y / (H * .10 + 2.)) * .72 * smoothstep(130., 380., D));
        c = mix(c, hz, clamp(fog, 0., 1.));
        float a = 1. - smoothstep(.965, 1., vH + (fine - .5) * .10);
        if (a < .004) discard; // the clear lip must not hide the face behind it
        gl_FragColor = vec4(c, a * uWall.z);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const wall = new THREE.Mesh(wallGeo, wallMat);
  wall.frustumCulled = false;
  wall.renderOrder = 2;
  scene.add(wall);
  // The wave has soft edges, so it is drawn last. Its solid part goes first, a hair further back and in
  // one plain hazed colour, so that the sea and sky behind it are never worked out.
  const solid = new THREE.Mesh(wallGeo, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2,
    uniforms: wallMat.uniforms, vertexShader: wallMat.vertexShader, fragmentShader: `uniform vec4 uWall; uniform sampler2D tSky; varying vec3 vW; varying float vH;
      void main(){ if (vH > .90) discard; vec3 V = vW - cameraPosition; vec3 d = normalize(vec3(V.x, .035 * length(V), V.z));
        vec3 hz = texture2D(tSky, vec2(atan(d.x, d.z) / 6.2831853, sqrt(asin(d.y) / 1.5707963))).rgb;
        gl_FragColor = vec4(mix(mix(vec3(.022,.030,.034), vec3(.10,.125,.125), vH), hz, 1. - exp(-length(V) * .00062)), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  solid.frustumCulled = false;
  solid.renderOrder = -1;
  scene.add(solid);

  // ---------- spray and mist: soft camera-facing puffs ----------
  const puffs = (n: number, vert: string, frag: string, seed: number) => {
    const r = rng(seed);
    const g = new THREE.InstancedBufferGeometry();
    g.index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    const a = new Float32Array(n * 4);
    for (let i = 0; i < a.length; i++) a[i] = r();
    g.setAttribute("seed", new THREE.InstancedBufferAttribute(a, 4));
    g.instanceCount = n;
    const m = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { ...shared, uWall: seaMat.uniforms.uWall!, tSky: seaMat.uniforms.tSky! },
        vertexShader: `#define OCT 4\n${NOISE}
          attribute vec4 seed; uniform float uT, uWash, uEngine, uLift, uCloud; uniform vec4 uWall; varying vec2 vQ; varying float vA, vK; varying vec3 vW;
          void main(){ vec3 c; float size; vA = 1.; vK = seed.w; ${vert}
            vQ = position.xy; float an = seed.w * 6.28 + uT * (seed.z - .5) * .25; vec2 r = mat2(cos(an), sin(an), -sin(an), cos(an)) * position.xy;
            vW = c; vec4 mv = viewMatrix * vec4(c, 1.); mv.xy += r * size; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `#define OCT 3\n${NOISE}${SMOKE}
          uniform float uT, uStorm; uniform vec3 uSun; uniform sampler2D tSky; varying vec2 vQ; varying float vA, vK; varying vec3 vW;
          vec3 skyR(vec3 d){ return texture2D(tSky, vec2(atan(d.x, d.z) / 6.2831853, sqrt(max(asin(clamp(d.y, .004, 1.)), 0.) / 1.5707963))).rgb; }
          void main(){ float r = length(vQ); if (r > 1.) discard;
            vec3 sm = smoke(vQ * .5 + .5, fract(vK * 7. + uT * .03) * .5 + .45); float n = sm.r, a = sm.g * smoothstep(1., .55, r) * vA * 1.25; ${frag}
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    m.frustumCulled = false;
    m.renderOrder = 3;
    scene.add(m);
    return m;
  };
  const N = (n: number) => Math.round(n * Math.max(0.4, tier.density));
  const crest = puffs(
    N(520),
    `float x = (seed.x - .5) * 2.; x = x * (abs(x) + .35) * 1500.; float D = uWall.x, H = uWall.y;
     float ridge = .74 + .34 * fbm(vec2(x * .0016 + 4.2, 1.7)) + .10 * vn(vec2(x * .011 + uT * .02, 3.)); ridge *= mix(1., .72, smoothstep(300., 1900., abs(x)));
     float life = fract(seed.y + uT * .045); float h = H * ridge;
     c = vec3(x + life * h * .10, h * (.95 + life * .16 + seed.z * .02) - 1., -D + h * (.14 - life * .30) + pow(abs(x) * .001, 2.) * D * .28);
     size = h * (.05 + .13 * life + .05 * seed.w); vA = sin(life * 3.1416) * uWall.z * .5;`,
    `vec3 V = normalize(vW - cameraPosition); float b = pow(max(dot(V, uSun), 0.), 4.);
     vec3 col = mix(vec3(.42,.47,.49), vec3(.95,.86,.72), b) * mix(1., .7, uStorm);
     float fog = 1. - exp(-length(vW - cameraPosition) * .00062); col = mix(col, skyR(normalize(vec3(V.x, .035, V.z))), fog);
     gl_FragColor = vec4(col, a * .55);`,
    5,
  );
  const wash = puffs(
    N(150),
    `float life = fract(seed.x + uT * .55), th = seed.y * 6.2831; float rr = 1.5 + life * (7. + seed.z * 6.);
     c = vec3(cos(th) * rr, .15 + life * life * 2.2 + seed.w * .5, sin(th) * rr); size = .5 + life * 2.6; vA = sin(life * 3.1416) * uWash * .62;`,
    `gl_FragColor = vec4(mix(vec3(.55,.60,.62), vec3(1.,.72,.45), .35) * (.55 + .75 * n), a * .5);`,
    9,
  );

  // cloud torn past on the way down
  const rush = puffs(
    N(90),
    `float life = fract(seed.x + uT * (.30 + .16 * seed.y)); c = vec3((seed.y - .5) * 64., uLift + (seed.z - .5) * 40. + life * 16. - 4., mix(80., -70., life));
     size = 5. + 9. * seed.w; vA = sin(life * 3.1416) * uCloud * smoothstep(4., 16., length(c - cameraPosition));`,
    `gl_FragColor = vec4(mix(vec3(.44,.48,.50), vec3(.66,.68,.67), n), a * .42);`,
    23,
  );

  const splash = drops(tier, shared);
  scene.add(splash);

  // ---------- cast ----------
  const probe = new THREE.Group();
  const buddy = new THREE.Group();
  scene.add(probe, buddy);
  const part: Record<string, THREE.Object3D> = {};
  const rest: Record<string, THREE.Vector3> = {};
  const lamps: THREE.MeshStandardMaterial[] = [];
  const visor: THREE.MeshStandardMaterial[] = [];
  let gear: Gear | undefined;
  // The stern engines, in air: the jet stays narrow.
  const drive = engines({ ...OUTLETS, long: 8, wide: 1.7, power: .7, light: undefined }, shared.uT);
  // Four lift jets under the belly, pointing straight down.
  const hover = engines({
    at: [[-1.25, -2.4, -.84], [1.25, -2.4, -.84], [-.95, 2.9, -.84], [.95, 2.9, -.84]].map(([x, z, y]) => [x!, z!, y!] as const),
    half: [.21, .21], forward: true, long: 5.2, wide: 2.3, deep: .06, hot: 0xffe2c0, cool: 0x8fa9e0, power: .66,
  }, shared.uT);
  hover.root.rotation.x = Math.PI / 2;
  /** Air heated in front of the hull: a thin glow standing off the faces that meet it. */
  const glow = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: shared, side: THREE.DoubleSide };
  const sheath = new THREE.ShaderMaterial({
    ...glow,
    vertexShader: `uniform vec3 uWind; varying float vFace, vEdge;
      void main(){ vec3 n = mat3(modelMatrix) * normal; n /= max(length(n), 1e-4); vec4 w = modelMatrix * vec4(position, 1.);
        vFace = dot(n, uWind); w.xyz += n * .10 * step(0., vFace);
        vec4 e = viewMatrix * w; vEdge = 1. - abs(dot(mat3(viewMatrix) * n, normalize(e.xyz))); gl_Position = projectionMatrix * e; }`,
    fragmentShader: `uniform float uHeat; varying float vFace, vEdge;
      void main(){ float fore = clamp(vFace, 0., 1.);
        gl_FragColor = vec4(mix(vec3(1.,.36,.10), vec3(1.,.74,.48), fore * fore) * fore * (.10 + .9 * pow(clamp(vEdge, 0., 1.), 2.5)) * uHeat, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  /** And the same gas torn off the outline of the hull, streaming away behind it. */
  const wake = new THREE.Mesh(wakeSheet(), new THREE.ShaderMaterial({
    ...glow,
    vertexShader: `#define OCT 2\n${NOISE}
      uniform float uT, uHeat; uniform vec3 uWind; varying float vTurn, vS, vLayer, vEdge;
      vec4 sheet(float turn, float s, float layer){
        vec2 o = vec2(cos(turn), sin(turn)); o /= pow(pow(abs(o.x), 4.) + pow(abs(o.y), 4.), .25);
        float open = 1. + s * (layer < .5 ? -.42 : layer < 1.5 ? -.10 : .22);
        vec4 w = modelMatrix * vec4(o.x * mix(2.35, 1.35, smoothstep(.1, 1., o.y)) * open, 1.1 + .25 * layer, o.y * 5.9 * open, 1.);
        float ragged = vn(vec2(turn * 3.2 + layer * 7., uT * 2.6)), sway = vn(vec2(turn * 1.6 + layer * 3., s * 2.4 - uT * 3.2)) - .5;
        w.xyz -= uWind * s * (11. + 12. * ragged) * (.35 + .65 * uHeat); w.xy += vec2(.7, 1.) * sway * s * 2.2;
        return w; }
      void main(){ vTurn = position.x; vS = position.y; vLayer = position.z;
        vec4 w = sheet(vTurn, vS, vLayer); vec3 n = cross(sheet(vTurn + .05, vS, vLayer).xyz - w.xyz, sheet(vTurn, vS + .04, vLayer).xyz - w.xyz); n /= max(length(n), 1e-4);
        vec4 e = viewMatrix * w; vEdge = abs(dot(mat3(viewMatrix) * n, normalize(e.xyz))); gl_Position = projectionMatrix * e; }`,
    fragmentShader: `#define OCT 3\n${NOISE}
      uniform float uT, uHeat; varying float vTurn, vS, vLayer, vEdge;
      void main(){ float s = clamp(vS, 0., 1.); vec2 round = vec2(cos(vTurn), sin(vTurn)) * 3.4;
        // long threads: fine across, stretched along, and always running
        float broad = vn(round * .9 + vec2(s * 2.2 - uT * 4.5, vLayer * 5.)), threads = vn(round * 6. + vec2(s * 1.4 - uT * 6., vLayer * 9.)), fine = vn(round * 15. + vec2(s * 2. - uT * 9., vLayer * 3.));
        float a = smoothstep(0., .03, s) * pow(1. - s, 2.1) * smoothstep(.22, .85, broad * .5 + threads * .4 + fine * .22) * (.30 + .70 * clamp(vEdge, 0., 1.));
        vec3 c = mix(vec3(1.3,.66,.30), vec3(1.05,.30,.12), smoothstep(0., .16, s)); c = mix(c, vec3(.40,.17,.30), smoothstep(.12, .75, s));
        gl_FragColor = vec4(c * a * uHeat * (vLayer < 1.5 ? 1.15 : .5), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  wake.frustumCulled = false;
  wake.renderOrder = 12;
  const panels: THREE.Bone[] = [], sheaths: THREE.Mesh[] = [wake];
  /** Height of the ankle over the sole, front and rear, and whether each foot was under water last time. */
  const SOLE = [0.282, 0.148], soaked = [false, false, false, false], sole = new THREE.Vector3();
  const craft = new THREE.Group();


  const uDry = { value: 1 };
  async function load(onProgress: (f: number) => void) {
    const assets = Promise.all([
      // Spray runs down the hull in threads, the waterline stays soaked, and the sea throws its light net up underneath.
      loadRanger(tier, { name: "ranger-sea", uniforms: { uT: shared.uT, uStorm: shared.uStorm, uDry, uHeat: shared.uHeat, uWind: shared.uWind }, body: `
        float low = smoothstep(1.3, .1, vWorld.y), run = fbm(vec2(vAt.z * 5. + fbm(vAt.xz * 3.) * 1.4, vAt.y * 1.6 + abs(vAt.x) * .8 + uT * .10)), bead = vn(vec2(vAt.z * 21., vAt.y * 9. + uT * .55));
        float tone = grime(vAt * 1.1, face); diffuseColor.rgb *= .80 + .24 * tone;
        float wet = clamp(max(low, (.35 + .45 * uStorm) * smoothstep(.44, .66, run) + smoothstep(.35, .9, up) * .55), 0., 1.) * uDry;
        diffuseColor.rgb *= 1. - .42 * wet; roughnessFactor = mix(roughnessFactor, .09, wet * .9);
        normal = rough3(normal, wet * (.0025 * bead + .004 * run));
        vec2 b = vWorld.xz * 1.9; float net = pow(1. - abs(vn(b + uT * .5) - vn(b * 1.13 - uT * .43 + 9.)), 11.);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(.62, .70, .62) * net * smoothstep(.25, -.7, up) * smoothstep(5., .3, vWorld.y) * (1. - .75 * uStorm);
        // coming in: whatever meets the air first glows, from dull red up to orange
        if (uHeat > .001) { float ram = max(dot(face, uWind), 0.), fore = smoothstep(1.5, 5.8, vAt.z), hot = uHeat * (ram * (.62 + .50 * fore) + .10 * fore + .5 * (tone - .5) - .05); totalEmissiveRadiance += vec3(.80, .085, .010) * smoothstep(.12, .60, hot) + vec3(1.25, .55, .17) * smoothstep(.46, 1.05, hot); }` }),
      loadLocal("tars", "companion"),
      loadSmoke(),
    ] as const);
    // sky lighting for metal and glass
    const envScene = new THREE.Scene();
    const envDome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({
      uniforms: shared, side: THREE.BackSide, toneMapped: false,
      vertexShader: "varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: `#define OCT 4\n${NOISE}${SKY} varying vec3 vD; void main(){ vec3 d = normalize(vD);
        vec3 c = d.y > 0. ? skyCol(d) : mix(horizonTint(d) * .6, vec3(.05,.07,.075), min(1., -d.y * 3.)); gl_FragColor = vec4(c * 1.25, 1.); }`,
    }));
    envScene.add(envDome);
    mapNoise(skyScene);
    mapNoise(scene);
    // The number of cutting planes is part of every shader. Set it before the first one is built, or the
    // whole effects stack is built twice, the second time while the visitor waits.
    planes(open);
    // the sea and the sky are the slow ones, and need nothing that is still downloading
    grade.prepare(scene, cam);
    grade.compileHDR(skyScene, ortho);
    planes([]); // the shaders that filter the light are shared with the other chapters
    const [[{ model: a, legs }, robot, smoke]] = await Promise.all([assets, lightFrom(renderer, scene, envScene), readyNoise(renderer)]);
    envDome.geometry.dispose();
    retire(renderer, envDome.material as THREE.Material);
    shared.tSmoke.value = smoke;
    if (!robot) throw new Error("Missing landing cast");
    const b = robot.model;
    onProgress(0.8);
    if (robot.supplied) {
      // Rigid shoulder joints. Parenting each full slab avoids skinning the metal.
      for (let i = 0; i < 4; i++) {
        const slab = b.getObjectByName("slab_" + i)!;
        const joint = new THREE.Bone();
        joint.name = "hinge_" + i;
        joint.position.copy(slab.position);
        slab.position.set(0, 0, 0);
        b.add(joint);
        joint.add(slab);
        panels.push(joint);
      }
    }
    a.position.y = FLOOR; // it stands on the sea bed
    probe.add(a);
    buddy.add(b);
    // The hull, its engines and its legs move as one; the legs then find their own feet.
    const shell = a.getObjectByName("ranger_body")!;
    craft.name = "craft";
    a.add(craft);
    craft.add(shell, drive.root, hover.root, wake);
    gear = await loadGear(a, legs);
    if (gear) craft.add(gear.root);
    else if (legs) craft.add(legs);
    const hot: THREE.Mesh[] = [];
    eachMesh(shell, (m, mat) => { if (mat.name === "hull" || mat.name === "black" || mat.name === "wing") hot.push(m); });
    for (const m of hot) {
      const s = new THREE.Mesh(m.geometry, sheath);
      s.renderOrder = 12; // over the sky, which is drawn late
      s.frustumCulled = false;
      m.updateWorldMatrix(true, false);
      craft.updateWorldMatrix(true, false);
      s.applyMatrix4(craft.matrixWorld.clone().invert().multiply(m.matrixWorld));
      craft.add(s);
      sheaths.push(s);
    }
    for (const g of [a, b])
      g.traverse((o) => {
        if (o.name) {
          part[o.name] = o;
          rest[o.name] = o.position.clone();
        }
      });
    part.body = craft;
    rest.body = craft.position.clone();
    eachMesh(probe, (m, mat) => {
      if (!mat.isMeshStandardMaterial) return;
      m.castShadow = m.receiveShadow = tier.name === "high";
      if (mat.map) mat.map.anisotropy = 8;
      mat.envMapIntensity = 1;
      if (mat.name === "glass") {
        mat.emissive.set(0xff9a48);
        lamps.push(mat);
      }
    });
    eachMesh(buddy, (m, mat) => {
      m.castShadow = m.receiveShadow = tier.name === "high";
      if (mat.name === "lamp") visor.push(mat);
      if (mat.name === "slab") {
        mat.envMapIntensity = 1.75;
        mat.metalness = 0.45;
        weather(mat, "slab-sea", { uT: shared.uT }, `
          float low = smoothstep(1.25, .15, vWorld.y), run = fbm(vec2(vAt.x * 16. + vAt.z * 5., vAt.y * 1.5 + uT * .14)), wet = max(low, .7 * smoothstep(.46, .62, run));
          // brushed along its length, with corners rubbed bright
          float brush = vn(vec2(vAt.x * 210. + vAt.z * 190., vAt.y * 2.5)); roughnessFactor = mix(roughnessFactor * (.82 + .4 * brush), .08, wet * .85); diffuseColor.rgb *= 1. - .35 * wet;
          normal = rough3(normal, .0012 * brush + .003 * wet * run);`);
      }
    });
    pose(0, 0);
    // everything that has a turn later is drawn once now
    drive.warm();
    rush.visible = true;
    hover.warm();
    if (gear) gear.root.visible = true;
    for (const s of sheaths) s.visible = true;
    mapNoise(scene);
    planes(open);
    if (!tier.post) {
      // Without the effects, the picture goes straight to the screen and the reflection into a buffer, and each needs
      // its own shaders. Ask for both now, so they build side by side and not one after the other at the first draw.
      renderer.setRenderTarget(mirRT);
      for (const cast of [probe, buddy]) renderer.compile(cast, mirCam, scene);
      renderer.setRenderTarget(null);
    }
    await grade.warm(scene, cam);
    // The reflection uses the same shaders, drawn into a buffer of its own.
    renderer.clippingPlanes = clip;
    await warmUp(renderer, scene, mirCam, { into: mirRT, skip: [dome, sea, wash, crest, splash, rush, ...sheaths] });
    renderer.clippingPlanes = open;
    onProgress(1);
  }

  // ---------- camera ----------
  // x of `shift` moves the subject sideways to leave room for text (fraction of width)
  const rail = new Rail([
    { p: -1, pos: [8, 5, 17], at: [0, 1, 0], fov: 42 },
    { p: -.58, pos: [14, 1.8, 9], at: [0, 1, 0], fov: 43 },
    { p: UNDER - 1, pos: [11, 1.0, 11.5], at: [0, 1.0, .6], fov: 40 },
    { p: -.16, pos: [10.8, 1.2, 12.4], at: [0, 1.2, .8], fov: 36 },
    { p: 0.0, pos: [10.2, 1.35, 13.4], at: [0, 1.5, 1.2], fov: 33 },
    { p: 0.09, pos: [9.8, 1.55, 14.2], at: [0, 1.75, 1.0], fov: 32 },
    { p: 0.17, pos: [10.6, 2.3, 17], at: [0, 1.95, 0.4], fov: 32 },
    { p: 0.27, pos: [7.6, 1.45, 12.6], at: [0, 1.75, 1.2], fov: 32 },
    { p: 0.38, pos: [-4.6, 1.25, 15.0], at: [0.1, 1.55, 1.4], fov: 33 },
    { p: 0.48, pos: [-8.2, 1.6, 13.4], at: [0.3, 1.9, 0], fov: 34 },
    { p: 0.58, pos: [-6.0, 1.15, 14.6], at: [0.6, 2.7, -4], fov: 35 },
    { p: CUTS[2], pos: [-4.0, 0.95, 15.4], at: [0.5, 3.8, -10], fov: 38 },
    { p: CUTS[2] + 0.0001, pos: [-8.4, 0.9, 9.2], at: [-3.4, 2.6, -20], fov: 40 },
    { p: CUTS[3], pos: [-7.8, 0.85, 4.6], at: [-2.2, 5.6, -20], fov: 43 },
    { p: CUTS[3] + 0.0001, pos: [-0.8, 0.9, 16.8], at: [0.2, 6.0, -18], fov: 41 },
    { p: 0.8, pos: [0.6, 0.8, 18.5], at: [0, 8.2, -24], fov: 46 },
    { p: 0.88, pos: [1.2, 0.75, 19.5], at: [0, 9.0, -24], fov: 50 },
    { p: 0.94, pos: [1.6, 7, 25], at: [0, 19, 0], fov: 46 },
    { p: 1.0, pos: [2, 150, 34], at: [0, 172, 0], fov: 40 },
  ]);
  const shift = steps([
    [0, 0], [0.09, 0], [0.13, 0.17], [CUTS[0], 0.17], [CUTS[0] + 0.0001, -0.17], [CUTS[1], -0.17], [CUTS[1] + 0.0001, 0], [CUTS[3], 0], [CUTS[3] + 0.0001, -0.15], [0.86, -0.15], [0.9, 0], [1, 0],
  ]);

  // ---------- acting ----------
  /** Critically under-damped follow: gives the dish and lamp overlap and a little overshoot. */
  const spring = (k: number, d: number) => {
    let v = 0, x = NaN;
    return (target: number, dt: number) => {
      if (Number.isNaN(x)) x = target;
      const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
      for (let i = 0; i < n; i++) {
        v += ((target - x) * k - v * d) * h;
        x += v * h;
      }
      return x;
    };
  };
  const sYaw = spring(26, 5.2), sTilt = spring(38, 5.6), sLean = spring(18, 5), sDip = spring(30, 6.5);

  // The companion is a compass-gait walker: one foot is always pinned to the sea bed, so it cannot slide.
  const HIP = 1.42, HALF = 0.455, A = 0.27, STEP = 2 * HIP * Math.sin(A);
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(14, 0, 9), new THREE.Vector3(9, 0, 8.6), new THREE.Vector3(4, 0, 8.4), new THREE.Vector3(-0.5, 0, 8.3),
    new THREE.Vector3(-4.6, 0, 5.4), new THREE.Vector3(-5.4, 0, 1), new THREE.Vector3(-4.9, 0, -4.2),
    new THREE.Vector3(-3.7, 0, -7.9), new THREE.Vector3(1, 0, -8.6),
  ], false, "centripetal");
  const LEN = path.getLength();
  const STEPS = Math.floor(LEN / STEP) - 1;
  // whole number of steps to the spot where it stops beside the ship
  const PAUSE = (() => {
    let best = 0, near = 1e9;
    for (let i = 0; i <= STEPS; i++) {
      const q = path.getPointAt(clamp((i * STEP) / LEN)), d = Math.hypot(q.x + 5.4, q.z - 1);
      if (d < near) (near = d), (best = i);
    }
    return best;
  })();
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
  const buddyPos = new THREE.Vector3();
  function walk(stepsDone: number, look: number, lean: number) {
    const s = clamp(stepsDone, 0, STEPS), n = Math.min(Math.floor(s), STEPS - 1);
    const f = s - n;
    // weight shift first, then swing, then settle
    const e = f * f * f * (f * (f * 6 - 15) + 10);
    if (panels.length) {
      // Warp each stride to the curved route. Keep one pair fixed while
      // swinging the other between its previous and next contact marks.
      path.getPointAt(clamp((n + 0.5) * STEP / LEN), v1);
      path.getPointAt(clamp((n - 0.5) * STEP / LEN), v2);
      path.getPointAt(clamp((n + 1.5) * STEP / LEN), v3);
      v2.lerp(v3, e);
      path.getTangentAt(clamp((n + e) * STEP / LEN), v3);
      const yaw = Math.atan2(v3.x, v3.z);
      const stride = ((v1.x - v2.x) * v3.x + (v1.z - v2.z) * v3.z) / 2;
      const angle = Math.asin(clamp(stride / 1.12, -1, 1));
      const arc = Math.sin(Math.PI * e);
      const pivot = 1.12 * Math.cos(angle) + 0.12 * Math.abs(Math.sin(angle));
      buddy.position.lerpVectors(v1, v2, 0.5);
      buddy.position.y = FLOOR + pivot - 1.12;
      buddy.rotation.y = yaw + Math.atan2(Math.sin(Math.PI - yaw), Math.cos(Math.PI - yaw)) * look;
      panels.forEach((joint, i) => {
        const planted = (i === 0 || i === 3) === (n % 2 === 0);
        joint.rotation.x = planted ? -angle : angle + lean;
        joint.position.y = 1.12 + (planted ? 0 : arc * 0.16);
      });
      buddyPos.copy(buddy.position);
      buddyPos.y += 1;
      src[3]!.set(v1.x, v1.z, 0.55, 0.25);
      src[4]!.set(v2.x, v2.z, 0.55 + 1.3 * arc, 0.25);
      return;
    }
    const leg = { L: part.leg_L, R: part.leg_R }, torso = part.torso;
    if (!leg.L || !leg.R || !torso) return;
    const u = clamp(((n + 0.5) * STEP) / LEN), u0 = clamp(((n + e) * STEP) / LEN);
    path.getPointAt(u, v1);
    path.getTangentAt(u0, v2);
    const heading = Math.atan2(v2.x, v2.z);
    const stance = n % 2 === 0 ? 1 : -1; // +1: right leg planted
    const th = lerp(A, -A, e);
    const roll = -stance * 0.085 * Math.sin(Math.PI * f);
    const face = lerp(heading, Math.PI, look);
    // hip centre from the pinned foot
    v3.set(Math.sin(heading), 0, Math.cos(heading));
    const side = stance * HALF;
    const hx = v1.x - v3.x * HIP * Math.sin(th), hz = v1.z - v3.z * HIP * Math.sin(th);
    const lift = HIP * Math.cos(th);
    buddy.position.set(hx, FLOOR + lift * Math.cos(roll) + Math.abs(side) * Math.abs(Math.sin(roll)) - HIP, hz);
    buddy.rotation.set(0, face, roll, "YXZ");
    const planted = stance > 0 ? leg.R : leg.L, swing = stance > 0 ? leg.L : leg.R;
    planted.rotation.x = -th;
    swing.rotation.x = th;
    torso.rotation.x = -0.05 * Math.sin(Math.PI * 2 * f) + lean;
    buddyPos.set(hx, 1, hz);
    buddy.updateMatrixWorld(true);
    v1.set(stance * HALF, 0, 0);
    planted.localToWorld(v1.set(0, -HIP, 0));
    swing.localToWorld(v2.set(0, -HIP, 0));
    src[3]!.set(v1.x, v1.z, 0.55, 0.2);
    src[4]!.set(v2.x, v2.z, 0.55 + 1.3 * Math.sin(Math.PI * f), 0.2);
  }

  let lampLevel = 0, foot = -1, slot = 0, take = -9;
  /** Water flies when a slab goes in or comes out, whichever way the page is scrolled. */
  const tread = (stepsDone: number, t: number) => {
    const n = Math.floor(clamp(stepsDone, 0, STEPS) * 2);
    if (foot >= 0 && n !== foot && buddy.visible) {
      const at = src[n % 2 ? 5 : 4]!;
      shared.uHit.value[slot]!.set(at.x, at.y, t, n % 2 ? 0.55 : 1);
      cue("splash", (n % 2 ? 0.45 : 0.9) * (take === 1 || take === 3 ? 1 : 0.45), clamp(at.x / 14, -0.7, 0.7));
      slot = (slot + 1) % HITS;
    }
    foot = n;
  };
  function pose(dt: number, t: number) {
    // story clocks
    const wake = ramp(p, 0.12, 0.18);
    const dread = ramp(p, 0.5, 0.535);
    const brace = window4(p, 0.7, 0.8, 0.875, 0.9);
    const braking = window4(arrival, .16, .50, TOUCH + .01, TOUCH + .10);
    const go = ramp(p, 0.875, 0.915) + braking*.46;
    const rise = clamp((p - 0.892) / 0.108);

    shared.uStorm.value = ramp(p, 0.5, 0.8) * (1 - ramp(p, 0.968, 0.978));
    // the way down: 0 to 1 from the edge of space into the cloud
    const high = entry < 1;
    shared.uAlt.value = high ? lerp(.062, .0035, Math.pow(entry, .72)) : 0;
    shared.uFar.value = entry * .34;
    shared.uHeat.value = high ? window4(entry, .34, .66, .84, .97) * (tier.post ? 1 : .66) : 0;
    shared.uCloud.value = high ? ramp(entry, .86, 1) : 1 - ramp(arrival, .10, .34);
    rush.visible = shared.uCloud.value > .01;
    for (const s of sheaths) s.visible = shared.uHeat.value > .01;
    shared.uEngine.value = go * (0.93 + 0.07 * Math.sin(t * 41) * Math.sin(t * 27)) ;
    shared.uWash.value = go * ramp(arrival, .60, TOUCH - .04) * (1 - ramp(p, 0.915, 0.95));

    const far = 1 - ramp(p, 0.5, 0.9);
    const w = seaMat.uniforms.uWall!.value as THREE.Vector4;
    w.x = lerp(330, 3000, Math.pow(far, 1.15)) - ramp(p, 0.1, 0.5) * 500 * far - 215 * ramp(p, 0.895, 0.968);
    w.y = lerp(168, 104, far);
    w.z = ramp(p, 0.04, 0.1) * (1 - ramp(p, 0.968, 0.976));
    wall.visible = crest.visible = w.z > 0.001;
    solid.visible = w.z > 0.999;

    // companion: wades past, stops with one look at the horizon, then runs for the ship
    const s1 = PAUSE * ramp(p, 0.25, 0.5);
    const s2 = (STEPS - PAUSE) * ramp(p, 0.675, 0.77);
    const look = window4(p, 0.515, 0.55, 0.64, 0.67);
    walk(s1 + s2, look, -0.16 * window4(p, 0.55, 0.6, 0.63, 0.66));
    tread(s1 + s2, t);
    const gone = clamp((s1 + s2) * STEP / LEN);
    trail.forEach((q, i) => {
      path.getPointAt(clamp(gone - (i * 1.05) / LEN), v1);
      q.set(v1.x, v1.z, gone > 0.001 && gone * LEN > i * 1.05 ? 1 - i / 5 : 0);
    });
    buddy.visible = p > 0.05 && p < 0.86;
    if (!buddy.visible) src[3]!.z = src[4]!.z = 0;

    // dish: asleep, stretches awake, follows its friend, then locks on the horizon and goes still
    const follow = window4(p, 0.27, 0.31, 0.49, 0.505);
    const toBuddy = Math.atan2(buddyPos.x + 0.55, buddyPos.z + 0.55);
    const idle = (1 - dread) * wake;
    const yawT = lerp(lerp(0.5 * wake + idle * (Math.sin(t * 0.43) * 0.22 + Math.sin(t * 1.07) * 0.06), toBuddy, follow), Math.PI, dread);
    const tiltT = lerp(0.62, -0.42 + idle * Math.sin(t * 0.6 + 1) * 0.07, wake) + follow * 0.2 + dread * 0.24 - 0.42 * ramp(p, 0.62, 0.8) - 0.22 * window4(p, 0.105, 0.12, 0.125, 0.14);
    if (part.dish_yaw) part.dish_yaw.rotation.y = sYaw(yawT, dt);
    if (part.dish_tilt) part.dish_tilt.rotation.x = sTilt(tiltT, dt);

    // body: breathes, crouches, leans away from the wall, springs
    const breathe = Math.sin(t * 0.9) * 0.012 * (1 - dread * 0.7);
    const crouch = -0.17 * brace - 0.13 * window4(p, 0.872, 0.884, 0.888, 0.897);
    const climb = clamp((p - 0.892) / 0.066), left = clamp((TOUCH - arrival) / TOUCH), lift = (high ? 400 : 105 * Math.pow(left, 2.2) + 10.8 * left) + rise * rise * 1.6 + 196 * Math.pow(climb, 2.6) + 90 * ramp(p, 0.958, 1);
    shared.uLift.value = lift;
    shared.uWet.value = lift < 40 ? (0.5 + 0.5 * shared.uStorm.value) * ramp(arrival, TOUCH, TOUCH + .08) : 0;
    const lean = sLean(brace * 0.075 - go * 0.05 + ramp(p, 0.5, 0.53) * 0.018, dt);
    const dip = sDip(crouch, dt);
    probe.position.y = lift;
    const body = part.body, r0 = rest.body;
    if (body && r0) {
      // Weight arriving: from legs hanging at full stretch, down through their resting length, and back, twice.
      const s = clamp((arrival - TOUCH) / (1 - TOUCH)), down = arrival < 1, calm = down ? s : 1;
      const settle = down ? Math.exp(-5 * s) * (HANG * Math.cos(11 * s) - .20 * Math.sin(11 * s)) : HANG * clamp(lift / .5);
      // nose up to brake, so the rear feet touch first and the front ones follow
      const flare = high ? lerp(.02, .46, ramp(entry, .16, .5)) - .2 * ramp(entry, .86, 1) : lerp(.26, .085, ramp(arrival, .05, .5)) - .045 * ramp(arrival, .62, TOUCH);
      const pitch = down ? (s > 0 ? .040 * Math.exp(-7 * s) * Math.cos(9 * s) : flare) : 0;
      const bank = high ? .16 * Math.sin(entry * 5.2) : .05 * Math.sin(arrival * 9) * (1 - ramp(arrival, .35, .7)) + .009 * Math.exp(-6 * s) * (down ? 1 : 0);
      body.position.y = r0.y + (breathe + dip) * calm + settle;
      body.rotation.x = lean * calm + Math.sin(t * 0.7) * 0.004 * calm - pitch;
      body.rotation.z = bank + (Math.sin(t * 0.52 + 1) * 0.005 + go * Math.sin(t * 9) * 0.004 * (1 - rise)) * calm;
      gear?.set(high ? 0 : clamp((arrival - .25) / .37) * (1 - clamp((rise - .10) / .34)), body, lift);
    }
    gear?.legs.forEach((leg, i) => {
      if (!body) return;
      sole.copy(leg.at).applyMatrix4(body.matrix);
      // how much of the foot is under water, and the ring it sends out as it goes in or comes out
      const deep = high || !gear!.root.visible ? 0 : clamp(((SOLE[leg.rear ? 1 : 0]! - sole.y - lift - FLOOR) / .4));
      const under = deep > .04;
      if (under !== soaked[i]) {
        soaked[i] = under;
        if (take !== -9) {
          shared.uHit.value[slot]!.set(sole.x, sole.z, t, 1.5);
          slot = (slot + 1) % HITS;
          cue("splash", under ? 1 : .6, clamp(sole.x / 14, -.7, .7));
        }
      }
      src[i]!.set(sole.x, sole.z, (.5 + brace) * deep, .13 + .10 * deep);
    });
    const spread = clamp((arrival - TOUCH + .02) / (1.02 - TOUCH));
    shared.uLand.value.set(3.2 + 15 * Math.pow(spread, .8), arrival < 1 ? Math.min(1, spread * 9) * Math.pow(1 - spread, 1.3) : 0);
    const climbing = ramp(p, .905, .93);
    drive.set(high ? 0 : climbing + .32 * (1 - ramp(arrival, .30, .5)), climbing + .5 * (1 - ramp(arrival, .3, .8)));

    // lamp: stutters on, warms, holds bright in fear
    const st = p > 0.115 && p < 0.16 ? (Math.sin(t * 34) * Math.sin(t * 13.7) > -0.15 ? 1 : 0.12) : 1;
    const target = wake * st * (1 + dread * 0.7);
    lampLevel += (target - lampLevel) * (1 - Math.exp(-dt * 22));
    for (const m of lamps) m.emissiveIntensity = lampLevel * 0.55;
    for (const m of visor) m.emissiveIntensity = 2.6 + Math.sin(t * 2.1) * 0.35 + dread * 1.6;
    lamp.position.set(0, 2.4 + lift, 1.6);
    lamp.intensity = lampLevel * 3;
    burn.position.set(0, lift - 1.1, 0);
    burn.intensity = go * 105;
    hover.set((tier.post ? 1 : .6) * go * (.95 + .05 * Math.sin(t * 37)), go);
    wash.visible = shared.uWash.value > 0.01;
    sun.intensity = high ? 3.4 : 2.1 - shared.uStorm.value * 1.25;
    if (high) sun.position.copy(HIGH_SUN).multiplyScalar(25); else sun.position.set(-14, 12, -16);
    fill.intensity = high ? .35 : .75;
    scene.environmentIntensity = high ? lerp(.34, .55, ramp(entry, .6, 1)) : 1.05 - shared.uStorm.value * 0.35;
  }

  const hot = new THREE.Vector3();
  grade.movers = [{ body: probe, r: 8 }];
  grade.reach = 0.6;
  grade.sun = shared.uSun.value;
  let W = 1, H = 1, tick = 0, blank = false;
  /** Shots that travel with what they film. */
  function follow(portrait: number) {
    if (take === -5) {
      // following it out over the edge of the planet
      const k = entry / FACING, y = probe.position.y;
      cam.position.set(lerp(-9.5, -7.6, k), y + lerp(5.6, 4.0, k), lerp(-17.5, -14.5, k) - 9 * portrait);
      cam.lookAt(v1.set(lerp(3.4, 2.2, k) * (1 - .7 * portrait), y + lerp(.6, -.4, k), 8));
      cam.fov = 44 + 10 * portrait;
      cam.updateProjectionMatrix();
    } else if (take === -4) {
      // ahead of it, looking back up as the air begins to burn
      const k = (entry - FACING) / (1 - FACING), y = probe.position.y;
      cam.position.set(lerp(11.5, 7.6, k), y + lerp(-1.2, .4, k), lerp(14.5, 11.5, k) + 8 * portrait);
      cam.lookAt(v1.set(lerp(-1.4, -.4, k) * (1 - portrait), y + 1.5, -1.5));
      cam.rotateZ(lerp(.10, -.05, k));
      cam.fov = 44 + 10 * portrait;
      cam.updateProjectionMatrix();
    } else if (take === -3) {
      // over its shoulder as the cloud lets go: nothing below but water, all the way to the edge of the world
      const k = arrival / HULL, y = probe.position.y;
      cam.position.set(lerp(8.6, 6.4, k), y + lerp(5.4, 4.2, k), lerp(-13.5, -11.5, k) - 8 * portrait);
      cam.lookAt(v1.set(lerp(-1.6, -.8, k) * (1 - portrait), y + lerp(.6, .5, k), 7 - 6 * portrait));
      cam.rotateZ(lerp(.16, -.02, k * k * (3 - 2 * k)));
      cam.fov = 46 + 10 * portrait;
      cam.updateProjectionMatrix();
    } else if (take === -2) {
      // carried down beneath it while the legs unfold
      const k = (arrival - HULL) / (UNDER - HULL), y = probe.position.y;
      cam.position.set(lerp(5.6, 7.4, k), Math.max(.5, y - lerp(2.0, 1.5, k)), lerp(3.4, 5.6, k) + 5 * portrait);
      cam.lookAt(v1.set(lerp(-.4, .2, k), y + lerp(.35, .7, k), lerp(-1.8, -1.0, k)));
      cam.rotateZ(lerp(-.10, 0, k));
      cam.fov = 48 + 10 * portrait;
      cam.updateProjectionMatrix();
    } else if (take === 1) {
      // knee-deep beside the companion, close enough for the spray to reach us
      const k = (p - CUTS[0]) / (CUTS[1] - CUTS[0]), far = 1 + 0.55 * portrait;
      cam.position.set(buddyPos.x + lerp(2.3, -1.4, k) * far, lerp(0.5, 0.85, k), buddyPos.z + lerp(4.3, 5.6, k) * far);
      cam.lookAt(v1.set(buddyPos.x + 0.1, lerp(0.72, 1.0, k), buddyPos.z));
    } else if (take === 5) {
      // over the shoulder of the wave: the ship climbs the face and clears the crest
      const k = clamp((p - CUTS[4]) / 0.040), y = probe.position.y;
      cam.position.set(lerp(-52, -40, k), y + lerp(20, 34, k), lerp(74, 62, k) * (1 + 0.3 * portrait));
      cam.lookAt(v1.set(lerp(-16, -9, k), y + lerp(30, 12, k) + 30 * ramp(p, 0.968, 1), -14));
      cam.rotateZ(lerp(.10, .03, k));
      cam.fov = lerp(52, 46, k) + 10 * portrait;
      cam.updateProjectionMatrix();
    } else if (take === 3) cam.rotateY(-0.2 * portrait);
    else return;
    cam.updateMatrixWorld();
  }
  function mirror() {
    // reflect the camera through y = 0 and draw only solid objects
    cam.updateMatrixWorld();
    mirCam.matrixWorld.copy(cam.matrixWorld).premultiply(flip);
    mirCam.matrixWorldInverse.copy(mirCam.matrixWorld).invert();
    mirCam.projectionMatrix.copy(cam.projectionMatrix);
    mirCam.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    mirMat.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    mirMat.multiply(mirCam.projectionMatrix).multiply(mirCam.matrixWorldInverse);
    const vis = [dome.visible, sea.visible, wash.visible, crest.visible, rush.visible];
    dome.visible = sea.visible = wash.visible = crest.visible = rush.visible = splash.visible = false;
    const auto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.clippingPlanes = clip;
    renderer.setRenderTarget(mirRT);
    renderer.setClearColor(0, 0);
    renderer.clear();
    // mirrored view flips winding
    const gl = renderer.getContext();
    gl.frontFace(gl.CW);
    renderer.render(scene, mirCam);
    gl.frontFace(gl.CCW);
    renderer.clippingPlanes = open;
    renderer.shadowMap.autoUpdate = auto;
    renderer.setRenderTarget(null);
    [dome.visible, sea.visible, wash.visible, crest.visible, rush.visible] = vis as [boolean, boolean, boolean, boolean, boolean];
    splash.visible = true;
  }

  renderer.shadowMap.enabled = tier.name === "high";
  renderer.shadowMap.type = THREE.PCFShadowMap;

  return {
    load,
    setProgress(x) {
      const down = clamp(x / DESCENT);
      entry = clamp(down / ENTRY);
      arrival = clamp((down - ENTRY) / (1 - ENTRY));
      p = surfaceTime(x);
    },
    resize(w, h) {
      W = w;
      H = h;
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      grade.resize(w, h);
      const reflectionScale = tier.name === "low" ? 0.3 : 0.5;
      mirRT.setSize(Math.max(1, Math.round(w * tier.dpr * reflectionScale)), Math.max(1, Math.round(h * tier.dpr * reflectionScale)));
    },
    frame(dt, t) {
      pointer.step(dt);
      shared.uT.value = t;
      pose(dt, t);
      const next = entry < FACING ? -5 : entry < 1 ? -4 : arrival < HULL ? -3 : arrival < UNDER ? -2 : CUTS.filter((c) => p > c).length;
      if (next !== take) {
        take = next;
        grade.cut();
      }
      const calm = 1 - ramp(p, 0.9, 0.95);
      // The wave keeps its first-edit camera: full handheld sway and ground shake.
      const d = drift(t, lerp(0.002, 0.0045, ramp(p, 0.62, 0.7)) * calm);
      const quake = ramp(p, 0.72, 0.87) * (1 - ramp(p, 0.93, 0.96)) * 0.0022;
      rail.apply(cam, p + arrival - 1, {
        x: d.x - pointer.x * 0.018 * calm + quake * Math.sin(t * 23) * Math.sin(t * 3.1),
        y: d.y - pointer.y * 0.01 * calm + quake * Math.sin(t * 29 + 1),
      });
      // Reframe the walking pair for narrow gates, preserving the horizon.
      const portrait = clamp((1 - cam.aspect) / 0.5);
      if (portrait > 0) {
        const follow = take === 2 ? portrait * (1 - ramp(p, 0.53, 0.59)) : 0;
        const target = v1.set(0,1.4,0).lerp(buddyPos,.38).applyMatrix4(cam.matrixWorldInverse);
        cam.translateZ(19 * follow + 7 * portrait * window4(p, 0.08, 0.16, 0.31, 0.385));
        cam.rotateY(-Math.atan2(target.x, Math.max(1, -target.z)) * follow * .93);
        cam.fov += 10 * portrait * window4(p, 0.08, 0.16, 0.51, 0.66);
      }
      follow(portrait);
      if (arrival < 1 && take >= 0) {
        cam.position.y += probe.position.y;
      }
      if (take >= 0) cam.translateZ(11 * portrait * (1 - ramp(p, .07, .16)));
      if (take === 1 || take === 5) {
        cam.rotateY(d.x * 1.6);
        cam.rotateX(d.y * 1.6);
      }
      // engines at full: the lens opens and the ground shakes, then both let go as it climbs
      const blast = Math.max(window4(p, 0.878, 0.905, 0.92, 0.965), .62 * shared.uHeat.value), s = shake(t, blast, 0.006);
      cam.rotateY(s.x);
      cam.rotateX(s.y);
      punch(cam, 3 * window4(p, 0.885, 0.905, 0.915, 0.95), s.roll);
      cam.updateMatrixWorld();
      offset(cam, W, H, shift(p));
      grade.haze(0, cam, hot.set(0, probe.position.y - 0.6, -3.9), [3.0, shared.uEngine.value * 1.6]);
      grade.haze(1, cam, hot.set(0, probe.position.y - 0.6, 2.4), [3.0, shared.uEngine.value * 1.6]);
      grade.shine(cam, shared.uSun.value, 0.02 * (1 - shared.uStorm.value), 0.02 * (1 - shared.uStorm.value));
      sea.position.set(cam.position.x, 0, cam.position.z);
      // from here the wave fills the frame and hides all of the sea behind and below it
      sea.visible = p < 0.942 && entry >= 1;

      if (p < 0.974 && tick++ % 3 === 0) {
        const tm = renderer.toneMapping;
        renderer.toneMapping = THREE.NoToneMapping;
        renderer.setRenderTarget(skyRT);
        renderer.render(skyScene, ortho);
        renderer.toneMapping = tm;
      }
      if (sea.visible && probe.position.y < 34) {
        mirror();
        blank = false;
      } else if (sea.visible && !blank) {
        // from this high no reflection of the craft reaches us: empty it once and leave it
        renderer.setRenderTarget(mirRT);
        renderer.setClearColor(0, 0);
        renderer.clear();
        renderer.setRenderTarget(null);
        blank = true;
      }

      const g = grade.u;
      const white = (entry < 1 ? ramp(entry, .88, 1) : 1-ramp(arrival,0,.13))*.94 + ramp(p, 0.966, 0.985);
      const black = -0.36 * ramp(p, 0.965, 1); // out through the top of the cloud, into the white the next world opens in
      (g.uFadeColor!.value as THREE.Color).setRGB(lerp(0.42 * (1 - black), 0.60, arrival < 1 ? 1 : 0), lerp(0.47 * (1 - black), 0.62, arrival < 1 ? 1 : 0), lerp(0.5 * (1 - black), 0.62, arrival < 1 ? 1 : 0));
      g.uFade!.value = clamp(Math.max(white, black));
      g.uExposure!.value = 1.02 - shared.uStorm.value * 0.1;
      g.uBloom!.value = 0.22 + go2(p) * 0.25;
      g.uVignette!.value = 0.4 + shared.uStorm.value * 0.22;
      g.uSat!.value = 0.96 - shared.uStorm.value * 0.14;
      (g.uLift!.value as THREE.Color).setRGB(0.002, 0.006, 0.009);
      g.uFocus!.value = cam.position.distanceTo(v1.set(0, 1.7 + probe.position.y, 2.5));
      // held on the companion, then pulled slowly to what stands on the horizon
      const track = take === 1 ? 1 : take === 2 ? 1 - ramp(p, 0.53, 0.6) : 0;
      const depth = -v1.copy(buddyPos).applyMatrix4(cam.matrixWorldInverse).z;
      g.uFocus!.value = lerp(g.uFocus!.value, Math.max(depth, 1), track);
      g.uGrain!.value = 0.006;
      g.uAperture!.value = take === 1 ? 0.55 : 0.35 * window4(p, 0.15, 0.24, 0.5, 0.6);
      grade.render(scene, cam, t);
    },
    dispose() {
      pointer.dispose();
      planes([]);
      skyRT.dispose();
      mirRT.dispose();
      skyBake.geometry.dispose();
      retire(renderer, skyBake.material as THREE.Material);
      grade.dispose();
      disposeAll(renderer, scene);
    },
  };
};

/** Three nested open sheets: around the hull in x, away from it in y, and which sheet in z. */
function wakeSheet() {
  const at: number[] = [], index: number[] = [], round = 64, along = 18;
  for (let k = 0; k < 3; k++) for (let i = 0; i <= along; i++) for (let j = 0; j <= round; j++) {
    at.push(j / round * Math.PI * 2, i / along, k);
    if (i < along && j < round) {
      const o = k * (along + 1) * (round + 1) + i * (round + 1) + j;
      index.push(o, o + 1, o + round + 1, o + 1, o + round + 2, o + round + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  return g;
}

const go2 = (p: number) => ramp(p, 0.875, 0.915);
