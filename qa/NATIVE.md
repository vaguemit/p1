# Native rendering and chase verification

The new [chase](review/native/earth0.76.jpg) turns left through live instanced plants from 54% of Cornfield. The signed distance along a 30 m bend controls the pickup, its shadow, camera, crushed stems, wheel marks, chaff, exhaust and dust. The [EVA shot](review/native/orbit0.78.jpg) uses the orange suit from 01- ASTRONAUT. The nine source meshes had UVs but no texture binding, skeleton or animation. The offline importer attaches the loose JPEG, simplifies geometry and adds ten joints with blended weights. Runtime forward kinematics moves the limbs and helmet.

The new GLB is 2,028,736 bytes. Regenerate with Node 24 and the optional packages in [the pipeline notes](CINEMATIC.md) using `node blender/astronaut.cjs "../3D Models/01- ASTRONAUT"`. The previous EVA model remains available. The latest build requests only the new one. The supplied source is unchanged outside the repo.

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
