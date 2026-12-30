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

export const ACTS: { id: ActId; label: string; vh: number }[] = [
  { id: "home", label: "The farm", vh: 145 },
  { id: "earth", label: "The chase", vh: 640 },
  { id: "launch", label: "Liftoff", vh: 270 },
  { id: "orbit", label: "Docking", vh: 620 },
  { id: "saturn", label: "Saturn", vh: 340 },
  { id: "wormhole", label: "Wormhole", vh: 165 },
  { id: "water", label: "Ocean world", vh: 860 },
  { id: "ice", label: "Ice world", vh: 440 },
  { id: "blackhole", label: "Black hole", vh: 340 },
  { id: "tesseract", label: "Tesseract", vh: 700 },
];

/** The three points in the bedroom, and where on the scroll the camera rests at each. */
export const ROOM_POINTS = [
  { label: "About", p: 0.6, color: "#60a5fa" },
  { label: "Projects", p: 0.77, color: "#d4af37" },
  { label: "Skills and contact", p: 0.96, color: "#4ade80" },
];
