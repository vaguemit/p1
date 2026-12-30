/** Original scene loops, with live places and a synthesized fallback. Opt-in only. */
import { Foley } from "./foley";
import type { ActId } from "./types";

type Cue = Exclude<ActId, "saturn"> | "room";
type Mood = { root: number; chord: number[]; wind: number; windHz: number; bell: number; low: number };
const MOOD: Record<ActId, (p: number) => Mood> = {
  home: () => MOOD.earth(0),
  launch: (p) => MOOD.ice(p),
  orbit: (p) => MOOD.tesseract(p * 0.4),
  saturn: (p) => MOOD.tesseract(.4 + p * .05),
  wormhole: (p) => MOOD.water(0.5 + p * 0.5),
  earth: (p) => ({ root: 146.8, chord: [0, 7, 12, 16], wind: 0.05 + 0.05 * (1 - p), windHz: 900, bell: 0.5, low: 0.1 }),
  water: (p) => ({ root: 110, chord: p < 0.5 ? [0, 7, 12, 14] : [0, 6, 12, 15], wind: 0.06 + 0.2 * Math.max(0, p - 0.5), windHz: 380, bell: p < 0.5 ? 0.35 : 0, low: 0.12 + 0.35 * Math.max(0, p - 0.5) }),
  ice: (p) => ({ root: 103.8, chord: [0, 7, 12, 15], wind: 0.15 - 0.09 * p, windHz: 1100, bell: 0.4, low: 0.12 + 0.2 * Math.max(0, p - 0.78) }),
  blackhole: (p) => ({ root: 73.4, chord: [0, 7, 12, 19], wind: 0.02, windHz: 200, bell: 0, low: 0.3 + 0.2 * p }),
  tesseract: (p) => ({ root: 130.8, chord: p < 0.45 ? [0, 7, 14, 19] : [0, 4, 12, 16], wind: 0.015, windHz: 1500, bell: 0.8, low: 0.08 }),
};

export class Score {
  private c = new AudioContext();
  private out: GainNode;
  private echo: DelayNode;
  private pad: { o: OscillatorNode; o2: OscillatorNode; g: GainNode }[] = [];
  private low: OscillatorNode;
  private lowG: GainNode;
  private wind: GainNode;
  private windF: BiquadFilterNode;
  private fallback: GainNode;
  private cue?: Cue;
  private request?: AbortController;
  private playing?: { source: AudioBufferSourceNode; level: GainNode; cue: Cue };
  private on = false;
  private wait = 1;
  private foley: Foley;
  private hidden = () => {
    if (this.on) void (document.hidden ? this.c.suspend() : this.c.resume());
  };

  constructor() {
    const c = this.c;
    this.out = c.createGain();
    this.out.gain.value = 0;
    const press = c.createDynamicsCompressor();
    // whatever happens at once, nothing leaves here above full scale
    const stop = c.createDynamicsCompressor();
    stop.threshold.value = -4;
    stop.knee.value = 0;
    stop.ratio.value = 20;
    stop.attack.value = 0.002;
    stop.release.value = 0.12;
    this.out.connect(press).connect(stop).connect(c.destination);
    this.foley = new Foley(c, this.out);
    document.addEventListener("visibilitychange", this.hidden);
    this.fallback = c.createGain();
    this.fallback.connect(this.out);
    this.echo = c.createDelay(2);
    this.echo.delayTime.value = 0.62;
    const fb = c.createGain();
    fb.gain.value = 0.48;
    const damp = c.createBiquadFilter();
    damp.frequency.value = 1800;
    this.echo.connect(damp).connect(fb).connect(this.echo);
    damp.connect(this.fallback);
    const lp = c.createBiquadFilter();
    lp.frequency.value = 1100;
    lp.connect(this.fallback);
    lp.connect(this.echo);
    for (let i = 0; i < 4; i++) {
      const g = c.createGain(), o = c.createOscillator(), o2 = c.createOscillator();
      o.type = "triangle";
      o2.type = "sine";
      o2.detune.value = 7;
      g.gain.value = 0.05;
      const lfo = c.createOscillator(), depth = c.createGain();
      lfo.frequency.value = 0.05 + i * 0.023;
      depth.gain.value = 0.025;
      lfo.connect(depth).connect(g.gain);
      o.connect(g);
      o2.connect(g);
      g.connect(lp);
      [o, o2, lfo].forEach((n) => n.start());
      this.pad.push({ o, o2, g });
    }
    this.low = c.createOscillator();
    this.lowG = c.createGain();
    this.lowG.gain.value = 0;
    this.low.connect(this.lowG).connect(this.fallback);
    this.low.start();
    const buf = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = c.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    this.windF = c.createBiquadFilter();
    this.windF.type = "bandpass";
    this.windF.Q.value = 0.6;
    this.wind = c.createGain();
    this.wind.gain.value = 0;
    noise.connect(this.windF).connect(this.wind).connect(this.out);
    noise.start();
  }

