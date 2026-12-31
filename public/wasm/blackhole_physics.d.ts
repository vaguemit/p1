/* tslint:disable */
/* eslint-disable */

export class PhysicsEngine {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Attach an external SharedArrayBuffer pointer.
     *
     * # Safety
     *
     * Caller must guarantee:
     * 1. `ptr` is non-null and 4-byte aligned (f32 alignment).
     * 2. `ptr` remains valid for the lifetime of this engine.
     * 3. The JS side never writes to the PHYSICS, TELEMETRY, or LUTS
     *    blocks while this engine is running.
     *
     * (1) is checked at runtime and produces an `Err`. (2) and (3) are
     * caller responsibility and cannot be checked here.
     */
    attach_sab(ptr: number): void;
    /**
     * Bekenstein-Hawking dimensionless entropy S/k_B for the current
     * hole at the supplied SI mass.
     */
    bekenstein_hawking_entropy_ratio(mass_kg: number): number;
    compute_dilation(r: number): number;
    /**
     * Page-Thorne flux at radius r (full GR disk flux function).
     */
    compute_disk_flux(r: number): number;
    /**
     * FROM embedding.rs: Flamm's paraboloid height at radius r.
     * z = 2 * sqrt(rs * (r - rs))  for Schwarzschild.
     */
    compute_flamm_height(r: number): number;
    /**
     * FROM frame_drag.rs: Frame-dragging angular velocity at (r, theta).
     * omega = -g_{t phi} / g_{phi phi} (ZAMO angular velocity).
     */
    compute_frame_drag_omega(r: number, theta: number): number;
    /**
     * Full GR g-factor for disk emission at radius r with impact parameter lambda.
     */
    compute_g_factor(r: number, lambda: number): number;
    compute_horizon(): number;
    compute_isco(): number;
    /**
     * FROM curvature.rs: Kretschner scalar at a point.
     * K = R_{abcd} R^{abcd} -- coordinate-invariant tidal force measure.
     */
    compute_kretschner(r: number, theta: number): number;
    /**
     * FROM lightcone.rs: Light cone tilt angle at (r, theta).
     * Uses the full covariant metric: tan(alpha) = sqrt(-g_tt / g_rr).
     */
    compute_light_cone_tilt(r: number, theta: number): number;
    compute_photon_sphere(): number;
    /**
     * FROM embedding.rs: Proper radial distance between r1 and r2.
     * Integrates sqrt(g_rr) dr using the actual metric tensor.
     */
    compute_proper_distance(r1: number, r2: number, n_steps: number): number;
    /**
     * Bardeen critical curve: exact shadow boundary for spinning BH.
     * Returns flat array of [alpha0, beta0, alpha1, beta1, ...] pairs.
     */
    compute_shadow_curve(theta_obs: number, n_points: number): Float32Array;
    /**
     * Schwarzschild shadow radius (critical impact parameter).
     */
    compute_shadow_radius(): number;
    /**
     * Returns the [min_alpha, max_alpha] horizontal extents of the shadow.
     * This is used to drive the D-shape flattening in the shader.
     */
    compute_shadow_shift(theta_obs: number): Float32Array;
    /**
     * FROM curvature.rs: Generate a 2D scalar field of curvature values.
     * Returns flat array of (r, theta, K) triples.
     */
    generate_curvature_field(r_min: number, r_max: number, n_radial: number, n_polar: number): Float32Array;
    generate_disk_lut(): Float32Array;
    /**
     * Spacetime visualization: embedding mesh for React Three Fiber
     */
    generate_embedding_mesh(r_min: number, r_max: number, n_radial: number, n_angular: number): Float32Array;
    /**
     * Spacetime visualization: ergosphere mesh
     */
    generate_ergosphere_mesh(n_polar: number, n_azimuthal: number): Float32Array;
    /**
     * FROM frame_drag.rs: Generate a 2D vector field of frame dragging.
     * Returns flat array of (r, theta, omega) triples.
     */
    generate_frame_drag_field(r_min: number, r_max: number, n_radial: number, n_polar: number): Float32Array;
    generate_spectrum_lut(width: number, height: number, max_temp: number): Float32Array;
    /**
     * FROM lightcone.rs: Generate a 2D field of tilt angles.
     * Returns flat array of (r, theta, tilt_angle) triples.
     */
    generate_tilt_field(r_min: number, r_max: number, n_radial: number, n_polar: number): Float32Array;
    get_disk_lut_ptr(): number;
    get_sab_layout(): Uint32Array;
    get_sab_ptr(): number;
    /**
     * Planck-shape Hawking spectrum sample (W·m⁻²·Hz⁻¹·sr⁻¹). The
     * readout panel labels this "illustrative"; no greybody factor.
     */
    hawking_spectrum_sample(freq_hz: number, temperature_k: number): number;
    /**
     * Hawking temperature T_H (Kelvin) for the current mass + spin
     * at the supplied SI rest mass. The structural Kerr correction
     * uses the dimensionless spin a*; mass is supplied separately
     * because the WASM PhysicsEngine carries dimensionless mass for
     * the imaging side and SI mass is only meaningful for the
     * quantum-readout panel.
     */
    hawking_temperature_kelvin(mass_kg: number): number;
    /**
     * Outer-horizon area in geometric units (M = 1).
     */
    horizon_area_geometric(): number;
    /**
     * High-precision geodesic integration (delegates to gravitas-core).
     *
     * Returns an `Err` if `initial_state` is not exactly 8 elements
     * (4-vector position followed by 4-vector covariant momentum) or
     * if `tolerance` is non-positive. Surfaces as a JS exception that
     * the caller can catch; previously returned the malformed input
     * silently which masked configuration mistakes.
     */
    integrate_ray_relativistic(initial_state: Float64Array, steps: number, tolerance: number, use_kerr_schild: boolean): Float64Array;
    constructor(mass: number, spin: number);
    /**
     * Radiative efficiency η = 1 − E_ISCO for the prograde ISCO.
     * Reproduces the Schwarzschild 5.72 % and Thorne 32 % limits.
     */
    radiative_efficiency_prograde(): number;
    /**
     * Page 1976 photon-only Schwarzschild evaporation lifetime in
     * seconds. The formula is spin-independent at leading order;
     * callers wanting the spin correction multiply the result by a
     * per-spin factor from Page 1976 Table 1 (currently TBD here;
     * the panel is illustrative).
     */
    schwarzschild_evaporation_time_seconds(mass_kg: number): number;
    set_auto_spin(enabled: boolean): void;
    set_camera_state(px: number, py: number, pz: number, _lx: number, _ly: number, _lz: number): void;
    /**
     * Pandya+ 2016 thermal synchrotron absorption coefficient α_ν
     * (CGS cm⁻¹) via Kirchhoff's law in the thermal limit.
     */
    synchrotron_absorption(freq_hz: number, n_e_cm3: number, t_e_kelvin: number, b_gauss: number, theta_b_rad: number): number;
    /**
     * Pandya+ 2016 thermal synchrotron emissivity j_ν (CGS). Caller
     * supplies the plasma state; the radiative-transfer integration
     * path is currently composed JS-side.
     */
    synchrotron_emissivity(freq_hz: number, n_e_cm3: number, t_e_kelvin: number, b_gauss: number, theta_b_rad: number): number;
    /**
     * SAB tick: reads inputs, updates camera, writes outputs.
     */
    tick_sab(dt_override: number): void;
    update_params(mass: number, spin: number): void;
    /**
     * Asymptotic Bz recovered from the Wald A_φ at far radius.
     * Used for renderer normalisation when streamlines land in a
     * follow-up.
     */
    wald_asymptotic_b_z(b0: number, r: number, theta: number): number;
    /**
     * Wald 1974 horizon charge q_W = 2 B_0 a M induced by spin
     * dragging the supplied uniform asymptotic field through the
     * horizon. B_0 is in geometric units (the panel converts).
     */
    wald_horizon_charge(b0: number): number;
    /**
     * Wien peak frequency (Hz) for a Planck-shape Hawking spectrum
     * at the given temperature.
     */
    wien_peak_hz(temperature_k: number): number;
}

