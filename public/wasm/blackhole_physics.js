/* @ts-self-types="./blackhole_physics.d.ts" */

export class PhysicsEngine {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        PhysicsEngineFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_physicsengine_free(ptr, 0);
    }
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
     * @param {number} ptr
     */
    attach_sab(ptr) {
        const ret = wasm.physicsengine_attach_sab(this.__wbg_ptr, ptr);
        if (ret[1]) {
            throw takeFromExternrefTable0(ret[0]);
        }
    }
    /**
     * Bekenstein-Hawking dimensionless entropy S/k_B for the current
     * hole at the supplied SI mass.
     * @param {number} mass_kg
     * @returns {number}
     */
    bekenstein_hawking_entropy_ratio(mass_kg) {
        const ret = wasm.physicsengine_bekenstein_hawking_entropy_ratio(this.__wbg_ptr, mass_kg);
        return ret;
    }
    /**
     * @param {number} r
     * @returns {number}
     */
    compute_dilation(r) {
        const ret = wasm.physicsengine_compute_dilation(this.__wbg_ptr, r);
        return ret;
    }
    /**
     * Page-Thorne flux at radius r (full GR disk flux function).
     * @param {number} r
     * @returns {number}
     */
    compute_disk_flux(r) {
        const ret = wasm.physicsengine_compute_disk_flux(this.__wbg_ptr, r);
        return ret;
    }
    /**
     * FROM embedding.rs: Flamm's paraboloid height at radius r.
     * z = 2 * sqrt(rs * (r - rs))  for Schwarzschild.
     * @param {number} r
     * @returns {number}
     */
    compute_flamm_height(r) {
        const ret = wasm.physicsengine_compute_flamm_height(this.__wbg_ptr, r);
        return ret;
    }
    /**
     * FROM frame_drag.rs: Frame-dragging angular velocity at (r, theta).
     * omega = -g_{t phi} / g_{phi phi} (ZAMO angular velocity).
     * @param {number} r
     * @param {number} theta
     * @returns {number}
     */
    compute_frame_drag_omega(r, theta) {
        const ret = wasm.physicsengine_compute_frame_drag_omega(this.__wbg_ptr, r, theta);
        return ret;
    }
    /**
     * Full GR g-factor for disk emission at radius r with impact parameter lambda.
     * @param {number} r
     * @param {number} lambda
     * @returns {number}
     */
    compute_g_factor(r, lambda) {
        const ret = wasm.physicsengine_compute_g_factor(this.__wbg_ptr, r, lambda);
        return ret;
    }
    /**
     * @returns {number}
     */
    compute_horizon() {
        const ret = wasm.physicsengine_compute_horizon(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    compute_isco() {
        const ret = wasm.physicsengine_compute_isco(this.__wbg_ptr);
        return ret;
    }
    /**
     * FROM curvature.rs: Kretschner scalar at a point.
     * K = R_{abcd} R^{abcd} -- coordinate-invariant tidal force measure.
     * @param {number} r
     * @param {number} theta
     * @returns {number}
     */
    compute_kretschner(r, theta) {
        const ret = wasm.physicsengine_compute_kretschner(this.__wbg_ptr, r, theta);
        return ret;
    }
    /**
     * FROM lightcone.rs: Light cone tilt angle at (r, theta).
     * Uses the full covariant metric: tan(alpha) = sqrt(-g_tt / g_rr).
     * @param {number} r
     * @param {number} theta
     * @returns {number}
     */
    compute_light_cone_tilt(r, theta) {
        const ret = wasm.physicsengine_compute_light_cone_tilt(this.__wbg_ptr, r, theta);
        return ret;
    }
    /**
     * @returns {number}
     */
    compute_photon_sphere() {
        const ret = wasm.physicsengine_compute_photon_sphere(this.__wbg_ptr);
        return ret;
    }
    /**
     * FROM embedding.rs: Proper radial distance between r1 and r2.
     * Integrates sqrt(g_rr) dr using the actual metric tensor.
     * @param {number} r1
     * @param {number} r2
     * @param {number} n_steps
     * @returns {number}
     */
    compute_proper_distance(r1, r2, n_steps) {
        const ret = wasm.physicsengine_compute_proper_distance(this.__wbg_ptr, r1, r2, n_steps);
        return ret;
    }
    /**
     * Bardeen critical curve: exact shadow boundary for spinning BH.
     * Returns flat array of [alpha0, beta0, alpha1, beta1, ...] pairs.
     * @param {number} theta_obs
     * @param {number} n_points
     * @returns {Float32Array}
     */
    compute_shadow_curve(theta_obs, n_points) {
        const ret = wasm.physicsengine_compute_shadow_curve(this.__wbg_ptr, theta_obs, n_points);
        return ret;
    }
    /**
     * Schwarzschild shadow radius (critical impact parameter).
     * @returns {number}
     */
    compute_shadow_radius() {
        const ret = wasm.physicsengine_compute_shadow_radius(this.__wbg_ptr);
        return ret;
    }
    /**
     * Returns the [min_alpha, max_alpha] horizontal extents of the shadow.
     * This is used to drive the D-shape flattening in the shader.
     * @param {number} theta_obs
     * @returns {Float32Array}
     */
    compute_shadow_shift(theta_obs) {
        const ret = wasm.physicsengine_compute_shadow_shift(this.__wbg_ptr, theta_obs);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * FROM curvature.rs: Generate a 2D scalar field of curvature values.
     * Returns flat array of (r, theta, K) triples.
     * @param {number} r_min
     * @param {number} r_max
     * @param {number} n_radial
     * @param {number} n_polar
     * @returns {Float32Array}
     */
    generate_curvature_field(r_min, r_max, n_radial, n_polar) {
        const ret = wasm.physicsengine_generate_curvature_field(this.__wbg_ptr, r_min, r_max, n_radial, n_polar);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    generate_disk_lut() {
        const ret = wasm.physicsengine_generate_disk_lut(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Spacetime visualization: embedding mesh for React Three Fiber
     * @param {number} r_min
     * @param {number} r_max
     * @param {number} n_radial
     * @param {number} n_angular
     * @returns {Float32Array}
     */
    generate_embedding_mesh(r_min, r_max, n_radial, n_angular) {
        const ret = wasm.physicsengine_generate_embedding_mesh(this.__wbg_ptr, r_min, r_max, n_radial, n_angular);
        return ret;
    }
    /**
     * Spacetime visualization: ergosphere mesh
     * @param {number} n_polar
     * @param {number} n_azimuthal
     * @returns {Float32Array}
     */
    generate_ergosphere_mesh(n_polar, n_azimuthal) {
        const ret = wasm.physicsengine_generate_ergosphere_mesh(this.__wbg_ptr, n_polar, n_azimuthal);
        return ret;
    }
    /**
     * FROM frame_drag.rs: Generate a 2D vector field of frame dragging.
     * Returns flat array of (r, theta, omega) triples.
     * @param {number} r_min
     * @param {number} r_max
     * @param {number} n_radial
     * @param {number} n_polar
     * @returns {Float32Array}
     */
    generate_frame_drag_field(r_min, r_max, n_radial, n_polar) {
        const ret = wasm.physicsengine_generate_frame_drag_field(this.__wbg_ptr, r_min, r_max, n_radial, n_polar);
        return ret;
    }
    /**
     * @param {number} width
     * @param {number} height
     * @param {number} max_temp
     * @returns {Float32Array}
     */
    generate_spectrum_lut(width, height, max_temp) {
        const ret = wasm.physicsengine_generate_spectrum_lut(this.__wbg_ptr, width, height, max_temp);
        return ret;
    }
    /**
     * FROM lightcone.rs: Generate a 2D field of tilt angles.
     * Returns flat array of (r, theta, tilt_angle) triples.
     * @param {number} r_min
     * @param {number} r_max
     * @param {number} n_radial
     * @param {number} n_polar
     * @returns {Float32Array}
     */
    generate_tilt_field(r_min, r_max, n_radial, n_polar) {
        const ret = wasm.physicsengine_generate_tilt_field(this.__wbg_ptr, r_min, r_max, n_radial, n_polar);
        return ret;
    }
    /**
     * @returns {number}
     */
    get_disk_lut_ptr() {
        const ret = wasm.physicsengine_get_disk_lut_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {Uint32Array}
     */
    get_sab_layout() {
        const ret = wasm.physicsengine_get_sab_layout(this.__wbg_ptr);
        var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {number}
     */
    get_sab_ptr() {
        const ret = wasm.physicsengine_get_sab_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Planck-shape Hawking spectrum sample (W·m⁻²·Hz⁻¹·sr⁻¹). The
     * readout panel labels this "illustrative"; no greybody factor.
     * @param {number} freq_hz
     * @param {number} temperature_k
     * @returns {number}
     */
    hawking_spectrum_sample(freq_hz, temperature_k) {
        const ret = wasm.physicsengine_hawking_spectrum_sample(this.__wbg_ptr, freq_hz, temperature_k);
        return ret;
    }
    /**
     * Hawking temperature T_H (Kelvin) for the current mass + spin
     * at the supplied SI rest mass. The structural Kerr correction
     * uses the dimensionless spin a*; mass is supplied separately
     * because the WASM PhysicsEngine carries dimensionless mass for
     * the imaging side and SI mass is only meaningful for the
     * quantum-readout panel.
     * @param {number} mass_kg
     * @returns {number}
     */
    hawking_temperature_kelvin(mass_kg) {
        const ret = wasm.physicsengine_hawking_temperature_kelvin(this.__wbg_ptr, mass_kg);
        return ret;
    }
    /**
     * Outer-horizon area in geometric units (M = 1).
     * @returns {number}
     */
    horizon_area_geometric() {
        const ret = wasm.physicsengine_horizon_area_geometric(this.__wbg_ptr);
        return ret;
    }
    /**
     * High-precision geodesic integration (delegates to gravitas-core).
     *
     * Returns an `Err` if `initial_state` is not exactly 8 elements
     * (4-vector position followed by 4-vector covariant momentum) or
     * if `tolerance` is non-positive. Surfaces as a JS exception that
     * the caller can catch; previously returned the malformed input
     * silently which masked configuration mistakes.
     * @param {Float64Array} initial_state
     * @param {number} steps
     * @param {number} tolerance
     * @param {boolean} use_kerr_schild
     * @returns {Float64Array}
     */
    integrate_ray_relativistic(initial_state, steps, tolerance, use_kerr_schild) {
        const ptr0 = passArrayF64ToWasm0(initial_state, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.physicsengine_integrate_ray_relativistic(this.__wbg_ptr, ptr0, len0, steps, tolerance, use_kerr_schild);
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v2 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
        return v2;
    }
    /**
     * @param {number} mass
     * @param {number} spin
     */
    constructor(mass, spin) {
        const ret = wasm.physicsengine_new(mass, spin);
        this.__wbg_ptr = ret >>> 0;
        PhysicsEngineFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * Radiative efficiency η = 1 − E_ISCO for the prograde ISCO.
     * Reproduces the Schwarzschild 5.72 % and Thorne 32 % limits.
     * @returns {number}
     */
    radiative_efficiency_prograde() {
        const ret = wasm.physicsengine_radiative_efficiency_prograde(this.__wbg_ptr);
        return ret;
    }
    /**
     * Page 1976 photon-only Schwarzschild evaporation lifetime in
     * seconds. The formula is spin-independent at leading order;
     * callers wanting the spin correction multiply the result by a
     * per-spin factor from Page 1976 Table 1 (currently TBD here;
     * the panel is illustrative).
     * @param {number} mass_kg
     * @returns {number}
     */
    schwarzschild_evaporation_time_seconds(mass_kg) {
        const ret = wasm.physicsengine_schwarzschild_evaporation_time_seconds(this.__wbg_ptr, mass_kg);
        return ret;
    }
    /**
     * @param {boolean} enabled
     */
    set_auto_spin(enabled) {
        wasm.physicsengine_set_auto_spin(this.__wbg_ptr, enabled);
    }
    /**
     * @param {number} px
     * @param {number} py
     * @param {number} pz
     * @param {number} _lx
     * @param {number} _ly
     * @param {number} _lz
     */
    set_camera_state(px, py, pz, _lx, _ly, _lz) {
        wasm.physicsengine_set_camera_state(this.__wbg_ptr, px, py, pz, _lx, _ly, _lz);
    }
    /**
     * Pandya+ 2016 thermal synchrotron absorption coefficient α_ν
     * (CGS cm⁻¹) via Kirchhoff's law in the thermal limit.
     * @param {number} freq_hz
     * @param {number} n_e_cm3
     * @param {number} t_e_kelvin
     * @param {number} b_gauss
     * @param {number} theta_b_rad
     * @returns {number}
     */
    synchrotron_absorption(freq_hz, n_e_cm3, t_e_kelvin, b_gauss, theta_b_rad) {
        const ret = wasm.physicsengine_synchrotron_absorption(this.__wbg_ptr, freq_hz, n_e_cm3, t_e_kelvin, b_gauss, theta_b_rad);
        return ret;
    }
    /**
     * Pandya+ 2016 thermal synchrotron emissivity j_ν (CGS). Caller
     * supplies the plasma state; the radiative-transfer integration
     * path is currently composed JS-side.
     * @param {number} freq_hz
     * @param {number} n_e_cm3
     * @param {number} t_e_kelvin
     * @param {number} b_gauss
     * @param {number} theta_b_rad
     * @returns {number}
     */
    synchrotron_emissivity(freq_hz, n_e_cm3, t_e_kelvin, b_gauss, theta_b_rad) {
        const ret = wasm.physicsengine_synchrotron_emissivity(this.__wbg_ptr, freq_hz, n_e_cm3, t_e_kelvin, b_gauss, theta_b_rad);
        return ret;
    }
    /**
     * SAB tick: reads inputs, updates camera, writes outputs.
     * @param {number} dt_override
     */
    tick_sab(dt_override) {
        wasm.physicsengine_tick_sab(this.__wbg_ptr, dt_override);
    }
    /**
     * @param {number} mass
     * @param {number} spin
     */
    update_params(mass, spin) {
        wasm.physicsengine_update_params(this.__wbg_ptr, mass, spin);
    }
    /**
     * Asymptotic Bz recovered from the Wald A_φ at far radius.
     * Used for renderer normalisation when streamlines land in a
     * follow-up.
     * @param {number} b0
     * @param {number} r
     * @param {number} theta
     * @returns {number}
     */
    wald_asymptotic_b_z(b0, r, theta) {
        const ret = wasm.physicsengine_wald_asymptotic_b_z(this.__wbg_ptr, b0, r, theta);
        return ret;
    }
    /**
     * Wald 1974 horizon charge q_W = 2 B_0 a M induced by spin
     * dragging the supplied uniform asymptotic field through the
     * horizon. B_0 is in geometric units (the panel converts).
     * @param {number} b0
     * @returns {number}
     */
    wald_horizon_charge(b0) {
        const ret = wasm.physicsengine_wald_horizon_charge(this.__wbg_ptr, b0);
        return ret;
    }
    /**
     * Wien peak frequency (Hz) for a Planck-shape Hawking spectrum
     * at the given temperature.
     * @param {number} temperature_k
     * @returns {number}
     */
    wien_peak_hz(temperature_k) {
        const ret = wasm.physicsengine_wien_peak_hz(this.__wbg_ptr, temperature_k);
        return ret;
    }
}
if (Symbol.dispose) PhysicsEngine.prototype[Symbol.dispose] = PhysicsEngine.prototype.free;

export function init_hooks() {
    wasm.init_hooks();
}

function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbg___wbindgen_throw_be289d5034ed271b: function(arg0, arg1) {
            throw new Error(getStringFromWasm0(arg0, arg1));
        },
        __wbg_error_7534b8e9a36f1ab4: function(arg0, arg1) {
            let deferred0_0;
            let deferred0_1;
            try {
                deferred0_0 = arg0;
                deferred0_1 = arg1;
                console.error(getStringFromWasm0(arg0, arg1));
            } finally {
                wasm.__wbindgen_free(deferred0_0, deferred0_1, 1);
            }
        },
        __wbg_new_8a6f238a6ece86ea: function() {
            const ret = new Error();
            return ret;
        },
        __wbg_new_from_slice_132ef6dc5072cf68: function(arg0, arg1) {
            const ret = new Float32Array(getArrayF32FromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_stack_0ed75d68575b0f3c: function(arg0, arg1) {
            const ret = arg1.stack;
            const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            const len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32(arg0 + 4 * 1, len1, true);
            getDataViewMemory0().setInt32(arg0 + 4 * 0, ptr1, true);
        },
        __wbindgen_cast_0000000000000001: function(arg0, arg1) {
            // Cast intrinsic for `Ref(String) -> Externref`.
            const ret = getStringFromWasm0(arg0, arg1);
            return ret;
        },
        __wbindgen_init_externref_table: function() {
            const table = wasm.__wbindgen_externrefs;
            const offset = table.grow(4);
            table.set(0, undefined);
            table.set(offset + 0, undefined);
            table.set(offset + 1, null);
            table.set(offset + 2, true);
            table.set(offset + 3, false);
        },
    };
    return {
        __proto__: null,
        "./blackhole_physics_bg.js": import0,
    };
}

const PhysicsEngineFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_physicsengine_free(ptr >>> 0, 1));

function getArrayF32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getFloat32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

function getArrayF64FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getFloat64ArrayMemory0().subarray(ptr / 8, ptr / 8 + len);
}

function getArrayU32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

let cachedDataViewMemory0 = null;
function getDataViewMemory0() {
    if (cachedDataViewMemory0 === null || cachedDataViewMemory0.buffer.detached === true || (cachedDataViewMemory0.buffer.detached === undefined && cachedDataViewMemory0.buffer !== wasm.memory.buffer)) {
        cachedDataViewMemory0 = new DataView(wasm.memory.buffer);
    }
    return cachedDataViewMemory0;
}

let cachedFloat32ArrayMemory0 = null;
function getFloat32ArrayMemory0() {
    if (cachedFloat32ArrayMemory0 === null || cachedFloat32ArrayMemory0.byteLength === 0) {
        cachedFloat32ArrayMemory0 = new Float32Array(wasm.memory.buffer);
    }
    return cachedFloat32ArrayMemory0;
}

let cachedFloat64ArrayMemory0 = null;
function getFloat64ArrayMemory0() {
    if (cachedFloat64ArrayMemory0 === null || cachedFloat64ArrayMemory0.byteLength === 0) {
        cachedFloat64ArrayMemory0 = new Float64Array(wasm.memory.buffer);
    }
    return cachedFloat64ArrayMemory0;
}

function getStringFromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return decodeText(ptr, len);
}

let cachedUint32ArrayMemory0 = null;
function getUint32ArrayMemory0() {
    if (cachedUint32ArrayMemory0 === null || cachedUint32ArrayMemory0.byteLength === 0) {
        cachedUint32ArrayMemory0 = new Uint32Array(wasm.memory.buffer);
    }
    return cachedUint32ArrayMemory0;
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

function passArrayF64ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 8, 8) >>> 0;
    getFloat64ArrayMemory0().set(arg, ptr / 8);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passStringToWasm0(arg, malloc, realloc) {
    if (realloc === undefined) {
        const buf = cachedTextEncoder.encode(arg);
        const ptr = malloc(buf.length, 1) >>> 0;
        getUint8ArrayMemory0().subarray(ptr, ptr + buf.length).set(buf);
        WASM_VECTOR_LEN = buf.length;
        return ptr;
    }

    let len = arg.length;
    let ptr = malloc(len, 1) >>> 0;

    const mem = getUint8ArrayMemory0();

    let offset = 0;

    for (; offset < len; offset++) {
        const code = arg.charCodeAt(offset);
        if (code > 0x7F) break;
        mem[ptr + offset] = code;
    }
    if (offset !== len) {
        if (offset !== 0) {
            arg = arg.slice(offset);
        }
        ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
        const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
        const ret = cachedTextEncoder.encodeInto(arg, view);

        offset += ret.written;
        ptr = realloc(ptr, len, offset, 1) >>> 0;
    }

    WASM_VECTOR_LEN = offset;
    return ptr;
}

function takeFromExternrefTable0(idx) {
    const value = wasm.__wbindgen_externrefs.get(idx);
    wasm.__externref_table_dealloc(idx);
    return value;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
cachedTextDecoder.decode();
const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(ptr, len) {
    numBytesDecoded += len;
    if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
        cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
        cachedTextDecoder.decode();
        numBytesDecoded = len;
    }
    return cachedTextDecoder.decode(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

const cachedTextEncoder = new TextEncoder();

if (!('encodeInto' in cachedTextEncoder)) {
    cachedTextEncoder.encodeInto = function (arg, view) {
        const buf = cachedTextEncoder.encode(arg);
        view.set(buf);
        return {
            read: arg.length,
            written: buf.length
        };
    };
}

let WASM_VECTOR_LEN = 0;

let wasmModule, wasm;
function __wbg_finalize_init(instance, module) {
    wasm = instance.exports;
    wasmModule = module;
    cachedDataViewMemory0 = null;
    cachedFloat32ArrayMemory0 = null;
    cachedFloat64ArrayMemory0 = null;
    cachedUint32ArrayMemory0 = null;
    cachedUint8ArrayMemory0 = null;
    wasm.__wbindgen_start();
    return wasm;
}

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = module.ok && expectedResponseType(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else { throw e; }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }

    function expectedResponseType(type) {
        switch (type) {
            case 'basic': case 'cors': case 'default': return true;
        }
        return false;
    }
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (module !== undefined) {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;


    if (module_or_path !== undefined) {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (module_or_path === undefined) {
        module_or_path = new URL('blackhole_physics_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync, __wbg_init as default };
