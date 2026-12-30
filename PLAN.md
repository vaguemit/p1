# Interstellar portfolio: build plan

> ## Checklist, cinematic upgrade, 30 December 2026
>
> - [x] Checkpoint before the work: tag `checkpoint-before-upgrade`
> - [x] Speed: packed picture buffer, one shared noise table, hidden geometry skipped
> - [x] Farm and chase: growing farmyard, eight angles, real suspension
> - [x] Launch: engine, shoulder and cloud shots
> - [x] Docking, Saturn and wormhole with the supplied Ranger, Endurance and Saturn
> - [x] Ocean and ice: swell, footfall splashes, climb over the wave, breaking ice
> - [x] Transitions filmed forwards and backwards at eight of the nine chapter changes
> - [x] Live sound for every place, and recovery from a lost graphics context
> - [x] Text fits every tested size, still pictures regenerated
> - [ ] First view under 2 s (about 2.8 s on Intel)
> - [ ] Every first chapter change under 1 s (four of nine take 1.0 to 2.2 s)
> - [ ] A steady 60 fps on Intel in every shot (the heaviest run at 47 to 56)
> - [ ] Test on real phones and Safari
> - [ ] Permission or purchase for the supplied models
>
> Details: [qa/REPORT.md](qa/REPORT.md)

> **Status, 29 Dec 2026: built and running locally.** All acts, the résumé page, sound, the phone layout and the no-motion version work.
>
> **Changed from this plan:** Act 3b uses the existing Tesseract model, with Murph's room and the three points from the Antigravity viewer, linked by one camera path. No separate study room was made. Where the text below describes an original corridor or study, it no longer applies.
>
> **Still true:** the Tesseract model has no licence for public use (section 2, item 1). Get the artist's written permission before putting the site online. `public/img/still-tesseract.jpg` is made from it too.

Written 28 Dec 2026, before the build. This replaces the earlier Antigravity plan where the two differ; section 2 lists the differences and why.

## 1. What we are making

One website, three acts, driven by scroll. Each act carries part of your resume.

| Act | Scene | Your content | State today |
|---|---|---|---|
| 1. Earth | Cornfield chase, then the farmhouse, then lift-off | Name, degree, Codeforces | Zoom page exists. No truck, no house |
| 2. Water planet | Shallow sea, **the probe**, robot companion, giant wave | AegisPath, Sentinel, AlgoAtlas | Nothing built |
| 3a. Black hole | Your live simulation, plus a ring station | BlackHole engine | Simulation finished. No station |
| 3b. Tesseract | Light corridor, then the room behind the bookshelf | Skills, experience, contact | Viewer works, but the model cannot be published |

**Mood:** tense to warm. Dusty urgency, cold dread, awe, then a sunlit room. The last image a recruiter sees is warm, with your contact details in it.

**First thing to build: the probe.** Act 2 is the emptiest act, and the probe sets the quality bar for everything else.

## 2. What I found that changes the earlier plan

1. **The tesseract model should not go on a public site.** It is "Interstellar - Tesseract scene (final)" by fisher007. Sketchfab lists it as not downloadable, with no licence, and your copy is in a `3d_Ripper_Pro` folder. Renders made from it have the same problem. Use it privately as a layout guide. Ship our own version, or get written permission from the artist.
2. **The planned pause behind the bookshelf shows a blur.** I rendered the model from that camera point (`z = -3.2`). It sits almost against a wall of stretched texture. The start point (`z = -9.5`) looks good. Our own room fixes this with a real gap between the books.
3. **The black hole never stops its physics worker.** The renderer cleans up, but no code ends the worker in `src/engine/physics-bridge.ts`. It would keep running through Act 3b. It needs a small `dispose()` method.
4. **The fall already works.** `WebGLCanvas.tsx` uses the fall sequence. It returns to the start after the black screen, so it needs one callback to move on to the tesseract instead.
5. **Hunyuan3D output cannot be shown worldwide.** Its licence excludes the EU, UK and South Korea, including displaying what it makes. A public site is visible there.
6. **8,000 triangles is too few for the hero probe.** I would allow 20,000 to 25,000 up close, with a 6,000 version for phones. The water shader will cost far more than the probe.
7. **This folder has no repository of its own.** It sits inside a git repository covering your whole user folder, whose history is AlgoAtlas. It needs its own `git init` before any work, so nothing personal can be committed by accident.
8. **The 17 Drive images are art direction only.** Most are 736 px wide, and several carry other artists' names or film branding.

## 3. Where the code lives

Build a new Next.js app here in `Mit-Portfolio`, and copy the black hole in as one act. The live BlackHole repository stays untouched.

