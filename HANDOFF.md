# Portfolio handoff

> **Superseded, 30 December 2026.** Everything below was carried out or replaced. The current state, measurements and open items are in [qa/REPORT.md](qa/REPORT.md).

> 30 December: the astronaut walk and the extracted-map Saturn were replaced. For the current docking shot and Saturn model, see [the cinematic notes](qa/CINEMATIC.md#docking-and-saturn-30-december).

Start in C:\Users\Mit\Downloads\Mit-Portfolio. Read goal.md and PORTFOLIO-AUDIT.md for context. The latest user direction takes priority. The room is complete inside the Tesseract. Leave both the room and its assets alone. No tractor or other downloads are needed to start. The user wants one coordinated implementation pass in the new session, with performance measured before adding scenes.

## State at handoff

- No implementation changes in the handoff session. Both Next servers were stopped at the user's request to free RAM. Start only the required server when implementation begins. Port 3210 used the newer .next production build. Port 3215 used an older .next-preview. Rebuild before measuring changed code.
- The working tree was uncommitted at audit time. Preserve existing work. Keep supplied assets local, retain source files unchanged and check credits and publication rights before deployment. public/models/local is ignored by Git.
- Existing models include farmhouse, truck, corn LODs, drone, ring, Ranger, robot, ice terrain and probe. Water and Ice use the probe. QA expects it. Keep the original black hole renderer.

## New sources

All folders below are under C:\Users\Mit\Downloads\3D Models. Keep each glTF beside its images. Blender 5.0 is installed. The first three *_Textured.gltf files passed glTF Validator with external images, zero errors or warnings. No visual import test yet.

| Folder | Findings and proposed use |
| --- | --- |
| 01- Combine.Harvester | 12 meshes, separate wheel nodes, no clips. Preserve moving parts. Reuse for farm and field detail. |
| 01- International.Docking.System.IDSS | 15 meshes. Preserve the single-channel Petal_RimAction clip. Inspect its motion before scripting alignment, contact and locking for a new docking sequence. |
| 01- Rigged.NASA.Astronaut.Spacesuit | Both exports are posed, with no skin, joint attributes or clips. Use as a distant scale reference if the pose fits. Rig separately for walking. A skinned source is optional. |
| 02- Saturn | c09a1970148c43ad99db134a9d6d00b5.gltf is 235,282,654 bytes, 53 meshes, no glTF images. Seven loose PNGs include Saturn and moon maps. JSON inspected only. Check UVs, ring geometry and map assignment offline. Prefer a lightweight sphere, procedural rings and selected compressed maps for the orbital approach. Never serve the raw source. |

## Implementation order

1. Reproduce the native-resolution baseline. HP Victus, i7-12650H, 16 GB RAM, Intel UHD and RTX 3050 Ti 4 GB, 1920 × 1080 at 60 Hz. The test Chrome WebGL context used Intel UHD even with high-performance requested. Record actual renderer, device pixel ratio, power state and competing GPU load. Do not change system settings without permission.
2. In the prior instrumented local run, Farmhouse reached full reveal at 7.76 s, Cornfield 7.25 s and Ice 7.40 s. Initial 1080p mid-tier callback rates ranged from 24 to 39 fps before adaptive scaling to 1612 × 907. Cornfield low held 60 but took 8.15 s to reveal. These single observations include fades and instrumentation. Repeat cold and warm tests separately. Earlier 720p results do not establish native performance.
3. Inspect src/acts/kit.ts warmUp, caughtUp, upload, lightFrom and Grade.warm. Farmhouse issued 78 sync waits totaling about 2.2 s elapsed. Test batching uploads and draws, overlapping independent loads and preparing the next scene without holding two full scenes in memory. In src/acts/earth.ts progress can reach 100% before lighting and warm-up. In src/stage/Journey.tsx inspect prefetch after 45%, fade timing, 45-frame adaptation windows and missing within-scene recovery. Measure first useful frame separately from full reveal. Protect image quality with matched captures.
4. Aim for initial display under 3 s and preloaded switches under 0.5 s, with smooth playback and no obvious visual regression. Treat these as targets. Report results before expanding if performance remains poor. Then integrate optimized assets incrementally, keeping each new chapter lazy-loaded. Prioritize the farm, Saturn approach, docking and astronaut scale shots. Use original compositions. The earlier 18-chapter idea is a proposal, not a commitment to add everything.
5. Recheck type safety, production build, navigation, reduced motion, interruptions, desktop and mobile layouts. Existing tools include npm.cmd run type-check and qa/journey.cjs with NODE_PATH set to $env:TEMP/mitqa/node_modules and explicit URL http://127.0.0.1:3210/. Temporary diagnostics may remain in %TEMP%\mitqa\laptop-check.cjs. Update hardcoded chapter expectations as needed. Report actual test conditions, limitations and visual tradeoffs.
