import type { Act, ActFactory, ActId } from "./types";
import type { Tier } from "./tier";
import { keepCanvas, takeCanvas, unseen } from "./surface";

/**
 * The next chapter, built on a canvas nobody sees while the visitor is still in this one: models, light, shaders and
 * pictures are all on the graphics chip before the curtain moves. There is never more than one.
 */
export class Understudy {
  readonly canvas = takeCanvas();
  /** How far it has come, 0 to 1. */
  f = 0.05;
  /** Told of every step once the chapter is on stage. */
  tell: (f: number) => void = () => {};
  building = true;
  /** Its size in CSS pixels when it was built. */
  readonly w = innerWidth;
  readonly h = innerHeight;
  readonly act: Promise<Act>;
  private gone = false;

  constructor(readonly id: ActId, factory: Promise<ActFactory>, tier: Tier, private failed: () => void) {
    unseen.add(this.canvas);
    this.canvas.addEventListener("webglcontextlost", this.fall);
    this.act = this.build(factory, tier).finally(() => (this.building = false));
    this.act.catch(this.fall);
  }

  private fall = () => {
    if (!this.gone) this.failed();
  };

  private async build(factory: Promise<ActFactory>, tier: Tier): Promise<Act> {
    let act: Act | undefined;
    try {
      const make = await factory;
      // In small pieces while the chapter before this one is playing, in one go once we are wanted.
      await make.ahead?.(tier, async () => {
        if (unseen.has(this.canvas) && !this.gone) await new Promise((next) => setTimeout(next, 16));
      });
      if (this.gone) throw Error("no longer wanted");
      act = make(this.canvas, tier);
      act.resize(this.w, this.h);
      await act.load((f) => {
        this.f = f;
        this.tell(f);
      });
      return act;
    } catch (error) {
      if (act) act.dispose();
      else keepCanvas(this.canvas);
      throw error;
    }
  }

  /** On stage: whoever asked for the chapter looks after it from here, and what is left to build is built at full speed. */
  enter(tell: (f: number) => void) {
    unseen.delete(this.canvas);
    this.canvas.removeEventListener("webglcontextlost", this.fall);
    this.tell = tell;
    tell(this.f);
  }

  /** The visitor went elsewhere. Resolves when everything it held is free again. */
  async leave() {
    this.gone = true;
    this.canvas.removeEventListener("webglcontextlost", this.fall);
    await this.act.then((act) => act.dispose(), () => {});
    unseen.delete(this.canvas);
  }
}
