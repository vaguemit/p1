# Realism and continuity overhaul, 31 December 2026

Branch `cinematic-updates`. Companion pages: [model audit](MODEL-AUDIT.md) and [techniques](TECHNIQUES.md). Before and after, same scroll positions except where the label says otherwise: [Earth](review/overhaul-1.jpg), [space](review/overhaul-2.jpg).

## Frame rate at 1920 × 1080

i7-12650H laptop, Windows 11, headless Chrome, production build. One run of each, so expect a few frames a second either way.

### While scrolling

Each chapter scrolled from 5% to 95% in 12 seconds (`qa/moving.cjs`). This is the fairer test.

| Chapter | Intel native fps | p95 ms | Worst ms | Intel adaptive fps | p95 ms | Worst ms | Picture size a side at the end | RTX high native fps | p95 ms | Worst ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Homestead | 52.2 | 33.3 | 34 | 59.0 | 16.9 | 34 | 100% | 60.0 | 16.8 | 17 |
| The Pursuit | 43.6 | 33.4 | 34 | 58.1 | 17.0 | 50 | 81% | 60.0 | 16.9 | 18 |
| Liftoff | 57.3 | 17.3 | 34 | 59.2 | 16.9 | 33 | 100% | 60.0 | 16.9 | 17 |
| Endurance | 60.0 | 16.9 | 18 | 60.0 | 16.9 | 17 | 100% | 60.0 | 16.9 | 17 |
| Saturn | 60.0 | 16.8 | 17 | 60.0 | 16.8 | 17 | 100% | 60.0 | 16.9 | 17 |
| The Crossing | 60.0 | 16.9 | 17 | 60.0 | 17.0 | 17 | 100% | 60.0 | 16.9 | 17 |
| Miller’s Planet | 57.3 | 17.2 | 34 | 58.8 | 16.9 | 34 | 100% | 60.0 | 16.8 | 17 |
| Mann’s Planet | 57.8 | 17.1 | 33 | 58.3 | 17.0 | 34 | 100% | 60.0 | 16.9 | 17 |
| Gargantua | 51.4 | 33.4 | 100 | 57.4 | 17.0 | 67 | 90% | 60.0 | 16.9 | 17 |
| The Tesseract and Home | 60.0 | 16.9 | 17 | 60.0 | 16.8 | 18 | 100% | 60.0 | 16.9 | 17 |

The RTX figures for The Pursuit and Miller’s Planet are from after a fix. In the first run each froze once, for 183 and 250 ms, and one cold test on Miller’s Planet froze for about 3 seconds. The scenes asked for a shadow setting this version of three.js replaces at the first frame, so shaders were built twice and those of hidden objects only when they first appeared. They are now built once, while loading. Pictures are identical. The other figures are from just before that fix.

### At fixed positions

200 frames with the page held still at each position.

- **Native** draws every pixel of 1920 × 1080 with every effect of the tier, on Intel UHD at mid. **27 of 53 positions reach 59 fps or more.** The lowest is 40.6.
- **Adaptive** is what a visitor gets. When frames run late the page first drops motion blur and occlusion, then picture size. 33 of 53 reach 59 or more, 52 reach 55, and the lowest is 52.2. In the twelve heaviest positions the picture settled at 93 to 100% of full size a side, but it falls to 81% while scrolling through the chase. The black hole is traced at 90% there.

**Native 60 fps on Intel is therefore not met everywhere.** Close-ups of the truck and rocket, the cornfield, the sea landing and the black hole fall short.

