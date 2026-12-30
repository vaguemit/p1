# Native rendering and chase verification

> The latest measurements are in [REPORT.md](REPORT.md).

> 30 December: the astronaut walk and the extracted-map Saturn were replaced. For the current docking shot and Saturn model, see [the cinematic notes](CINEMATIC.md#docking-and-saturn-30-december).

The new [chase](review/native/earth0.76.jpg) turns left through live instanced plants from 54% of Cornfield. The signed distance along a 30 m bend controls the pickup, its shadow, camera, crushed stems, wheel marks, chaff, exhaust and dust. The [docking walk](review/native/walk.jpg) uses the orange suit from 01- ASTRONAUT. The nine source meshes had UVs but no texture binding, skeleton or animation. The offline importer attaches the loose JPEG, simplifies geometry and binds 81,878 vertices to a 17-joint skeleton with blended skin weights. The exported MagneticWalk clip drives the hips, knees, ankles, toes, torso, helmet and arms.

The new GLB is 2,070,716 bytes. Regenerate with Node 24 and the optional packages in [the pipeline notes](CINEMATIC.md) using `node blender/astronaut.cjs "../3D Models/01- ASTRONAUT"`. The previous EVA model remains available. The latest build requests only the new one. The supplied source is unchanged outside the repo.

## Measurements

Production Next.js, headless Chrome on Windows, AC power, 1920 × 1080 at DPR 1. The new fixed mode prevents the shared renderer from switching off effects or scaling resolution during QA. The black hole has its own adaptive renderer. It is measured by callback intervals and submissions, with no assertion about its internal resolution. The regular site retains adaptive recovery for slower devices.

Final RTX 3050 Ti high-tier measurements across 240 consecutive animation intervals per shot, with 4× MSAA, finishing effects and depth of field available. The test requested the discrete GPU only in the test browser and checked the actual renderer string. Timings include startup and teardown of the previous document. First visible means the curtain opacity crossed below 0.9. The first shot used a new browser context and subsequent visits shared caches.

| Shot | First visible | Fully revealed | Mean fps | p95 ms | Worst ms | Peak sampled JS heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Cornfield 68% | 7.04 s | 7.24 s | 60.0 | 16.80 | 16.89 | 20 MB |
| Cornfield 78% | 0.66 s | 0.86 s | 60.0 | 16.81 | 16.92 | 39 MB |
| Docking 76% | 1.09 s | 1.29 s | 60.0 | 16.80 | 16.95 | 41 MB |
| Docking 94% | 0.46 s | 0.66 s | 60.0 | 16.79 | 16.91 | 67 MB |

### Integrated GPU comparison

Before the new choreography, the optimization pass was compared with the previous renderer at fixed 1080p mid, 2× MSAA. Each row is one direct navigation sampled for 120 callbacks from reveal. Other Chrome activity competed for the Intel GPU, reaching 72% usage at one check. The differences include load variability. The ice lighting overlap was added after these samples.

| Shot | Full reveal before → after | Mean fps before → after | p95 before → after |
| --- | --- | --- | --- |
| Farmhouse | 7.58 → 6.00 s | 28.8 → 34.6 | 50.0 → 33.5 ms |
| Cornfield | 7.70 → 6.10 s | 28.4 → 36.4 | 50.0 → 33.4 ms |
| Ice | 6.25 → 7.53 s | 31.6 → 34.3 | 50.0 → 33.8 ms |
| Cornfield repeat | 1.55 → 2.47 s | 18.7 → 25.6 | 116.9 → 50.4 ms |

Of 14 before/after 1080p frozen captures for the optimization pass, 12 were byte-identical. Two orbital shots differed by under 0.001 intensity levels on average per RGB channel. The [new composition examples](review/native) are separate 1280 × 720 high-tier captures.

The 3 s initial and 0.5 s preloaded targets are not consistently met. Callbacks do not prove GPU frame time or sustained mobile performance. Heap samples exclude texture and GPU memory. Mobile testing is browser emulation. No physical iPhone or Android was tested.

## Reproduce

Run `npm run build` and `npm run start`. The QA tools use Chrome, playwright-core and gltf-validator. Run each command separately.

- `node qa/journey.cjs --native --high --discrete` checks every chapter, the contact panel and fallback.
- `node qa/native.cjs --high --discrete --chase` measures the four shots above. Omit --chase for Farmhouse, Cornfield, Ice and the Cornfield repeat. Use --quick for 120 intervals.
- `node qa/movement.cjs --discrete` moves through the turn and docking in both directions. Use --phone on its own for adaptive emulation.
- `node qa/access.cjs` exercises compact layouts, interrupted jumps, rotation, reduced motion and context loss.
- `node qa/shots.cjs captures 1920 1080 mid` records matching frozen views.

This work retains the existing baked smoke, cloth and ice fracture playback. Material, weather and interaction effects depend on the scene. The new rig uses FK. There is no general IK solver, live VDB/FLIP, hardware ray tracing, full subsurface transport or path-traced GI. Room geometry and the independent black hole engine are unchanged.

## Motion and regression results

On the revised scenes, the ten-chapter high-tier journey test measured 60.0 callbacks/s at the nine Three.js entries, with p95 of 16.8 ms. The separate black hole averaged 57.6, submitting 120 renders in 120 intervals. The ten model checks passed with zero errors or warnings. The full build and type check passed. The browser tests covered the contact dialog, reduced motion, keyboard navigation, five project links, rapid jumps, rotation and deliberate loss of the graphics context.

The first two continuous RTX chase tests each hit a 250 ms stall as the Codeforces panel became visible. The final change prepares that layer while the scene loads. In the production retest the 360-interval forward and reverse chase averaged 59.85 callbacks/s with p95 16.80 ms and a worst interval of 33.25 ms. Docking averaged 60.02, p95 16.81 ms and worst 16.94 ms. Both kept the full high tier at 1920 × 1080. Before the caption change, phone emulation at 390 × 844 with DPR 2 used a 487 × 1055 drawing buffer at mid tier. Both moving shots averaged 60.0 with p95 below 16.9 ms there.

The goal of an uninterrupted 60 fps on all hardware is still unmet. Initial load and the Intel graphics results remain the largest gaps.

## Opening and lighting preparation

Run `node qa/entry.cjs` against the production server. The first measurement is the first animation callback with a loaded, laid-out opening image. The second is the fully uncovered 3D scene. These are local Chrome timings, including page startup. They do not measure network delivery from a deployed host. In the final build the two events occurred at 0.22 s and 3.62 s at 1920 × 1080, then 0.14 s and 1.04 s at 390 × 844 with emulated touch and DPR 2. An earlier run took 7.99 s to uncover the desktop scene. Cache and shader startup vary substantially.

The opening images come from the actual high-tier renderer. Regenerate them with `node qa/opening.cjs` if the starting camera or lighting changes. The title remains HTML. The test checks image selection, the handoff to WebGL and that the image stays hidden on chapter changes.

The production journey passed all ten model checks and all chapters. The nine standard chapter samples reported 60 callbacks/s at high quality and native 1080p. The independently scaled black hole reported 58.1 with 120 submissions. The beginning of this test overlapped a second browser benchmark. Reduced motion, keyboard navigation, links, interrupted transitions, rotation and simulated context loss passed separately.

In the isolated high-tier RTX 3050 Ti movement retest at native 1080p, the chase averaged 59.69 callbacks/s, p95 16.80 ms, worst 49.94 ms. Docking averaged 60.02, p95 16.81 ms, worst 16.89 ms. On Intel UHD, the mid-tier fixed 1080p quick run averaged 33.34, 31.05, 33.97 and 37.51 for Farmhouse, Cornfield, Ice and Cornfield again. Full reveal took 3.60, 7.23, 7.51 and 5.08 s respectively. The opening image reduces the blank wait. These samples do not establish a consistent reduction in live scene startup time.


## Intel UHD and walking suit

The orange suit walks along the left collar's service deck during the second half of Endurance. The exporter solves each leg against a moving ankle target, with both boots planted during weight transfer. A 1.6-second, two-step clip is embedded in the GLB. The site samples four cycles by scroll position. Pausing holds the step, reversing retraces it and the visor can still turn. The deck moves with the port. The earlier orbit captures document the old floating pose.

Run `node qa/walk.cjs` with the importer's optional dependencies. Both ankles stayed within 0.002 model units of the intended planted position at the sampled keys. All 17 joints have nonzero weights and animation channels. All tracks loop exactly across the 65 exported poses. This checks the ankle trajectories, not every deformed boot vertex.

The main GPU changes are explicit level-zero sampling of non-mipmapped render targets and avoiding work with zero contribution. The production build retains the same MSAA sample count, HDR format, render dimensions, atmospheric samples and post-processing settings. `node qa/passes.cjs` groups GPU timer queries by framebuffer operations on supported browsers. Times include instrumentation and should be used for attribution only. During development, representative Intel UHD final-pass timings dropped from about 9 to 5.8 ms at the farmhouse and from 12.5 to 8.4 ms in Cornfield at 45%. Resolving MSAA still took roughly 5 ms.

The fixed mid-tier 1920 × 1080 Intel UHD production sweep used `node qa/journey.cjs --native`. The nine standard chapter entries kept scale 1.00 and full effects. Black hole uses its own adaptive renderer. The readiness column includes the delay until the debug readout updates. The last two entries share a scene.

| Chapter | Mean callbacks/s | p95 ms | Readout ready (s) |
| --- | ---: | ---: | ---: |
| Farmhouse | 37.7 | 33.5 | 5.45 |
| Cornfield | 33.7 | 33.5 | 2.49 |
| Launch | 54.1 | 33.0 | 2.36 |
| Endurance | 60.0 | 16.8 | 1.96 |
| Wormhole | 60.0 | 16.8 | 1.30 |
| Water | 41.2 | 33.5 | 2.17 |
| Ice | 45.6 | 33.5 | 2.28 |
| Black hole | 50.7 | 33.5 | 4.39 |
| Tesseract | 60.0 | 16.9 | 1.19 |
| Room | 60.0 | 16.9 | 0.86 |

With `node qa/movement.cjs --mid`, 360 forward and reverse intervals on Intel UHD averaged 34.35 fps in the chase (p95 33.51 ms, worst 50.12 ms) and 60.02 fps during docking (p95 16.86 ms, worst 17.04 ms). The 60 fps target across all scenes is unmet.

## Live chapter transitions and visual comparison

The revised renderer reuses HDR, depth, bloom and ambient-occlusion buffers within one WebGL context. It skips a redundant fullscreen render during warm-up, overlaps post shader preparation with downloads and limits lighting waits to the shaders submitted for the bake. Tests used local Next.js production builds on the same machine. Both servers served the new GLB from the shared public directory. The comparison covers the previous application bundle at 326f33e and the revised one.

Use `node qa/transitions.cjs <first-url> <second-url>` with trailing slashes. Each run starts a fresh Chrome process, each build gets its own browser context, and the second build can benefit from GPU shader caches. The first run used `QA_COMPARE=1` to freeze time and compare screenshots. The second reversed the order and ran live. These figures measure chapter click to a fully uncovered WebGL scene, including fades. First visits are the mean of Cornfield, Launch, Endurance, Wormhole, Water and Ice. Returns are Water, Ice, Cornfield and Farmhouse.

| Order | Build | Initial live Farmhouse | Mean first visit | Mean return |
| --- | --- | ---: | ---: | ---: |
| First | Previous | 4.13 s | 1.97 s | 0.71 s |
| Second | Revised | 5.19 s | 0.78 s | 0.68 s |
| First | Revised | 4.94 s | 1.66 s | 0.67 s |
| Second | Previous | 7.09 s | 0.91 s | 0.81 s |

Across both orders mean first visits went from 1.44 s to 1.22 s, and returns from 0.76 s to 0.67 s. This small sample is sensitive to caching, GPU load and the route. Fresh direct navigation in the separate quick benchmark still took 5.72 s for Cornfield and 6.19 s for Ice. The opening poster is excluded from all these measurements.

At the seven fixed 1080p mid-tier views (Farmhouse 0%, Cornfield 45%, Launch 36%, Endurance 40%, Wormhole 54%, Water 39%, Ice 36.5%), no RGB channel differed by more than 8 of 255. The largest per-view mean absolute difference was below 0.00001. The changed astronaut sequence was checked separately at 65%, 74%, 78%, 84%, 91% and 99% of Endurance.

All ten models passed validation with no errors or warnings. On RTX 3050 Ti, the nine standard high-tier chapter entries reported 60.0 fps and the independently scaled black hole averaged 57.2 fps with 120 submissions. Moving chase and docking retests averaged 59.85 and 60.02 fps respectively. The production build, keyboard, links, reduced motion, mobile rotation, interruption, context loss and entry tests passed.

The low-tier 960 × 540 sweep also passed all ten chapters. Chrome phone emulation used a 487 × 1055 buffer and averaged 59.69 fps in the moving chase and 60.02 fps during docking. These are emulation results on the laptop GPU.

## Farmhouse, Cornfield and original music

Fixed native 1920 × 1080 at DPR 1 in headless Chrome, Intel UHD mid, full post effects and 2x MSAA. The renderer now compacts the farmhouse corn instances only when the camera changes, tightens chase distance bounds around the actual root jitter, culls grass clumps outside the view and skips canopy lighting that has zero weight. The mid tier computes lens ghosts and light shafts from the existing blurred textures during the quarter-size bloom composite, with 24 radial samples instead of 12. The main scene, depth and final output stay at native resolution. High retains its previous full-screen optics.

| Sample | Previous fps | Revised fps | Revised p95 ms |
| --- | ---: | ---: | ---: |
| Farmhouse entry | 37.7 | 48.0 | 33.3 |
| Cornfield entry | 33.7 | 35.8 | 33.5 |
| Moving chase | 34.35 | 37.45 | 33.46 |
| Moving docking | 60.02 | 60.02 | 16.83 |

These are animation callback rates, with fixed quality during the benchmark. The site retains its adaptive mode during regular use. Intel UHD still misses 60 fps on Farmhouse and Cornfield. The high-tier RTX 3050 Ti sweep saw 60 at both entries. All ten models passed validation. Run `node qa/journey.cjs --native` and `node qa/movement.cjs --mid` separately.

### Lighting data

The fixed lighting environment for each opening shot is captured from the existing sky shaders. The chase also includes the atmospheric lookup. The worker reverses gzip and horizontal channel differences to recover the half-float bit patterns. The packed maps are 499,467 and 610,907 bytes. Both decoded byte arrays matched the GPU readbacks exactly. Browsers unable to decode them use the previous live bake. The visible sky still animates. To regenerate after changing the environment shaders, build with NEXT_PUBLIC_BAKE_LIGHTING=1, serve on port 3210, run `node qa/bake-light.cjs` and rebuild with the flag unset.

### Sound

Ten original instrumental loops are under public/music. Farmhouse uses warm, sparse bells and sustained chords. The chase, launch and wormhole introduce different rhythmic pulses. Endurance uses suspended chords, Water a rocking pulse, Ice high bells and Black hole a low drone. The last chapter resolves the Tesseract pattern into a quieter major harmony in the Room. No third-party recordings were used. Rebuild with `python blender/score.py` using NumPy and ffmpeg with libmp3lame.

The live wind layer remains. Music is fetched one cue at a time after opt-in, with crossfades, cancelled stale requests and the original synth as fallback. The ten decoded stereo loops last 26.7 to 43.6 seconds. `node qa/music.cjs` verified no audio requests before opt-in, playback of every loop with nonzero audio, muting, resuming and interrupted jumps.

### Cold starts and final checks

`node qa/earth.cjs <previous-url> <new-url>` launches fresh Chrome processes and compares fixed 1080p frames. Run again with the URLs reversed and `--cold` to time direct entry alone. Local measurements include the page startup through the fully uncovered live scene. The static loading picture is excluded. Browser processes were fresh, but Windows and the graphics driver can retain caches.

| Live entry | Previous, two runs | Revised, two runs | Previous mean | Revised mean |
| --- | --- | --- | ---: | ---: |
| Farmhouse | 3.571, 3.557 s | 3.091, 3.562 s | 3.56 s | 3.33 s |
| Cornfield at 45% | 3.231, 3.561 s | 3.455, 3.434 s | 3.40 s | 3.44 s |

The two-run comparison shows a modest improvement for Farmhouse. It does not establish a cold-start improvement for Cornfield. At three farmhouse positions and five chase positions, including the turn, the largest mean absolute RGB channel change was 0.074 on a 0–255 scale. At most 14 channel samples per frame changed by more than eight levels. The production build, ten-chapter sweeps on all three tiers, links, reduced motion, interruptions, rotation, entry and simulated context loss passed. Low-tier Water averaged 22.7 fps during concurrent browser testing and 60.0 in the isolated repeat.