```
Mit-Portfolio/
  src/stage/       StageDirector, scroll progress, black curtain, preloader
  src/acts/        earth/  water/  blackhole/  tesseract/
  src/content/     resume.ts   (one source for all text)
  public/models/   probe.glb, companion.glb, station.glb, room.glb
  blender/         source .blend files and render scripts
```

Rules every act follows:

- Only one 3D scene is alive at a time. The curtain goes black, the old act frees its memory and workers, then the next one mounts. The one exception is Act 3a, where the station is a second light canvas over the black hole.
- Every act exposes the same four functions: `load`, `setProgress(0..1)`, `resize`, `dispose`.
- All fonts, textures and models are served from our own domain. The black hole needs strict security headers that can block outside files.
- Reduced-motion users and very weak devices get still images with the same text.

## 4. Act 2 and the probe (built first)

I am reading "the probe" as the lander standing in the water in Act 2. The aircraft in the cornfield is a separate, smaller model in Act 1.

### 4.1 Design

An original craft in the spirit of your references, not a copy of the film's Ranger.

- **Shape:** a low, wide wedge on three stubby legs, nose slightly down, so it reads as tired but stubborn. It must be recognisable as a plain black silhouette from every angle.
- **Character:** one round amber lamp like an eye, and a small dish that tilts like a head. It notices the wave before the visitor does.
- **Companion:** a slab-shaped robot in four hinged segments. It has no face, so it acts through posture: a lean, a pause, a look back.
- **Story detail:** scorched belly, salt line at the water level, one mismatched replacement panel.

### 4.2 How it gets made

| Step | Work | Tool |
|---|---|---|
| 1 | Three silhouette options as grey models. **You pick one** | Blender |
| 2 | Clean high-detail model with bevels, panel gaps, legs, hatch | Blender, hard-surface skill |
| 3 | Low-detail version, UVs, detail baked into textures | Retopology and baking skills |
| 4 | Materials: painted metal, bare metal, rubber, glass, salt, soot | Poly Haven, ShaderAgent |
| 5 | Rig: three legs, dish, hatch, lamp. Rigid parts, so nothing can stretch | Blender |
| 6 | Checks for holes, flipped faces, floating parts and overlaps | Asset QA skill |
| 7 | Compressed GLB, then a side-by-side against the Blender render | glTF tools |

I will model the probe by hand rather than generate it. Image-to-3D tools give soft edges and messy surfaces, which is what you asked to avoid.

### 4.3 The scene, scroll by scroll

| Scroll | What happens | Feeling | On screen |
|---|---|---|---|
| 0-10% | Out of cloud onto flat, still water. Something on the horizon looks like mountains | Relief | Act title |
| 10-30% | Slow push to the probe. Lamp wakes, dish lifts | Curiosity | AegisPath |
| 30-50% | Companion wades past. Ripples meet the legs | Warmth | Sentinel |
| 50-70% | Dish turns to the horizon and stops. The mountains are moving | Dread | None |
| 70-88% | The wave fills the frame. Probe leans, legs brace | Awe | AlgoAtlas |
| 88-100% | Engines light the water amber. Straight up through cloud to stars | Release | Transition |

### 4.4 Water

- One surface with small ripples nearby and a tall swell far away. Its height follows scroll.
- Sky reflection, darker colour with depth, foam on the crest, spray at the top edge, and fog to hide the join.
- Foam rings and wet darkening where the legs and companion meet the water, so they look planted.
- Sky: Poly Haven "Approaching Storm", which is free to use, shrunk for the web.

## 5. The other acts

**Act 1, Earth.** Keep `cornfield.png` as the base; it is clean and wide. Its small aircraft is painted into the image, so that gets removed and replaced with a moving one. Split it into sky, field and road layers. Add a pickup, dust and the aircraft, all original. The farmhouse is a new Blender render that rises at the end of the road from 55%. The light moves from midday to dusk, and the camera tilts up from the porch to the stars. The page's film quotes get replaced with your own lines.

**Act 3a, black hole.** No changes to its look. Add an original ring station on a light transparent layer, lit amber from the disk side. Add the two fixes from section 2: end the worker, and hand over to Act 3b.

**Act 3b, tesseract and room.** An original corridor of thin light slats made in a shader, which is sharper and far smaller than the current 8.7 MB model. It ends at a bookshelf with a real gap that the camera passes through into a small sunlit study. That room is ours: your desk, your books, objects from your projects. Three stops: skills at the desk, experience at the shelf, contact by the window. The scroll, pins and cards in your current viewer are good, so I will reuse them.

## 6. Making it cinematic

Two kinds of image are involved. **Rendered** means path-traced in Blender: stills, baked light, transitions. **Live** means drawn in the browser, where we fake the same effect cheaply.

