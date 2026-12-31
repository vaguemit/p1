/**
 * The one rotation of the Endurance. Every chapter that shows the ship reads the same
 * angle, so it never jumps back at a cut and never waits for the scroll.
 * The angle is about the ship's own dock axis, +Z in the model.
 */
/** Radians per second: one turn takes 57 seconds. */
const RATE = -.11;
let angle = 0, haste = 1, wanted = 1;

export const spin = () => angle;
/** Carries the ship on. The page's main clock calls this once per frame, whichever chapter is open. */
export const turnOn = (dt: number) => {
  haste += (wanted - haste) * (1 - Math.exp(-dt * 1.4));
  wanted = 1;
  angle = (angle + RATE * haste * dt) % (Math.PI * 2);
};
/** Turns it faster for as long as a shot asks for it, every frame; it gathers and loses the speed gradually. */
export const quicken = (times: number) => { wanted = times; };
/** Stops it at a known moment, for still pictures. */
export const holdAt = (seconds: number) => { angle = RATE * seconds; };
