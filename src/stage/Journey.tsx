"use client";

/** The director: one tall page, one live 3D scene at a time, a black curtain between them. */
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { person, projects, skills } from "@/content/resume";
import { prepareFiles } from "@/acts/files";
import { BEATS, Contact } from "./beats";
import { Reins } from "./reins";
import { ACTS, ROOM_POINTS, paceAt, surfaceTime, type Act, type ActFactory, type ActId } from "./types";
import { Pace } from "./pace";
import { detectTier, webglWorks, type Tier } from "./tier";
import { keepCanvas, takeCanvas } from "./surface";
import { Understudy } from "./understudy";
import { holdAt, turnOn } from "@/acts/spin";
import { forgetAttempts, lastAttempt, saveAttempt } from "./attempt";
import type { Score } from "./sound";

const BlackHoleAct = dynamic(() => import("./BlackHoleAct").then((m) => m.BlackHoleAct), { ssr: false });

const FACTORY: Record<Exclude<ActId, "blackhole">, () => Promise<ActFactory>> = {
  home: () => import("@/acts/earth").then((m) => m.createHome),
  launch: () => import("@/acts/launch").then((m) => m.createLaunch),
  orbit: () => import("@/acts/orbit").then((m) => m.createOrbit),
  saturn: () => import("@/acts/passing").then((m) => m.createSaturn),
  wormhole: () => import("@/acts/orbit").then((m) => m.createWormhole),
  earth: () => import("@/acts/earth").then((m) => m.createEarth),
  water: () => import("@/acts/water").then((m) => m.createWater),
  ice: () => import("@/acts/ice").then((m) => m.createIce),
  tesseract: () => import("@/acts/tesseract").then((m) => m.createTesseract),
};
/** Files worth fetching while the previous act is still playing. */
const AHEAD: Partial<Record<ActId, string[]>> = {
  home: ["/light/home.hdrz", ...["truck","combine","corn","house"].map(name => `/models/local/${name}.glb`)],
  earth: ["/light/earth.hdrz", "/models/fx/smoke.webp", "/models/local/truck.glb", "/models/local/combine.glb", "/models/drone.glb", "/models/local/corn.glb", "/models/local/corn-mid.glb", "/models/local/corn-far.glb", "/models/local/maize-albedo.jpeg", "/models/local/maize-normal.png"],
  launch: ["/models/fx/smoke.webp", "/models/local/ranger.glb"],
  orbit: ["ranger.glb","ring.glb","idss.glb"].map(file => `/models/local/${file}`),
  saturn: ["saturn.glb","saturn-atlas.webp","saturn-bump.webp","bands.png","enceladus.webp","ring.glb","ranger.glb"].map(file => `/models/local/${file}`),
  water: ["/models/fx/smoke.webp", "/models/local/ranger.glb", "/models/local/gear.glb", "/models/local/tars.glb"],
  ice: ["/models/local/ice.glb","/models/local/ranger.glb","/models/local/gear.glb","/models/fx/shatter.bin","/models/fx/smoke.webp"],
  wormhole: ["/models/local/ring.glb","/models/local/ranger.glb"],
  blackhole: ["/models/local/ring.glb","/models/local/ranger.glb"],
  tesseract: ["/models/tesseract.glb"],
};
/**
 * How each scene hands over to the next: the air between them, how far the held picture sinks into that air,
 * and the way the picture keeps moving (zoom, drift down in % of the height, and the point it moves towards).
 * Where two shots are framed alike the air stays thin, so one picture dissolves straight into the other.
 */
