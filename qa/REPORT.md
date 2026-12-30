# Cinematic upgrade report, 30 December 2026

Branch `cinematic-updates`. Work started from the tag `checkpoint-before-upgrade`. "Before" below means commit 03ca0e8, which already had the supplied Ranger, Endurance and Saturn, the docking and the weathered truck. [Before and after pictures](review/before-after.jpg), high tier on the RTX 3050 Ti.

**How to read the numbers.** i7-12650H, Windows 11, headless Chrome, production build. Intel UHD at the mid tier and RTX 3050 Ti at the high tier, both at a fixed 1920 × 1080 with no resolution scaling. The chip behind each test setting was confirmed by asking the browser. The figures are the time between animation frames, so 60 is the screen's ceiling. Other programs were open, and Intel results moved by roughly 10 fps between runs of the same shot.

## What was built (implemented and tested)

| Chapter | Changes |
| --- | --- |
| The farm | Tall grass and crop by the house, weathered white pickup |
| The chase | Eight camera angles, working suspension, right turn into the corn, trail cut through the field |
| Liftoff | Engine close-up with sparks, view down the rocket, passage through the cloud deck |
| Docking | Rocket stage releases the supplied Ranger, which docks with the supplied Endurance |
| Saturn | Its own chapter: Saturn alone, then the Endurance as a small point |
| Wormhole | View over the docked Ranger to the mouth, then the Endurance crosses it and rides on as a small ring beside the far clouds |
| Ocean world | Four-wave swell, camera wading beside the companion, footfall splashes, climb over the wave |
| Ice world | Skid breaking the ice, frost shedding from the hull, finer snow sparkle |
| All | Outgoing picture held until the next scene is ready, loading in the direction of travel, live sound, recovery from a lost graphics context, text that fits a phone on its side |

**Preserved.** No file was deleted. The black hole engine and renderer, the Tesseract and bedroom, their model and the music have no changes since the checkpoint. Profile text changed only to remove one project, as asked. Earlier astronaut, probe and Saturn files remain in the project. The lens blur, which the Tesseract also uses, now ignores broken pixels.

**Physics.** Suspension, swell, splashes, chips and docking contact are simulated as functions of scroll, so they run backwards too. They are not a general physics engine. **Baked:** smoke, cloth and fractured ice from Blender. **Approximated:** shadows, ambient occlusion, bounce light, water reflections, wormhole bending on the ship.

**Sound.** Leaves, engine, drone, ignition, hull, thrusters, water, ice and room tone are synthesised in the browser. In vacuum only sound carried by metal is heard. Peaks stay at 0.30 to 0.64 of full scale. Checked by measurement, not by ear.

## Frame rate at 1920 × 1080

Old and new builds measured alternately, two rounds of 300 frames, Intel UHD, mid tier:

| Shot | Before | After |
| --- | ---: | ---: |
| The farm 0.02 | 53.9, 53.6 | 60.0, 60.0 |
| Liftoff 0.6 | 60.0, 60.0 | 58.8, 59.4 |
| Ocean 0.4 | 48.0, 47.0 | 59.8, 60.0 |
| Ocean 0.8 | 48.8, 48.5 | 60.0, 59.6 |
| Ice 0.1 | 48.7, 48.9 | 60.0, 60.0 |
| Ice 0.5 | 43.3, 43.3 | 60.0, 60.0 |

One pass of 600 frames per shot over the new build, Intel UHD, mid tier. This was a slower run than the one above:

| Shot | fps | p95 ms | p99 ms | Worst ms |
| --- | ---: | ---: | ---: | ---: |
| The farm 0.02 / 0.4 | 56.1 / 60.0 | 33.1 / 16.9 | 33.4 / 16.9 | 34 / 17 |
| The chase 0.05 / 0.3 | 47.6 / 55.7 | 33.5 / 33.3 | 34.1 / 33.5 | 50 / 34 |
| The chase 0.6 / 0.75 | 54.6 / 49.1 | 33.3 / 33.4 | 33.5 / 33.7 | 34 / 34 |
| Liftoff 0.2 / 0.6 | 46.8 / 60.0 | 33.3 / 16.9 | 33.5 / 17.0 | 34 / 17 |
| Docking 0.2 / 0.8 | 53.7 / 60.0 | 16.8 / 16.8 | 17.0 / 17.0 | 1200 / 19 |
| Saturn 0.2 | 60.0 | 16.9 | 17.4 | 18 |
| Wormhole 0.5 | 56.8 | 16.9 | 17.0 | 583 |
| Ocean 0.4 / 0.8 / 0.95 | 51.3 / 53.5 / 60.0 | 33.5 / 33.4 / 16.9 | 33.8 / 33.8 / 17.0 | 34 / 34 / 17 |
| Ice 0.36 / 0.6 | 47.8 / 49.6 | 33.5 / 33.5 | 33.7 / 33.8 | 34 / 34 |

