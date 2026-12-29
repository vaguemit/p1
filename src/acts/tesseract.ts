/** Act 3b. Through the Tesseract lattice, through the gap in the bookshelf, into the bedroom. */
import * as THREE from "three";
import type { ActFactory } from "@/stage/types";
import { Grade, Pointer, Rail, clamp, disposeAll, drift, eachMesh, lerp, loadModel, makeRenderer, offset, ramp, rng, steps, window4 } from "./kit";

export const createTesseract: ActFactory = (canvas, tier) => {
  const renderer = makeRenderer(canvas, tier);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020204);
  const cam = new THREE.PerspectiveCamera(50, 1, 0.03, 140);
  const grade = new Grade(renderer, tier);
  // the room is lit by its baked light, so only the closest corners need closing in
  grade.reach = 0.22;
  grade.u.uOcclude!.value = 0.55;
  const pointer = new Pointer();
  let p = 0, W = 1, H = 1;

  // dust that hangs in the void and in the sunlit room
  const N = Math.round(900 * tier.density);
  const r = rng(12), pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const room = i % 3 === 0;
    pos[i * 3] = (r() - 0.5) * (room ? 4.4 : 11);
    pos[i * 3 + 1] = room ? r() * 2.6 : -2.5 + r() * 7;
    pos[i * 3 + 2] = room ? (r() - 0.5) * 4.2 : -2.8 - r() * 13;
    seed[i] = r();
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  dustGeo.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
  const dustMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uPx: { value: 1 } },
    vertexShader: `attribute float seed; uniform float uT, uPx; varying float vA;
      void main(){ vec3 q = position + vec3(sin(uT*.13+seed*40.), sin(uT*.09+seed*70.), cos(uT*.11+seed*90.)) * .16;
        vec4 m = modelViewMatrix * vec4(q, 1.); float d = -m.z;
        vA = smoothstep(.25,.9,d) * smoothstep(9.,3.,d) * (.25 + .75 * pow(.5+.5*sin(uT*.6+seed*60.), 3.));
        gl_PointSize = clamp((.006 + .01 * seed) * uPx / d, 1., 14.); gl_Position = projectionMatrix * m; }`,
    fragmentShader: `varying float vA; void main(){ float a = smoothstep(.5, .0, length(gl_PointCoord - .5)); gl_FragColor = vec4(vec3(1.,.82,.55) * .55, a * vA * .6); }`,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  scene.add(dust);

  const env: THREE.MeshBasicMaterial[] = [];
  const room: THREE.MeshBasicMaterial[] = [];

  // One unbroken move: lattice, gap in the shelf, room, then the three points in order.
  // The last three stops are the camera positions already placed in the 3D viewer.
  const rail = new Rail([
    { p: 0.0, pos: [3.2, 3.6, -15.6], at: [0.6, 1.9, -6], fov: 66, roll: 0.22 },
    { p: 0.14, pos: [1.2, 2.1, -11.2], at: [0.3, 1.5, -3], fov: 62, roll: 0.07 },
    { p: 0.29, pos: [0.23, 1.38, -3.7], at: [0.22, 1.37, 0], fov: 54 },
    { p: 0.35, pos: [0.23, 1.38, -2.62], at: [0.16, 1.37, 0.6], fov: 54 },
    { p: 0.42, pos: [0.12, 1.4, -1.35], at: [-0.25, 1.34, 1.8], fov: 54 },
    { p: 0.49, pos: [-0.02, 1.46, 0.2], at: [-1.95, 1.3, 1.15], fov: 53 },
    { p: 0.58, pos: [0.15, 1.48, 1.1], at: [-1.55, 1.25, -0.15], fov: 52 },
    { p: 0.615, pos: [0.13, 1.48, 1.07], at: [-1.53, 1.25, -0.17], fov: 51 },
    { p: 0.75, pos: [-0.15, 1.44, 0.35], at: [0, 1.35, -2.2], fov: 52 },
    { p: 0.79, pos: [-0.14, 1.44, 0.3], at: [0.01, 1.35, -2.2], fov: 51 },
    { p: 0.94, pos: [-0.75, 1.54, 1.15], at: [1.22, 1.08, 0.15], fov: 52 },
    { p: 1.0, pos: [-0.72, 1.54, 1.13], at: [1.22, 1.08, 0.15], fov: 51 },
  ]);
  const shift = steps([[0, 0], [0.5, 0], [0.58, -0.06], [0.615, -0.06], [0.75, 0.12], [0.79, 0.12], [0.94, -0.13], [1, -0.13]]);

  // markers from the viewer
  const POINT = [
    { at: new THREE.Vector3(-1.55, 1.32, -0.15), color: 0x60a5fa },
    { at: new THREE.Vector3(0.0, 1.42, -1.9), color: 0xd4af37 },
    { at: new THREE.Vector3(1.22, 1.32, 0.15), color: 0x4ade80 },
  ];
  const ball = new THREE.SphereGeometry(0.03, 20, 14), halo = new THREE.RingGeometry(0.052, 0.06, 40);
  const marks = POINT.map((q) => {
    const g = new THREE.Group();
    const m = new THREE.MeshBasicMaterial({ color: q.color, transparent: true });
    const h = new THREE.MeshBasicMaterial({ color: q.color, transparent: true, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false });
    g.add(new THREE.Mesh(ball, m), new THREE.Mesh(halo, h));
    g.position.copy(q.at);
    scene.add(g);
    return { g, m, h };
  });
  const pins = POINT.map(() => ({ x: 0, y: 0, a: 0 }));
  const v = new THREE.Vector3();

  return {
    async load(onProgress) {
      const m = await loadModel("tesseract");
      onProgress(0.8);
      eachMesh(m, (mesh, mat) => {
        const b = mat as unknown as THREE.MeshBasicMaterial;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        if (b.map) b.map.anisotropy = 8;
        ((mesh.name || mesh.parent!.name).startsWith("tess") ? env : room).push(b);
      });
      scene.add(m);
      await grade.warm(scene, cam);
      onProgress(1);
    },
    pins: () => pins,
    setProgress: (x) => (p = x),
    resize(w, h) {
      W = w;
      H = h;
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      grade.resize(w, h);
      dustMat.uniforms.uPx!.value = h * tier.dpr;
    },
    frame(dt, t) {
      pointer.step(dt);
      dustMat.uniforms.uT!.value = t;
      const d = drift(t, lerp(0.01, 0.004, ramp(p, 0.25, 0.5)));
      rail.apply(cam, p, { x: d.x - pointer.x * 0.05, y: d.y - pointer.y * 0.03 });
      const s = shift(p);
      offset(cam, W, H, s);
      // lattice cools and dims as the room takes over; the room itself warms from memory to daylight
      const inside = ramp(p, 0.3, 0.5);
      for (const m of env) m.color.setScalar(lerp(1.25, 0.8, inside));
      for (const m of room) m.color.setRGB(lerp(0.9, 1.75, inside), lerp(0.9, 1.6, inside), lerp(0.95, 1.42, inside));
      marks.forEach((k, i) => {
        const near = k.g.position.distanceTo(cam.position);
        const a = ramp(p, 0.42, 0.48) * ramp(near, 0.35, 0.8);
        k.g.visible = a > 0.01;
        k.m.opacity = a;
        k.h.opacity = a * 0.7;
        k.g.position.y = POINT[i]!.at.y + Math.sin(t * 1.8 + i * 1.7) * 0.018;
        k.g.children[1]!.quaternion.copy(cam.quaternion);
        k.g.children[1]!.scale.setScalar(1 + 0.14 * Math.sin(t * 2.4 + i));
        v.copy(k.g.position).project(cam);
        const pin = pins[i]!;
        pin.x = (v.x * 0.5 + 0.5) * W;
        pin.y = (-v.y * 0.5 + 0.5) * H;
        pin.a = v.z < 1 && Math.abs(v.x) < 0.96 && Math.abs(v.y) < 0.86 ? a : 0;
      });
      const g = grade.u;
      g.uGrain!.value = 0.005;
      g.uFade!.value = clamp(1 - ramp(p, 0, 0.045));
      g.uBloom!.value = 0.34;
      g.uVignette!.value = 0.5;
      // the squeeze through the shelf: a short streak toward the gap
      g.uStreak!.value = 0.09 * window4(p, 0.31, 0.355, 0.36, 0.41);
      g.uFocus!.value = 1.9;
      g.uAperture!.value = 0.5 * window4(p, 0.5, 0.56, 0.99, 1.2);
      grade.render(scene, cam, t);
    },
    dispose() {
      pointer.dispose();
      grade.dispose();
      disposeAll(renderer, scene);
    },
  };
};