const PASSAGE: Partial<Record<string, readonly [air: string, melt: number, zoom: number, drift: number, at: string]>> = {
  "home earth": ["#8d8fa6", .06, 1.04, 0, "50% 50%"], // one sky: the camera has tipped up out of the lane, and the chase opens looking at the same clouds
  "earth launch": ["#9caeb4", .14, 1.0, 0, "57% 47%"], // the drone in an open sky, then the nose of a ship in the same place
  "launch orbit": ["#070b14", .22, 1.12, -4, "50% 30%"], // over the edge of the Earth
  "orbit saturn": ["#010204", .12, 1.05, 0, "50% 50%"], // the lone ship gives way to Saturn, by itself
  "saturn wormhole": ["#010204", .12, 1.05, 0, "78% 56%"],
  "wormhole water": ["#0b1a29", .55, 1.45, 0, "30% 92%"], // after the Ranger, towards the edge of the planet
  "water ice": ["#d3dadd", .95, 1.10, 4, "50% 60%"], // cloud to cloud
  "ice blackhole": ["#000", .55, 1.10, 4, "50% 40%"], // the sky goes out
  "blackhole tesseract": ["#140a03", .94, 1.14, 0, "50% 50%"],
};
// The corridor and bedroom share geometry and one continuous camera path.
const chapters = ACTS.flatMap<{ id: ActId; label: string; start: number; end: number }>(({ id, label }) => id === "tesseract"
  ? [{ id, label: "The Tesseract", start: 0, end: 0.42 }, { id, label: "Home", start: 0.42, end: 1 }]
  : [{ id, label, start: 0, end: 1 }]);
const sm = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Pauses before the page reloads itself when the 3D will not run. After these it waits on the opening picture and tries now and then. */
const RELOADS = [300, 2500, 6000], RETRY_SECONDS = 30, STALLED_SECONDS = 60, CALM_SECONDS = 20;

const offsets = ACTS.map((_, i) => ACTS.slice(0, i).reduce((sum, act) => sum + act.vh, 0));

