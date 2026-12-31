"use client";

/** Act 3a. The existing engine, driven by scroll. It draws a restyled copy, in gargantua/. ?blackhole=original shows the engine's own, which is left as it was. */
import { useEffect, useMemo, useRef, useState } from "react";
import { WebGLCanvas } from "@/components/canvas/WebGLCanvas";
import { useMobileOptimization } from "@/hooks/useMobileOptimization";
import { DEFAULT_PARAMS, type MouseState } from "@/types/simulation";
import { WebGLRenderer as Gargantua, type GargantuaParams } from "@/gargantua/renderer";
import type { WebGLRenderer } from "@/rendering/webgl/renderer";
import { DEFAULT_FEATURES } from "@/types/features";
import { physicsBridge } from "@/engine/physics-bridge";
import { FALL, createStation } from "@/acts/station";
import { clamp, lerp, ramp } from "@/acts/kit";
import type { Tier } from "./tier";
import { keepCanvas, takeCanvas, unseen } from "./surface";

const noop = () => {};
/** How far the disc leans, in radians: as the chapter opens, and once we are close. */
const LEAN = [-.23, -.36] as const;

/** Resolves once frames come evenly, or soon after if they never do. */
const settled = () => new Promise<void>((done) => {
  const t0 = performance.now();
  let last = t0, even = 0;
  const look = (now: number) => {
    even = now - last < 20 ? even + 1 : 0;
    last = now;
    if (even >= 15 || now - t0 > 900) done();
    else requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});

export function BlackHoleAct({ on, progress, tier, onReady, onVoid, onLost }: {
  /** False while the chapter before it is still playing: everything is prepared, and nothing is drawn. */
  on: boolean;
  progress: React.MutableRefObject<number>;
  tier: Tier;
  onReady: () => void;
  onVoid: () => void;
  /** The driver took a graphics context away: the chapter has to be mounted again. */
  onLost: () => void;
}) {
  const { isMobile, getMobileFeatures } = useMobileOptimization();
  const frame = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const falling = useRef(false);
  const engine = useMemo(() => {
    let ready = noop, go = noop;
    const started = new Promise<void>((r) => (ready = r)), clear = new Promise<void>((r) => (go = r));
    return { started, clear, ready: () => ready(), go: () => go() };
  }, []);
  const stage = useMemo(() => {
    let enter = noop;
    const entered = new Promise<void>((r) => (enter = r));
    return { on: false, entered, enter: () => enter() };
  }, []);
  useEffect(() => {
    stage.on = on;
    if (on) stage.enter();
  }, [on, stage]);
  const own = useMemo(() => new URLSearchParams(location.search).get("blackhole") === "original", []);
  const base = useMemo<GargantuaParams>(() => {
    const f = isMobile ? getMobileFeatures() : DEFAULT_FEATURES;
    const light = tier.name !== "high";
    return {
      ...DEFAULT_PARAMS,
      // a thin disc, little more than four times as wide as the shadow, seen from nearer than the engine's own default
      ...(!own && { roll: LEAN[0], haze: 0, zoom: 29, diskSize: 25, diskScaleHeight: 0.085, diskDensity: 9, least: tier.phone ? 0.6 : 0 }),
      features: light ? { ...f, rayTracingQuality: "medium" } : f,
      quality: light ? "medium" : f.rayTracingQuality,
      performancePreset: light ? "balanced" : "ultra-quality",
      adaptiveResolution: true,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [params, setParams] = useState(base);
  // Every pixel is traced, so built-in graphics get a tenth fewer each way: the light is soft and the difference is
  // not visible, while the time saved keeps the ships in front of it moving evenly. ?fixed measures the full size.
  // A phone's screen is far denser and its picture small, so it gets more, down to that size again if it is slow.
  const ratio = tier.phone && !own ? (tier.name === "low" ? 1 : 1.5) : tier.name === "high" ? 1.5 : tier.name === "low" ? 0.68 : new URLSearchParams(location.search).has("fixed") ? 1 : 0.9;
  const [mouse, setMouse] = useState<MouseState>({ x: 0.5, y: 0.53 });

  useEffect(() => {
    let raf = 0, last = performance.now(), px = 0, py = 0, tx = 0, ty = 0;
    let alive = true, lost = false;
    // Both canvases report here. A crash takes them together, and counts once.
    const lose = () => {
      if (!alive || lost) return;
      lost = true;
      onLost();
    };
    const box = frame.current;
    box?.addEventListener("webglcontextlost", lose, true);
    // An engine that never got a working context says it is ready all the same.
    engine.started.then(() => {
      if (alive && box?.querySelector("canvas")?.getContext("webgl2")?.isContextLost() !== false) lose();
    });
    let t0 = last, begun = false;
    const cv = takeCanvas("station"), early = !on;
    if (early) unseen.add(cv);
    void stage.entered.then(() => unseen.delete(cv));
    overlay.current?.appendChild(cv);
    let station: ReturnType<typeof createStation> | null = null;
    try {
      if (cv.isConnected) station = createStation(cv, tier);
    } catch {
      setTimeout(() => lose()); // the browser would not give it a context
    }
    if (!station) keepCanvas(cv);
    const size = () => station?.resize(innerWidth, innerHeight);
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      tx = e.clientX / innerWidth - 0.5;
      ty = e.clientY / innerHeight - 0.5;
    };
    physicsBridge.ensureInitialized().catch(noop);
    // the station is scenery: if it is slow or missing, the black hole opens without it
    let staged = false;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const loaded = station?.load(noop).then(() => {
      if (!alive) return;
      size();
      staged = true;
    }).catch(noop);
    // One at a time: the engine draws once the station is prepared, then finds its pace unseen.
    const entered = stage.entered;
    Promise.all([entered, Promise.race([loaded, entered.then(() => wait(3500))])]).then(engine.go);
    Promise.all([entered.then(() => wait(early ? 100 : 500)), Promise.race([engine.started, entered.then(() => wait(7000))]).then(settled)]).then(() => alive && !lost && onReady());
    addEventListener("resize", size);
    addEventListener("pointermove", move, { passive: true });
    let plunge = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!stage.on) return;
      if (!begun) {
        begun = true;
        t0 = last = now;
      }
      const ms = now - last, dt = Math.min(0.05, ms / 1000), t = (now - t0) / 1000;
      // Let the black hole renderer adapt resolution once, inside the render pass.
      last = now;
      const p = progress.current;
      const k = 1 - Math.exp(-dt * 2);
      px += (tx - px) * k;
      py += (ty - py) * k;
      // approach, then a free fall whose speed keeps rising
      const near = ramp(p, 0, 0.55), fall = Math.pow(clamp((p - 0.55) / 0.4), 3);
      const wide = own ? 1 : Math.max(1, 1.12 * Math.min(1, innerHeight / innerWidth)); // an upright screen needs more room at the sides
      const zoom = lerp(lerp(base.zoom * wide, base.zoom * (own ? 0.62 : 0.6), near), 1.5, fall);
      const roll = lerp(LEAN[0], LEAN[1], near), haze = near * (1 - .55 * fall);
      const mass = lerp(base.mass, 10, fall);
      setParams((q) => (Math.abs(q.zoom - zoom) < 1e-3 && Math.abs(q.mass - mass) < 1e-4 && Math.abs((q.roll ?? roll) - roll) < 1e-4 ? q : { ...q, zoom, mass, roll, haze }));
      setMouse({ x: 0.5 + t * 0.0022 + px * 0.035, y: (own ? 0.545 : 0.562) - near * 0.022 + py * 0.02 });
      if (shade.current) shade.current.style.opacity = String(ramp(p, 0.76, 0.88));
      // A click can trigger free fall without any further scroll input.
      plunge = falling.current ? Math.max(p, plunge + dt * .46) : p;
      if (overlay.current) overlay.current.style.opacity = plunge < FALL.gone + .02 ? "1" : "0";
      if (station && staged && plunge < FALL.gone + .02) {
        station.setProgress(plunge);
        station.frame(dt, t);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      box?.removeEventListener("webglcontextlost", lose, true);
      removeEventListener("resize", size);
      removeEventListener("pointermove", move);
      // a load still under way is using the canvas: let it finish before the canvas is passed on
      loaded?.then(() => station?.dispose());
      cv.remove();
      physicsBridge.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div ref={frame} className="bh" style={on ? undefined : { visibility: "hidden" }}>
      <WebGLCanvas
        params={params}
        mouse={mouse}
        pixelRatio={ratio}
        onReady={engine.ready}
        startAfter={engine.clear}
        hint={on}
        engine={own ? undefined : (Gargantua as unknown as new () => WebGLRenderer)}
        onMouseMove={noop}
        onMouseUp={noop}
        onWheel={noop}
        onTouchStart={noop}
        onTouchMove={noop}
        onTouchEnd={noop}
        onPhaseChange={(ph) => {
          falling.current = ph !== "IDLE";
          if (ph === "VOID") onVoid();
        }}
      />
      <div ref={overlay} className="overlay" />
      <div ref={shade} className="shade" />
    </div>
  );
}
