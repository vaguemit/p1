/**
 * The pickup leaves the farm. One line on the ground decides everything: where the truck stands, how far each
 * wheel has rolled, how the front wheels are steered, and where the tyres leave their marks.
 *
 * It backs out of its place on left lock, stops, winds the wheel over, and swings right through the yard until it
 * points down the lane. The lengths of the two arcs are solved, so that it always comes out in the middle of the lane.
 */
import * as THREE from "three";
import { LEAVE } from "@/stage/types";
import { SMOKE } from "./effects";
import { clamp, lerp, ramp, rng } from "./kit";

/** Metres. A 2013 Ram 3500 turns in about 14 m between kerbs, which is this radius at the middle of its rear axle. */
const WHEELBASE = 3.47, REAR = 1.635, RADIUS = 5.15, STEP = .02;
const START = { x: 0, z: -3.6 + REAR }, LANE = 150;
const TYRES = [["wheel_FL", .81, 1.84, .13], ["wheel_FR", -.81, 1.84, .13], ["wheel_RL", .96, 0, .24], ["wheel_RR", -.96, 0, .24]] as const;

type Spot = { x: number; z: number; heading: number; bend: number; way: number; rolled: number[] };

/** Curvature along one leg: wind on, hold, wind off. */
const lock = (d: number, on: number, hold: number, off: number) =>
  (on ? ramp(d, 0, on) : 1) * (off ? 1 - ramp(d, on + hold, on + hold + off) : 1) / RADIUS;

function plan() {
  const STRAIGHT = .7, ON = 1.5, OFF = 3.2;
  // how far each leg turns the truck, without its held part
  const first = ON / 2 / RADIUS, second = OFF / 2 / RADIUS;
  const run = (hold: number, keep?: Spot[]) => {
    const back = STRAIGHT + ON + hold, turned = first + hold / RADIUS, hold2 = (Math.PI - turned - second) * RADIUS;
    const out = hold2 + OFF, end = back + out + (keep ? LANE : 0);
    let { x, z } = START, heading = 0;
    const rolled = [0, 0, 0, 0];
    for (let d = 0; d <= end; d += STEP) {
      const way = d < back ? -1 : 1;
      // reversing on left lock turns the nose to the right, as the forward leg on right lock does
      const bend = d < back ? -lock(Math.max(0, d - STRAIGHT), ON, 99, 0) * (d > STRAIGHT ? 1 : 0) : lock(d - back, 0, hold2, OFF);
      keep?.push({ x, z, heading, bend, way, rolled: [...rolled] });
      const mid = heading + way * bend * STEP / 2;
      x += way * Math.sin(mid) * STEP;
      z -= way * Math.cos(mid) * STEP;
      heading += way * bend * STEP;
      TYRES.forEach(([, side, ahead], i) => { rolled[i]! += way * STEP * Math.hypot(1 + bend * side, ahead ? bend * WHEELBASE : 0); });
    }
    return { x, back, out };
  };
  let a = 0, b = RADIUS * 1.6;
  for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (run(m).x > 0) a = m; else b = m; }
  const line: Spot[] = [], { back, out } = run((a + b) / 2, line);
  return { line, back, out };
}

export type Departure = ReturnType<typeof createDeparture>;