| Effect you named | Where it shows | Rendered | Live |
|---|---|---|---|
| Procedural noise | Every panel, plank and corn row differs | Shader nodes | Small variation per copy |
| Key, fill and rim light | Probe against storm, room at sunset | Area lights and sky | Sky light, one sun, baked shadow |
| Bump and normal maps | Hull panels, road, planks | Full detail | Baked from the detailed model |
| Scattering | Corn leaves, lampshade, wave crest | True scattering | Back-light tint |
| Roughness | Oily hinges, dull paint, wet legs | Painted maps | Same maps |
| Refraction | Lamp glass, shallow water | True refraction | Screen distortion, off on phones |
| Practical lights | Probe lamp, farmhouse windows, study lamp | Real emitters | Glow plus one light |
| Volumetrics | Dust, sea mist, sun shafts in the study | True volume | Soft cards and fog |
| Depth of field | Close-ups only | Camera lens | High-end devices only |
| Bloom and grade | Lamp, engines, disk edge | Compositor | One light pass |

**Your quality list becomes a checklist** that each asset must pass:

- Silhouette check from 8 angles, no visible seams, no stretched or blurry textures at the closest camera distance.
- No overlaps at any frame of the animation. Feet do not slide.
- Movement has anticipation, follow-through, arcs and easing. The camera has no jerks: speed is plotted and inspected.
- No noise, fireflies, flicker or banding in rendered frames, checked on consecutive frames.
- The emotion of each beat is readable with the text hidden.

**Sound:** original music and effects, off until the visitor turns it on. No film score.

## 7. Tools: what each is for

| Tool | State | Use here |
|---|---|---|
| Blender skills (28) | Already installed | Whole pipeline. Written for Blender 5.2+, you have 5.0, so each script gets a test first |
| MCP for Blender 2.7.0 | Installed, usage tracking off | Drive Blender, fetch Poly Haven assets |
| BlendRelay 1.0.0 | Installed | Backup bridge with scene checkpoints. Use one bridge at a time |
| ShaderAgent | Installed, test render passed | Checks and renders material recipes. Its fully automatic mode needs a paid API key and a large model, so I will write the recipes |
| TripoSR | See the install note in chat | Quick shapes for distant background props only |
| Nerfstudio | See the install note in chat | Needs real photos or video of a place. Best use: film your own desk for the Act 3 room |
| TRELLIS.2 | Skipped (your choice, 29 Dec 2026) | Officially needs 24 GB of video memory and Linux. Its memory-saving mode might fit a Colab T4 (untested), but it needs Meta's DINOv3 files, which Meta approves per account. The free hosted version refuses the job without a paid plan |
| Hunyuan3D | Installed and tested | Small version, shapes without colour, about 30 seconds each. Fine for local use, but not for a public site (section 2) |
| UniRig | Not installed | Needs 8 GB, so Colab only. The probe and robot are rigid and do not need it |
| Colab T4 | Connected and idle | Long Blender renders and image-to-3D jobs. Sessions are temporary, so results are saved out each time |

## 8. Limits for phones and weak laptops

| Item | Limit |
|---|---|
| First view | Under 1.5 MB, readable text within 2 seconds on 4G |
| Act 1 | Under 2 MB |
| Act 2 | Under 5 MB, probe under 1.5 MB |
| Act 3b | Under 4 MB (8.7 MB today) |
| Speed | 60 fps on your RTX 3050 Ti, 30 fps on a mid-range phone |
| Memory | Returns close to its starting level after each act change |

These are targets, not measurements.

## 9. Order of work

| # | Stage | Done when | You decide |
|---|---|---|---|
| 1 | Three probe silhouettes | Grey renders from 8 angles each | **Pick one** |
| 2 | Finished probe | Passes section 6, hero still and turntable rendered | **Approve the look** |
| 3 | Project set-up | Own git repo, stage director and placeholders for all acts | |
| 4 | Act 2 live | Water, wave, probe, companion, four projects on scroll | **Approve the act** |
| 5 | Act 1 | Truck, aircraft, farmhouse, lift-off | |
| 6 | Act 3a | Station added, worker fixed, handover to 3b | |
| 7 | Act 3b | Original corridor and room, contact works | **Approve the act** |
| 8 | Sound, phones, accessibility | Limits in section 8 measured on real devices | |
| 9 | Launch | Preview link, then live | **Approve going live** |
| 10 | Optional 30-second trailer | Rendered from the same assets | |

## 10. Content to confirm

- The two resumes disagree. One lists Sentinel as "Mar 2026 - Present", the newer one as "Mar - May 2026". I will use the newer one.
- The Developer Club role appears only in the older resume. I plan to keep it.
- The newer resume has a misplaced date beside the Kamnath internship. Worth fixing before we link the PDF.
- Your phone number would be public. I suggest email and LinkedIn on the page, with the number only in the PDF, or nowhere.
