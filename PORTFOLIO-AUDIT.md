# Mit Parikh portfolio audit

**Start with project access and scene entrances.** The strongest shots already communicate scale. Visitors can spend several seconds waiting for a scene and still miss the work it describes. Preserve the cinematic route and give visitors a direct route to the projects.

## What a visitor sees

The current local production build is [on port 3210](http://127.0.0.1:3210/). The preview on 3215 and the stored QA images predate the latest effects. The live journey has ten stops across nine acts. The corridor and bedroom share a scene.

1. **Make the work easy to find.** The header offers sound, résumé and contact. The first project appears about 36% through the scroll distance, after three consecutive scenes without portfolio copy. The Water panels have no links. The Room list omits AegisPath and combines Sentinel with BlackHole under one BlackHole link. Add a persistent Projects shortcut to an HTML section with all projects, one outcome per project and individual links where available. Use the same data for Water, Room and résumé. Keep Contact reachable without waiting for the 9.16 MB room model. See [beats](src/stage/beats.tsx), [navigation](src/stage/Journey.tsx), [scroll lengths](src/stage/types.ts) and [project data](src/content/resume.ts).
2. **Make phone navigation discoverable.** At 390 × 844 the inactive chapter names disappear, leaving nine unlabeled bars. Add a named chapter menu and a compact current chapter indicator. Keep the progress bar. Check keyboard navigation and tap targets in portrait and landscape. The mobile Water copy sits cleanly below the action, a useful pattern for other bright scenes.
3. **Check the release package.** [JOURNEY.md](JOURNEY.md) records unresolved permissions and credits, especially for the Tesseract. Confirm the actual asset sources and attribution before publishing. The supplied local models are ignored by Git. A clean checkout needs an approved asset provisioning step or tested replacements. The working tree has no initial commit. Create a reviewed baseline excluding private assets before extensive changes.

## Visual direction by shot

Aim for a restrained, original science-fiction look. Let changes in scale, light and sound carry the journey. Keep enough quiet space in frame for the work.

| Shot inspected | Next visual change |
| --- | --- |
| Farmhouse at 0% | Keep the warm silhouette. Move the overhead wire clear of the name on portrait screens and break up the uniform lawn with wheel tracks and grass near the porch. |
| Cornfield at 45% | Preserve the low chase and visible ruts. Give the drone a clearer silhouette against the sky. Strengthen contrast behind the white header on the bright right side. |
| Launch at 36% | The plume and smoke merge into white near the pad. Reduce bloom locally and preserve darker smoke edges around the tower. Keep the bright nozzle core. |
| Endurance at 55% | The ring reads clearly. Hold a wider shot before the close view so the planet and station establish scale. |
| Wormhole at 54% | The lensing already reads well. Keep the rim sharp and match star brightness on the cut from orbit. |
| Water at 39% | Portrait crops much of the craft off the left edge. Adjust the portrait camera distance and aim so the dish and legs read alongside the robot. On desktop reserve more space between the robot and the project copy. |
| Ice at 36.5% | The pale ground hides the feet and fracture. Increase local contact contrast and hold through the rebound before Experience fades in. |
| Black hole at 32% | Keep the separate renderer. Check the transition from the bright ice field to black and preserve space around the text. |
| Corridor at 10% | The bright bands cross the caption. Dim behind the words during their short appearance. |
| Room at 77% | Book spines compete with small text. Darken the copy area and let visitors pause on a stable project list. |

The supplied Ranger passed validation. Water and Ice deliberately load the three-legged probe and [the QA script](qa/journey.cjs) enforces it. Keep the probe for this pass. A craft change would require refitting foot positions, reflection, wake, fracture timing and tests together.

## Graphics inventory

| Area | Current implementation and remaining limits |
| --- | --- |
| Geometry and materials | Procedural launch assemblies, Blender processing, instanced maize with detail levels, alpha-cut leaves, PBR materials, procedural wear, frost, wetness, thermal emission and selected clearcoat and anisotropy. Road relief uses a short parallax occlusion search on mid and high. Full material map sets, editable modifier stacks, separate scorch decals, condensation and true micro-displacement are unverified across assets. Inspect close shots before adding texture memory. |
| Motion and simulation | Blender Mantaflow smoke and fire use a 64-frame flipbook. Cloth uses vertex texture playback. Ice uses baked rigid-body transforms. Ropes, cables, particles, suspension, landing response, shake and lens punch run in the browser. Keep the bakes. General IK/FK, squash and stretch, live soft bodies and live FLIP or VDB simulation are outside the demonstrated implementation. |
| Light and water | Atmospheric scattering, fog, shafts, environment lighting, scene-dependent shadows, translucent leaf and snow shading, moving normals, mirrored camera reflections, foam, caustic patterns and wakes are present. Screen-space occlusion and bounce lose off-camera detail. These techniques approximate scattering and indirect light. No general path-traced GI, ray-traced reflections, refraction, RTAO or full subsurface transport was established. The black hole traces light separately. |
| Camera and finishing | The shared Three.js pass supports ACES, bloom, depth-based motion reprojection with selected moving bodies, heat distortion, flare, chromatic separation, halation, grain and lens distortion. Motion coverage is partial for deforming geometry. Interpreting MSU as MSAA, the render target requests 4 samples on high and 2 on mid. Only high enables DoF. Low bypasses the shared finishing pass. |

Source references include [Blender bakes](blender/effects.py), [playback](src/acts/effects.ts), [field](src/acts/field.ts), [road](src/acts/earth.ts), [launch](src/acts/launch.ts), [water](src/acts/water.ts), [ice](src/acts/ice.ts), [grading](src/acts/kit.ts) and [tiers](src/stage/tier.ts).

## Measurements and next test

TypeScript passed. Running `node qa/journey.cjs http://127.0.0.1:3210/` validated seven GLBs with zero errors or warnings and passed all ten chapter checks, Contact and the forced still view. Low tier at 960 × 540 averaged 60 callbacks/s at chapter entries with p95 intervals of 16.8–16.9 ms. The black hole submitted 120 renders in 120 sampled intervals.

Chrome on this computer, local production server, mid tier at 1280 × 720. Each direct navigation used motion and debug mode at the shot above. The first measurement ends when the debug panel first reports the requested act. It includes loading, warm-up, curtain and reporting delay. Playback samples cover 240 animation callback intervals after 90 warm-up frames at a fixed scroll position.

| Scene | Navigation to first reading | Mean callbacks/s | p95 interval |
| --- | ---: | ---: | ---: |
| Cornfield | 8.16 s | 60.0 | 16.9 ms |
| Launch | 2.90 s | 60.0 | 16.8 ms |
| Wormhole | 3.46 s | 60.0 | 16.8 ms |
| Water | 4.64 s | 60.0 | 16.9 ms |
| Ice | 7.92 s | 60.0 | 16.9 ms |

These are single observations with shared browser caches. Initial readings varied under concurrent testing. Treat them as leads for profiling. All five follow-up samples ended at 1280 × 720. The debug panel omits whether the cheaper effects mode was active. Callback rates cannot establish GPU frame time, sustained mobile performance or equal image quality. Phone emulation covered Farmhouse, Launch, Water and Room at 390 × 844 with DPR 2. No physical phone or high-tier benchmark was run.

### Recommended implementation order

1. Add the project and contact routes, then test with WebGL unavailable and reduced motion enabled. Require every project to be reachable from the opening screen in one action.
2. Instrument fetch, decode, shader compilation, first visible frame and curtain completion separately. Start with Cornfield and Ice. Compare fresh and repeat visits, direct jumps and ordinary scrolling. Test replacing the serial HEAD then GET model lookup in [kit.ts](src/acts/kit.ts) with a single load that preserves fallback behavior. Profile before changing texture resolution.
3. Record the active effects mode and render scale. [Journey.tsx](src/stage/Journey.tsx) drops occlusion and motion blur after two slow windows, then can lower linear resolution to 58%. Recovery currently waits for a scene change. Test gradual recovery after sustained headroom. Compare identical shots before and after, especially leaf edges, water reflections and text.
4. Validate on integrated graphics, a discrete GPU, iOS Safari and Android Chrome. Include a sustained run, fast reversals, background and resume, and an interrupted model load. Record p95 frame time, long stalls, peak memory and context loss. Aim for 16.7 ms at 60 Hz where sustained and a stable 33.3 ms fallback where necessary. Keep the HTML route usable throughout.