export function createDeparture(uniforms: Record<string, THREE.IUniform>, light: string, density: number) {
  const { line, back, out } = plan(), FOOT = 47;
  const spot = (d: number): Spot => {
    const f = clamp(d / STEP, 0, line.length - 1.001), i = Math.floor(f), k = f - i, a = line[i]!, b = line[i + 1]!;
    if (a.way !== b.way) return k < .5 ? a : b;
    return { x: lerp(a.x, b.x, k), z: lerp(a.z, b.z, k), heading: lerp(a.heading, b.heading, k), bend: lerp(a.bend, b.bend, k), way: a.way, rolled: a.rolled.map((v, n) => lerp(v, b.rolled[n]!, k)) };
  };
  const onLane = line[Math.round((back + out) / STEP)]!.z;
  /** Metres driven at a point on the scroll. Every leg starts and ends at rest, except the last, which only gathers speed. */
  const driven = (s: number) => {
    if (s < LEAVE.go) return back * ramp(s, LEAVE.back, LEAVE.stop);
    // speed grows evenly through the turn; on the lane it goes on growing, so that it reaches the camera at LEAVE.by
    const turn = LEAVE.lane - LEAVE.go, k = (s - LEAVE.go) / turn, reach = out + 2;
    if (k <= 1) return back + reach * k * k * (1.6 - .6 * k);
    const pace = reach * (3.2 - 1.8) , rest = (LEAVE.by - LEAVE.lane) / turn, more = FOOT - onLane - 2, gain = (more - pace * rest) / (rest * rest), q = k - 1;
    return back + reach + pace * q + gain * q * q;
  };
  /** The wheel is wound over while the truck stands still between the two legs. */
  const steer = (s: number, d: number) => {
    const at = spot(d).bend;
    if (s <= LEAVE.back) return 0;
    return s > LEAVE.stop - .004 && s < LEAVE.go ? lerp(line[Math.floor(back / STEP) - 1]!.bend, 1 / RADIUS, ramp(s, LEAVE.stop + .002, LEAVE.go - .006)) : at;
  };

  const group = new THREE.Group();
  const driven_ = { value: 0 };

  // ---------- tyre marks: a ribbon under each wheel, uncovered as far as the truck has come ----------
  const marks: THREE.BufferGeometry[] = [];
  for (const [, side, ahead, half] of TYRES) {
    const at: number[] = [], info: number[] = [], index: number[] = [], every = 8;
    for (let i = 0, n = 0; i < line.length; i += every, n++) {
      const a = line[i]!, fx = Math.sin(a.heading), fz = -Math.cos(a.heading), left = [fz, -fx] as const; // the truck's left
      const x = a.x + fx * ahead + left[0] * side, z = a.z + fz * ahead + left[1] * side;
      for (const e of [-1, 1]) {
        // across the wheel's own path, which for the front pair is not across the truck
        const slip = ahead ? Math.atan(WHEELBASE * a.bend) : 0, c = Math.cos(a.heading + slip), s = Math.sin(a.heading + slip);
        at.push(x + c * half * e, .014, z + s * half * e);
        info.push(e, i * STEP, Math.abs(a.bend) * RADIUS, ahead ? 1 : 0);
      }
      if (n) index.push(n * 2 - 2, n * 2 - 1, n * 2, n * 2 - 1, n * 2 + 1, n * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute("info", new THREE.Float32BufferAttribute(info, 4));
    g.setIndex(index);
    marks.push(g);
  }
  const press = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uDriven: driven_ }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: "attribute vec4 info; varying vec4 vI; varying vec3 vW; void main(){ vI = info; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }",
    fragmentShader: `#define OCT 3\n${light} uniform float uDriven; varying vec4 vI; varying vec3 vW;
      void main(){
        if (vI.y > uDriven) discard;
        vec3 V = vW - cameraPosition; float dist = length(V), px = min(fwidth(vI.y) * 14., 9.);
        float worn = fbm(vW.xz * 2.3), edge = 1. - smoothstep(.62, 1., abs(vI.x) + .5 * (worn - .5));
        // the blocks of the tread, where they are large enough to see, and the soil pushed up beside a turning wheel
        float bars = mix(.5, smoothstep(.30, .55, abs(fract(vI.y * 14. + .35 * sign(vI.x) * vI.x) - .5) * 2.), 1. - smoothstep(.3, .9, px));
        float berm = smoothstep(.55, .9, abs(vI.x)) * vI.z;
        vec3 soil = mix(vec3(.120,.078,.047), vec3(.225,.150,.092), .55 * bars + .45 * berm);
        float grazing = max(uSun.y, .03) * 1.15 + .22;
        vec3 c = soil * (sunCol() * grazing * (.75 + .5 * bars) + ambCol());
        gl_FragColor = vec4(fogged(c, V / dist, dist), edge * (.42 + .30 * worn + .20 * vI.z) * (1. - smoothstep(uDriven - .25, uDriven, vI.y)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  for (const g of marks) {
    const m = new THREE.Mesh(g, press);
    m.frustumCulled = false;
    m.renderOrder = 3;
    group.add(m);
  }

  // ---------- the lamps on the ground ahead, faint in the dawn ----------
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(7, 13), new THREE.ShaderMaterial({
    uniforms: { uOn: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: "varying vec2 vQ; void main(){ vQ = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: `uniform float uOn; varying vec2 vQ;
      void main(){ float d = vQ.y, x = (vQ.x - .5) * 7.; float beam = 0.;
        for (int i = 0; i < 2; i++) { float o = i == 0 ? -.72 : .72, w = .30 + 1.7 * d; beam += exp(-(x - o) * (x - o) / (w * w)) * smoothstep(.02, .22, d) * pow(max(1. - d, 0.), 1.6); }
        gl_FragColor = vec4(vec3(1., .82, .56) * beam * uOn * .16, 1.); }`,
  }));
  pool.rotation.x = -Math.PI / 2;
  pool.renderOrder = 4;
  group.add(pool);

  // ---------- dust: thrown by the wheels while they turn, then left to the wind, whatever the scroll does ----------
  const COUNT = Math.round(150 * Math.max(.45, density)), r = rng(41);
  const at = new Float32Array(COUNT * 4), look = new Float32Array(COUNT * 4), v = new Float32Array(COUNT * 3), life = new Float32Array(COUNT), span = new Float32Array(COUNT).fill(1);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const aAt = new THREE.InstancedBufferAttribute(at, 4).setUsage(THREE.DynamicDrawUsage), aLook = new THREE.InstancedBufferAttribute(look, 4).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("at", aAt);
  g.setAttribute("look", aLook);
  g.instanceCount = COUNT;
  const dust = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 at, look; varying vec2 vQ; varying vec4 vL; varying vec3 vW;
      void main(){ vQ = position.xy; vL = look; vW = at.xyz; if (look.x <= .003) { gl_Position = vec4(2.); return; }
        vec4 mv = viewMatrix * vec4(at.xyz, 1.); vL.x *= smoothstep(.5, 2.6, -mv.z); mv.xy += position.xy * at.w; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `#define OCT 3\n${light}${SMOKE} varying vec2 vQ; varying vec4 vL; varying vec3 vW;
      void main(){ float r = length(vQ); if (r > 1.) discard; vec3 V = vW - cameraPosition; float dist = length(V); V /= dist;
        float w = vL.y * 6.283; vec3 sm = smoke(mat2(cos(w), sin(w), -sin(w), cos(w)) * vQ * .5 + .5, .35 + .55 * vL.z);
        float low = smoothstep(-.02, .22, vW.y + vQ.y * .5); // it thins where it meets the ground instead of being cut
        vec3 body = mix(vec3(.50,.375,.25), vec3(.30,.31,.34), vL.w);
        vec3 c = body * (sunCol() * (.40 + .16 * vQ.y + 1.7 * pow(max(dot(V, uSun), 0.), 5.)) + ambCol() * 1.1) * (.55 + .85 * sm.r);
        gl_FragColor = vec4(fogged(c, V, dist), sm.g * (1. - smoothstep(.5, 1., r)) * vL.x * low);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  dust.frustumCulled = false;
  dust.renderOrder = 6;
  group.add(dust);
  let next = 0, owed = 0, puffed = 0;
  const throw_ = (x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, thick: number, seconds: number, exhaust: number) => {
    const i = next = (next + 1) % COUNT;
    at.set([x, y, z, size], i * 4);
    v.set([vx, vy, vz], i * 3);
    look.set([thick, r(), 0, exhaust], i * 4);
    life[i] = span[i] = seconds;
    thicks[i] = thick;
  };
  const thicks = new Float32Array(COUNT);

  return {
    group, spot, driven, steer, back, line,
    /** Metres from the start to where the truck passes the last camera. */
    foot: FOOT,
    clear() { life.fill(0); look.fill(0); aLook.needsUpdate = true; owed = 0; },
    /** speed in m/s along the truck, running: how awake the engine is, 0 to 1 */
    step(dt: number, d: number, place: Spot, speed: number, running: number, starting: number) {
      driven_.value = d;
      const fx = Math.sin(place.heading), fz = -Math.cos(place.heading), rx = Math.cos(place.heading), rz = Math.sin(place.heading);
      pool.visible = running > .01;
      (pool.material as THREE.ShaderMaterial).uniforms.uOn!.value = running;
      pool.position.set(place.x + fx * 10.7, .03, place.z + fz * 10.7);
      pool.rotation.z = -place.heading;
      if (dt > 0) {
        const fast = Math.abs(speed);
        owed = Math.min(owed + dt * (fast * 5.5 + (fast > .3 ? 4 : 0)) * Math.max(.5, density), 14);
        for (; owed >= 1; owed--) {
          // the driven rear wheels throw most of it, backwards from the way they roll
          const rear = r() < .72, side = (r() < .5 ? -1 : 1) * (rear ? .96 : .81), along = rear ? 0 : 1.84, push = -Math.sign(speed) * (.4 + fast * .16) * r();
          throw_(place.x + fx * along + rx * side + (r() - .5) * .3, .08 + .10 * r(), place.z + fz * along + rz * side + (r() - .5) * .3,
            fx * push + (r() - .5) * .7, .25 + r() * (.35 + .06 * fast), fz * push + (r() - .5) * .7, .16 + .12 * r(), clamp(.10 + fast * .045, 0, .5), 1.3 + 1.9 * r(), 0);
        }
        // cold exhaust from the pipe behind the right rear wheel
        puffed += dt * (starting > .05 ? 16 : running * 5);
        for (; puffed >= 1; puffed--) throw_(place.x - fx * 1.25 + rx * .92, .36, place.z - fz * 1.25 + rz * .92,
          rx * .7 - fx * .3, .10 + .2 * r(), rz * .7 - fz * .3, .07, .10 + .26 * starting, 1.0 + .9 * r(), 1);
        const drag = Math.exp(-dt * 1.7);
        for (let i = 0; i < COUNT; i++) {
          if (life[i]! <= 0) continue;
          life[i]! -= dt;
          const age = 1 - Math.max(0, life[i]!) / span[i]!, j = i * 3, q = i * 4;
          v[j] = v[j]! * drag - .55 * (1 - drag); // the morning wind goes the way the corn leans
          v[j + 1] = v[j + 1]! * drag + .02 * (1 - drag);
          v[j + 2] = v[j + 2]! * drag + .18 * (1 - drag);
          for (let k = 0; k < 3; k++) at[q + k]! += v[j + k]! * dt;
          at[q + 3]! += dt * (look[q + 3] ? .34 : .62) * (1 - .5 * age);
          look[q] = thicks[i]! * ramp(age, 0, .09) * (1 - age) ** 1.5;
          look[q + 2] = age;
        }
        aAt.needsUpdate = aLook.needsUpdate = true;
      }
    },
  };
}