The two long stalls (1200 and 583 ms) were single frames. They came while system memory was nearly full, which is the likely cause but was not proven.

RTX 3050 Ti, high tier, 600 frames: 60.0 fps, p95 16.8 ms and p99 16.9 ms in 13 shots across nine chapters. Black hole 59.6 fps, worst frame 83 ms. The black hole's own renderer, which was not to be changed, ran at 46 to 53 fps on Intel in an earlier run.

Other sizes, six shots each, 240 frames, all 60 fps with p95 near 17 ms: 2560 × 1440 high on RTX; 1366 × 768, 1280 × 720 and 768 × 1024 mid on Intel; 390 × 844 and 360 × 800 low on Intel. JavaScript memory was 14 to 59 MB. Graphics memory was not measured.

**Where the time goes on Intel.** In the ice close-up a frame costs about 21 ms, of which drawing the scene takes 12 and resolving the multisampled picture 3.4. I found no further saving there that keeps the multisampling and resolution, which were not to be reduced. Visitors get automatic resolution scaling, which the fixed test mode turns off.

## Loading on Intel, 1920 × 1080

Three cold starts in separate browsers with empty caches. Median 2.82 s to interactive (2.15 to 2.98) and 2.46 s to the first live picture. Before the upgrade it was 2.85 s, so **the first load is not measurably faster**. The still opening picture appears at 0.3 to 0.7 s. A repeat visit took 1.58 s.

| Chapter change | First visit, ms | Second visit, ms |
| --- | ---: | ---: |
| Farm to chase | 950 | 250 |
| Chase to liftoff | 2099 | 150 |
| Liftoff to docking | 1283 | 350 |
| Docking to Saturn | 549 | 266 |
| Saturn to wormhole | 933 | 233 |
| Wormhole to ocean | 1016 | 100 |
| Ocean to ice | 816 | 166 |
| Ice to black hole | 2166 | 1616 |
| Black hole to Tesseract | 200 | 167 |

The previous picture stays up during these, so there is no black screen. The longest blocking tasks were 144, 116 and 108 ms.

## Targets

| Target | Result |
| --- | --- |
| 60 fps on RTX 3050 Ti | Met, apart from a dropped frame or more in the black hole |
| Steady 60 fps on Intel at 1080p | Partly met. Heaviest shots 47 to 56 in the slower run |
| p95 16.7 ms, p99 under 20 ms | Met on RTX. On Intel only in shots that hold 60 |
| First view under 2 s | Not met, 2.8 s |
| First chapter change under 1 s | Met in five of nine |
| Repeat change under 500 ms | Met except ice to black hole, held back by the protected engine's warm-up |
| Tasks under 50 ms | Not met |

## Checks run on this build

Passed: type check; ESLint with no errors (five style warnings); model validation, ten files, no errors or warnings; all chapters, contact and reduced motion; keyboard, project links, rotation, context loss and résumé page; ten music loops, mute and resume; sound levels in every chapter; context recovery (see below). A 660-frame sweep found no black, stuck or repeated frames and no page errors. Its flagged jumps are camera cuts, cloud crossings and fast turns in the room. Eight of the nine chapter changes were filmed in both directions, before the sound and layout work.

## Recovery from a graphics crash, added 31 December

The first version of this report said every scene recovers. That was wrong: the black hole chapter was not covered and stayed white. The tries were also used up within 0.3 s, too fast after a real crash, when the browser refuses new graphics for a moment.

Now every chapter, including the black hole, fades to black, rebuilds and carries on. It tries after 0.25, 1.5 and 4 s, up to three times in a row, and then reloads the page (see the next section; it used to show a still page). The black hole engine itself was not changed. With Chrome's graphics process really crashed, the ocean came back in 2.9 to 6.0 s and the black hole in 3.4 to 4.3 s. `qa/recover.cjs` covers both.

