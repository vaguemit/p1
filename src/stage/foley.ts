/** The sound of the places themselves, made live from noise and a few oscillators. Nothing is downloaded. */
import { ADRIFT, ARRIVED, LEAVE, REVEAL, SECOND, STAGING, chaseTime, coastTime, homeTime, hullTime, liftTime, orbitTime, type ActId } from "./types";
import { hear, type Noise } from "./cues";

type Bed = "leaves" | "engine" | "drone" | "rumble" | "roar" | "hull" | "water" | "jets" | "room";
type Mix = Partial<Record<Bed, number>> & { birds?: number; rpm?: number; pan?: number };

const ease = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const between = (x: number, a: number, b: number, c: number, d: number) => ease(x, a, b) * (1 - ease(x, c, d));

// In vacuum nothing travels through the air. What is left comes through the metal the camera rides on.
const PLACE: Record<ActId, (p: number) => Mix> = {
  home: (x) => {
    const p = homeTime(x);
    // it catches, idles, backs out, waits while the wheel is wound over, pulls round, and goes by the camera
    const going = between(p, LEAVE.back, LEAVE.back + 0.03, LEAVE.stop - 0.03, LEAVE.stop) * 0.4 + ease(p, LEAVE.go, LEAVE.lane), near = between(p, LEAVE.by - 0.16, LEAVE.by, LEAVE.by, LEAVE.by + 0.09);
    return {
      leaves: 0.16 + 0.12 * near, birds: 0.8 - 0.6 * ease(p, LEAVE.start, LEAVE.start + 0.02),
      engine: ease(p, LEAVE.start + 0.016, LEAVE.start + 0.024) * (0.16 + 0.16 * going + 0.42 * near),
      rpm: 0.06 + 0.5 * between(p, LEAVE.start + 0.014, LEAVE.start + 0.024, LEAVE.start + 0.026, LEAVE.start + 0.045) + 0.42 * going,
    };
  },
  earth: (x) => { const p = chaseTime(x); return {
    leaves: 0.14 + 0.5 * between(p, 0.55, 0.59, 0.84, 0.9) + 0.2 * between(p, 0.22, 0.26, 0.45, 0.5),
    engine: 0.42 * (1 - ease(p, 0.01, 0.06)) + 0.25 * ease(p, 0.09, 0.17) + 0.6 * between(p, 0.19, 0.235, 0.72, 0.84),
    rumble: 0.34 * between(p, 0.44, 0.565, 0.595, 0.66) + 0.24 * ease(p, 0.965, 1), // the harvester, felt before it is alongside; and something much larger, a long way off
    rpm: 0.35 + 0.4 * ((p * 7) % 1) * (1 - ease(p, 0.72, 0.8)),
    drone: 0.34 * between(p, 0.012, 0.055, 0.09, 0.13) + 0.3 * between(p, 0.25, 0.28, 0.3, 0.36) + 0.6 * between(p, 0.71, 0.76, 0.84, 0.97) + 0.16 * between(p, 0.4, 0.45, 0.66, 0.7),
    pan: Math.sin(p * 21) * 0.5,
    birds: 0.4 * (1 - ease(p, 0.05, 0.15)),
  }; },
  launch: (x) => { const p = liftTime(x), h = hullTime(x), c = coastTime(h); return {
    leaves: 0.05 * (1 - ease(p, 0.05, 0.12)),
    jets: 0.10 * (1 - ease(p, 0.1, 0.16)), // boil-off venting
    rumble: 0.95 * between(p, 0.118, 0.19, 0.5, 0.95) * (1 - ease(h, 0, 0.02)) + 0.24 * (1 - ease(x, REVEAL * 0.3, REVEAL * 1.4))
      + 0.5 * between(h, 0.005, 0.03, STAGING.cutoff - 0.02, STAGING.cutoff + 0.02) + 0.4 * ease(h, STAGING.relight, STAGING.relight + 0.06) * (1 - ease(c, SECOND.cutoff - 0.02, SECOND.cutoff + 0.02)) + 0.32 * ease(c, SECOND.relight, SECOND.relight + 0.06),
    roar: 0.75 * between(p, 0.13, 0.2, 0.44, 0.8),
    hull: 0.2 * ease(p, 0.75, 1),
  }; },
  orbit: (x) => { const p = orbitTime(x), y = x / ADRIFT; return { hull: (0.26 + 0.08 * ease(p, 0.5, 0.7)) * (1 - 0.6 * ease(y, 0.92, 1)) * (1 - ease(x, 0.9, 0.99)), rumble: 0.14 * (1 - ease(p, 0.03, 0.12)) + 0.2 * between(y, 0.77, 0.80, 0.95, 0.975) }; },
  saturn: (p) => ({ hull: 0.10 * ease(p, 0.74, 1) }),
  wormhole: (x) => { const p = x / ARRIVED; return { hull: 0.22, rumble: 0.6 * between(p, 0.5, 0.72, 0.8, 0.95) + 0.16 * between(x, 0.83, 0.88, 0.95, 1) }; },
  water: (p) => ({
    water: 0.6 * ease(p, 0.02, 0.1) * (1 - ease(p, 0.92, 0.95)),
    rumble: 0.22 * between(p, 0.0, 0.02, 0.05, 0.1) + 0.85 * between(p, 0.6, 0.92, 0.955, 0.985),
    roar: 0.35 * between(p, 0.78, 0.93, 0.955, 0.98),
    jets: 0.5 * between(p, 0.875, 0.905, 0.94, 0.985),
    hull: 0.14 * ease(p, 0.975, 1),
  }),
  ice: (p) => ({
    jets: 0.5 * between(p, 0.1, 0.31, 0.34, 0.37) + 0.6 * between(p, 0.785, 0.825, 0.86, 0.95),
    rumble: 0.3 * between(p, 0.785, 0.825, 0.86, 0.95),
    hull: 0.1 * ease(p, 0.94, 1),
  }),
  blackhole: (p) => ({ hull: 0.12 * (1 - ease(p, 0.5, 0.8)), rumble: 0.18 + 0.4 * ease(p, 0.45, 0.95) }),
  tesseract: (p) => ({ rumble: 0.2 * (1 - ease(p, 0.02, 0.2)), room: 0.12 + 0.1 * ease(p, 0.4, 0.5) }),
};

