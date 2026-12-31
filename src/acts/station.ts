/**
 * The Endurance and the Ranger, on their own light transparent canvas in front of the black hole.
 * They arrive as one craft on one path. The Ranger slips off the front port, keeps the speed and the
 * turn it had, and burns down towards the hole; the Endurance burns the other way and climbs out past it.
 */
import * as THREE from "three";
import type { ActFactory } from "@/stage/types";
import { cue, passes } from "@/stage/cues";
import { DRIVE, PORT, loadEndurance } from "./endurance";
import { engines, type Nozzles } from "./plume";
import { AXLE, OUTLETS, STERN, loadRanger } from "./ranger";
import { spin } from "./spin";
import { clamp, disposeAll, eachMesh, lerp, lightFrom, loadLocal, makeRenderer, mapNoise, ramp, readyNoise, retire, rng, warmUp, window4 } from "./kit";

/** Scroll marks of the fall: the pull starts to show, the Ranger meets the edge of the shadow, is gone. */
export const FALL = { from: .50, edge: .735, gone: .80 };
/** The springs let go; the Ranger's engines light; the main drive lights. */
const FREE = .285, BURN = .445, LEAVE = .48;
/** Middle of the dark region above the disk, in half-frame heights. */
const HOLE = { x: 0, y: .12 };
const TAN = Math.tan((16 * Math.PI) / 180);

/** Scroll mark, then across and up in half-frame heights, then metres away. */
type Mark = readonly [p: number, x: number, y: number, far: number];
/** The one path they share, and where the Endurance goes from there. */
const SHARED: Mark[] = [[0, -.62, .10, 3300], [.06, -.55, .19, 1500], [.13, -.22, .40, 420], [.20, .22, .50, 190], [.27, .48, .47, 132], [.34, .58, .44, 122], [.42, .66, .45, 124], [.50, .78, .50, 142], [.58, .96, .59, 215], [.66, 1.12, .69, 430], [.74, 1.30, .92, 900], [.82, 1.46, 1.32, 1700]];
/** Where the Ranger's engines take it. Each step away is a larger share of the distance than the last. */
const DOWN: Mark[] = [[.30, .20, .42, 106], [.36, .16, .43, 103], [.42, .07, .43, 98], [.48, -.11, .40, 90], [.54, -.31, .32, 86], [.60, -.40, .21, 112], [.66, -.30, .12, 205], [.72, -.12, .09, 470], [.80, .03, .125, 1700], [.90, .04, .13, 4800]];

/** A smooth line through the marks, with no change of speed at any of them. Distance runs in ratios. */
function track(marks: Mark[]) {
  const v = marks.map(([, x, y, far]) => [x, y, Math.log(far)] as const), n = marks.length;
  const slope = v.map((_, i) => [0, 1, 2].map((c) => {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    return (v[b]![c]! - v[a]![c]!) / (marks[b]![0] - marks[a]![0]);
  }));
  return (p: number, narrow: number, deep: number, out: THREE.Vector3) => {
    const q = clamp(p, marks[0]![0], marks[n - 1]![0]);
    let i = 0;
    while (i < n - 2 && q > marks[i + 1]![0]) i++;
    const w = marks[i + 1]![0] - marks[i]![0], k = (q - marks[i]![0]) / w, k2 = k * k, k3 = k2 * k;
    const at = (c: number) => v[i]![c]! * (2 * k3 - 3 * k2 + 1) + v[i + 1]![c]! * (3 * k2 - 2 * k3) + w * (slope[i]![c]! * (k3 - 2 * k2 + k) + slope[i + 1]![c]! * (k3 - k2));
    return out.set(at(0) * narrow * TAN, at(1) * TAN, -1).multiplyScalar(Math.exp(at(2)) * deep);
  };
}
const smooth = (x: number) => { const k = clamp(x); return k * k * k * (k * (6 * k - 15) + 10); };
/** One cold-gas nozzle, blowing along its own -Z. */
const COLD: Nozzles = { at: [[0, 0, 0]], half: [.07, .07], long: 2.6, wide: 5, deep: .02, hot: 0xe8f0ff, cool: 0xaebfe0, power: .5 };