**Known limit.** Jumping through four chapters within a second at the forced high setting on Intel, with about 1.7 GB of memory left, usually crashes the graphics. Chrome then blocks the page from 3D and visitors get the still page. The version before this change did the same. `qa/access.cjs`, which forces that setting, fails for this reason when memory is that low. With the medium setting, which the site picks on Intel, it passed twice in the same conditions.

## No static page any more, 31 December

The static page is gone. It used to appear after one refused graphics context, one loading error, or a fourth lost context. Now a scene is rebuilt up to three times, then the page reloads itself at the same place after 0.3, 2.5 and 6 seconds, at a lower quality from the second reload on. If that fails too, the opening picture stays up with the name, the shortcuts and a "Try now" button, and the page tries again every 30 seconds. A scene that makes no loading progress for 60 seconds also reloads. After 20 calm seconds the count starts over. Visitors who ask for less motion get the same picture with a "Start the journey" button.

`qa/reload.cjs` forces six cases, and all pass: graphics refused twice, refused for long, a model file failing, shaders failing, a file that never arrives, and less motion. Journey, crash recovery and accessibility (mid tier) pass too.

Not verified: the cause on the owner's own computer. Its log shows 114 low-memory warnings in three days, which fits lost graphics, but the failure was not seen in the owner's own browser window.

## Matched to the reference pictures, 31 December

Each of the eight references was placed beside the closest live shot. Changed after that comparison:

- **Truck:** faded green-grey dirt over the old white, which shows at the lifted edges, with peeling, rust and road dust. Median RGB of paint away from the rust: reference doors 54,63,60; site 76,90,94 in shade and 114,120,110 in sun, where the sunlit fender in the reference is 119,127,116.
- **Saturn close-up:** reframed so the lit rings slope across the top, their dark shadow bands cross the bottom and the planet's edge stays out of view. A rose tint, only in this view, measured before the reframing. Median RGB: rings 156,126,109 against 159,125,108 in the reference; sunlit clouds 203,177,157 against 215,183,159.
- **Turn into the corn:** nine shots from 0.50 to 0.70 show the truck leaving the road on the right, with the empty road on the left.
- **High view of the road:** the camera is further back, so the truck is small in a wide field. The drone flies low on the left, level with the truck, and the view is darker. The road is pale from the air, and the harvester stands at the far left, at the end of a longer track that bends towards the camera. On narrow screens it stays nearer the road, to remain in the picture. In this view alone the drone is drawn at 62% of its size, to read as small as in the reference.
- **Behind the truck in the corn:** the camera now flies over the cut lane, which runs from beneath it up to the truck. The view is darker and the crop blurs with speed around the truck.
- **Wormhole, first view:** the camera lies over the docked Ranger's back. Landers used to hide most of the Ranger.
- **Wormhole, far side:** the Endurance stays a small, sharp ring. The speed blur ends earlier.

At fixed scroll the Endurance turns in docking, Saturn, wormhole and black hole pictures taken 1.5 s apart. It is still only while the camera rides on it. Over Saturn it is a point about 3 pixels wide at 1280 × 720.

**Differences that remain:** the bands under Saturn are the rings' shadow, softer than in the reference. The supplied truck model is a single cab; the reference shows four doors.

**After the last change to the two chase views:** types, lint and journey pass. Intel mid tier: 59 fps in the high view, 52 behind the truck. The high-tier wide view timed out twice while loading straight after a build, then loaded in every one of three later runs; the cause is not known. The other checks were not repeated.

**Checks before that:** types, lint, journey, movement, crash recovery and the 660-frame sweep pass. Frame rate at 1920 × 1080: Intel mid tier 48 to 52 fps in the chase and 60 in the wormhole, RTX high tier 60. The journey check first failed four times: once it was pointed at another server, once Node ran out of memory, and twice a scene did not load within 60 s while the computer was short of memory, which is the likely cause but not a proven one. Sound and music pass. Accessibility passes at the mid tier; at the forced high tier on Intel it stopped with a timeout, the known limit above. Music also stalled twice before passing twice; four instrumented runs did not reproduce it, so its cause is not known.

## Not verified or incomplete

- No real phone, tablet, Safari or Firefox was tested. Phone results are Chrome emulation on a laptop. The owner confirmed that the preview opens on their phone.
- 1080p was judged on one laptop. No long thermal or battery test.
- Not added: live fluid or smoke simulation, ray tracing, compressed KTX2 textures.
- **Rights to the supplied models are not verified, and the repository is public.** The Tesseract model has no public licence. The Endurance is a paid model whose artist has not allowed downloads. See README.md.
