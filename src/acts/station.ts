/** The ring station, on its own light transparent canvas in front of the black hole. */
import * as THREE from "three";
import type { ActFactory } from "@/stage/types";
import { spin } from "./spin";
import { clamp, disposeAll, eachMesh, lerp, lightFrom, loadLocal, makeRenderer, ramp, retire, rng, warmUp, window4 } from "./kit";

/** Scroll marks of the fall: leaves its orbit, crosses the edge of the shadow, is gone. */
export const FALL = { from: 0.355, edge: 0.665, gone: 0.72 };
/** Middle of the dark region above the disk, in half-frame heights. */
const HOLE = { x: 0, y: 0.15 };

export const createStation: ActFactory = (canvas, tier) => {
  const renderer = makeRenderer(canvas, tier, { alpha: true, antialias: true });
  renderer.setPixelRatio(tier.name === "low" ? 0.68 : tier.dpr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0, 0);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(32, 1, 1, 18000);
  // the disk is the only light out here: warm from the hole's side, almost nothing from ours
  const disk = new THREE.DirectionalLight(0xffce96, 3.2);
  const low = new THREE.DirectionalLight(0xff7a3a, 0.8);
  const stars = new THREE.DirectionalLight(0x7f9ccc, 0.14);
  low.position.set(0.4, -1, -0.6);
  stars.position.set(-0.5, 0.6, 1);
  scene.add(disk, low, stars, new THREE.AmbientLight(0x23304a, 0.14));
  // rig places the ship; tide stretches it along the line to the hole; craft holds its attitude
  const rig = new THREE.Group(), tide = new THREE.Group(), untwist = new THREE.Group(), craft = new THREE.Group();
  scene.add(rig);
  rig.add(tide);
  tide.add(untwist);
  untwist.add(craft);
  const TAN = Math.tan((16 * Math.PI) / 180);
  /** Where the ship is, in half-frame heights. d runs 0..1 from orbit to the edge of the shadow. */
  const route = (arc: number, d: number, narrow: number, out: THREE.Vector2) => {
    const x0 = (-.62 + 1.03 * arc) * narrow, y0 = .077 + .155 + .326 * Math.sin(arc * Math.PI) + .09 * arc - .20 * (1 - ramp(arc, 0, .30));
    if (d <= 0) return out.set(x0, y0);
    // One inward swing over the top of the hole. It stays outside the shadow until the end, then drops in once.
    const dx = x0 - HOLE.x, dy = y0 - HOLE.y, r0 = Math.hypot(dx, dy);
    const r = r0 * (1 - .62 * ramp(d, 0, .72)) * (1 - ramp(d, .60, 1)), a = Math.atan2(dy, dx) + 1.02 * Math.PI * Math.pow(d, 1.35);
    // The orbit is seen almost edge-on, so it is flattened like the disk.
    const flat = lerp(1, .62, ramp(d, 0, .5));
    return out.set(HOLE.x + Math.cos(a) * r, HOLE.y + Math.sin(a) * r * flat);
  };

  // Particles: loose ice and gas pulled off the hull, strung out ahead of and behind it on the same path.
  const COUNT = tier.name === "low" ? 160 : tier.name === "mid" ? 340 : 620;
  const seed = rng(71), seeds = Float32Array.from({ length: COUNT * 4 }, seed);
  const spots = new Float32Array(COUNT * 3), heat = new Float32Array(COUNT * 2);
  const debrisGeo = new THREE.BufferGeometry();
  debrisGeo.setAttribute("position", new THREE.BufferAttribute(spots, 3));
  debrisGeo.setAttribute("heat", new THREE.BufferAttribute(heat, 2));
  const debrisMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uPx: { value: 1 } },
    vertexShader: "attribute vec2 heat; uniform float uPx; varying vec2 vH; void main(){ vH = heat; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = uPx * (1.1 + 2.1 * fract(heat.y * 7.)); }",
    fragmentShader: "varying vec2 vH; void main(){ float r = length(gl_PointCoord * 2. - 1.); vec3 hot = mix(vec3(1.,.80,.52), vec3(.85,.16,.03), vH.y); gl_FragColor = vec4(hot, (1. - smoothstep(.25, 1., r)) * vH.x); }",
  });
  const debris = new THREE.Points(debrisGeo, debrisMat);
  debris.frustumCulled = false;
  scene.add(debris);
  const at = new THREE.Vector2(), mote = new THREE.Vector2();
  const warm = new THREE.Color(0xffce96), red = new THREE.Color(0xc02a08);
  let ring: THREE.Object3D | undefined, p = 0;
  return {
    async load() {
      const asset = await loadLocal("ring", "station");
      if (!asset) throw new Error("Station model unavailable");
      const m = asset.model;
      if (asset.supplied) {
        // Match the old station's 35.68 m ring, independent of axial docking arms.
        const bounds = new THREE.Box3().setFromObject(m);
        const size = bounds.getSize(new THREE.Vector3());
        m.position.sub(bounds.getCenter(new THREE.Vector3()));
        ring = new THREE.Group();
        ring.scale.setScalar(35.68 / Math.max(size.x, size.y));
        ring.add(m);
        craft.add(ring);
      } else {
        craft.add(m);
        ring = m.getObjectByName("ring");
      }
      eachMesh(m, (_, mat) => {
        if (mat.name === "lamp") mat.emissiveIntensity = 2.2;
        if (mat.map) mat.map.anisotropy = tier.name === "high" ? 8 : 2;
      });
      // tiny environment: a glowing band where the disk is, black elsewhere
      const s = new THREE.Scene();
      s.background = new THREE.Color(0x020306);
      const band = new THREE.Mesh(new THREE.TorusGeometry(10, 1.1, 8, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 4.6, 1.9) }));
      band.rotation.x = Math.PI / 2 + 0.1;
      band.position.z = -6;
      s.add(band);
      await lightFrom(renderer, scene, s, 0.03);
      scene.environmentIntensity = 0.26;
      band.geometry.dispose();
      retire(renderer, band.material as THREE.Material);
      renderer.compile(scene, cam);
      await warmUp(renderer, scene, cam);
    },
    setProgress: (x) => (p = x),
    resize(w, h) {
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      debrisMat.uniforms.uPx!.value = (h * renderer.getPixelRatio()) / 720;
    },
    frame(_dt, t) {
      // Follow the upper limb, then leave the orbit and spiral down into the shadow.
      // Coordinates in half-frame heights keep the endpoint fixed across aspect ratios.
      const arc = ramp(p, 0, .53);
      const d = clamp((p - FALL.from) / (FALL.edge - FALL.from));
      const inside = ramp(p, FALL.edge - .022, FALL.gone);
      const narrow = Math.min(1, cam.aspect / 1.38);
      route(arc, d, narrow, at);
      const rx = at.x - HOLE.x, ry = at.y - HOLE.y;
      // Still a readable ship at the edge; only past it does it dwindle to nothing.
      // It comes to us as a speck against the disk, passes close with the light behind it, and is drawn away.
      const near = window4(p, .035, .16, .20, .36);
      const radius = lerp(.026 + .33 * near + .124 * ramp(p, .16, .36), .062, ramp(d, .1, 1)) * (1 - .93 * inside) * narrow;
      const z = 17.84 / (TAN * Math.max(radius, .003));
      const frame = z * TAN;
      rig.position.set(at.x * frame, at.y * frame, -z);
      // Tides pull it long towards the hole and squeeze it across.
      const angle = Math.atan2(ry, rx), pull = 1 + 1.15 * Math.pow(d, 5) + 1.5 * inside;
      tide.rotation.z = angle;
      tide.scale.set(pull, 1 / Math.sqrt(pull), 1 / Math.sqrt(pull));
      untwist.rotation.z = -angle;
      craft.rotation.set(.26 + .75 * d, -.42 + .94 * arc - 1.1 * d, .28 - .55 * arc - 1.6 * d * d);
      if (ring) ring.rotation.z = spin();
      // Light climbing out of the well reddens and fades: a silhouette, then nothing.
      const sink = ramp(d, .62, 1);
      disk.color.copy(warm).lerp(red, sink);
      disk.position.set(-rx * 2, -ry * 2 - .1, lerp(-2.6, -.2, d));
      renderer.toneMappingExposure = (1 - .55 * sink) * (1 - inside);
      rig.visible = p < FALL.gone;

      const loose = ramp(d, .12, .4);
      debris.visible = loose > 0 && p < FALL.gone + .02;
      if (debris.visible) {
        const zd = 900, fd = zd * TAN;
        for (let i = 0; i < COUNT; i++) {
          const s0 = seeds[i * 4]!, s1 = seeds[i * 4 + 1]!, s2 = seeds[i * 4 + 2]!, s3 = seeds[i * 4 + 3]!;
          // most trails behind, some has already been drawn ahead
          const lag = s0 < .72 ? -.30 * s0 * loose : .22 * (s0 - .72) * loose;
          const q = clamp(d + lag + .5 * inside);
          route(arc, q, narrow, mote);
          const spread = (.012 + .055 * Math.abs(lag) * 4) * (1 - q * .75), w = s1 * 6.2832 + t * (.2 + s2 * .5);
          spots[i * 3] = (mote.x + Math.cos(w) * spread * s2) * fd;
          spots[i * 3 + 1] = (mote.y + Math.sin(w) * spread * s2 * .7) * fd;
          spots[i * 3 + 2] = -zd;
          heat[i * 2] = loose * (.18 + .5 * s3) * (1 - ramp(q, .9, 1)) * (1 - inside);
          heat[i * 2 + 1] = clamp(q * .7 + .3 * s3 * q);
        }
        debrisGeo.attributes.position!.needsUpdate = debrisGeo.attributes.heat!.needsUpdate = true;
      }
      renderer.render(scene, cam);
    },
    dispose() {
      disposeAll(renderer, scene);
    },
  };
};
