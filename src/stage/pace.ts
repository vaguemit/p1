/**
 * Trades sharpness for speed, and only where that works.
 *
 * Fewer pixels help a graphics chip that is behind. They do nothing for a phone held at 30 or 45 frames a second to
 * save its battery, or one whose processor is the slow part: there the picture would only turn to blocks. So every
 * step down is a trial. If the frames do not come sooner, the pixels are given back and left alone for a while.
 */
export interface Limits {
  /** The least of its full size the picture may shrink to while it still runs at a watchable pace. */
  soft: number;
  /** And the least it may ever shrink to, when frames take longer than CRAWL. */
  hard: number;
}

/** Milliseconds a frame, on average. Beyond this, motion matters more than detail. */
export const CRAWL = 34;
const WINDOW = 24, LATE = 18, EASY = 17.2;

export class Pace {
  scale = 1;
  /** Set when the costly finishing effects are to be skipped: they go before any sharpness does. */
  lean = false;
  private acc = 0;
  /** The two longest frames of the window: a hitch now and then has another cause than the number of pixels. */
  private worst = [0, 0];
  private frames = 0;
  private slow = 0;
  private fast = 0;
  private wait = 6;
  private rest = 0;
  private patience = 40;
  private trial: { was: number; ms: number; skip: boolean } | null = null;

  constructor(private limits: Limits) {}

  /** A new scene: judge it afresh, starting from the size given. */
  reset(scale = 1) {
    this.scale = scale;
    this.lean = false;
    this.acc = this.frames = this.slow = this.fast = this.rest = 0;
    this.worst = [0, 0];
    this.wait = 6;
    this.patience = 40;
    this.trial = null;
  }

  /** Frames stopped for a while, in a hidden tab: start the count again. */
  pause() {
    this.acc = this.frames = this.slow = this.fast = 0;
    this.worst = [0, 0];
  }

  /** Feed one frame's length. True when `scale` has changed and the scene has to be resized. */
  tick(ms: number, effects: boolean): boolean {
    this.acc += ms;
    if (ms > this.worst[0]!) this.worst = [ms, this.worst[0]!];
    else if (ms > this.worst[1]!) this.worst[1] = ms;
    if (++this.frames < WINDOW) return false;
    const avg = (this.acc - this.worst[0]! - this.worst[1]!) / (this.frames - 2);
    this.acc = this.frames = 0;
    this.worst = [0, 0];
    if (this.trial) {
      // the first window after a change holds the cost of the change itself
      if (this.trial.skip) {
        this.trial.skip = false;
        return false;
      }
      const { was, ms: before } = this.trial;
      this.trial = null;
      if (avg > LATE && avg > before * .93) {
        this.scale = was;
        this.rest = this.patience;
        this.patience = Math.min(320, this.patience * 2);
        this.slow = 0;
        return true;
      }
    }
    if (this.rest > 0) this.rest--;
    this.slow = avg > LATE ? this.slow + 1 : 0;
    this.fast = avg < EASY ? this.fast + 1 : 0;
    // Give back one step at a time, more and more slowly, so the picture never pulses.
    if (this.fast >= this.wait && (this.scale < 1 || this.lean)) {
      this.fast = 0;
      this.wait = Math.min(40, this.wait * 2);
      if (this.scale < 1) {
        this.scale = Math.min(1, this.scale + .08);
        return true;
      }
      this.lean = false;
      return false;
    }
    if (this.slow < 2) return false;
    if (effects && !this.lean) {
      this.slow = 0;
      this.lean = true;
      return false;
    }
    const least = avg > CRAWL ? this.limits.hard : this.limits.soft;
    if (this.rest > 0 || this.scale <= least + .001) return false;
    this.slow = 0;
    this.trial = { was: this.scale, ms: avg, skip: true };
    // Enough of a step for its effect to show, and no more than the frame is late by.
    this.scale = Math.max(least, this.scale * Math.min(.88, Math.max(.8, Math.sqrt(16.2 / avg))));
    return true;
  }
}
