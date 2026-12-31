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

export type ActFactory = (canvas: HTMLCanvasElement, tier: Tier) => Act;

// Reserve an arrival before the original 860 vh surface story and its copy.
export const DESCENT = 160 / (860 + 160);
export const surfaceTime = (x: number) => Math.max(0,(x-DESCENT)/(1-DESCENT));
/** The first 270 vh of the launch are the pad and the climb. The cameras on the hull take over after that. */
export const LIFT = 270 / (270 + 200);
export const liftTime = (x: number) => Math.min(1, x / LIFT);
/** The flight, the docking and home take 860 vh. For 80 more the Earth fades and the ship is alone. */
export const HOMEWARD = 860 / (860 + 80);
export const orbitTime = (x: number) => Math.min(1, x / HOMEWARD);
/** Saturn alone, then the crossing under the rings, take 260 vh. The night side follows. */
export const SATURN_LEG = 260 / (260 + 100);
/** The wormhole is first a flaw among the stars, far off, for 90 vh. */
export const DISTANT = 90 / (215 + 90);
/** Where each part of the farmhouse departure falls on its scroll. */
export const LEAVE = { start: .125, back: .225, stop: .40, cut: .425, go: .455, lane: .655, by: .955 };

/** Fastest playback in screen heights a second, where a scene has something heavy to move. */
export const paceAt = (id: ActId, p: number) => id === "home" ? (p > .2 && p < .66 ? .52 : .72) : undefined;
export const ACTS: { id: ActId; label: string; vh: number }[] = [
  { id: "home", label: "Homestead", vh: 420 },
  { id: "earth", label: "The Pursuit", vh: 640 },
  { id: "launch", label: "Liftoff", vh: 470 },
  { id: "orbit", label: "Endurance", vh: 940 },
  { id: "saturn", label: "Saturn", vh: 360 },
  { id: "wormhole", label: "The Crossing", vh: 305 },
  { id: "water", label: "Miller’s Planet", vh: 1020 },
  { id: "ice", label: "Mann’s Planet", vh: 440 },
  { id: "blackhole", label: "Gargantua", vh: 340 },
  { id: "tesseract", label: "The Tesseract", vh: 700 },
];

/** The three points in the bedroom, and where on the scroll the camera rests at each. */
export const ROOM_POINTS = [
  { label: "About", p: 0.6, color: "#60a5fa" },
  { label: "Projects", p: 0.77, color: "#d4af37" },
  { label: "Skills and contact", p: 0.96, color: "#4ade80" },
];
