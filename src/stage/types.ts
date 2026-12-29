import type { Tier } from "./tier";

export type ActId = "home" | "launch" | "orbit" | "wormhole" | "earth" | "water" | "ice" | "blackhole" | "tesseract";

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

export const ACTS: { id: ActId; label: string; vh: number }[] = [
  { id: "home", label: "Farmhouse", vh: 145 },
  { id: "earth", label: "Cornfield", vh: 480 },
  { id: "launch", label: "Launch", vh: 165 },
  { id: "orbit", label: "Endurance", vh: 360 },
  { id: "wormhole", label: "Wormhole", vh: 165 },
  { id: "water", label: "Water", vh: 860 },
  { id: "ice", label: "Ice", vh: 440 },
  { id: "blackhole", label: "Black hole", vh: 340 },
  { id: "tesseract", label: "The room", vh: 700 },
];

/** The three points in the bedroom, and where on the scroll the camera rests at each. */
export const ROOM_POINTS = [
  { label: "About", p: 0.6, color: "#60a5fa" },
  { label: "Projects", p: 0.77, color: "#d4af37" },
  { label: "Skills and contact", p: 0.96, color: "#4ade80" },
];
