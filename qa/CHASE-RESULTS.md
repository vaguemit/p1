# Farmhouse and chase verification

The local production preview uses the original assets and an isolated Next.js build. The comparison build used the code at 0122d9e. Runs used installed headless Chrome on Windows. The fixed mid test used Intel UHD, DPR 1, a 1920 × 1080 drawing buffer, full mid post-processing and the existing 2× MSAA setting. Adaptive rendering remains enabled for normal visitors. Numbers are samples on a shared machine, not guarantees.

## Intel UHD

| Fixed mid test | Baseline | Updated |
| --- | ---: | ---: |
| Farmhouse, mean FPS | 54.2 | 58.6 |
| Chase at 45%, mean FPS | 48.3 | 51.8 |
| Farmhouse, p95 interval | 33.2 ms | 17.0 ms |
| Chase at 45%, p95 interval | 33.6 ms | 33.4 ms |
| Farmhouse, median GPU time | 12.8 ms | 11.7 ms |
| Chase at 45%, median GPU time | 19.1 ms | 16.5 ms |
| Chase at 80.5%, median GPU time | 19.5 ms | 17.8 ms |

The 120-interval native quick test navigates to home, then the chase in the same browser. Full reveals were 2.26 → 1.68 s and 2.99 → 3.15 s respectively. The return to the chase after ice took 0.89 → 0.96 s. This path did not show faster chase loading. Changes in staging and run-to-run variation affect comparisons. Moving the slider from 45% through the crop and back averaged 44.5 FPS with a 33.4 ms p95. Both tested docking sections and Saturn averaged 60 FPS during movement.

GPU timer queries in qa/passes.cjs sampled 12 matching frames per shot. In the updated chase at 45%, scene drawing cost 7.83 ms, resolve 3.56 ms, half-size passes 0.83 and 0.87 ms and the final pass 2.38 ms. At 80.5%, scene drawing and resolve cost 8.24 and 4.03 ms. Bloom adds a chain of smaller draws. Individual medians do not sum exactly. Resolve includes the combined color and depth work. These timers cannot independently measure bandwidth, vertex versus fragment execution, each fused shader effect or actual GPU memory usage. Native 60 FPS on Intel is still an open target.

## Cold load instrumentation

qa/chase-profile.cjs starts each chapter in a new browser process and checks the renderer and debug output. Times below are milliseconds from navigation. Live means submission of the first full-width canvas draw. Full means that draw has occurred and the curtain has fully cleared. Neither proves physical display timing or input latency. The worker reply includes background image decoding but excludes subsequent model construction. The final parallel shader readiness check is a polling observation. Command timestamps are not GPU completion times.

| Updated production build | Farmhouse | Chase at 45% |
| --- | ---: | ---: |
| First HTML byte | 4 | 4 |
| Opening image decoded | 77 | 91 |
| DOM ready | 141 | 158 |
| First WebGL2 context | 301 | 258 |
| Last observed worker reply before live | 634 | 488 |
| Last observed parallel shader readiness | 984 | 1105 |
| Last geometry bufferData | 1343 | 1598 |
| Last texImage2D | 1345 | 1602 |
| Live draw | 1346 | 1602 |
| Fully uncovered | 1595 | 1856 |
| Longest observed main-thread task | 305 | 112 |
| Median render callback | 3.96 | 2.23 |
| p95 / p99 frame interval | 17.07 / 33.39 | 33.47 / 33.78 |
| Draw calls including post | 68 | 57 |
| Submitted triangles before clipping | 393,120 | 678,887 |
| Sampled JS heap | 32.3 MB | 26.6 MB |

First click from the farm to the chase took 1730 ms to fully uncover. Back took 1076 ms and forward again took 1073 ms. The existing 120 ms close and 600 ms held-picture reveal alone exceed the 500 ms cached budget. Preserve the transition while investigating overlapping preparation, upload and reveal. The main-thread trace still contains tasks over 50 ms. Profile driver and upload stalls between the last readiness poll and the first live draw before adding more expensive effects.

## Reproduction

Set QA_URL to a production server root with a trailing slash. Run these separately to avoid GPU contention. The QA-only modules use playwright-core with installed Chrome and gltf-validator for the journey test.

~~~powershell
node qa/native.cjs $env:QA_URL --quick
node qa/passes.cjs home:0 earth:.45 earth:.805
node qa/draws.cjs home:0 earth:.45 earth:.805
node qa/chase-profile.cjs
node qa/chase-pause.cjs
node qa/entry.cjs
node qa/movement.cjs --mid
node qa/movement.cjs --phone
node qa/journey.cjs $env:QA_URL --native --high --discrete
~~~

## Comparison and regression checks

With the same instrumented fresh-browser test, the baseline fully uncovered at 1815 ms for the Farmhouse and 1842 ms for the chase. The updated build reached 1595 and 1856 ms. First, reverse and repeat switches were 1765, 1037 and 1070 ms on the baseline. Chase readiness and repeat switching are effectively unchanged in this sample. A single pair of runs cannot establish a reliable speedup.

The production build passed with lint warnings. The completed RTX 3050 Ti high-tier journey passed all 11 navigation entries, asset checks, contact and reduced motion. Each sampled shot averaged 60 FPS with p95 at 16.8–16.9 ms. The separate black hole engine submitted 120 frames in 120 intervals and controls its own internal resolution. High-tier readiness was well above budget, including 7.87 s to the Farmhouse debug confirmation and 5.05 s for the first switch. An earlier run timed out entering orbit while another browser test ran. The isolated launch-to-orbit test and sequential rerun both passed. This does not rule out stalls under load.

The opening test passed at 1920×1080 and emulated 390×844. Its poster/live times were 197/1796 ms and 615/1345 ms respectively. Emulation checks layouts and input behavior, not performance on a physical phone.

The phone movement test reached the chase, both docking segments and Saturn in both directions. The live pause test passed at 2%, 80.5% and 99% of the chase and on returning through 80.5% and 2%. Travel and harvesting coordinates stayed within 0.001 scene units and wake decayed below 0.0001. This verifies shader inputs, not pixel-level stability of every leaf.