| Position | Native fps | p95 ms | Worst ms | Adaptive fps | p95 ms | Worst ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Homestead .05 | 59.1 | 17.0 | 33 | 58.3 | 17.0 | 34 |
| Homestead .3 | 55.1 | 33.3 | 34 | 58.6 | 16.9 | 33 |
| Homestead .6 | 44.8 | 33.4 | 34 | 57.4 | 17.0 | 67 |
| Homestead .8 | 57.2 | 32.9 | 33 | 58.6 | 17.1 | 33 |
| Homestead .97 | 48.4 | 33.4 | 34 | 57.2 | 32.8 | 33 |
| The Pursuit .03 | 60.0 | 16.9 | 17 | 60.0 | 16.8 | 17 |
| The Pursuit .15 | 52.2 | 33.6 | 34 | 58.0 | 16.9 | 50 |
| The Pursuit .3 | 58.6 | 17.0 | 33 | 60.0 | 17.0 | 17 |
| The Pursuit .44 | 49.2 | 33.4 | 34 | 56.9 | 17.0 | 67 |
| The Pursuit .57 | 52.7 | 33.5 | 34 | 58.6 | 16.9 | 50 |
| The Pursuit .67 | 51.1 | 33.4 | 34 | 58.0 | 16.9 | 66 |
| The Pursuit .765 | 52.2 | 33.4 | 50 | 55.8 | 33.4 | 50 |
| The Pursuit .84 | 52.4 | 33.5 | 34 | 57.7 | 17.0 | 50 |
| The Pursuit .95 | 60.0 | 17.0 | 17 | 60.0 | 16.9 | 17 |
| Liftoff .02 | 60.0 | 16.8 | 17 | 60.0 | 16.8 | 17 |
| Liftoff .12 | 49.0 | 33.3 | 34 | 57.4 | 17.0 | 33 |
| Liftoff .22 | 57.2 | 33.2 | 34 | 58.3 | 17.0 | 33 |
| Liftoff .3 | 51.3 | 33.3 | 33 | 58.0 | 17.1 | 34 |
| Liftoff .6 | 60.0 | 16.9 | 17 | 60.0 | 16.8 | 17 |
| Liftoff .9 | 60.0 | 17.0 | 17 | 60.0 | 17.0 | 18 |
| Endurance .1 | 60.0 | 17.0 | 17 | 60.0 | 17.0 | 17 |
| Endurance .3 | 60.0 | 16.8 | 17 | 60.0 | 16.9 | 17 |
| Endurance .6 | 60.0 | 16.9 | 17 | 60.0 | 16.9 | 17 |
| Endurance .9 | 60.0 | 16.8 | 17 | 60.0 | 16.9 | 17 |
| Saturn .2 | 60.0 | 16.9 | 17 | 60.0 | 16.9 | 17 |
| Saturn .7 | 60.0 | 16.8 | 17 | 60.0 | 16.9 | 17 |
| The Crossing .2 | 60.0 | 16.9 | 17 | 60.0 | 16.9 | 17 |
| The Crossing .5 | 60.0 | 16.9 | 17 | 60.0 | 16.9 | 18 |
| The Crossing .8 | 60.0 | 16.8 | 17 | 60.0 | 16.8 | 17 |
| Miller’s Planet .06 | 60.0 | 16.8 | 17 | 60.0 | 16.8 | 17 |
| Miller’s Planet .2 | 52.9 | 33.5 | 34 | 59.1 | 17.0 | 34 |
| Miller’s Planet .4 | 55.1 | 33.4 | 34 | 59.7 | 16.9 | 33 |
| Miller’s Planet .6 | 57.4 | 17.2 | 34 | 57.2 | 33.3 | 34 |
| Miller’s Planet .8 | 58.6 | 17.1 | 33 | 58.3 | 17.0 | 33 |
| Miller’s Planet .9 | 55.3 | 33.4 | 34 | 59.4 | 16.9 | 33 |
| Miller’s Planet .935 | 52.0 | 33.4 | 34 | 59.1 | 16.9 | 33 |
| Miller’s Planet .95 | 60.0 | 17.1 | 19 | 60.0 | 17.0 | 17 |
| Mann’s Planet .1 | 60.0 | 16.9 | 17 | 60.0 | 16.9 | 17 |
| Mann’s Planet .32 | 60.0 | 17.0 | 19 | 60.0 | 17.1 | 17 |
| Mann’s Planet .35 | 56.9 | 33.1 | 34 | 57.2 | 33.0 | 34 |
| Mann’s Planet .6 | 59.4 | 16.9 | 33 | 59.7 | 16.9 | 34 |
| Mann’s Planet .9 | 60.0 | 16.8 | 17 | 60.0 | 16.8 | 17 |
| Gargantua .05 | 60.0 | 16.8 | 17 | 60.0 | 16.8 | 17 |
| Gargantua .3 | 51.5 | 33.4 | 116 | 60.0 | 17.0 | 17 |
| Gargantua .4 | 51.3 | 33.5 | 34 | 60.0 | 16.8 | 17 |
| Gargantua .52 | 48.0 | 33.5 | 34 | 56.6 | 33.2 | 34 |
| Gargantua .6 | 43.3 | 33.6 | 50 | 52.2 | 33.4 | 34 |
| Gargantua .7 | 40.6 | 33.5 | 50 | 55.6 | 33.3 | 33 |
| Gargantua .9 | 60.0 | 17.0 | 17 | 60.0 | 16.9 | 17 |
| The Tesseract and Home .2 | 60.0 | 16.8 | 17 | 60.0 | 16.9 | 17 |
| The Tesseract and Home .5 | 60.0 | 16.8 | 17 | 60.0 | 16.8 | 17 |
| The Tesseract and Home .8 | 60.0 | 16.8 | 17 | 60.0 | 16.8 | 17 |
| The Tesseract and Home .95 | 60.0 | 16.8 | 17 | 60.0 | 16.9 | 17 |

RTX 3050 Ti, high tier, native: 60.0 fps in 13 of 14 positions across all ten chapters, 59.1 while the Ranger falls into the black hole.

Loading, three cold starts on Intel: usable after 1.93 s (median).

## Checks on this build

| Check | Result |
| --- | --- |
| All chapters, contact, reduced motion | Passed |
| Forward, reverse and hard scrolling, keys, chapter jumps, emulated swipes | Passed |
| Chapter changes, forwards, backwards and repeated | Passed |
| Six window sizes in each of ten chapters | Passed, picture fills the window undistorted |
| Three full rounds of all chapters | Passed, memory steady at 13 to 14 MB |
| Stopping midway in the chase and coming back | Passed, same position to six digits |
| Lost graphics, failed files, refused graphics | Passed, always comes back by itself |
| Keyboard, links, rotation, sound | Passed |
| Tesseract and Home against the older preview | Same picture: mean difference at most 0.29 of 255, no pixel off by more than 12 |

The black hole's engine is unchanged. Only the size it is drawn at on built-in graphics changed.

## Not verified or incomplete

- No physical phone, Safari or Firefox. Phone results are Chrome emulation.
- Rights to the supplied models are not settled, and the repository is public. See [README.md](../README.md).
- The truck is a single cab, as supplied. The film's has four doors.