export const createStation: ActFactory = (canvas, tier) => {
  const renderer = makeRenderer(canvas, tier, { alpha: true, antialias: true });
  renderer.setPixelRatio(tier.name === "low" ? (tier.phone ? 1 : 0.68) : Math.min(tier.dpr, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0, 0);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(32, 1, 1, 18000);
  // the disk is the only light out here: warm from the hole's side, almost nothing from ours
  const disk = new THREE.DirectionalLight(0xfff0dc, 3.1);
  const low = new THREE.DirectionalLight(0xd9a468, 0.45);
  const stars = new THREE.DirectionalLight(0x8fa6cf, 0.34);
  low.position.set(0.4, -1, -0.6);
  stars.position.set(-0.5, 0.6, 1);
  scene.add(disk, low, stars, new THREE.AmbientLight(0x23304a, 0.14));
  // body is the Endurance. rig places the Ranger; tide stretches it along the line to the hole; craft holds its attitude
  const body = new THREE.Group(), ship = new THREE.Group();
  const rig = new THREE.Group(), tide = new THREE.Group(), untwist = new THREE.Group(), craft = new THREE.Group();
  scene.add(body, rig);
  body.add(ship);
  rig.add(tide);
  tide.add(untwist);
  untwist.add(craft);
  const shared = track(SHARED), down = track(DOWN);
  const uT = { value: 0 }, lamp = tier.name === "low" ? undefined : new THREE.PointLight(0xffffff, 0, 20, 1.7);
  if (lamp) scene.add(lamp);
  // no lens glow on this canvas to whiten the thin gas, so its colour is paler to begin with
  const stern = engines({ ...OUTLETS, cool: 0xa8b6d8, power: .6 }, uT, lamp), drive = engines({ ...DRIVE, cool: 0xa8b6d8, hot: 0xe6ecff, power: .6 }, uT, lamp);
  // small jets at the four corners turn it: nose and tail push opposite ways, then the other pair stops the turn
  const corners = ([[-1, 4.9], [1, -4.7], [1, 4.9], [-1, -4.7]] as const).map(([side, z]) => {
    const jet = engines(COLD, uT);
    jet.root.position.set(side * 1.25, 1.42, z);
    jet.root.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    return jet;
  });
  // The canvas is transparent. Light from the exhaust is added to what lies behind it and must not cover it.
  for (const e of [stern, drive, ...corners]) eachMesh(e.root, (_, mat) => {
    mat.blending = THREE.CustomBlending;
    mat.blendSrc = mat.blendDst = mat.blendDstAlpha = THREE.OneFactor;
    mat.blendSrcAlpha = THREE.ZeroFactor;
  });

  // Particles: loose ice and gas pulled off the hull, strung out ahead of and behind it on the same path.
  const COUNT = tier.name === "low" ? 160 : tier.name === "mid" ? 340 : 620;
  const seed = rng(71), seeds = Float32Array.from({ length: COUNT * 4 }, seed);
  const spots = new Float32Array(COUNT * 3), heat = new Float32Array(COUNT * 2);
  const debrisGeo = new THREE.BufferGeometry();
  debrisGeo.setAttribute("position", new THREE.BufferAttribute(spots, 3));
  debrisGeo.setAttribute("heat", new THREE.BufferAttribute(heat, 2));
  const debrisMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { uPx: { value: 1 } },
    vertexShader: "attribute vec2 heat; uniform float uPx; varying vec2 vH; void main(){ vH = heat; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = uPx * (1.1 + 2.1 * fract(heat.y * 7.)); }",
    fragmentShader: "varying vec2 vH; void main(){ float r = length(gl_PointCoord * 2. - 1.); vec3 hot = mix(vec3(1.,.86,.66), vec3(.9,.42,.16), vH.y); gl_FragColor = vec4(hot, (1. - smoothstep(.25, 1., r)) * vH.x); }",
  });
  const debris = new THREE.Points(debrisGeo, debrisMat);
  debris.frustumCulled = false;
  scene.add(debris);
  const mote = new THREE.Vector3(), here = new THREE.Vector3(), centre = new THREE.Vector3(), ahead = new THREE.Vector3(), axis = new THREE.Vector3();
  const held = new THREE.Quaternion(), swing = new THREE.Quaternion(), facing = new THREE.Quaternion(), pose = new THREE.Euler(0, 0, 0, "YXZ");
  const warm = new THREE.Color(0xfff0dc), red = new THREE.Color(0xc02a08);
  let p = 0, was = 0;
  // Only the part of the screen the craft are in is drawn and laid over the hole. The rest would be clear glass,
  // but would still cost a clear, a resolve and a blend for every pixel.
  let W = 1, H = 1;
  const box = { x0: 0, y0: 0, x1: 0, y1: 0 }, pane = { x: 0, y: 0, w: 0, h: 0 };
  const include = (at: THREE.Vector3, reach: number) => {
    const k = H / 2 / (-at.z * TAN), x = W / 2 + at.x * k, y = H / 2 - at.y * k, r = reach * k + 6;
    if (x + r < 0 || x - r > W || y + r < 0 || y - r > H) return;
    box.x0 = Math.min(box.x0, x - r); box.x1 = Math.max(box.x1, x + r);
    box.y0 = Math.min(box.y0, y - r); box.y1 = Math.max(box.y1, y + r);
  };
  /** Fits the canvas round the box. Its size changes in steps and seldom; moving it costs nothing. */
  const fit = () => {
    const x0 = Math.max(0, Math.floor(box.x0)), y0 = Math.max(0, Math.floor(box.y0)), w = Math.min(W, box.x1) - x0, h = Math.min(H, box.y1) - y0;
    if (w <= 0 || h <= 0) return false;
    const size = (need: number, now: number, most: number) => need <= now && need > now * .55 ? now : Math.min(most, Math.ceil(need * 1.12 / 64) * 64);
    const nw = size(w, pane.w, W), nh = size(h, pane.h, H);
    if (nw !== pane.w || nh !== pane.h) {
      renderer.setSize(nw, nh, false);
      pane.w = nw; pane.h = nh;
      canvas.style.width = nw + "px"; canvas.style.height = nh + "px";
    }
    pane.x = Math.floor(clamp(x0 - (nw - w) / 2, 0, W - nw) / 4) * 4;
    pane.y = Math.floor(clamp(y0 - (nh - h) / 2, 0, H - nh) / 4) * 4;
    canvas.style.left = pane.x + "px"; canvas.style.top = pane.y + "px";
    cam.setViewOffset(W, H, pane.x, pane.y, nw, nh);
    return true;
  };
  return {
    async load() {
      const [endurance, { model: ranger }] = await Promise.all([loadEndurance(tier).catch(() => null), loadRanger(tier)]);
      if (endurance) ship.add(endurance);
      else {
        const spare = await loadLocal("ring", "station");
        if (!spare) throw new Error("Station model unavailable");
        ship.add(spare.model);
      }
      ship.add(drive.root);
      craft.add(ranger, stern.root, ...corners.map((c) => c.root));
      // tiny environment: a glowing band where the disk is, black elsewhere
      const s = new THREE.Scene();
      s.background = new THREE.Color(0x020306);
      const band = new THREE.Mesh(new THREE.TorusGeometry(10, 1.1, 8, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 6.7, 4.3) }));
      band.rotation.x = Math.PI / 2 + 0.1;
      band.position.z = -6;
      s.add(band);
      await lightFrom(renderer, scene, s, 0.03);
      scene.environmentIntensity = 0.26;
      band.geometry.dispose();
      retire(renderer, band.material as THREE.Material);
      await readyNoise(renderer);
      mapNoise(scene);
      for (const e of [stern, drive, ...corners]) e.warm();
      renderer.compile(scene, cam);
      await warmUp(renderer, scene, cam);
    },
    setProgress: (x) => (p = x),
    resize(w, h) {
      W = w; H = h;
      pane.w = pane.h = 0; // measured afresh with the next frame
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      debrisMat.uniforms.uPx!.value = (h * renderer.getPixelRatio()) / 720;
    },
    frame(_dt, t) {
      uT.value = t;
      // Across and up are in half-frame heights, so the paths end at the hole on every shape of screen.
      const narrow = Math.min(1, cam.aspect / 1.38), deep = lerp(1.75, 1, clamp((cam.aspect - .5) / .8));
      const d = clamp((p - FALL.from) / (FALL.edge - FALL.from)), inside = ramp(p, FALL.edge - .02, FALL.gone);
      if (passes(was, p, FREE)) cue("clunk", .7);
      if (passes(was, p, BURN)) cue("ignite", .5, -.1);
      if (passes(was, p, LEAVE)) cue("ignite", .7, .3);
      was = p;

      // One body until the springs let go: it holds its attitude and turns about its dock axis.
      shared(p, narrow, deep, body.position);
      body.quaternion.setFromEuler(pose.set(lerp(.30, .10, ramp(p, 0, .3)), lerp(-.30, -1.02, ramp(p, .02, .34)), lerp(.30, .16, ramp(p, 0, .3))));
      ship.rotation.z = spin();
      body.visible = p < FALL.gone + .02;
      drive.set(ramp(p, LEAVE, LEAVE + .03));

      // The Ranger moves with the ship, slides away along the port's axis, and only then follows its own engines.
      axis.set(0, 0, 1).applyQuaternion(body.quaternion);
      held.multiplyQuaternions(body.quaternion, ship.quaternion);
      const since = Math.max(0, p - FREE), slip = since < .03 ? since * since / .06 : since - .015;
      centre.copy(axis).multiplyScalar(PORT + STERN + 165 * slip).add(body.position);
      down(p, narrow, deep, here);
      const own = smooth((p - BURN + .025) / .13), turn = smooth((p - .355) / .115);
      rig.position.lerpVectors(centre, here, own);
      down(p + .012, narrow, deep, ahead);
      down(p - .012, narrow, deep, mote);
      // its nose follows the path; the slow roll it had from the ship is never lost
      swing.setFromUnitVectors(axis, ahead.sub(mote).normalize());
      facing.identity().slerp(swing, turn).multiply(held);
      const across = rig.position.x / -rig.position.z / TAN - HOLE.x, up = rig.position.y / -rig.position.z / TAN - HOLE.y;
      // Tides pull it long towards the hole and squeeze it across.
      const angle = Math.atan2(up, across), pull = 1 + .55 * Math.pow(d, 5) + 1.3 * inside;
      tide.rotation.z = angle;
      tide.scale.set(pull, 1 / Math.sqrt(pull), 1 / Math.sqrt(pull));
      untwist.rotation.z = -angle;
      craft.quaternion.copy(facing);
      craft.position.set(0, -AXLE, 0).applyQuaternion(facing);
      rig.visible = p < FALL.gone + .02;
      stern.set(ramp(p, BURN, BURN + .03) * (1 - ramp(p, .635, .655)), ramp(p, BURN, BURN + .04) * (1 - ramp(p, .64, .72)));
      const begin = window4(p, .362, .368, .380, .388) + window4(p, .666, .670, .676, .682), stop = window4(p, .440, .446, .456, .464) + window4(p, .694, .698, .702, .708);
      corners.forEach((c, i) => c.set(i < 2 ? begin : stop, 0));

      // Light climbing out of the well reddens and fades: a silhouette, then nothing.
      const sink = ramp(d, .66, 1), whose = ramp(p, .40, .56);
      const lx = lerp(body.position.x / -body.position.z / TAN - HOLE.x, across, whose), ly = lerp(body.position.y / -body.position.z / TAN - HOLE.y, up, whose);
      disk.color.copy(warm).lerp(red, sink);
      disk.position.set(-lx * 2, -ly * 2 - .1, lerp(-1.5, -.3, d));
      renderer.toneMappingExposure = (1 - .5 * sink) * (1 - inside);

      const loose = ramp(p, .56, .66);
      debris.visible = loose > 0 && p < FALL.gone + .02;
      if (debris.visible) {
        for (let i = 0; i < COUNT; i++) {
          const s0 = seeds[i * 4]!, s1 = seeds[i * 4 + 1]!, s2 = seeds[i * 4 + 2]!, s3 = seeds[i * 4 + 3]!;
          // most trails behind, some has already been drawn ahead
          const lag = s0 < .72 ? -.11 * s0 * loose : .10 * (s0 - .72) * loose, q = p + lag, w = s1 * 6.2832 + t * (.2 + s2 * .5);
          down(q, narrow, deep, mote);
          const spread = (.010 + .7 * Math.abs(lag)) * (1 - .6 * d) * -mote.z * TAN * s2;
          spots[i * 3] = mote.x + Math.cos(w) * spread;
          spots[i * 3 + 1] = mote.y + Math.sin(w) * spread * .7;
          spots[i * 3 + 2] = mote.z;
          heat[i * 2] = loose * (.18 + .5 * s3) * (1 - ramp(q, FALL.edge, FALL.gone)) * (1 - inside);
          heat[i * 2 + 1] = clamp(d * .7 + .3 * s3 * d);
        }
        debrisGeo.attributes.position!.needsUpdate = debrisGeo.attributes.heat!.needsUpdate = true;
      }
      box.x0 = box.y0 = Infinity; box.x1 = box.y1 = -Infinity;
      if (body.visible) include(body.position, 27 + 22 * ramp(p, LEAVE, LEAVE + .03));
      if (rig.visible) include(rig.position, (7 + 15 * window4(p, BURN - .01, BURN, .655, .66)) * pull);
      if (debris.visible) for (const q of [-.08, -.04, .03]) { down(p + q, narrow, deep, mote); include(mote, .07 * -mote.z * TAN); }
      const shown = fit();
      canvas.style.visibility = shown ? "" : "hidden";
      if (shown) renderer.render(scene, cam);
    },
    dispose() {
      canvas.removeAttribute("style");
      disposeAll(renderer, scene);
    },
  };
};
