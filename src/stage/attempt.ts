import type { ActId } from "./types";

/** How often the 3D failed to start in this tab, and where the visitor was. It outlives a reload and is forgotten once the 3D has run calmly. */
type Attempt = { n: number; act?: ActId; p?: number };
const KEY = "journey";

export function lastAttempt(): Attempt {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "") as Attempt;
    return Number.isFinite(saved.n) ? saved : { n: 0 };
  } catch {
    return { n: 0 };
  }
}

/** False when the browser keeps nothing: then a reload could repeat for ever, so do not start one. */
export function saveAttempt(attempt: Attempt): boolean {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(attempt));
    return true;
  } catch {
    return false;
  }
}

export function forgetAttempts() {
  try {
    sessionStorage.removeItem(KEY);
  } catch { /* nothing was kept */ }
}
