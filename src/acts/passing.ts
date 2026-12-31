/** Saturn by itself first. Then the ship, a grain of light, crosses beneath
 * the rings and leaves round the night side. */
import * as THREE from "three";
import { SATURN_LEG, type ActFactory } from "@/stage/types";
import { loadEndurance } from "./endurance";
import { R, buildSaturn } from "./saturn";
import { spin } from "./spin";
import { Grade, NOISE, STARS, clamp, disposeAll, eachMesh, lerp, lightFrom, loadLocal, loadTexture, makeRenderer } from "./kit";

/** Scroll marks of the two cuts. */
const CLOSE = .5 * SATURN_LEG;
/** The sun stands 17 degrees above the plane of the rings. */
const SUN = new THREE.Vector3(-Math.cos(.30),Math.sin(.30),0);
const TONE = "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n";

export const createSaturn: ActFactory = (canvas,tier) => {
  const renderer = makeRenderer(canvas,tier), grade = new Grade(renderer,tier);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(34,1,.5,6000);
  const gate = new THREE.Vector2(), look = { value: new THREE.Matrix3() }, dim = { value: .16 };
  const film = "varying vec2 film; void main(){ film = position.xy; gl_Position = vec4(film, 1., 1.); }";

  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2,2), new THREE.ShaderMaterial({
    uniforms: { gate: { value: gate }, look, dim }, depthWrite: false, vertexShader: film,
    fragmentShader: `#define OCT 3
      ${NOISE}${STARS} varying vec2 film; uniform vec2 gate; uniform mat3 look; uniform float dim;
      void main(){ vec3 d = look * normalize(vec3(film * gate, -1.));
        gl_FragColor = vec4(vec3(.0007,.0008,.0010) + vec3(.92,.95,1.) * (.42 * star(d, 74.) * dim + .26 * star(d.zxy, 150.) * dim), 1.); ${TONE} }`,
  }));
  sky.frustumCulled = false;
  sky.renderOrder = 10;

  // The sun as a lens sees it: a small star with short points, and its ghosts strung out across the picture.
  const flare = { gate: { value: gate }, at: { value: new THREE.Vector2() }, go: { value: 0 } };
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(2,2), new THREE.ShaderMaterial({
    uniforms: flare, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, vertexShader: film,
    fragmentShader: `#define OCT 3
      ${NOISE} varying vec2 film; uniform vec2 gate, at; uniform float go;
      float soft(vec2 q, vec2 c, float r){ vec2 d = (q - c) / r; return exp(-dot(d, d)); }
      void main(){
        // everything in half-heights of the frame
        vec2 k = vec2(gate.x / gate.y, 1.), q = film * k, s = at * k, d = q - s; float r = length(d), a = atan(d.y, d.x);
        vec3 c = vec3(1.,.95,.80) * (exp(-r * r * 9000.) * 34. + .010 / (r * 9. + .03) * exp(-r * 13.));
        c += vec3(1.,.95,.82) * exp(-r * 40.) * (.35 + 2.2 * pow(abs(cos(a * 4. + .3)), 30.) + 1.2 * pow(abs(cos(a * 3. - .5)), 60.));
        // ghosts lie on the line from the sun through the middle of the lens
        vec2 g = q - s, line = -s; float turn = .052; line = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * line;
        c += vec3(.030,.075,.24) * soft(g, line * .47, .062) * .5 + vec3(.04,.08,.16) * smoothstep(.040, .034, length(g - line * .47)) * .22;
        c += vec3(.20,.42,.40) * soft(g, line * .40, .009) * .6 + vec3(.16,.22,.10) * soft(g, line * .61, .022) * .35;
        c += vec3(.34,.10,.09) * (soft(g, line * .70, .045) + soft(g, line * .83, .03)) * .22;
        c += vec3(1.6,.30,.07) * soft(g, line * 1.62, .022) + vec3(.55,.05,.02) * soft(g, line * 1.62, .05) * .5;
        float ring = length((g - line * 1.96) * vec2(1.18, 1.)), wob = .02 * vn(vec2(a * 3., 1.));
        c += vec3(.16,.050,.055) * exp(-pow((ring - .235 - wob) / .045, 2.)) * .13 + vec3(.012,.020,.085) * exp(-pow((ring - .16) / .06, 2.)) * .15;
        gl_FragColor = vec4(c * go, 1.); ${TONE} }`,
  }));
  glass.frustumCulled = false;
  glass.renderOrder = 30;

  // From here the ship is less than a pixel across: one bright grain that flickers as its panels turn.
  const speck = { size: { value: 3 }, glow: { value: 1 } };
  const dot = new THREE.Points(new THREE.BufferGeometry().setAttribute("position",new THREE.BufferAttribute(new Float32Array(3),3)), new THREE.ShaderMaterial({
    uniforms: speck, transparent: true, depthWrite: false,
    vertexShader: "uniform float size; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = size * 4.; }",
    fragmentShader: `uniform float glow; void main(){ float r = length(gl_PointCoord * 2. - 1.); float a = smoothstep(.32, .16, r) + .10 * pow(max(0., 1. - r), 3.); gl_FragColor = vec4(vec3(2.1,2.0,1.85) * glow, a); ${TONE} }`,
  }));
  dot.frustumCulled = false;
  dot.renderOrder = 20;

  // The ship itself, a few dozen pixels of turning wheel against a planet that fills the sky.
  const craft = new THREE.Group(), day = new THREE.DirectionalLight(0xfff1dc,4.2), rest = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.3,.75,.1,"YXZ"));
  let wheel: THREE.Group | undefined;
  day.position.copy(SUN);
  scene.add(craft,day);
  /** Where on the film, and how much of the picture's height it takes. */
  const place = (x: number, y: number, tall: number) => {
    dot.position.set(x*gate.x,y*gate.y,-1).multiplyScalar(45).applyMatrix4(cam.matrixWorld);
    dot.visible = !wheel;
    craft.visible = !!wheel;
    craft.position.copy(dot.position);
    craft.quaternion.multiplyQuaternions(cam.quaternion,rest);
    craft.scale.setScalar(tall*2*45*gate.y/48);
    if (wheel) wheel.rotation.z = spin();
  };

  scene.add(sky,glass,dot);
  let planet: ReturnType<typeof buildSaturn> | undefined, p = 0, pixels = 720, take = -1, narrow = 0;
  const at = new THREE.Vector3();
  const lens = (fov: number) => {
    if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
    const half = Math.tan(THREE.MathUtils.degToRad(fov/2));
    gate.set(half*cam.aspect,half);
  };
  return {
    async load(report) {
      const assets = Promise.all([loadLocal("saturn"),
        ...["saturn-atlas.webp","saturn-bump.webp","bands.png","enceladus.webp"].map(f => loadTexture(`/models/local/${f}`, f !== "saturn-bump.webp").catch(() => null))] as const);
      grade.prepare(scene,cam);
      const [saturn,atlas,bump,bands,moon] = await assets;
      wheel = await loadEndurance(tier).catch(() => undefined);
      if (wheel) craft.add(wheel);
      if (saturn && atlas && bands) {
        planet = buildSaturn(saturn.model,{ atlas, bump: bump ?? null, bands, moon: moon ?? null },SUN,tier);
        planet.moon.position.set(-150,-96,-430);
        planet.moon.scale.setScalar(4);
        scene.add(planet.root);
      }
      const around = new THREE.Scene(), ball = (c: number, k: number, x: number, y: number, z: number, r: number) => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(r,24,16),new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) }));
        m.position.set(x,y,z);
        around.add(m);
      };
      ball(0xfff1da,22,-30,18,20,3);
      ball(0xd9bd8a,.35,30,-14,-30,16);
      await lightFrom(renderer,scene,around,.02);
      eachMesh(around,(m,mat) => { m.geometry.dispose(); mat.dispose(); });
      scene.environmentIntensity = .5;
      grade.u.uGrain!.value = .010;
      grade.u.uVignette!.value = .30;
      if (planet) planet.root.visible = true;
      await grade.warm(scene,cam);
      report(1);
    },
    setProgress(x) { p = x; },
    resize(w,h) {
      renderer.setSize(w,h,false);
      grade.resize(w,h);
      pixels = h*tier.dpr;
      cam.aspect = w/h;
      narrow = clamp((1.25-cam.aspect)/.75);
      cam.updateProjectionMatrix();
    },
    frame(_dt,t) {
      const next = p < CLOSE ? 0 : p < SATURN_LEG ? 1 : 2;
      if (next !== take) { take = next; grade.cut(); }
      if (planet) { planet.update(p*.4+t*.0006,take === 1 ? 1 : take === 2 ? .75 : 0); }
      if (take === 0) dot.visible = craft.visible = false;
      glass.visible = take === 0;
      if (take === 0) {
        // Saturn alone. We drift along the night side, and the crescent thins.
        const k = p / CLOSE, a = lerp(1.12,.96,k), rise = lerp(.150,.185,k), far = lerp(9.6,8.2,k)*(1+.20*narrow);
        lens(lerp(34,58,narrow));
        cam.position.set(Math.cos(rise)*Math.cos(a),-Math.sin(rise),Math.cos(rise)*Math.sin(a)).multiplyScalar(R*far);
        cam.lookAt(0,0,0);
        cam.rotateY(lerp(.175,.150,k)*(1-.8*narrow)); // a tall screen has room for the planet only in the middle
        cam.rotateZ(-.085);
        cam.updateMatrixWorld();
        // the lens keeps the sun in the picture, a little nearer to the planet than it would stand
        flare.at.value.set(lerp(-.45,-.40,k)*lerp(1,1.35,narrow),lerp(.29,.33,k));
        flare.go.value = .92+.08*Math.sin(t*1.7);
      } else if (take === 1) {
        // Just beneath the rings, over the line where day ends: the lit sheet slopes across the top, its shadow bands the bottom.
        const k = (p - CLOSE) / (SATURN_LEG - CLOSE);
        lens(lerp(23.5,42,narrow));
        const a = lerp(-.03,.10,k), near = lerp(2.22,2.17,k);
        cam.position.set(Math.sin(a)*near,lerp(-.062,-.057,k),Math.cos(a)*near).multiplyScalar(R);
        at.set(lerp(-.06,.04,k),lerp(-.176,-.168,k),0).multiplyScalar(R);
        cam.lookAt(at);
        cam.rotateZ(.05);
        cam.updateMatrixWorld();
        const wide = Math.min(1,cam.aspect/1.4);
        place(lerp(-.44,.36,k)*wide,lerp(.10,-.16,k),lerp(.020,.036,k));
        speck.size.value = lerp(.0024,.0040,k)*pixels;
        speck.glow.value = .85+.3*Math.sin(t*2.1)*Math.sin(t*.9);
      } else {
        // Round onto the night side. The planet is a wall with one lit corner, its rings swing out beneath, and the ship heads away.
        const k = (p - SATURN_LEG) / (1 - SATURN_LEG), a = lerp(-.36,-.24,k), rise = lerp(.17,.13,k), far = lerp(1.80,1.92,k)*(1+.25*narrow);
        lens(lerp(40,56,narrow));
        cam.position.set(Math.sin(a)*Math.cos(rise),Math.sin(rise),Math.cos(a)*Math.cos(rise)).multiplyScalar(R*far);
        cam.lookAt(0,0,0);
        cam.rotateY(-lerp(.36,.42,k)*(1-.5*narrow));
        cam.rotateX(lerp(.02,.05,k));
        cam.rotateZ(.20);
        cam.updateMatrixWorld();
        place(lerp(.42,.66,k),lerp(.02,-.13,k),lerp(.085,.026,Math.sqrt(k)));
        speck.size.value = lerp(.0052,.0030,k)*pixels;
        speck.glow.value = .85+.3*Math.sin(t*2.1)*Math.sin(t*.9);
      }
      look.value.setFromMatrix4(cam.matrixWorld);
      grade.u.uBloom!.value = take === 0 ? .16 : .06;
      grade.u.uFade!.value = 0;
      grade.render(scene,cam,t);
    },
    dispose() { grade.dispose(); disposeAll(renderer,scene); },
  };
};
