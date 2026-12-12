# Performance: 5,000 objects with shadows on Linux (WebKitGTK)

- **Measured on:** 2026-12-09
- **Versions:** Lumencarta phase 7 (after `83fa0da`), Tauri 2 release build, WebKitGTK, WebGL 2
  (`maxTextureSize=32768`), CachyOS; viewport 1280 × 800
- **Measured by:** agent, `LUMENCARTA_SCENE=objects-perf LUMENCARTA_PERF_EXIT=1` (two runs)
- **Used by:** phase 7 "Done when" (5,000 objects on one map stay smooth)

## Method

`apps/desktop/src/objects-perf.ts`: a 60 × 40 map with one large room (wall shadows) and 5,241
objects from three `assets.scatter` calls (test pack images, random rotation and scale), default
drop shadows on. After 90 warm-up frames the camera pans in a circle and zooms slightly in and out
every frame for 600 frames. Setup took about 0.55 s.

## Observations

| Run | Frame interval mean / p95 / p99 / worst | Work time mean / p95 / p99 / worst |
| --- | --------------------------------------- | ---------------------------------- |
| 1   | 16.7 / 18 / 22 / 29 ms (59.9 fps)       | 13.4 / 17 / 20 / 25 ms             |
| 2   | 16.7 / 19 / 23 / 26 ms (59.8 fps)       | 13.9 / 17 / 22 / 25 ms             |

In Chromium with software rendering (SwiftShader, e2e environment) the same scene takes 100–170 ms
per frame; that environment is not representative for the GPU.

## Conclusion

5,000 objects with shadows run at 60 fps on average, but with little headroom: the work takes about
80 % of the frame budget and the slowest 1–5 % of frames exceed it slightly. Candidates to make
room: cache the shadow layers as a texture while only panning, or skip shadows of objects outside
the view.

## Tinted objects (phase 17, 2026-12-12)

The same scene in a window of 2648 × 1430 with **every** object tinted, in 1, 20 or 200 different
colours (`LUMENCARTA_PERF_COLORS`); two runs each, work time per frame:

| Colours | Filter per object (until 0.16) | Recoloured copies (ADR-0027) |
| ------- | ------------------------------ | ---------------------------- |
| none    | 13.3 / 13.7 ms (60 fps)        | 13.7 / 13.7 ms (59 fps)      |
| 1       | 186 ms (5 fps), one run        | 13.9 / 13.4 ms (59 fps)      |
| 20      | not finished within 70 s       | 19.4 / 19.8 ms (49 / 48 fps) |
| 200     | not finished within 70 s       | 21.6 / 22.3 ms (42 / 41 fps) |

With a filter per object, tinting every object took the map from 60 to 5 frames per second.
Objects without a tint are as fast as before. The cost of many colours comes from the number of
different textures in view: the GPU binds only a few per batch. 5,000 objects in 200 colours is far
more than a real map has.
