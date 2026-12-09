# Performance: terrain brush on Linux (WebKitGTK)

- **Measured on:** 2026-12-09
- **Versions:** Lumencarta phase 6 (commit after `d613ae3`), Tauri 2 release build, WebKitGTK,
  WebGL 2 (`maxTextureSize=32768`), CachyOS; viewport 1280 × 800
- **Measured by:** agent, `LUMENCARTA_SCENE=terrain-perf LUMENCARTA_PERF_EXIT=1` (two runs)
- **Used by:** phase 6 "Done when" (a brush stroke across 4 textures at 60 fps on a 40 × 40 map)

## Question

Does painting terrain with the editor's live preview keep 60 frames per second on a 40 × 40 map
with 4 textures in use?

## Method

`apps/desktop/src/terrain-perf.ts`: a 40 × 40 map whose terrain uses all 4 slots (three soft
strokes across the map), then one stroke with the editor's own stroke path (`StrokePainter`,
live preview, row-range texture uploads): brush 3 cells, fray 0.4, one new point per frame for 600
frames along a curve across the map. Frame interval is capped by vsync; work time is the CPU time
from the start of a frame's update to the end of PixiJS's render call. On release, the stroke is
dispatched as one `terrain.paint` command.

## Observations

| Run | Frame interval mean / p99 / worst | Work time mean / p95 / worst | Commit on release | Undo steps added |
| --- | --------------------------------- | ---------------------------- | ----------------- | ---------------- |
| 1   | 16.67 / 18 / 19 ms (59.99 fps)    | 2.23 / 3 / 4 ms              | 59 ms             | 1                |
| 2   | 16.67 / 18 / 19 ms (60.00 fps)    | 2.18 / 3 / 3 ms              | 58 ms             | 1                |

## Conclusion

The stroke runs at 60 fps with about 13 % of the frame budget used. The stroke is one undo step.
Releasing a long stroke (600 points) costs about 60 ms once, because the command paints the whole
stroke again from its parameters (pure and repeatable, ADR-0014); watch this on larger brushes.
