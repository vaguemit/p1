"use client";

/** The director: one tall page, one live 3D scene at a time, a black curtain between them. */
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { person } from "@/content/resume";
import { BEATS } from "./beats";
import { ACTS, ROOM_POINTS, type Act, type ActFactory, type ActId } from "./types";
import { detectTier, webglWorks, type Tier } from "./tier";
import { keepCanvas, takeCanvas } from "./surface";
import type { Score } from "./sound";

const BlackHoleAct = dynamic(() => import("./BlackHoleAct").then((m) => m.BlackHoleAct), { ssr: false });

const FACTORY: Record<Exclude<ActId, "blackhole">, () => Promise<ActFactory>> = {
  home: () => import("@/acts/earth").then((m) => m.createHome),
  launch: () => import("@/acts/launch").then((m) => m.createLaunch),
  orbit: () => import("@/acts/orbit").then((m) => m.createOrbit),
  wormhole: () => import("@/acts/orbit").then((m) => m.createWormhole),
  earth: () => import("@/acts/earth").then((m) => m.createEarth),
  water: () => import("@/acts/water").then((m) => m.createWater),
  ice: () => import("@/acts/ice").then((m) => m.createIce),
  tesseract: () => import("@/acts/tesseract").then((m) => m.createTesseract),
};
/** Files worth fetching while the previous act is still playing. */
const AHEAD: Partial<Record<ActId, string[]>> = {
  earth: ["/models/local/truck.glb", "/models/drone.glb", "/models/local/corn.glb", "/models/local/corn-mid.glb", "/models/local/corn-far.glb", "/models/local/maize-albedo.jpeg", "/models/local/maize-normal.png"],
  orbit: ["/models/local/ring.glb"],
  water: ["/models/probe.glb", "/models/local/tars.glb"],
  ice: ["/models/local/ice.glb"],
  blackhole: ["/models/local/ring.glb"],
  tesseract: ["/models/tesseract.glb"],
};
// The corridor and bedroom share geometry and one continuous camera path.
const chapters = ACTS.flatMap<{ id: ActId; label: string; start: number; end: number }>(({ id, label }) => id === "tesseract"
  ? [{ id, label: "Tesseract", start: 0, end: 0.42 }, { id, label: "Room", start: 0.42, end: 1 }]
  : [{ id, label, start: 0, end: 1 }]);