type Voice = { gain: GainNode; pan: StereoPannerNode; tune?: (mix: Mix, t: number) => void; last: number };

export class Foley {
  private white: AudioBuffer;
  private brown: AudioBuffer;
  private beds = new Map<Bed, Voice>();
  private bird = 2;
  private crackle = 0;
  private speed = 0;
  private was = 0;
  private open = false;

  constructor(private c: AudioContext, private out: AudioNode) {
    this.white = this.noise(5, false);
    this.brown = this.noise(7, true);
  }

  /** Loops without a click: the tail is blended into the head. */
  private noise(seconds: number, brown: boolean) {
    const { sampleRate: rate } = this.c, n = rate * seconds, lap = rate / 2;
    const buffer = this.c.createBuffer(1, n, rate), d = buffer.getChannelData(0), raw = new Float32Array(n + lap);
    let v = 0, peak = 0;
    for (let i = 0; i < raw.length; i++) {
      const w = Math.random() * 2 - 1;
      raw[i] = brown ? (v = v * 0.996 + w * 0.05) : w;
    }
    for (let i = 0; i < n; i++) {
      const k = Math.min(1, i / lap);
      d[i] = raw[i]! * Math.sqrt(k) + (i < lap ? raw[n + i]! * Math.sqrt(1 - k) : 0);
      peak = Math.max(peak, Math.abs(d[i]!));
    }
    for (let i = 0; i < n; i++) d[i] = d[i]! / peak;
    return buffer;
  }

  private loop(buffer: AudioBuffer, rate = 1) {
    const s = this.c.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    s.playbackRate.value = rate;
    s.start(0, Math.random() * buffer.duration);
    return s;
  }
  private filter(type: BiquadFilterType, hz: number, q = 0.7) {
    const f = this.c.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    return f;
  }
  private level(v: number) {
    const g = this.c.createGain();
    g.gain.value = v;
    return g;
  }
  private osc(type: OscillatorType, hz: number) {
    const o = this.c.createOscillator();
    o.type = type;
    o.frequency.value = hz;
    o.start();
    return o;
  }
  /** Slow uneven swell on a parameter, so that no bed ever stands still. */
  private sway(to: AudioParam, hz: number, depth: number) {
    this.osc("sine", hz).connect(this.level(depth)).connect(to);
    this.osc("sine", hz * 2.37).connect(this.level(depth * 0.6)).connect(to);
  }

