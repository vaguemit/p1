# Local journey review

> 30 December: the astronaut walk and the extracted-map Saturn were replaced. For the current docking shot and Saturn model, see [the cinematic notes](qa/CINEMATIC.md#docking-and-saturn-30-december).

Use [the preview](http://127.0.0.1:3215/) or [debug controls](http://127.0.0.1:3215/?debug=1&motion=1). The preview uses MIT_PREVIEW=1 for its separate Next.js build. The existing app on 3210 keeps its original build. The debug panel shows the selected tier, canvas resolution, frame rate, mean frame interval, rolling 95th percentile over up to 120 intervals, scroll position and loaded models. Frame intervals measure browser animation callbacks. They cannot certify GPU render time or frame pacing on another device.

The slider moves within the active scene. Use the chapter controls to change scenes. Add `freeze=1` to tie the Three.js animation clock to scroll progress for shot inspection. The black hole retains its own renderer and clock.

| Shot | Query string | Check |
| --- | --- | --- |
| The farm | ?act=home&p=0 | Title, weathered pickup, porch and tall grass at sunrise |
| The chase | ?act=earth&p=0.33 | Drone low over the truck. The truck turns right into the corn after p=0.5 |
| The chase, from above | ?act=earth&p=0.76 | Drone and truck cutting a lane through the field |
| Liftoff | ?act=launch&p=0.2 | Engines, sparks and clamps. p=0.5 looks down the rocket, p=0.66 is above the cloud |
| Docking | ?act=orbit&p=0.8 | The supplied Ranger closes on the supplied Endurance and locks |
| Saturn | ?act=saturn&p=0.2 | Saturn alone, then the Endurance as a small point in front of it |
| Wormhole | ?act=wormhole&p=0.54 | Star deflection, and the Endurance crossing the mouth |
| Ocean world | ?act=water&p=0.42 | Beside the companion as it wades. The wave is at p=0.86, the climb at p=0.955 |
| Ice world | ?act=ice&p=0.365 | Skid breaking the ice. Frost on the hull at p=0.785 |
| Black hole | ?act=blackhole&p=0.32 | Unchanged simulation with the supplied Endurance on medium and high tiers |
| Tesseract | ?act=tesseract&p=0.1 | Light corridor |
| Room | ?act=tesseract&p=0.77 | Project links at the bookcase |

## Reproduce the checks

Run from the project root in PowerShell with Chrome installed. The QA packages stay outside the app.

```powershell
npm install --prefix "$env:TEMP/mitqa" playwright-core@1.66.1 gltf-validator@2.0.0-dev.3.10
$env:NODE_PATH="$env:TEMP/mitqa/node_modules"
node qa/journey.cjs http://127.0.0.1:3215/
node qa/frames.cjs http://127.0.0.1:3215/ mid
node qa/access.cjs http://127.0.0.1:3215/
$env:QA_URL="http://127.0.0.1:3215/"
node qa/loading.cjs 3
node qa/movement.cjs --mid
node qa/sound.cjs
node qa/music.cjs
node qa/recover.cjs
```

Khronos glTF Validator checks the ten model files the scenes load. The Blender exporter now writes tangents for the farmhouse, TARS and ice. The validator rejects any new warnings in the local files. Playwright checks the ten chapter buttons, local model names, browser errors, contact and reduced motion. Inspect the rendered images as well. Structural validation alone cannot detect foot sliding, texture seams or clipping. For release, use Chrome Performance traces on physical devices and a Spector.js frame capture to investigate expensive draws.

The visual sweep advances through 60 successive scroll positions in each chapter. It compares the canvas at each step to the prior frame, measures brightness and color changes, and saves eight representative views per chapter. The black hole retains its own clock. The debug build counts its render submissions separately from animation callbacks. A large change can be a deliberate turn or fade. The separate timing check samples 120 browser frame intervals per chapter after 90 warm-up frames at the entry position in low-tier Chrome at 960 × 540. It does not measure every camera position or guarantee 60 FPS at full screen.

## Asset handling

The supplied models in public/models/local are committed at the owner's request. Their permissions and credits are not resolved. See README.md. The archived proposal below describes different candidate assets. Its licence labels do not establish the rights for the supplied files.

---

## Archived proposal

# The new journey

> **Superseded.** Mit preferred the earlier version. What is built is in README.md: field and farmhouse, water, ice, black hole, room. The launch, ring, wormhole and separate house scenes below were tried and removed.

Written 29 Dec 2026. Replaces the scene order in PLAN.md. Nothing below is built yet unless it says so.

| # | Scene | What happens | Your content | Built from |
|---|---|---|---|---|
| 1 | **Cooper's house** | Dawn, dust in the air, truck parked outside. The camera drifts past the porch | Name and one-line intro | Improved version of my farmhouse, your truck |
| 2 | **Cornfield chase** | The truck tears through the corn after the drone | Degree, Codeforces | Built. Swap in your truck and corn |
| 3 | **Launch** | Dusk. Ignition, smoke, the rocket climbs until the sky goes black | Work experience | New. Saturn V model, smoke and fire in code |
| 4 | **Endurance** | Silence. The ring turns above Earth | Skills, short version | New. Endurance model |
| 5 | **Wormhole** | A glass sphere showing another galaxy. We fall through it | None: a pure visual moment | New. All code, no model |
| 6 | **Water planet** | The Ranger lands, TARS wades, the wave rises, a fast escape | AegisPath | Built. Swap in the Ranger and TARS |
| 7 | **Ice planet** | The Ranger flies low between frozen ridges and lands | Sentinel, AlgoAtlas | New. Glacier terrain, snow and cloud in code |
| 8 | **Black hole** | Your live simulation, Endurance beside it. We fall in | The BlackHole engine | Built. Swap in the Endurance |
| 9 | **Tesseract** | Falling through the light corridor | None | Built |
| 10 | **Murph's room** | The three points | About, Projects, Skills and contact | Built |

## Rules
- One scene in memory at a time, as now. New scenes are short, so the full scroll grows by about a third, not double.
- A small scene menu lets a recruiter jump straight to projects or contact.
- Target stays at 60 frames per second on this laptop's built-in graphics. Every model is reduced and compressed to under about 3 MB.
- Every free model's artist is credited on a small credits page.

## Models

| Use | Model | Licence |
|---|---|---|
| Truck | 2013 Dodge Ram 3500, David_Holiday | CC Attribution |
| Corn | Maize Corn Plant, gilles.schaeck | CC Attribution |
| TARS | TARS my version, MakarovGreenBird | CC Attribution |
| Ranger | Interstellar Ranger One, Max Vizell | CC Attribution |
| Endurance | Interstellar Endurance, devPilot | CC Attribution |
| Rocket | Apollo Saturn V Launch Vehicle, devPilot | CC Attribution |
| Ice terrain | Rocky Glacier, artfromheath | CC Attribution |
| House | My own farmhouse, improved | Ours |

Not used: the ripped copies of the house (sold for $20), the Endurance (sold for $29.99), TARS, the Ranger and the ice planet. Their artists have not allowed downloads.
Still open: the Tesseract model needs fisher007's written permission before the site goes online.

## Build order
1. New scene order and menu, with the four existing scenes working in it
2. Truck, corn, TARS, Ranger and Endurance swapped into the existing scenes
3. House, launch, Endurance scene
4. Wormhole, ice planet
5. Sound for the new scenes, phone layout, speed and full test
