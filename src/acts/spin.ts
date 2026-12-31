/**
 * The one rotation of the Endurance. Every chapter that shows the ship reads the same
 * angle, so it never jumps back at a cut and never waits for the scroll.
 * The angle is about the ship's own dock axis, +Z in the model.
 */
/** Radians per second: one turn takes 57 seconds. */
const RATE = -.11;
let angle = 0;

export const spin = () => angle;
/** Carries the ship on. The page's main clock calls this once per frame, whichever chapter is open. */
export const turnOn = (dt: number) => { angle = (angle + RATE * dt) % (Math.PI * 2); };
/** Stops it at a known moment, for still pictures. */
export const holdAt = (seconds: number) => { angle = RATE * seconds; };