  toggle() {
    this.on = !this.on;
    this.foley.listen(this.on);
    if (this.on) void this.c.resume();
    else {
      this.request?.abort();
      this.cue = undefined;
      this.fadeOut();
    }
    this.out.gain.setTargetAtTime(this.on ? 0.55 : 0, this.c.currentTime, 0.5);
    return this.on;
  }

  private fadeOut() {
    const current = this.playing;
    if (!current) return;
    const t = this.c.currentTime;
    current.level.gain.setTargetAtTime(0, t, .22);
    current.source.stop(t + 1.5);
    this.playing = undefined;
  }

  private async change(cue: Cue) {
    this.cue = cue;
    this.request?.abort();
    if (this.playing?.cue === cue) return;
    const request = this.request = new AbortController();
    const c = this.c;
    try {
      const response = await fetch(`/music/${cue}.mp3`, { signal: request.signal, priority: "low" });
      if (!response.ok) throw Error("Cue unavailable");
      const buffer = await c.decodeAudioData(await response.arrayBuffer());
      // Audio decoding cannot be aborted. An interrupted jump can finish late.
      if (request.signal.aborted) return;
      const source = c.createBufferSource(), level = c.createGain();
      source.buffer = buffer;
      source.loop = true;
      source.connect(level).connect(this.out);
      source.onended = () => { source.disconnect(); level.disconnect(); };
      this.fadeOut();
      this.playing = { source, level, cue };
      level.gain.value = 0;
      level.gain.setTargetAtTime(.87, c.currentTime, .28);
      this.fallback.gain.setTargetAtTime(0, c.currentTime, .24);
      source.start();
    } catch {
      if (request.signal.aborted) return;
      this.fadeOut();
      this.fallback.gain.setTargetAtTime(1, c.currentTime, .24);
    }
  }

  update(act: ActId, p: number, dt: number) {
    if (!this.on) return;
    this.foley.update(act, p, dt);
    const cue = act === "tesseract" && p >= .42 ? "room" : act === "saturn" ? "orbit" : act; // one piece carries from the docking to Saturn
    if (cue !== this.cue) void this.change(cue);
    const m = MOOD[act](p), t = this.c.currentTime;
    this.wind.gain.setTargetAtTime(m.wind, t, 0.6);
    this.windF.frequency.setTargetAtTime(m.windHz * (1 + 0.25 * Math.sin(t * 0.4)), t, 0.4);
    if (this.playing) return;
    this.pad.forEach((v, i) => {
      const f = m.root * 2 ** (m.chord[i]! / 12);
      v.o.frequency.setTargetAtTime(f, t, 0.9);
      v.o2.frequency.setTargetAtTime(f, t, 1.1);
    });
    this.low.frequency.setTargetAtTime(m.root / 2, t, 1);
    this.lowG.gain.setTargetAtTime(m.low, t, 0.6);
    this.wait -= dt;
    if (this.wait < 0 && m.bell > 0) {
      this.wait = 0.8 + Math.random() * 2.4;
      const g = this.c.createGain(), o = this.c.createOscillator();
      const s = [0, 2, 4, 7, 9][Math.floor(Math.random() * 5)]! + 12 * (1 + Math.floor(Math.random() * 2));
      o.frequency.value = m.root * 2 ** (s / 12);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.06 * m.bell, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
      o.connect(g).connect(this.echo);
      g.connect(this.fallback);
      o.start(t);
      o.stop(t + 2.7);
    }
  }

  stop() {
    this.request?.abort();
    this.fadeOut();
    this.foley.listen(false);
    document.removeEventListener("visibilitychange", this.hidden);
    void this.c.close();
  }
}