export function init_hooks(): void;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_physicsengine_free: (a: number, b: number) => void;
    readonly physicsengine_attach_sab: (a: number, b: number) => [number, number];
    readonly physicsengine_bekenstein_hawking_entropy_ratio: (a: number, b: number) => number;
    readonly physicsengine_compute_dilation: (a: number, b: number) => number;
    readonly physicsengine_compute_disk_flux: (a: number, b: number) => number;
    readonly physicsengine_compute_flamm_height: (a: number, b: number) => number;
    readonly physicsengine_compute_frame_drag_omega: (a: number, b: number, c: number) => number;
    readonly physicsengine_compute_g_factor: (a: number, b: number, c: number) => number;
    readonly physicsengine_compute_horizon: (a: number) => number;
    readonly physicsengine_compute_isco: (a: number) => number;
    readonly physicsengine_compute_kretschner: (a: number, b: number, c: number) => number;
    readonly physicsengine_compute_light_cone_tilt: (a: number, b: number, c: number) => number;
    readonly physicsengine_compute_photon_sphere: (a: number) => number;
    readonly physicsengine_compute_proper_distance: (a: number, b: number, c: number, d: number) => number;
    readonly physicsengine_compute_shadow_curve: (a: number, b: number, c: number) => any;
    readonly physicsengine_compute_shadow_radius: (a: number) => number;
    readonly physicsengine_compute_shadow_shift: (a: number, b: number) => [number, number];
    readonly physicsengine_generate_curvature_field: (a: number, b: number, c: number, d: number, e: number) => any;
    readonly physicsengine_generate_disk_lut: (a: number) => [number, number];
    readonly physicsengine_generate_embedding_mesh: (a: number, b: number, c: number, d: number, e: number) => any;
    readonly physicsengine_generate_ergosphere_mesh: (a: number, b: number, c: number) => any;
    readonly physicsengine_generate_frame_drag_field: (a: number, b: number, c: number, d: number, e: number) => any;
    readonly physicsengine_generate_spectrum_lut: (a: number, b: number, c: number, d: number) => any;
    readonly physicsengine_generate_tilt_field: (a: number, b: number, c: number, d: number, e: number) => any;
    readonly physicsengine_get_disk_lut_ptr: (a: number) => number;
    readonly physicsengine_get_sab_layout: (a: number) => [number, number];
    readonly physicsengine_get_sab_ptr: (a: number) => number;
    readonly physicsengine_hawking_spectrum_sample: (a: number, b: number, c: number) => number;
    readonly physicsengine_hawking_temperature_kelvin: (a: number, b: number) => number;
    readonly physicsengine_horizon_area_geometric: (a: number) => number;
    readonly physicsengine_integrate_ray_relativistic: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number, number];
    readonly physicsengine_new: (a: number, b: number) => number;
    readonly physicsengine_radiative_efficiency_prograde: (a: number) => number;
    readonly physicsengine_schwarzschild_evaporation_time_seconds: (a: number, b: number) => number;
    readonly physicsengine_set_auto_spin: (a: number, b: number) => void;
    readonly physicsengine_set_camera_state: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly physicsengine_synchrotron_absorption: (a: number, b: number, c: number, d: number, e: number, f: number) => number;
    readonly physicsengine_synchrotron_emissivity: (a: number, b: number, c: number, d: number, e: number, f: number) => number;
    readonly physicsengine_tick_sab: (a: number, b: number) => void;
    readonly physicsengine_update_params: (a: number, b: number, c: number) => void;
    readonly physicsengine_wald_asymptotic_b_z: (a: number, b: number, c: number, d: number) => number;
    readonly physicsengine_wald_horizon_charge: (a: number, b: number) => number;
    readonly physicsengine_wien_peak_hz: (a: number, b: number) => number;
    readonly init_hooks: () => void;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
