/**
 * Keeps the film and the page apart. The page scrolls as hard as the visitor pushes it, but the film
 * runs behind it at a pace a camera could keep, and a push never carries it through a chapter it has not shown.
 * Jumps (the chapter list, Home and End, the scroll bar, a link) are not pushes: they go straight there.
 */

/** Fastest playback, how far the page may run ahead and how much of a scene still loading may be scrolled, in screen heights. */
const PACE = .95, LEASH = .7, WAITING = .1;
/** A push that goes on this long at a boundary means it. A pause this long between events starts a new push. */
const INSIST = 420, REST = 170;
const KEYS = new Set(["ArrowDown", "ArrowUp", "PageDown", "PageUp", " "]);

export interface Seat { from: number; len: number; first: boolean; last: boolean }

export class Reins {
  private pushing = false;
  private touching = false;
  private last = 0;
  /** When the current push began, and when the film came to rest against each end of the chapter. */
  private began = 0;
  private rested: [number, number] = [0, 0];
  private speed = 0;
  /** The chapter being left, and by which end: once the way is open it stays open until the next one has the stage. */
  private leaving: [number, 0 | 1] | null = null;

  constructor() {
    addEventListener("wheel", this.push, { passive: true });
    addEventListener("touchstart", this.touch, { passive: true });
    addEventListener("touchmove", this.push, { passive: true });
    addEventListener("touchend", this.lift, { passive: true });
    addEventListener("touchcancel", this.lift, { passive: true });
    addEventListener("keydown", this.key);
    addEventListener("pointerdown", this.grab);
  }
  dispose() {
    removeEventListener("wheel", this.push);
    removeEventListener("touchstart", this.touch);
    removeEventListener("touchmove", this.push);
    removeEventListener("touchend", this.lift);
    removeEventListener("touchcancel", this.lift);
    removeEventListener("keydown", this.key);
    removeEventListener("pointerdown", this.grab);
  }

  /** Whether the page is being pushed along, and not sent somewhere. */
  get pushed() { return this.pushing; }
  /** A new chapter has the stage: the film stands still at its edge. */
  enter() { this.speed = 0; this.leaving = null; this.rested = [0, 0]; }
  /** The next move is a jump, not a push. */
  free = () => { this.pushing = false; };
  private push = () => {
    const now = performance.now();
    if (!this.pushing || (!this.touching && now - this.last > REST)) this.began = now;
    this.pushing = true;
    this.last = now;
  };
  private touch = () => { this.touching = true; this.began = this.last = performance.now(); };
  private lift = () => { this.touching = false; this.last = performance.now(); };
  private key = (e: KeyboardEvent) => {
    if (e.key === "Home" || e.key === "End") this.free();
    else if (KEYS.has(e.key) && !(e.target as Element | null)?.closest?.("button,select,input,a,dialog")) this.push();
  };
  // a press beside the page is on the scroll bar
  private grab = (e: PointerEvent) => { if (e.clientX >= document.documentElement.clientWidth) this.free(); };

  /** Where the page may be, given where it wants to be and where the film is. All in pixels. */
  hold(y: number, head: number, seat: Seat, height: number, shown: boolean): number {
    const now = performance.now();
    if (!this.pushing) return y;
    if (now - this.last > 1500 && Math.abs(y - head) < 2) { this.pushing = false; this.leaving = null; return y; }
    const reach = height * (shown ? LEASH : WAITING), near = height * .03, end = seat.from + seat.len;
    if (this.leaving && this.leaving[0] !== seat.from) this.leaving = null;
    const may = (side: 0 | 1, gap: number) => {
      if (this.leaving) return this.leaving[1] === side;
      if (!shown || gap > near) { this.rested[side] = 0; return false; }
      this.rested[side] ||= now;
      // pushed again since it stopped here, or still pushing
      if (now - this.last > 120 || (this.began < this.rested[side] && now - this.rested[side] < INSIST)) return false;
      if (side ? y >= end - 1 : y <= seat.from + 1) this.leaving = [seat.from, side];
      return true;
    };
    const on = may(1, end - head), back = may(0, head - seat.from);
    const low = Math.max(head - reach, seat.first || back ? -Infinity : seat.from + 1);
    const high = Math.min(head + reach, seat.last || on ? Infinity : end - 1);
    return Math.min(high, Math.max(low, y));
  }

  /** The film's next position. It gathers speed and comes to rest like something with weight. */
  follow(at: number, to: number, len: number, height: number, dt: number, pace = PACE): number {
    if (dt <= 0) return at;
    if (!this.pushing) { this.speed = 0; return at + (to - at) * (1 - Math.exp(-dt * 4.2)); }
    const time = .25, most = pace * height / len * time, w = 2 / time, x = w * dt;
    const e = 1 / (1 + x + .48 * x * x + .235 * x * x * x), gap = Math.min(most, Math.max(-most, at - to)), aim = at - gap;
    const k = (this.speed + w * gap) * dt;
    this.speed = (this.speed - w * k) * e;
    const next = aim + (gap + k) * e;
    if ((to - at > 0) === next > to) { this.speed = 0; return to; }
    return next;
  }
}
