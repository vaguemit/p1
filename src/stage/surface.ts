/**
 * Canvases, and so graphics contexts, are handed from scene to scene: one for the scene on show, one for the next.
 * Destroying a context can stall the driver for seconds, which visitors feel as a freeze.
 * The station in front of the black hole needs a transparent one, so it has its own.
 */
type Kind = "stage" | "station";
const idle: Record<Kind, HTMLCanvasElement[]> = { stage: [], station: [] }, ROOM: Record<Kind, number> = { stage: 2, station: 1 };
const kinds = new WeakMap<HTMLCanvasElement, Kind>();
const lost = new WeakSet<HTMLCanvasElement>();
/** Canvases nobody is looking at yet. One graphics chip serves every scene, so theirs are built in small steps that leave the one on show its frames. */
export const unseen = new WeakSet<HTMLCanvasElement>();

export function takeCanvas(kind: Kind = "stage"): HTMLCanvasElement {
  const ready = idle[kind].pop();
  if (ready) return ready;
  const canvas = document.createElement("canvas");
  kinds.set(canvas, kind);
  // A canvas whose context the driver took away is never passed on.
  canvas.addEventListener("webglcontextlost", () => {
    lost.add(canvas);
    idle[kind] = idle[kind].filter((c) => c !== canvas);
  });
  return canvas;
}

/** False when it cannot be passed on, or enough are already waiting: the caller then destroys its own. */
export function keepCanvas(canvas: HTMLCanvasElement): boolean {
  const kind = kinds.get(canvas);
  if (!kind || lost.has(canvas)) return false;
  if (idle[kind].includes(canvas)) return true;
  if (idle[kind].length >= ROOM[kind]) return false;
  idle[kind].push(canvas);
  return true;
}
