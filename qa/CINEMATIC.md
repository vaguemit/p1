# Cinematic updates

The original portfolio including its models is tagged `pre-chat`. The new five runtime assets are on main. The changes here keep ten chapters, with the orbital transfer and docking inside Endurance. The room, its assets and the black hole renderer are unchanged. The public repository includes the supplied models at the owner's request. Publication clearances were not verified.

## Production verification

Windows on AC, headless Chrome, Intel UHD Graphics via ANGLE D3D11, DPR 1, 1920 × 1080 viewport, mid tier. The RTX 3050 Ti was idle at baseline. The busiest sampled 3D process was Chrome, with ChatGPT and the desktop compositor also active. These are single observations under varying load. Direct navigations used a fresh browser followed by shared caches. No cache was flushed at OS level.

| Direct navigation | First visible (s) | Full (s) | First 240 callbacks/s | p95 (ms) | Worst (ms) | Peak sampled JS heap (MB) | Ending resolution | Ending callbacks/s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| Farmhouse | 3.34 | 3.53 | 44.3 | 33.4 | 83.3 | 27.5 | 1354 × 762 | 60.0 |
| Cornfield | 5.90 | 6.12 | 44.7 | 66.2 | 66.8 | 32.3 | 1354 × 762 | 60.0 |
| Ice | 7.13 | 7.37 | 46.8 | 33.5 | 66.9 | 27.3 | 1612 × 907 | 55.4 |
| Cornfield repeat | 2.85 | 3.08 | 46.6 | 33.5 | 66.0 | 46.9 | 1354 × 762 | 59.9 |

First visible means curtain opacity below 0.9. Full means opacity zero. Navigation includes browser startup work for the new document and prior scene teardown. Original full reveals were 5.80 s, 12.97 s, 5.02 s and 2.55 s respectively. Ice and the repeat did not improve in this run. The number of explicit GPU fences fell from 78/53/46 to one each. The final native runs all entered lean mode, skipping screen-space occlusion, associated bounce and motion blur before lowering resolution. Bloom and MSAA remained. Callback rates do not measure GPU execution time. JS heap excludes GPU and native allocations.

At 1280 × 720 mid with the animation clock frozen, in-page jumps took 0.89–2.40 s to full reveal, returning to Farmhouse took 0.65 s. The 3 s cold and 0.5 s switch targets are unmet. See [original shots](review/before29) and [updated shots](review/after29). Shot positions were set after entry, and the timing measures the transition to entry. The original and updated runs used different shader logging settings.

At 960 × 540 low all ten chapters passed at 59–60 callbacks/s with p95 16.8–16.9 ms. Black hole submitted 120 frames over 120 intervals. All ten selected model validations passed with zero errors and warnings. MSAA checks on this GPU reported 4 samples for high and 2 for mid, with 4 on the browser's default framebuffer for low. Low bypasses the finishing pass. Depth of field is high only.

[Portrait](review/portrait-water.jpg) and [landscape](review/landscape-water.jpg) are Chrome emulation with DPR 2. Tested keyboard and Escape, interrupted loading, rotation, forced WebGL loss, reduced motion, contact, five project links and résumé. No physical iOS, Android, discrete GPU, sustained thermal or background/resume measurements.

## Reproduce

Build with `npm run build`, then `npm run start`. The QA scripts use optional playwright-core, Chrome and gltf-validator. Run `node qa/journey.cjs http://127.0.0.1:3210/`, `node qa/access.cjs`, `node qa/native.cjs` and `node qa/shots.cjs qa/review/after29` separately.

The supplied sources remain outside the project. To regenerate the five additional assets with Node 24, install @gltf-transform/core, @gltf-transform/extensions and @gltf-transform/functions 4.5.1, meshoptimizer 1.3 and sharp 0.35 in a separate tool directory on NODE_PATH. Run `node blender/prepare-orbit.cjs "../3D Models"` from the project. The 235 MB Saturn source is never served. The sphere and rings use extracted maps and analytic intersections. The EVA suit is posed. The original docking clip has zero translation throughout, so the paired ports use scripted alignment, contact and lock.

Existing Blender smoke, cloth and fractured ice use baked playback. Shadows, scattering, screen-space lighting, mirrored water and velocity reprojection remain approximations. This pass did not add live FLIP/VDB, general IK, hardware ray tracing or path-traced GI.
