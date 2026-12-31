/** Scenes call out the moment something happens; the sound, when it is on, answers. */
export type Noise = "splash" | "crack" | "puff" | "clunk" | "lock" | "ignite" | "crank";
type Ear = (kind: Noise, level: number, pan: number) => void;
let ear: Ear | undefined;
export const cue = (kind: Noise, level = 1, pan = 0) => ear?.(kind, level, pan);
export const hear = (next?: Ear) => { ear = next; };
/** True once each time `now` moves forward past a mark. A jump over it stays silent. */
export const passes = (was: number, now: number, mark: number) => was < mark && now >= mark && now - was < 0.04;
