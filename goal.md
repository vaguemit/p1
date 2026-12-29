# Mit Parikh’s cinematic portfolio

Build an original, Interstellar-inspired portfolio that makes Mit’s engineering work easy to explore. Use the supplied models and preserve the ten-chapter journey. Aim for a grounded sense of scale, natural light, believable motion and readable typography on desktop and mobile.

## Current milestone

The [initial audit](PORTFOLIO-AUDIT.md) is complete. It covers the current build, scene captures, measured performance and remaining work. The following implementation plan is proposed for the next phase.

## 1. Give visitors a direct route to the work

- Add a persistent Projects shortcut. Make project details and contact links available without loading the 3D room.
- Share project data across Water, Room and the résumé. Include AegisPath and separate Sentinel from BlackHole. Use verified links and outcomes.
- Give mobile visitors a named chapter menu. Preserve keyboard access, reduced motion and a usable WebGL fallback.

## 2. Improve loading without sacrificing detail

- Profile Cornfield and Ice first. They took 8.16 and 7.92 seconds respectively to reach the first debug reading in the audit. Measure first visible frame separately from download, decode, shader compilation and curtain animation.
- Compare cold starts, repeat visits, normal scrolling and direct jumps. Test a single model request with fallback, staged loading and selective prefetching.
- Record frame times, render resolution and active effects together. Test recovery after temporary slowdowns. Compare matched screenshots before accepting quality changes.

## 3. Refine each chapter

| Chapter | Focus |
| --- | --- |
| Farmhouse | Keep the sunrise and clear title area. Improve ground variation, peeling paint, truck clearcoat, hanging laundry, shafts and flare. |
| Cornfield | Preserve road depth, moving cutout foliage, dust and heat shimmer. Improve drone separation and header contrast. |
| Launch | Keep the bright nozzle core while separating smoke from flame. Refine frost, scorch marks, sparks, cable motion, shake and FOV punch. |
| Endurance | Establish scale with a wider view before showing weathered hull panels. |
| Wormhole | Preserve the lensing rim and match star brightness across the transition. |
| Water | Reframe the craft and robot in portrait. Preserve wet surfaces, animated normals, planar reflections, caustics, foam and wake. |
| Ice | Make foot contact, layered fractures, frost and spring rebound visible against the snow. |
| Black hole | Preserve the independent renderer. Refine the transition from ice and protect text contrast. |
| Tesseract | Keep the corridor caption legible across bright light bands. |
| Room | Reduce visual competition from the shelves and keep project links stable while reading. |

Keep the existing probe in Water and Ice for the first pass. The supplied Ranger is available for a separate comparison that includes landing geometry, wake, reflections and fracture timing.

## 4. Evaluate graphics upgrades against visible results

- **Geometry and materials.** Review procedural modeling, non-destructive modifiers, instancing, foliage and debris scattering. Check PBR maps, anisotropy, clearcoat, subsurface scattering, parallax occlusion, displacement, edge wear, decals, frost, condensation and wetness in close shots.
- **Motion and simulation.** Review rigging, IK/FK, squash and stretch, springs, cloth, cables, soft bodies and rigid-body fractures where the action needs them. Preserve Blender bakes, vertex animation textures and flipbooks. Evaluate offline fluid, fire and smoke simulations for shots that need more depth. Layer sparks, debris, steam and embers with blackbody emission and heat distortion.
- **Lighting.** Check atmospheric scattering, clouds, fog, shafts, environment lighting, bounced light, ambient occlusion and shadows. Compare screen-space, planar and baked approaches with ray-traced references where useful. Record which effects are approximations.
- **Camera and finishing.** Check motion blur, shake, FOV, depth of field, ACES, bloom, halation, lens flare, grain, chromatic aberration and distortion. Treat “MSU” as MSAA pending clarification. Verify actual sample counts and edge quality on each tier.

## Acceptance checks

- Visitors can reach Projects and Contact in one action from the opening screen, including when 3D fails.
- All ten chapters, the résumé, project links, keyboard navigation and reduced motion work. Check portrait and landscape framing with text visible.
- Run TypeScript, model validation and journey tests against the current production build. Capture matching before-and-after shots for every changed scene.
- Target 60 fps where sustainable. Report p95 frame time, loading, stalls, memory, resolution and any effects disabled on each tested device. Test integrated and discrete GPUs, iOS Safari and Android Chrome. Identify emulated and untested devices explicitly.
- Check fast chapter changes, interrupted loads, backgrounding and resume. Confirm asset permissions, credits and clean-checkout availability before public release.