  private build(bed: Bed): Voice {
    const c = this.c, gain = this.level(0), pan = c.createStereoPanner(), body = this.level(1);
    body.connect(gain).connect(pan).connect(this.out);
    const voice: Voice = { gain, pan, last: 0 };
    if (bed === "leaves") {
      // dry blades rubbing: only the top of the noise, in gusts
      body.gain.value = 0.32;
      this.loop(this.white).connect(this.filter("highpass", 2600)).connect(this.filter("lowpass", 7800)).connect(body);
      this.sway(body.gain, 0.23, 0.13);
      this.sway(body.gain, 3.1, 0.035);
    } else if (bed === "engine") {
      const low = this.filter("lowpass", 320, 1.4), firing = this.osc("sawtooth", 42), half = this.osc("square", 21), mesh = this.osc("triangle", 168);
      const grit = c.createWaveShaper(), curve = new Float32Array(257);
      for (let i = 0; i < 257; i++) curve[i] = Math.tanh((i / 128 - 1) * 2.6);
      grit.curve = curve;
      firing.connect(this.level(0.5)).connect(grit);
      half.connect(this.level(0.35)).connect(grit);
      mesh.connect(this.level(0.05)).connect(grit);
      this.loop(this.brown, 1.6).connect(this.level(0.5)).connect(grit);
      grit.connect(low).connect(body);
      body.gain.value = 0.34;
      // tyres on dirt
      this.loop(this.white, 0.7).connect(this.filter("bandpass", 620, 0.5)).connect(this.level(0.10)).connect(body);
      voice.tune = (mix, t) => {
        const rpm = Math.min(1, (mix.rpm ?? 0.4) + this.speed * 0.45), hz = 30 + 46 * rpm;
        firing.frequency.setTargetAtTime(hz, t, 0.18);
        half.frequency.setTargetAtTime(hz / 2, t, 0.18);
        mesh.frequency.setTargetAtTime(hz * 4.1, t, 0.18);
        low.frequency.setTargetAtTime(210 + 620 * rpm, t, 0.2);
      };
    } else if (bed === "drone") {
      // four propellers that never quite agree
      const f = this.filter("bandpass", 520, 0.6);
      const props = [176, 179.5, 183, 187].map((hz) => { const o = this.osc("sawtooth", hz); o.connect(this.level(0.16)).connect(f); return [o, hz] as const; });
      this.loop(this.white).connect(this.filter("bandpass", 1900, 0.8)).connect(this.level(0.10)).connect(f);
      f.connect(body);
      body.gain.value = 0.5;
      voice.tune = (mix, t) => props.forEach(([o, hz], i) => o.frequency.setTargetAtTime(hz * (1 + 0.05 * (mix.pan ?? 0) + 0.012 * Math.sin(t * (1.1 + i * 0.3))), t, 0.25));
    } else if (bed === "rumble") {
      this.loop(this.brown, 0.8).connect(this.filter("lowpass", 95, 0.9)).connect(this.level(1.5)).connect(body);
      this.osc("sine", 31).connect(this.level(0.16)).connect(body);
      this.sway(body.gain, 0.61, 0.16);
    } else if (bed === "roar") {
      this.loop(this.brown, 2.3).connect(this.filter("bandpass", 260, 0.4)).connect(this.level(1.1)).connect(body);
      this.loop(this.white, 0.8).connect(this.filter("bandpass", 950, 0.35)).connect(this.level(0.16)).connect(body);
      this.sway(body.gain, 7.3, 0.14);
    } else if (bed === "hull") {
      const f = this.filter("lowpass", 240);
      [48, 96.4, 144.9].forEach((hz, i) => this.osc("sine", hz).connect(this.level([0.34, 0.15, 0.05][i]!)).connect(f));
      this.loop(this.white, 0.5).connect(this.level(0.10)).connect(f);
      f.connect(body);
      this.sway(body.gain, 0.09, 0.12);
    } else if (bed === "water") {
      const lap = this.filter("bandpass", 640, 0.7), hiss = this.level(0.14);
      this.loop(this.white, 0.6).connect(lap).connect(body);
      this.loop(this.white).connect(this.filter("highpass", 3000)).connect(hiss).connect(body);
      body.gain.value = 0.46;
      this.sway(lap.frequency, 0.31, 190);
      this.sway(body.gain, 0.43, 0.15);
      this.sway(hiss.gain, 0.17, 0.05);
    } else if (bed === "jets") {
      this.loop(this.white, 0.7).connect(this.filter("lowpass", 1500, 0.4)).connect(this.filter("highpass", 130)).connect(this.level(0.42)).connect(body);
      this.loop(this.brown, 1.5).connect(this.level(0.4)).connect(body);
      this.sway(body.gain, 5.3, 0.09);
    } else {
      // a wooden room at night
      this.loop(this.brown).connect(this.filter("lowpass", 420)).connect(this.level(0.5)).connect(body);
      this.osc("sine", 60).connect(this.level(0.05)).connect(body);
      this.sway(body.gain, 0.07, 0.2);
    }
    this.beds.set(bed, voice);
    return voice;
  }

