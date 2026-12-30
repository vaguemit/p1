export type Tier = {
  name: "high" | "mid" | "low";
  dpr: number;
  post: boolean;
  dof: boolean;
  density: number;
  /** Set while a scene runs behind: skip the finishing effects that cost most. */
  lean?: boolean;
};

let gpu: string | null | undefined;
/** Name of the graphics chip, null without WebGL 2. Asked once: every test context costs time. */
function gpuName(): string | null {
  if (gpu !== undefined) return gpu;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    const x = gl?.getExtension("WEBGL_debug_renderer_info");
    gpu = gl ? String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : null;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    gpu = null;
  }
  return gpu;
}

/** Pick a render budget from what the device can do, some steps lower after failed starts. Override with ?tier=low|mid|high when testing. */
export function detectTier(lower = 0): Tier {
  const forced = new URLSearchParams(location.search).get("tier");
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const phone = matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 900;
  const cores = nav.hardwareConcurrency ?? 4;
  const mem = nav.deviceMemory ?? 8;
  let name: Tier["name"] = "high";
  if (phone || cores < 8 || mem < 8) name = "mid";
  // graphics built into the processor, then no graphics chip at all
  const chip = gpuName() ?? "";
  if (/Intel(?!.*\bArc)|\bUHD\b|Radeon\(TM\) Graphics|Vega \d/i.test(chip)) name = "mid";
  if (/SwiftShader|llvmpipe|Basic Render/i.test(chip) || cores < 4 || mem < 3 || nav.connection?.saveData) name = "low";
  if (lower > 0) name = lower === 1 && name === "high" ? "mid" : "low";
  if (forced === "low" || forced === "mid" || forced === "high") name = forced;
  const dpr = devicePixelRatio || 1;
  if (name === "high") return { name, dpr: Math.min(dpr, 1.5), post: true, dof: true, density: 1 };
  if (name === "mid") return { name, dpr: Math.min(dpr, 1.25), post: true, dof: false, density: 0.55 };
  return { name, dpr: 1, post: false, dof: false, density: 0.3 };
}

/** Asks the browser again when told to: after a crash it may refuse for a while. */
export function webglWorks(again = false): boolean {
  if (again) gpu = undefined;
  return gpuName() !== null;
}
