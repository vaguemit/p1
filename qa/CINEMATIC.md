# Cinematic updates

> Later work on 30 December (new chase, launch, ocean and ice shots, live sound, speed) is in [REPORT.md](REPORT.md). In the docking section below, the lander has since been replaced by the supplied Ranger.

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

The supplied sources remain outside the project. To regenerate the five additional assets with Node 24, install @gltf-transform/core, @gltf-transform/extensions and @gltf-transform/functions 4.5.1, meshoptimizer 1.3 and sharp 0.35 in a separate tool directory on NODE_PATH. Run `node blender/prepare-orbit.cjs "../3D Models"` from the project. Then run `node --max-old-space-size=6144 blender/prepare-saturn.cjs "../3D Models"` for Saturn. The 235 MB source is never served. The EVA suit is posed and no longer used by the docking shot. The original docking clip has zero translation throughout, so the paired ports use scripted alignment, contact and lock.

Existing Blender smoke, cloth and fractured ice use baked playback. Shadows, scattering, screen-space lighting, mirrored water and velocity reprojection remain approximations. This pass did not add live FLIP/VDB, general IK, hardware ray tracing or path-traced GI.

## Docking and Saturn, 30 December

The astronaut and gantry are gone from the docking shot. The project's own lander (blender/probe.py) backs its stern port onto the front port of the supplied Endurance (`ring.glb`), at the model's own scale. The Endurance stops turning during the approach while the lander rolls to match it. The approach, attitude jets, soft capture, rebound, latching and camera all follow scroll and reverse cleanly. [Final frames](review/docking).

`blender/prepare-saturn.cjs` reduces the supplied model from 235,282,654 to 1,084,860 bytes plus about 0.28 MB of textures. The planet (30,720 triangles), ring sheet (4,320) and two moons keep their geometry. The 1,068,864 triangles of ring debris are 283,229 separate grains. 90,000 are stored as points in shuffled order. High draws 90,000, mid 45,000 and low 16,000. Ring density now comes from the alpha channel of the supplied texture and follows the model's UVs. The previous shader had the rings reversed.

The supplied Endurance is the ship in the wide orbit shot, the docking, the wormhole and the black hole. `src/acts/endurance.ts` holds its finish and its passage through the wormhole. The model file itself is unchanged.

In the wormhole it starts beside the camera, crosses the mouth at 60% and flies on over the far galaxy. Past the mouth each vertex is drawn where its bent ray would arrive, light gathers where the mouth cuts the hull, and the mouth ripples. The bending is an approximation that follows the chapter's own lens, not traced light. [Final frames](review/wormhole).

New in the docking shot: scorch decals beside the jets (projected geometry, not on low), frost and condensation on the cabin glass (not on low), and spring motion after contact in the whip aerial and soft collar. All of it follows scroll.

On the mid tier the Cornfield fog is marched at half size and rebuilt along depth edges. Mean difference from the full-size march was under 2 of 255 in five views. On mid and low the Cornfield ground, plants and fog read their noise from a baked table. The sky keeps the original clouds. The same table was tried in the Farmhouse and dropped, because it changed the clouds for a gain of 2 to 3 fps. High is unchanged. The automatic resolution step is now in proportion to how late the frames are.

| Moving test at 1920 x 1080 | Cornfield | Docking |
| --- | ---: | ---: |
| RTX 3050 Ti, high | 59.7 fps | 60.0 fps |
| Intel UHD, mid, full resolution forced | 40 to 44 fps, was 38 to 39 | 50 to 52 fps, was 58 to 60 |
| Intel UHD as a visitor gets it | close to 60 fps at 87 to 88% resolution, was 84% | 52 to 60 fps at 100% resolution |
| Phone emulation, 390 x 844 | 59.7 fps | 60.0 fps |

The wormhole with the Endurance holds 60 fps on Intel at full resolution. Below the high tier the ship uses a two-sample wear shader, because the full one cost docking about 14 fps there.

Timed per draw on Intel, resolving the multisampled colour and depth takes 5 to 6 ms of each frame. Depth accounts for most of that. Fog, occlusion and motion blur all read it.

No physical phone or Safari was tested. WebGL has no hardware ray tracing. Reflections, occlusion and bounce light are planar, screen-space or baked. Smoke, fire, cloth and fracture are baked simulations, not live FLIP, VDB or Pyro.
