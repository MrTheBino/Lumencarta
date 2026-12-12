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

## With coloured slots (phase 18, 2026-12-12)

- **Question:** is painting slower when the terrain slots have colours or gradients of their own?
- **Builds:** Tauri 2 release builds from before phase 18 (about 0.17.0) and of phase 18, WebKitGTK,
  CachyOS, load average 1.5–4.
- **Method:** `measure_stroke` with slot 2 and a brush of 3 cells in a visible window; all 8 slots set to
  the built-in textures. "Coloured": every slot has an `adjust` or a gradient. Three rounds, the builds
  taking turns. Painted is only slot 2; the drawing mixes all 8.

Each cell shows the range over the three rounds, in ms:

| Build              | Map       | Frames | Interval mean | Interval worst | Work mean | Work worst | Commit on release |
| ------------------ | --------- | ------ | ------------- | -------------- | --------- | ---------- | ----------------- |
| before phase 18    | 40 × 40   | 290    | 16.66–16.67   | 33–35          | 0.39–0.53 | 2          | 25–33             |
| phase 18, plain    | 40 × 40   | 290    | 16.68–16.81   | 34–57          | 0.42–0.68 | 1–46       | 25–32             |
| phase 18, coloured | 40 × 40   | 290    | 16.67         | 20–24          | 0.36–0.59 | 1–2        | 17–23             |
| before phase 18    | 100 × 100 | 763    | 16.67         | 19–27          | 0.37–0.50 | 3–4        | 49–54             |
| phase 18, plain    | 100 × 100 | 763    | 16.67         | 19–26          | 0.39–0.60 | 2–3        | 55–57             |
| phase 18, coloured | 100 × 100 | 763    | 16.67         | 20–27          | 0.40–0.60 | 2–8        | 42–45             |

**Conclusion:** coloured slots do not make painting slower; every case runs at 60 fps with under 1 ms of
work per frame on average. One frame of 57 ms (46 ms of it work) came up in the first phase 18 run only.
The coloured strokes always ran after the plain ones in the same window, so their shorter commits are
not an effect of the colours.