  /** A short burst that frees itself. */
  private burst(o: { buffer?: AudioBuffer; type: BiquadFilterType; from: number; to: number; q?: number; rise?: number; fall: number; level: number; pan?: number; after?: number }) {
    const c = this.c, t = c.currentTime + (o.after ?? 0), s = c.createBufferSource(), f = this.filter(o.type, o.from, o.q ?? 0.8), g = this.level(0), pan = c.createStereoPanner();
    const rise = o.rise ?? 0.004, end = t + rise + o.fall;
    s.buffer = o.buffer ?? this.white;
    f.frequency.setValueAtTime(o.from, t);
    f.frequency.exponentialRampToValueAtTime(o.to, end);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(o.level, t + rise);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    pan.pan.value = Math.max(-1, Math.min(1, o.pan ?? 0));
    s.connect(f).connect(g).connect(pan).connect(this.out);
    s.start(t, Math.random() * (s.buffer.duration - 0.1));
    s.loop = true;
    s.stop(end + 0.05);
    s.onended = () => pan.disconnect();
  }
  private ring(hz: number, to: number, fall: number, level: number, pan = 0, after = 0) {
    const c = this.c, t = c.currentTime + after, o = c.createOscillator(), g = this.level(0), p = c.createStereoPanner();
    o.frequency.setValueAtTime(hz, t);
    o.frequency.exponentialRampToValueAtTime(to, t + fall);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + fall);
    p.pan.value = pan;
    o.connect(g).connect(p).connect(this.out);
    o.start(t);
    o.stop(t + fall + 0.02);
    o.onended = () => p.disconnect();
  }

  private play = (kind: Noise, level: number, pan: number) => {
    if (!this.open) return;
    if (kind === "splash") {
      this.burst({ type: "bandpass", from: 520, to: 1900, rise: 0.03, fall: 0.42, level: 0.30 * level, pan });
      this.burst({ type: "highpass", from: 2400, to: 4200, rise: 0.09, fall: 0.6, level: 0.07 * level, pan });
      this.ring(86, 44, 0.2, 0.22 * level, pan);
      for (let i = 0; i < 4; i++) this.ring(700 + Math.random() * 900, 1500 + Math.random() * 900, 0.05, 0.022 * level, pan, 0.18 + Math.random() * 0.4);
    } else if (kind === "crack") {
      this.ring(74, 36, 0.45, 0.32 * level, pan);
      // a crack running away through a sheet: high tones reach the ear before low ones
      for (let i = 0; i < 6; i++) {
        const after = i * 0.045 + Math.random() * 0.05;
        this.burst({ type: "highpass", from: 3800, to: 1500, fall: 0.05, level: 0.20 * level * (1 - i * 0.12), pan: pan + (Math.random() - 0.5), after });
        this.ring(2600 - i * 260, 240, 0.16, 0.05 * level, pan + (Math.random() - 0.5), after);
      }
    } else if (kind === "puff") this.burst({ buffer: this.brown, type: "lowpass", from: 420, to: 170, rise: 0.02, fall: 0.22, level: 0.30 * level, pan });
    else if (kind === "crank") {
      // the starter drags the engine over a few times before it fires
      for (let i = 0; i < 6; i++) {
        this.burst({ type: "bandpass", from: 360 + i * 22, to: 250, q: 3, rise: 0.02, fall: 0.10, level: 0.16 * level, pan, after: i * 0.125 });
        this.ring(118 + i * 5, 92, 0.11, 0.07 * level, pan, i * 0.125);
      }
      this.burst({ buffer: this.brown, type: "lowpass", from: 700, to: 140, rise: 0.03, fall: 0.5, level: 0.5 * level, pan, after: 0.74 });
    } else if (kind === "ignite") {
      this.burst({ buffer: this.brown, type: "lowpass", from: 900, to: 90, rise: 0.05, fall: 2.2, level: 0.75 * level, pan });
      this.ring(58, 27, 1.1, 0.4 * level);
    } else {
      // metal meeting metal, felt through the frame
      const deep = kind === "lock" ? 1 : 0.72;
      [[92, 0.5, 0.34], [141, 0.36, 0.16], [233, 0.22, 0.08], [377, 0.12, 0.03]].forEach(([hz, fall, v]) => this.ring(hz! * deep, hz! * deep * 0.94, fall!, v! * level, pan));
      this.burst({ buffer: this.brown, type: "lowpass", from: 500, to: 120, fall: 0.2, level: 0.4 * level, pan });
      if (kind === "lock") for (let i = 0; i < 6; i++) this.burst({ type: "bandpass", from: 520, to: 380, q: 4, fall: 0.045, level: 0.22 * level, pan: (i % 2 ? 1 : -1) * 0.3, after: 0.14 + i * 0.07 });
    }
  };

  listen(on: boolean) {
    this.open = on;
    hear(on ? this.play : undefined);
  }

  update(act: ActId, p: number, dt: number) {
    const mix = PLACE[act](p), t = this.c.currentTime, moved = Math.abs(p - this.was);
    this.was = p;
    if (moved < 0.1 && dt > 0) this.speed += (Math.min(1, moved / dt / 0.05) - this.speed) * Math.min(1, dt * 3);
    for (const bed of ["leaves", "engine", "drone", "rumble", "roar", "hull", "water", "jets", "room"] as const) {
      const want = mix[bed] ?? 0, voice = this.beds.get(bed) ?? (want > 0.004 ? this.build(bed) : undefined);
      if (!voice) continue;
      if (Math.abs(want - voice.last) > 0.002 || (want === 0 && voice.last !== 0)) {
        voice.gain.gain.setTargetAtTime(want * 0.42, t, want > voice.last ? 0.16 : 0.3);
        voice.last = want;
      }
      if (want <= 0) continue;
      voice.tune?.(mix, t);
      if (bed === "drone") voice.pan.pan.setTargetAtTime(mix.pan ?? 0, t, 0.2);
    }
    // the tearing sound of a very large engine
    if ((mix.roar ?? 0) > 0.2 && act === "launch" && (this.crackle -= dt) < 0) {
      this.crackle = 0.05 + Math.random() * 0.16;
      this.burst({ type: "bandpass", from: 500 + Math.random() * 900, to: 200, q: 0.5, fall: 0.07, level: 0.10 * mix.roar!, pan: Math.random() - 0.5 });
    }
    if ((mix.birds ?? 0) > 0.05 && (this.bird -= dt) < 0) {
      this.bird = 2 + Math.random() * 5;
      const base = 2500 + Math.random() * 1500, pan = Math.random() * 1.6 - 0.8, n = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) this.ring(base * (1 + 0.12 * Math.random()), base * (0.8 + 0.5 * Math.random()), 0.09, 0.012 * mix.birds!, pan, i * 0.13);
    }
  }
}
