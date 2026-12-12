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

## Maps with many colours (phase 19, 2026-12-12)

- **Question:** how long does the first preview take when objects have many different colours (Q-166)?
- **Builds:** Tauri 2 release builds of 0.18.0 and of phase 19 step 1, WebKitGTK 2.54, CachyOS, load
  average 2–4.
- **Method:** `render_preview` of 2000 px through MCP in a fresh hidden app, starting the app included.
  Two runs each, three for the coloured abbey.
- **Maps:** a layer of "Ruined Abbey – Surface" with 1,268 objects from 31 images, without colours and with a
  random `adjust` for each; the whole map (6,713 objects, 406 recoloured copies), as it is and with the
  colours of its objects removed.

| Map                            | 0.18.0      | Phase 19, step 1 |
| ------------------------------ | ----------- | ---------------- |
| 1,268 objects, no colours      | 3.4–4.0 s   | 2.9–3.2 s        |
| 1,268 objects, each its own    | 22.8–26.8 s | 8.5–10.7 s       |
| Abbey, objects without colours | 31.9–32.4 s | 21.0–21.2 s      |
| Abbey, as it is                | 63.0–66.2 s | 24.3–26.1 s      |

- **Colours of objects now add** about 4 s to the abbey (before: about 32 s) and 6–8 s to the 1,268 colours
  (before: 19–23 s).
- **Same picture:** the abbey drawn with and without the faster recolouring is equal in every pixel.
  Compared with 0.18.0, 122 of 2.7 million pixels differ by more than 2; they come from the way soft floors
  are drawn since then (Q-167).

## Why the abbey takes 21 s without object colours (phase 19, 2026-12-12)

Measured with timers in a throwaway release build. One preview through the hidden app, one run each:

| Map                                | First preview | Second preview |
| ---------------------------------- | ------------- | -------------- |
| Abbey without object colours       | 21.2 s        | 11.5 s         |
| The same with the sun switched off | 13.0 s        | 5.0 s          |

- **The hidden app draws every map twice:** once for the preview, and before that in its editor view, which
  nobody sees. Floors, soft edges, light and shadows are all made again for it.
- **The long shadows in sunlight are the largest single part:** about 5,300 shadows (objects, roofs and the
  walls), 2.7 s each time on the main thread. They are kept per light map and per object of the map, but
  the preview has a light map of its own, and every request sends the whole map again, so nothing kept
  fits. The timers counted 5.4–5.7 s per preview.
- **The rest of the first preview** is loading images, colouring walls, paths and terrain (about 2.4 s in
  both passes) and soft floors (0.9 s in both passes).

**Tried in the same build:** no drawing in the hidden editor view, and object shadows kept by value (image,
place, size, turn, light). Whether the pictures stay equal was not compared yet.

| Map                          | First preview  | Second preview |
| ---------------------------- | -------------- | -------------- |
| Abbey without object colours | 21.2 → 11.9 s  | 11.5 → 6.6 s   |
| Abbey, as it is              | 24–26 → 14.2 s | 12–14 → 8.8 s  |

Without the editor view nothing holds the recoloured copies between two previews, so the second one colours
them again (2.1 s); a real change should keep them. How long opening the map takes in the visible editor was
not measured.

## Previews drawn once, with what is known kept (phase 19, Q-171, 2026-12-12)

- **Changes:** the hidden app does not draw its editor view; outlines and the long shadows of objects are
  shared by all light maps of a texture cache and kept by value; the hidden app keeps up to 500 coloured
  copies that nothing draws.
- **Found on the way:** every map sent for a picture made the app load the packs again and drop all its
  textures, because the map's choice of packs was compared as an object, not by its content. Without this
  fix, second previews of small maps became slower than before (3.1 → 6.1 s).
- **Method:** as above, real maps, release builds before (`9a642d7`) and after; one run, two for the abbey.

| Map                                | First preview      | Later previews  |
| ---------------------------------- | ------------------ | --------------- |
| Ruined Abbey – Surface             | 24.0–24.6 → 13.5 s | 11.4–12.8 → 3 s |
| Ruined Abbey – Crypts              | 13.6 → 8.0 s       | 3.1 → 1.6 s     |
| Ruined Abbey – Bell Tower          | 6.8 → 4.8 s        | 2.0 → 1.6 s     |
| Winter's Daughter – Tower Exterior | 9.9 → 6.4 s        | 3.1 → 1.5 s     |
| The Ensorcelled Cellar             | 7.7 → 5.6 s        | 2.0 → 1.5 s     |

All pictures are equal to those from before, pixel by pixel. One map gives a slightly different first picture
before and after the change alike (Q-172).