const sm = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function Journey() {
  const [mode, setMode] = useState<"boot" | "live" | "still">("boot");
  const [act, setAct] = useState<ActId | null>(null);
  const [sound, setSound] = useState(false);
  const tier = useRef<Tier | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const curtain = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const beatEls = useRef<(HTMLElement | null)[]>([]);
  const pinEls = useRef<(HTMLElement | null)[]>([]);
  const railEls = useRef<(HTMLElement | null)[]>([]);
  const progress = useRef(0);
  const ready = useRef(false);
  const live = useRef<Act | null>(null);
  const actRef = useRef<ActId | null>(null);
  const score = useRef<Score | null>(null);
  const scale = useRef(1);
  const [debug, setDebug] = useState(false);
  const stats = useRef<HTMLOutputElement>(null);
  const scrub = useRef<HTMLInputElement>(null);

  /** Page offset and length of each act, in pixels. */
  const span = useCallback((i: number) => {
    const vh = (document.documentElement.clientHeight || innerHeight) / 100;
    const from = ACTS.slice(0, i).reduce((s, a) => s + a.vh, 0) * vh;
    return { from, len: (ACTS[i]!.vh - (i === ACTS.length - 1 ? 100 : 0)) * vh };
  }, []);
  const goTo = useCallback((id: ActId, at = 0.002, smooth = false) => {
    const s = span(ACTS.findIndex((a) => a.id === id));
    scrollTo({ top: s.from + s.len * at, behavior: (smooth ? "smooth" : "instant") as ScrollBehavior });
  }, [span]);

  useEffect(() => {
    const still = location.search.includes("still=1") || matchMedia("(prefers-reduced-motion: reduce)").matches && !location.search.includes("motion=1");
    if (still || !webglWorks()) return setMode("still");
    tier.current = detectTier();
    history.scrollRestoration = "manual";
    setMode("live");
    const q = new URLSearchParams(location.search);
    setDebug(q.has("debug"));
    const id = q.get("act") as ActId | null;
    if (id && ACTS.some((a) => a.id === id)) {
      const p = Number(q.get("p") ?? 0.002);
      const jump = requestAnimationFrame(() => goTo(id, Number.isFinite(p) ? Math.max(0, Math.min(0.999, p)) : 0));
      return () => cancelAnimationFrame(jump);
    }
  }, [goTo]);

  // main clock
  useEffect(() => {
    if (mode !== "live") return;
    let raf = 0, last = performance.now(), cover = 1, swapping = false, t = 0;
    // Measure successive windows so late, expensive shots can also adapt.
    let acc = 0, frames = 0, slow = 0;
    // A new scene draws unseen until its pace is even, so nothing stutters as the curtain lifts.
    let even = 0, unseen = 0;
    const govern = (ms: number) => {
      if (cover > 0.01 || ms > 400 || document.hidden || scale.current <= 0.58) return;
      acc += ms;
      if (++frames < 45) return;
      const avg = acc / frames;
      acc = frames = 0;
      slow = avg > 18 ? slow + 1 : 0;
      if (slow < 2) return;
      slow = 0;
      if (tier.current?.post && !tier.current.lean) {
        tier.current.lean = true;
        return;
      }
      scale.current = Math.max(0.58, scale.current * 0.84);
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
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const ms = now - last, dt = Math.min(0.05, ms / 1000);
      if (ready.current && live.current) govern(now - last);
      if (stats.current && ready.current && cover === 0) {
        elapsed += now - last;
        durations.push(now - last);
        if (durations.length > 120) durations.shift();
        if (++sample >= 12 || elapsed > 500) {
          const canvas = host.current?.querySelector("canvas");
          const size = canvas ? canvas.width + "×" + canvas.height : "simulation";
          const p95 = durations.slice().sort((a,b) => a-b)[Math.ceil(durations.length * 0.95) - 1]!;
          stats.current.textContent = [actRef.current, tier.current?.name, size,
            (1000 * sample / elapsed).toFixed(1) + " fps", (elapsed / sample).toFixed(1) + " ms",
            "p95 " + p95.toFixed(1) + " ms", "p " + progress.current.toFixed(3), canvas?.dataset.assets].filter(Boolean).join(" · ");
          sample = elapsed = 0;
        }
      }
      last = now;
      let i = ACTS.length - 1;
      while (i > 0 && scrollY < span(i).from) i--;
      const { from, len } = span(i);
      const raw = Math.min(1, Math.max(0, (scrollY - from) / len));
      const want = ACTS[i]!.id;
      if (want !== actRef.current && !swapping) {
        // close the curtain, then let React tear the old act down
        cover = Math.min(1, cover + dt / 0.35);
        if (cover >= 1) {
          swapping = true;
          ready.current = false;
          progress.current = raw;
          actRef.current = want;
          setAct(want);
          durations.length = 0;
          sample = elapsed = t = 0;
          if (stats.current) stats.current.textContent = want + " …";
          scale.current = 1;
          tier.current!.lean = false;
          acc = frames = slow = even = unseen = 0;
          requestAnimationFrame(() => (swapping = false));
        }
      } else if (want === actRef.current) {
        const d = raw - progress.current;
        progress.current += freeze ? d : d * (1 - Math.exp(-dt * 4.2));
        if (ready.current) {
          even = ms < 20 ? even + 1 : 0;
          unseen += ms;
          if (cover < 1 || even > 5 || unseen > 450) cover = Math.max(0, cover - dt / 0.9);
        }
      }
      const p = progress.current;
      if (scrub.current) scrub.current.value = String(raw);
      if (curtain.current) put(curtain.current, "opacity", String(cover * cover * (3 - 2 * cover)));
      if (ready.current && live.current) {
        t += dt;
        live.current.setProgress(p);
        live.current.frame(freeze ? 0 : dt, freeze ? p * 12 : t);
      }
      BEATS.forEach((b, n) => {
        const el = beatEls.current[n];
        if (!el) return;
        const on = b.act === actRef.current && ready.current;
        const a = on ? sm(p, b.t[0], b.t[1]) : 0, z = on ? sm(p, b.t[2], b.t[3]) : 1;
        const o = a * (1 - z) * (1 - cover);
        put(el, "opacity", o.toFixed(3));
        put(el, "visibility", o < 0.02 ? "hidden" : "visible");
        put(el, "--y", `${((1 - a) * 26 - z * 26).toFixed(1)}px`);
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
        if (el) put(el, "aria-current", index === i && raw >= a.start && (raw < a.end || a.end === 1) ? "step" : "false");
        if (el) put(el, "--f", String(value));
      });
      const next = raw > 0.45 && ready.current ? ACTS[i + 1]?.id : undefined;
      if (next && !fetched.has(next)) {
        fetched.add(next);
        (next === "blackhole" ? import("./BlackHoleAct") : FACTORY[next]()).catch(() => {});
      }
      if (next)
        for (const u of AHEAD[next] ?? [])
          if (!fetched.has(u)) {
            fetched.add(u);
            fetch(u, { priority: "low" } as RequestInit).catch(() => {});
          }
      score.current?.update(want, p, dt);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [mode, span]);

  // mount one three.js act; it takes over the canvas and graphics context of the one before
  useEffect(() => {
    if (!act || act === "blackhole" || !host.current || !tier.current) return;
    let dead = false, inst: Act | null = null;
    const canvas = takeCanvas();
    host.current.appendChild(canvas);
    const size = () => inst?.resize(innerWidth * scale.current, innerHeight * scale.current);
    const show = (f: number) => bar.current?.style.setProperty("--f", String(f));
    show(0.05);
    (async () => {
      const make = await FACTORY[act]();
      if (dead) return void keepCanvas(canvas);
      const loading = make(canvas, tier.current!);
      loading.resize(innerWidth, innerHeight);
      try {
        await loading.load((f) => { if (!dead) show(f); });
      } catch (error) {
        loading.dispose();
        throw error;
      }
      if (dead) return loading.dispose();
      inst = loading;
      size();
      live.current = inst;
      ready.current = true;
      show(1);
    })().catch((e) => {
      console.error(e); // eslint-disable-line no-console
      if (!dead) setMode("still");
    });
    addEventListener("resize", size);
    return () => {
      dead = true;
      ready.current = false;
      live.current = null;
      removeEventListener("resize", size);
      inst?.dispose();
      canvas.remove();
    };
  }, [act]);

  useEffect(() => () => score.current?.stop(), []);
  const toggleSound = async () => {
    if (!score.current) score.current = new (await import("./sound")).Score();
    setSound(score.current.toggle());
  };

  if (mode === "still") return <Still />;
  return (
    <>
      <div className="stage" aria-hidden="true">
        <div ref={host} className="host" />
        {mode === "live" && act === "blackhole" && tier.current && (
          <BlackHoleAct progress={progress} tier={tier.current} onReady={() => (ready.current = true)} onVoid={() => goTo("tesseract")} />
        )}
        <div ref={curtain} className="curtain"><div ref={bar} className="load" /></div>
      </div>
      <header className="top">
        <Link href="/resume" className="name">{person.name}</Link>
        <nav aria-label="Shortcuts">
          <button type="button" onClick={toggleSound} aria-pressed={sound}>{sound ? "Sound on" : "Sound off"}</button>
          <Link href="/resume">Résumé</Link>
          <button type="button" onClick={() => goTo("tesseract", 0.97)}>Contact</button>
        </nav>
      </header>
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
          <button key={a.label} type="button" ref={(e) => { railEls.current[n] = e; }} onClick={() => goTo(a.id, a.start || (["water", "ice", "tesseract"].includes(a.id) ? 0.067 : 0.002))}>{a.label}</button>
        ))}
      </nav>
      <div style={{ height: `${ACTS.reduce((s, a) => s + a.vh, 0)}vh` }} aria-hidden="true" />
    </>
  );
}

/** For reduced motion, very old devices, or any 3D failure: the same words over rendered stills. */
function Still() {
  return (
    <main className="still">
      {BEATS.map((b, n) => {
        const first = BEATS.findIndex((x) => x.act === b.act) === n;
        return (
          <section key={n} className={first ? "lead-in" : ""}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {first && <img src={`/img/still-${b.act === "home" ? "earth" : b.act}.jpg`} alt="" loading={n ? "lazy" : "eager"} />}
            <div className="copy">{b.body}</div>
          </section>
        );
      })}
    </main>
  );
}
