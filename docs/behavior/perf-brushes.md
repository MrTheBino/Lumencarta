# Performance: terrain and mood brush on small and large maps

- **Measured on:** 2026-12-11
- **Versions:** Lumencarta phase 16 (after `33540b2`), Tauri 2 release build, WebKitGTK, CachyOS
- **Measured by:** agent, `pnpm live-check`: MCP `measure_stroke` and `get_frame_trace` against the
  running app (ADR-0025). Two runs.
- **Load:** the machine was busy with other programs; the load average was 10–30 during the
  runs. Worst frames are therefore upper bounds, and a quiet machine should give fewer outliers.
- **Used by:** phase 16 "Done when" (a brush stroke on a 100 × 100 map measured through MCP)

## Question

Do the terrain and the mood brush stay smooth on a large map? How long does releasing a long
stroke take?

## Method

A scripted stroke (`measure_stroke`) runs through the same stroke code as the mouse, one new point
per quarter cell per frame. The brush is 3 cells, and the terrain uses slot 2. The stroke runs in
three straight pieces across the map:

- 40 × 40 map: 290 frames;
- 100 × 100 map: 763 frames.

Per frame:

- the interval is the time since the previous frame, capped by vsync at 60 Hz;
- the work time is the CPU time from the first ticker callback of the frame to the end of the
  render.

Commit is the time to release the stroke: it becomes one command, which paints the stroke again
from its points.

## Observations (second run)

| Brush   | Map       | Frames | Interval mean / p95 / worst | Work mean / p95 / worst | Commit on release |
| ------- | --------- | ------ | --------------------------- | ----------------------- | ----------------- |
| terrain | 40 × 40   | 290    | 16.76 / 18 / 68 ms          | 0.65 / 1 / 7 ms         | 40 ms             |
| mood    | 40 × 40   | 290    | 16.62 / 18 / 41 ms          | 0.55 / 1 / 2 ms         | 100 ms            |
| terrain | 100 × 100 | 763    | 16.66 / 18 / 50 ms          | 0.49 / 1 / 4 ms         | 97 ms             |
| mood    | 100 × 100 | 763    | 16.70 / 18 / 66 ms          | 0.56 / 1 / 4 ms         | 290 ms            |

The first run gave the same picture. It had no commit times, and its intervals were 16.62–16.67
ms mean and 38–57 ms worst.

## Conclusion

- **Painting:** both brushes run at 60 fps on 40 × 40 and on 100 × 100 maps. The work time per
  frame is under 1 ms on average and at most 7 ms. Single frames of 40–70 ms happened while the
  machine was busy; they do not grow with the map.
- **Releasing:** releasing a long stroke costs once in proportion to its length.
  - The terrain brush took about 0.13 ms per point (97 ms for 763 points); the mood brush took
    about 0.38 ms per point (290 ms).
  - A 290 ms pause after a very long mood stroke can be felt. Ordinary strokes (a few cells) take
    a few milliseconds.
  - A faster commit, without painting the whole stroke again (ADR-0014), would be a performance
    item of its own if the maintainer wants it.

## After the faster commit (Q-127, 2026-12-11)

`paintStroke` now finds every pixel's highest coverage first and mixes each pixel once. The live
preview mixed a pixel again whenever its coverage grew. The result is the same: a property test
compares it with the point-by-point painting, and the example map's reference file is unchanged.

Commit times measured the same way (release build, `pnpm live-check`, load average about 20–35):

| Brush   | Map       | Points | Commit before | Commit after |
| ------- | --------- | ------ | ------------- | ------------ |
| terrain | 40 × 40   | 290    | 40 ms         | 23 ms        |
| mood    | 40 × 40   | 290    | 100 ms        | 53 ms        |
| terrain | 100 × 100 | 763    | 97 ms         | 45 ms        |
| mood    | 100 × 100 | 763    | 290 ms        | 115 ms       |

The CPU profile before the change: nearly all of the time was the brush's pixel loop
(`mixPixel`, the raster writes), not the drawing afterwards. In Node, the command alone took
102 ms (terrain) and 447 ms (mood) for the 763-point stroke, and 42 ms and 137 ms after it.