export function Journey() {
  /** Times the driver took the graphics context away, and the rebuild that followed. */
  const losses = useRef(0);
  const [rebuild, setRebuild] = useState(0);
  const [mode, setMode] = useState<"boot" | "live" | "ask" | "wait">("boot");
  const [act, setAct] = useState<ActId | null>(null);
  const panel = useRef<HTMLDialogElement>(null);
  const selector = useRef<HTMLSelectElement>(null);
  const [section, setSection] = useState<"Projects" | "Contact">("Projects");
  function openSection(next: typeof section) {
    setSection(next);
    panel.current?.showModal();
    if (panel.current) panel.current.scrollTop = 0;
  }
  const [sound, setSound] = useState(false);
  const tier = useRef<Tier | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const opening = useRef<HTMLPictureElement>(null);
  const curtain = useRef<HTMLDivElement>(null);
  const bridge = useRef<HTMLCanvasElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const beatEls = useRef<(HTMLElement | null)[]>([]);
  const pinEls = useRef<(HTMLElement | null)[]>([]);
  const railEls = useRef<(HTMLElement | null)[]>([]);
  const progress = useRef(0);
  const ready = useRef(false);
  const live = useRef<Act | null>(null);
  /** The next chapter, being built out of sight, and the end of the one before it. */
  const spare = useRef<Understudy | null>(null);
  const parting = useRef<Promise<void>>(Promise.resolve());
  /** A device that once lost a context builds one chapter at a time from then on. */
  const solo = useRef(false);
  /** The black hole runs on its own engine, so it waits in the wings as a whole. */
  const [wings, setWings] = useState(false);
  const dismiss = useCallback(() => {
    setWings(false);
    const old = spare.current;
    spare.current = null;
    if (old) parting.current = Promise.all([parting.current, old.leave()]).then(() => {});
  }, []);
  const actRef = useRef<ActId | null>(null);
  const score = useRef<Score | null>(null);
  const scale = useRef(1);
  const reins = useRef<Reins | null>(null);
  const [debug, setDebug] = useState(false);
  const stats = useRef<HTMLOutputElement>(null);
  const scrub = useRef<HTMLInputElement>(null);

  /** Page offset and length of each act, in pixels. */
  const span = useCallback((i: number) => {
    const vh = (document.documentElement.clientHeight || innerHeight) / 100;
    const from = offsets[i]! * vh;
    return { from, len: (ACTS[i]!.vh - (i === ACTS.length - 1 ? 100 : 0)) * vh };
  }, []);
  const goTo = useCallback((id: ActId, at = 0.002, smooth = false) => {
    const s = span(ACTS.findIndex((a) => a.id === id));
    reins.current?.free();
    // the browser drops part pixels, which would stop just short of a chapter that begins at `at`
    scrollTo({ top: Math.ceil(s.from + s.len * at), behavior: (smooth ? "smooth" : "instant") as ScrollBehavior });
  }, [span]);

  // The 3D will not run: reload the page at the same place. If that keeps failing, wait on the opening picture and go on trying.
  const failing = useRef(false);
  const fail = useCallback(() => {
    if (failing.current) return;
    failing.current = true;
    ready.current = false;
    const last = lastAttempt(), pause = RELOADS[last.n];
    const kept = saveAttempt(actRef.current ? { n: last.n + 1, act: actRef.current, p: progress.current } : { ...last, n: last.n + 1 });
    if (kept && pause !== undefined) return void setTimeout(() => location.reload(), pause);
    setAct(null);
    setMode("wait");
  }, []);

  const start = useCallback(() => {
    if (!webglWorks()) return fail();
    const last = lastAttempt();
    tier.current = detectTier(last.n - 1);
    history.scrollRestoration = "manual";
    setMode("live");
    const q = new URLSearchParams(location.search);
    setDebug(q.has("debug"));
    if (last.act) saveAttempt({ n: last.n }); // the place counts once: a later link wins
    const id = last.act ?? q.get("act") as ActId | null;
    if (id && ACTS.some((a) => a.id === id)) {
      const p = Number(last.act ? last.p : q.get("p") ?? 0.002);
      const jump = requestAnimationFrame(() => goTo(id, Number.isFinite(p) ? Math.max(0, Math.min(0.999, p)) : 0));
      return () => cancelAnimationFrame(jump);
    }
  }, [goTo, fail]);

  useEffect(() => {
    // Someone who asked for less motion starts the journey themselves.
    if (matchMedia("(prefers-reduced-motion: reduce)").matches && !location.search.includes("motion=1") && !lastAttempt().n) return setMode("ask");
    return start();
  }, [start]);

  // Nothing may stay stuck: a scene that stops loading is a failure too.
  useEffect(() => {
    if (mode !== "live" && mode !== "wait") return;
    let seen = "", idle = 0, calm = 0;
    const watch = setInterval(() => {
      if (document.hidden || panel.current?.open || !navigator.onLine) return;
      if (mode === "wait") {
        if (++idle < RETRY_SECONDS) return;
        idle = 0;
        if (webglWorks(true)) location.reload();
        return;
      }
      if (ready.current) {
        idle = 0;
        if (++calm === CALM_SECONDS) {
          losses.current = 0;
          forgetAttempts();
        }
        return;
      }
      calm = 0;
      const now = actRef.current + (bar.current?.style.getPropertyValue("--f") ?? "");
      if (now !== seen) {
        seen = now;
        idle = 0;
      } else if (++idle >= STALLED_SECONDS) fail();
    }, 1000);
    return () => clearInterval(watch);
  }, [mode, fail]);

  // main clock
  useEffect(() => {
    if (mode !== "live") return;
    const rein = reins.current = new Reins();
    let raf = 0, last = performance.now(), cover = 1, swapping = false, t = 0;
    // Scrolled into, a chapter opens on its first picture, however far the page ran on while it loaded.
    let waiting = false;
    // Measure successive windows so late, expensive shots can also adapt.
    const pace = new Pace(tier.current!.limits);
    // The last picture of the scene we leave stays up, drifting into the next one's air, until that one is ready.
    let held = false, shoot = false, way = 1, push: [zoom: number, drift: number, at: string] = [1, 0, "50% 50%"];
    const hold = (from: ActId, to: ActId) => {
      const sheet = bridge.current, picture = host.current?.querySelector("canvas");
      shoot = false;
      if (!sheet || !picture?.width) return;
      const k = Math.min(1, 1600 / picture.width);
      sheet.width = Math.round(picture.width * k);
      sheet.height = Math.round(picture.height * k);
      sheet.getContext("2d")?.drawImage(picture, 0, 0, sheet.width, sheet.height);
      const ahead = PASSAGE[from + " " + to], [air, melt, zoom, drift, at] = ahead ?? PASSAGE[to + " " + from] ?? ["#000", .94, 1.14, 0, "50% 50%"] as const;
      // Going back up the page the same move runs the other way.
      way = ahead ? 1 : -1;
      push = [zoom, drift, at];
      const style = curtain.current!.style;
      style.setProperty("--air", air);
      style.setProperty("--melt", String(melt));
      style.setProperty("--at", at);
      style.setProperty("--push", `scale(${zoom}) translateY(${(drift * way) / zoom}%)`);
      held = true;
    };
    // A new scene draws unseen until its pace is even, so nothing stutters as the curtain lifts.
    let even = 0, unseen = 0;
    const fixed = new URLSearchParams(location.search).has("fixed");
    const govern = (ms: number) => {
      if (fixed || cover > 0.01 || ms > 400 || document.hidden || !tier.current) return;
      const changed = pace.tick(ms, tier.current.post);
      tier.current.lean = pace.lean;
      if (!changed) return;
      scale.current = pace.scale;
      live.current?.resize(innerWidth * scale.current, innerHeight * scale.current);
    };
    // Most of these stay as they were from frame to frame, and even rewriting the same value costs time.
    const shown = new WeakMap<Element, Record<string, string>>();
    const put = (el: HTMLElement, key: string, value: string) => {
      let now = shown.get(el);
      if (!now) shown.set(el, (now = {}));
      if (now[key] === value) return;
      now[key] = value;
      if (key === "aria-current") el.setAttribute(key, value);
      else el.style.setProperty(key, value);
    };
    const freeze = new URLSearchParams(location.search).has("freeze");
    let sample = 0, elapsed = 0;
    const durations: number[] = [];
    const fetched = new Set<string>();
    const connection = (navigator as Navigator & {connection?: {saveData?: boolean}}).connection;
    let prepared: ActId | undefined, heading = 1;
    // A vh-based timeline changes length on rotation. Restore the last requested
    // position before the next frame can select a different scene.
    let anchor: ActId | undefined, anchorProgress = 0;
    let height = document.documentElement.clientHeight;
    const reframe = () => {
      const next = document.documentElement.clientHeight;
      if (anchor && next !== height) goTo(anchor, anchorProgress);
      height = next;
    };
    const resetClock = () => {
      last = performance.now();
      sample = elapsed = 0;
        pace.pause();
      durations.length = 0;
    };
    document.addEventListener("visibilitychange", resetClock);
    addEventListener("resize", reframe);
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || panel.current?.open) {
        last = now;
        return;
      }
      const ms = Math.max(0, now - last), dt = Math.min(0.05, ms / 1000);
      // Frames that wait for the next chapter's building say nothing about this one.
      if (spare.current?.building) pace.pause();
      else if (ready.current && live.current) govern(ms);
      if (stats.current && ready.current && cover === 0) {
        elapsed += ms;
        durations.push(ms);
        if (durations.length > 120) durations.shift();
        if (++sample >= 12 || elapsed > 500) {
          const canvas = host.current?.querySelector("canvas");
          const size = canvas ? canvas.width + "×" + canvas.height : "simulation";
          const p95 = durations.slice().sort((a,b) => a-b)[Math.ceil(durations.length * 0.95) - 1]!;
          stats.current.textContent = [actRef.current, tier.current?.name, size,
            (1000 * sample / elapsed).toFixed(1) + " fps", (elapsed / sample).toFixed(1) + " ms",
            "p95 " + p95.toFixed(1) + " ms", "p " + progress.current.toFixed(3), canvas?.dataset.assets, tier.current?.lean ? "lean" : tier.current?.post ? "full" : "direct", "scale " + scale.current.toFixed(2)].filter(Boolean).join(" · ");
          sample = elapsed = 0;
        }
      }
      last = now;
      const seat = ACTS.findIndex((a) => a.id === actRef.current), tall = document.documentElement.clientHeight || innerHeight;
      let y = scrollY;
      if (seat >= 0) {
        const s = span(seat), kept = rein.hold(y, s.from + progress.current * s.len, { ...s, first: seat === 0, last: seat === ACTS.length - 1 }, tall, ready.current && cover < .5 && !swapping);
        if (Math.abs(kept - y) >= 1) scrollTo({ top: (y = kept), behavior: "instant" });
      }
      let i = ACTS.length - 1;
      while (i > 0 && y < span(i).from) i--;
      const { from, len } = span(i);
      const raw = Math.min(1, Math.max(0, (y - from) / len));
      const want = ACTS[i]!.id;
      anchor = want;
      anchorProgress = raw;
      if (want !== actRef.current && !swapping) {
        // close the curtain, then let React tear the old act down
        if (cover === 0) shoot = ready.current && !!live.current;
        cover = Math.min(1, cover + dt / .12);
        if (cover >= 1) {
          prepared = undefined;
          swapping = true;
          ready.current = false;
          const before = ACTS.findIndex((a) => a.id === actRef.current);
          waiting = rein.pushed && Math.abs(before - i) === 1;
          progress.current = waiting ? (before < i ? 0 : 1) : raw;
          rein.enter();
          actRef.current = want;
          setAct(want);
          setWings(false);
          durations.length = 0;
          sample = elapsed = t = 0;
          if (stats.current) stats.current.textContent = want + " …";
          // A phone starts each scene at the size the last one settled on, and does not stumble its way down again.
          pace.reset(tier.current!.phone ? pace.scale : 1);
          scale.current = pace.scale;
          tier.current!.lean = false;
          even = unseen = 0;
          requestAnimationFrame(() => (swapping = false));
        }
      } else if (want === actRef.current) {
        const d = raw - progress.current;
        if (Math.abs(d) > .002) heading = d;
        if (waiting && (!rein.pushed || (ready.current && cover < .5))) waiting = false;
        progress.current = freeze ? raw : waiting ? progress.current : rein.follow(progress.current, raw, len, tall, dt, paceAt(want, progress.current));
        if (ready.current) {
          even = ms < 20 ? even + 1 : 0;
          unseen += ms;
          if (cover < 1 || even >= 1 || unseen > 65) cover = Math.max(0, cover - dt / (held ? .85 : .24));
          if (cover === 0) held = false;
        } else cover = Math.min(1, cover + dt / .12); // being rebuilt: no broken canvas in view
      }
      const p = progress.current;
      const poster = opening.current;
      if (poster && !poster.hidden && (cover === 0 || want !== "home" || raw > .035)) {
        poster.hidden = true;
      }
      const preview = poster && !poster.hidden;
      if (scrub.current) scrub.current.value = String(raw);
      if (curtain.current) {
        put(curtain.current, "opacity", String(cover * cover * (3 - 2 * cover)));
        curtain.current.classList.toggle("held", held);
      }
      if (host.current) {
        // The new scene arrives still carrying the last of the old one's movement, and settles.
        const on = held && cover > 0 && ready.current, e = cover * cover, over = Math.min(.05, (push[0] - 1) * .4);
        put(host.current, "transform", on ? `scale(${(1 + over * e).toFixed(4)}) translateY(${(-Math.sign(push[1]) * way * over * 45 * e).toFixed(3)}%)` : "none");
      }
      if (freeze) holdAt(p * 12); else turnOn(dt);
      if (ready.current && live.current) {
        t += dt;
        live.current.setProgress(p);
        live.current.frame(freeze ? 0 : dt, freeze ? p * 12 : t);
        if (shoot) hold(actRef.current!, want);
      }
      const story = actRef.current === "water" ? surfaceTime(p) : p;
      BEATS.forEach((b, n) => {
        const el = beatEls.current[n];
        if (!el) return;
        const on = b.act === actRef.current && ready.current;
        const a = on ? sm(story, b.t[0], b.t[1]) : 0, z = on ? sm(story, b.t[2], b.t[3]) : 1;
        const o = preview && n === 0 ? 1 : a * (1 - z) * (1 - cover);
        // Rasterize the large rating and its gradient while the field loads.
        // Keep the layer available for reverse scrubbing, with no hidden tab stops.
        const fieldCopy = b.act === "earth" && actRef.current === "earth";
        const hidden = o < .02;
        if (el.inert !== hidden) el.inert = hidden;
        const prime = fieldCopy && !ready.current && cover === 1;
        put(el, "opacity", prime ? ".006" : hidden ? "0" : o.toFixed(3));
        put(el, "visibility", hidden && !fieldCopy ? "hidden" : "visible");
        put(el, "--y", preview && n === 0 ? "0px" : `${((1 - a) * 26 - z * 26).toFixed(1)}px`);
      });
      const pins = ready.current ? live.current?.pins?.() : undefined;
      pinEls.current.forEach((el, n) => {
        if (!el) return;
        const q = pins?.[n];
        // a label steps aside while its own text is open
        const o = q ? q.a * (1 - cover) * sm(Math.abs(p - ROOM_POINTS[n]!.p), 0.045, 0.075) : 0;
        put(el, "opacity", o.toFixed(2));
        put(el, "visibility", o < 0.05 ? "hidden" : "visible");
        if (q && o) put(el, "transform", `translate(${(q.x / scale.current).toFixed(1)}px, ${(q.y / scale.current).toFixed(1)}px) translate(-50%, 22px)`);
      });
      chapters.forEach((a, n) => {
        const index = ACTS.findIndex(item => item.id === a.id);
        const value = index < i ? 1 : index > i ? 0 : Math.min(1, Math.max(0, (raw - a.start) / (a.end - a.start)));
        const el = railEls.current[n];
        const current = index === i && raw >= a.start && (raw < a.end || a.end === 1);
        if (current && selector.current && selector.current.selectedIndex !== n) selector.current.selectedIndex = n;
        if (el) put(el, "aria-current", current ? "step" : "false");
        if (el) put(el, "--f", String(value));
      });
      // Fetch and decode the chapter in the direction of travel.
      // A moment after a chapter opens is soon enough; a change of mind has to be a clear one.
      const onward = heading > 0, sure = prepared ? (onward ? raw > .5 : raw < .5) : t > 2 || (onward ? raw > .22 : raw < .7);
      const next = ready.current && cover === 0 && want === actRef.current && sure && !connection?.saveData ? ACTS[i + (onward ? 1 : -1)]?.id : undefined;
      if (next && prepared !== next) {
        prepared = next;
        if (!fetched.has(next)) {
          fetched.add(next);
          (next === "blackhole" ? import("./BlackHoleAct") : FACTORY[next]()).catch(() => {});
        }
        const paths = AHEAD[next] ?? [];
        const small = tier.current?.name === "low";
        prepareFiles(small ? [] : paths.filter(path => !path.endsWith(".bin")));
        for (const url of paths) if (small || url.endsWith(".bin"))
          fetch(url, { priority: "low" }).catch(() => {});
        if (spare.current?.id !== next) dismiss();
        if (!spare.current) parting.current.then(() => {
          if (prepared !== next || spare.current || solo.current || !tier.current?.ahead) return;
          if (next === "blackhole") return setWings(true);
          spare.current = new Understudy(next, FACTORY[next](), tier.current, () => {
            solo.current = true;
            dismiss();
          });
        });
      }
      score.current?.update(want, want === "water" ? surfaceTime(p) : p, dt);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", resetClock);
      removeEventListener("resize", reframe);
      rein.dispose();
      reins.current = null;
      prepared = undefined;
      dismiss();
      prepareFiles([]);
    };
  }, [mode, span, goTo, dismiss]);

  // A busy machine can drop a context at any time. Build the scene again on a fresh canvas; reload the page if it keeps happening.
  // After a real crash the browser refuses new contexts for a moment, so each try waits longer than the last.
  const recover = useCallback(() => {
    ready.current = false;
    solo.current = true;
    dismiss();
    const pause = [250, 1500, 4000][losses.current++], from = actRef.current;
    if (pause === undefined) return fail();
    setTimeout(() => { if (actRef.current === from && !ready.current) setRebuild((n) => n + 1); }, pause);
  }, [fail, dismiss]);

  /** Either canvas of the black hole lost its context, on stage or still in the wings. */
  const collapse = useCallback(() => {
    if (actRef.current === "blackhole") return recover();
    solo.current = true;
    dismiss();
  }, [recover, dismiss]);

  // mount one three.js act; it takes over the canvas and graphics context of the one before
  useEffect(() => {
    const early = spare.current?.id === act ? spare.current : null;
    if (early) spare.current = null;
    else dismiss();
    if (!act || act === "blackhole" || !host.current || !tier.current) return;
    let dead = false, gone = false, inst: Act | null = null;
    const canvas = early?.canvas ?? takeCanvas();
    host.current.appendChild(canvas);
    const size = () => inst?.resize(innerWidth * scale.current, innerHeight * scale.current);
    const show = (f: number) => bar.current?.style.setProperty("--f", String(f));
    const lost = () => {
      if (dead || gone) return;
      gone = true;
      live.current = null;
      recover();
    };
    canvas.addEventListener("webglcontextlost", lost);
    show(0.05);
    (async () => {
      if (early) {
        early.enter((f) => { if (!dead) show(f); });
        const built = await early.act;
        if (dead) return built.dispose();
        inst = built;
        if (gone) return;
        if (scale.current !== 1 || early.w !== innerWidth || early.h !== innerHeight) size();
        live.current = inst;
        ready.current = true;
        return show(1);
      }
      const factory = FACTORY[act]();
      // Start the worker while the lazy renderer chunk is still in flight.
      if (tier.current!.name !== "low")
        prepareFiles((AHEAD[act] ?? []).filter(path => !path.endsWith(".bin")), "auto");
      const make = await factory;
      if (dead) return void keepCanvas(canvas);
      const loading = make(canvas, tier.current!);
      const w = innerWidth, h = innerHeight;
      loading.resize(w, h);
      try {
        await loading.load((f) => { if (!dead) show(f); });
      } catch (error) {
        loading.dispose();
        throw error;
      }
      if (dead) return loading.dispose();
      inst = loading;
      if (gone) return;
      if (w !== innerWidth || h !== innerHeight) size();
      live.current = inst;
      ready.current = true;
      show(1);
    })().catch((e) => {
      if (dead) return;
      // its context went while it was loading, or the browser would not give it one
      if (canvas.getContext("webgl2")?.isContextLost() === false) console.error(e); // eslint-disable-line no-console
      lost();
    });
    addEventListener("resize", size);
    return () => {
      dead = true;
      ready.current = false;
      live.current = null;
      removeEventListener("resize", size);
      inst?.dispose();
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.remove();
    };
  }, [act, rebuild, recover, dismiss]);

  useEffect(() => () => score.current?.stop(), []);
  const toggleSound = async () => {
    if (!score.current) {
      const { Score } = await import("./sound");
      score.current ??= new Score();
    }
    setSound(score.current.toggle());
  };

  const shortcuts = (
    <>
      <header className="top">
        <Link href="/resume" className="name">{person.name}</Link>
        <nav aria-label="Shortcuts">
          {mode === "live" && <button type="button" onClick={toggleSound} aria-pressed={sound}>{sound ? "Sound on" : "Sound off"}</button>}
          <button type="button" onClick={() => openSection("Projects")}>Projects</button>
          <Link href="/resume">Résumé</Link>
          <button type="button" onClick={() => openSection("Contact")}>Contact</button>
        </nav>
      </header>
      <dialog className="index-panel" ref={panel} aria-labelledby="index-heading">
        <form method="dialog"><button aria-label="Close">Close ×</button></form>
        <p className="when">{person.name}</p>
        <h2 id="index-heading">{section === "Projects" ? section : "Skills and contact"}</h2>
        {section === "Projects" ? Object.values(projects).map((item) => (
          <article key={item.name}>
            <h3><a href={item.href} target="_blank" rel="noreferrer">{item.name} ↗</a></h3>
            <p>{item.line}</p>
            <p>{item.points[item === projects.aegis ? 1 : 0]}</p>
            <small>{item.tech}</small>
          </article>
        )) : (
          <>
            <p>{person.title} · {person.place}</p>
            <p>{person.seeking}</p>
            <Contact />
            {skills.map(skill => <article key={skill.group}><h3>{skill.group}</h3><p>{skill.items}</p></article>)}
          </>
        )}
      </dialog>
    </>
  );
  if (mode === "ask" || mode === "wait") return (
    <>
      <div className="stage" aria-hidden="true">
        <picture className="opening">
          <source media="(orientation: portrait)" srcSet="/img/opening-portrait.jpg" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/opening.jpg" alt="" />
        </picture>
      </div>
      {shortcuts}
      <main className="beats">
        <section className="beat center on-home">{BEATS[0]!.body}</section>
        <div className="notice" role="status">
          {mode === "ask" ? <p>This site is a journey in 3D that moves as you scroll.</p> : <>
            <p>The 3D view hasn’t started yet. It keeps trying by itself.</p>
            <p>Closing other tabs, or restarting the browser, usually helps.</p>
          </>}
          <button type="button" onClick={() => {
            if (mode === "ask") return void start();
            saveAttempt({ ...lastAttempt(), n: 0 });
            location.reload();
          }}>{mode === "ask" ? "Start the journey" : "Try now"}</button>
        </div>
      </main>
    </>
  );
  return (
    <>
      <div className="stage" aria-hidden="true">
        <div ref={host} className="host" />
        {mode === "live" && (wings || act === "blackhole") && tier.current && (
          <BlackHoleAct key={rebuild} on={act === "blackhole"} onLost={collapse} progress={progress} tier={tier.current} onReady={() => (ready.current = true)} onVoid={() => goTo("tesseract")} />
        )}
        <div ref={curtain} className="curtain">
          <canvas ref={bridge} className="bridge" />
          <picture ref={opening} className="opening">
            <source media="(orientation: portrait)" srcSet="/img/opening-portrait.jpg" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/img/opening.jpg" alt="" decoding="async" />
          </picture>
          <div ref={bar} className="load" />
        </div>
      </div>
      {shortcuts}
      <select className="chapter-menu" ref={selector} aria-label="Chapters" onChange={e => {
        const chapter = chapters[e.currentTarget.selectedIndex]!;
        goTo(chapter.id, chapter.start || .002);
      }}>
        {chapters.map((a,i) => <option key={a.label} value={i}>{String(i+1).padStart(2,"0")} · {a.label}</option>)}
      </select>
      {debug && <aside className="debug-panel">
        <output ref={stats} />
        <input ref={scrub} aria-label="Scene position" type="range" min="0" max="0.999" step="0.001"
          onChange={(e) => act && goTo(act, e.currentTarget.valueAsNumber)} />
        <button onClick={() => goTo("tesseract", 0.48)}>Room</button>
      </aside>}
      <main className="beats">
        {BEATS.map((b, n) => (
          <section key={n} ref={(e) => { beatEls.current[n] = e; }} className={`beat ${b.side} on-${b.act}`}
            style={n === 0 ? undefined : { opacity: 0, visibility: "hidden" }}>
            {b.body}
          </section>
        ))}
      </main>
      <div className="pins">
        {ROOM_POINTS.map((q, n) => (
          <button key={q.label} type="button" ref={(e) => { pinEls.current[n] = e; }} style={{ color: q.color, opacity: 0, visibility: "hidden" }}
            onClick={() => goTo("tesseract", q.p, true)}>{q.label}</button>
        ))}
      </div>
      <nav className="rail" aria-label="Acts">
        {chapters.map((a, n) => (
          <button key={a.label} type="button" ref={(e) => { railEls.current[n] = e; }} onClick={() => goTo(a.id, a.start || (["ice", "tesseract"].includes(a.id) ? 0.067 : 0.002))}>{a.label}</button>
        ))}
      </nav>
      <div style={{ height: `${ACTS.reduce((s, a) => s + a.vh, 0)}vh` }} aria-hidden="true" />
    </>
  );
}
