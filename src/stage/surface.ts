/**
 * One canvas, and so one graphics context, is handed from scene to scene.
 * Destroying a context can stall the driver for seconds, which visitors feel as a freeze.
 * The station in front of the black hole needs a transparent one, so it has its own.
 */
type Kind = "stage" | "station";
const idle: Partial<Record<Kind, HTMLCanvasElement>> = {};
const kinds = new WeakMap<HTMLCanvasElement, Kind>();
const lost = new WeakSet<HTMLCanvasElement>();

export function takeCanvas(kind: Kind = "stage"): HTMLCanvasElement {
  const ready = idle[kind];
  delete idle[kind];
  if (ready) return ready;
  const canvas = document.createElement("canvas");
  kinds.set(canvas, kind);
  // A canvas whose context the driver took away is never passed on.
  canvas.addEventListener("webglcontextlost", () => {
    lost.add(canvas);
    if (idle[kind] === canvas) delete idle[kind];
  });
  return canvas;
}

/** False when it cannot be passed on, or one is already waiting: the caller then destroys its own. */
export function keepCanvas(canvas: HTMLCanvasElement): boolean {
  const kind = kinds.get(canvas);
  if (!kind || lost.has(canvas) || (idle[kind] && idle[kind] !== canvas)) return false;
  idle[kind] = canvas;
  return true;
}
