import type { Tier } from "./tier";

export type ActId = "home" | "launch" | "orbit" | "saturn" | "wormhole" | "earth" | "water" | "ice" | "blackhole" | "tesseract";

/** Every 3D act obeys the same contract, so the director can swap them blindly. */
export interface Act {
  load(onProgress: (f: number) => void): Promise<void>;
  setProgress(p: number): void;
  resize(w: number, h: number): void;
  /** Draw one frame. dt in seconds, clamped by the director; t is seconds since load. */
  frame(dt: number, t: number): void;
  /** Optional clickable points, in CSS pixels with an opacity. */
  pins?(): { x: number; y: number; a: number }[];
  dispose(): void;
}

export type ActFactory = ((canvas: HTMLCanvasElement, tier: Tier) => Act) & {
  /** Makes the heavy shapes beforehand, a few at a time, with `rest` in between. The next call of the factory uses them. */
  ahead?: (tier: Tier, rest: () => Promise<void>) => Promise<void>;
};

// Before the 860 vh surface story and its copy, the way down takes 400: 170 from the edge of space into the
// cloud, and 230 from the cloud to standing in the water.
export const DESCENT = 400 / (860 + 400), ENTRY = 170 / 400;
export const surfaceTime = (x: number) => Math.max(0,(x-DESCENT)/(1-DESCENT));
/** The launch: 110 vh to come down out of the sky, past the opening doors and into the bunker, 270 for the countdown and the climb, 236 on the hull,
 *  and 170 beside the ship while the second stage is let go. */
export const REVEAL = 110 / 786, LIFT = (110 + 270) / 786, COAST = 170 / 236;
export const liftTime = (x: number) => Math.min(1, Math.max(0, x - REVEAL) / (LIFT - REVEAL));
/** 0 to 1 on the hull, and on to 1 + COAST beside the ship. */
export const hullTime = (x: number) => Math.max(0, (x - LIFT) / (1 - LIFT)) * (1 + COAST);
export const coastTime = (hull: number) => Math.max(0, (hull - 1) / COAST);
/** On the hull: the engines stop, the empty stage is let go, the second engine lights, and the last shot begins. */
export const STAGING = { cutoff: .24, part: .30, relight: .47, away: .62 };
/** Beside the ship: the second engine stops, its stage is let go, and the third engine lights. */
export const SECOND = { cutoff: .17, part: .27, relight: .54 };
/** The flight, the docking and home take 860 vh. For 125 more the ship flies on and the Earth shrinks behind it.
 *  For the last 190 its engines are cold and it drifts away from us into the dark. */
export const HOMEWARD = 860 / (860 + 125 + 190), ADRIFT = (860 + 125) / (860 + 125 + 190);
export const orbitTime = (x: number) => Math.min(1, x / HOMEWARD);
/** Saturn alone, then the crossing under the rings, take 260 vh. The night side follows. */
export const SATURN_LEG = 260 / (260 + 100);
/** The wormhole is first a flaw among the stars, far off, for 90 vh. The passage takes 215,
 *  and for 180 after it the ship lies in the new system while the Ranger leaves for the first planet. */
export const DISTANT = 90 / (90 + 215 + 180), ARRIVED = (90 + 215) / (90 + 215 + 180);
/** Where each part of the farmhouse departure falls on its scroll. */
export const LEAVE = { start: .125, back: .225, stop: .40, cut: .425, go: .455, lane: .655, by: .955 };

/** The farmhouse takes 420 vh as far as the truck has gone by. For 80 more, still on the same clock and so past 1,
 *  it drives away while the camera climbs and tips up into the sky, where the chase begins. */
export const CLIMB = 80 / 420;
export const homeTime = (x: number) => x * (1 + CLIMB);

/** The chase keeps its own clock. The turn into the corn and the shots down among it are short, so they get up to
 *  twice the scroll; the rate changes gradually, and nothing jumps. */
const CHASE = (() => {
  const ease = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const cost = (p: number) => 1 + .9 * ease(p, .47, .515) * (1 - ease(p, .56, .60)) + .7 * ease(p, .62, .66) * (1 - ease(p, .725, .75));
  const sum = [0], N = 500;
  for (let i = 0; i < N; i++) sum.push(sum[i]! + cost((i + .5) / N));
  return sum.map((v) => v / sum[N]!);
})();
/** The chase's clock at a place on its scroll, and the other way round. */
export const chaseTime = (x: number) => {
  const N = CHASE.length - 1, at = Math.min(1, Math.max(0, x));
  let a = 0, b = N;
  while (b - a > 1) { const m = (a + b) >> 1; if (CHASE[m]! <= at) a = m; else b = m; }
  return (a + (at - CHASE[a]!) / (CHASE[b]! - CHASE[a]!)) / N;
};
export const chaseScroll = (p: number) => {
  const N = CHASE.length - 1, i = Math.min(N - 1, Math.floor(p * N));
  return CHASE[i]! + (CHASE[i + 1]! - CHASE[i]!) * (p * N - i);
};

/** Fastest playback in screen heights a second, where a scene has something heavy to move. */
export const paceAt = (id: ActId, p: number) => id === "home" ? (homeTime(p) > .2 && homeTime(p) < .66 ? .52 : .72) : undefined;
export const ACTS: { id: ActId; label: string; vh: number }[] = [
  { id: "home", label: "Homestead", vh: 500 },
  { id: "earth", label: "The Pursuit", vh: 735 },
  { id: "launch", label: "Liftoff", vh: 786 },
  { id: "orbit", label: "Endurance", vh: 1175 },
  { id: "saturn", label: "Saturn", vh: 360 },
  { id: "wormhole", label: "The Crossing", vh: 485 },
  { id: "water", label: "Miller’s Planet", vh: 1260 },
  { id: "ice", label: "Mann’s Planet", vh: 440 },
  { id: "blackhole", label: "Gargantua", vh: 450 },
  { id: "tesseract", label: "The Tesseract", vh: 700 },
];

/** The three points in the bedroom, and where on the scroll the camera rests at each. */
export const ROOM_POINTS = [
  { label: "About", p: 0.6, color: "#60a5fa" },
  { label: "Projects", p: 0.77, color: "#d4af37" },
  { label: "Skills and contact", p: 0.96, color: "#4ade80" },
];
