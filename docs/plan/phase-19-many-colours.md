# Phase 19 – Maps with many colours load fast: implementation plan

**Plan state:** approved (maintainer, 2026-12-12): step 1, then the gate (Q-169 (a)). Step 2 is not approved.

## Goal

A map whose objects have many different colours opens and previews about as fast as one without
colours (Q-166). Nothing looks different.

## Done when

- [x] The case of Q-166 (1,268 bushes, each with its own colour, 31 images) and "Ruined Abbey – Surface"
      (6,713 objects, 406 recoloured copies) are measured before and after. The first goal, at most 3 s
      for the colours in both, was missed (4 s and 6–8 s) and replaced by the result (Q-170).
- [x] Recoloured pixels are byte for byte the same as before; no reference image changes.
- [x] The measurement is written to `docs/behavior/perf-objects.md`.
- [x] The advice on colours in `skills/dungeon-design`, `place_asset` and `update_assets` fits the new
      numbers.

## What is known

**Measured** 2026-12-12 in WebKitGTK 2.54 (the engine of the app on Linux) with the 406 recoloured
object copies of "Ruined Abbey – Surface": 188 images, 67 million pixels. The script was a throwaway
outside the repository; `recolorPixels` was the real one. Three runs.

| Step of making a copy                         | Time today    |
| --------------------------------------------- | ------------- |
| Decoding the image, again for every copy      | 1.4 s         |
| Reading its pixels                            | 0.5 s         |
| **`recolorPixels`, the loop over the pixels** | **5.2–8.4 s** |
| Making a bitmap and uploading it              | 0.4 s         |

The first run also gave the other three lines; the later runs repeated the loop only. The loop runs on
the main thread, so the app stands still.

| Alternative                                              | Time            | Same pixels as today                         |
| -------------------------------------------------------- | --------------- | -------------------------------------------- |
| The same loop without making small arrays for each pixel | 0.8 s           | yes, every one of 268 million values         |
| Copies made by a shader on the graphics card             | 0.14 s          | not compared                                 |
| No copies, colours in the shader, 4 samples per pixel    | nothing to make | 0.0007 % of the pixels differ by more than 2 |
| No copies, colours in the shader, 1 sample per pixel     | nothing to make | 0.13 % differ by more than 2                 |

- **Why it is slow:** `recolorPixels` makes several arrays for every pixel (`adjuster`, `gradientColor`).
  It is not the copies themselves.
- **The shader needs 4 samples:** the graphics card smooths between pixels first and would colour the
  mixture. At the edge of a colourable part that gives wrong pixels. Colouring the four neighbours and
  then mixing is right, except at a few pixels exactly on the limit of "colourable". Drawing 5,000
  objects of 400 × 400 px then took 14 ms instead of 5–6 ms.
- **ADR-0027 was too strict on shaders:** it says objects with colours as uniforms no longer batch.
  PixiJS 8 allows a batcher of one's own (`ExtensionType.Batcher`), so a colour can be a number per
  corner that points into a table of colours. Read in the code of PixiJS 8.23, not built.
- **Copies in real maps:** objects make most of them. The maintainer's six largest maps have 70–406
  copies of objects and at most about 50 coloured surfaces of other kinds (walls, paths, floors).
- **Memory:** the 406 copies take 268 MB on the graphics card, the 188 images 129 MB. The 1,268 bushes of
  Q-166 need about 0.8 GB at the same image size (calculated).

## Approach

### Step 1: faster copies (recommended now)

1. **`recolorPixels` without arrays per pixel** (`packages/render/src/recolor.ts`): the same formulas in
   the same order with plain numbers; the hue matrix and the gradient's colours are read once before the
   loop. It stays the only place that knows how colours work.
2. **Decode each image once** (`TextureCache.#decodeColored`): copies of the same image that are asked
   for together share its pixels. They are let go as soon as no copy waits for them, so no memory stays
   in use. Terrain copies (`#decodeStraight`) share theirs the same way.

Expected for "Ruined Abbey – Surface": about 2 s instead of 8–11 s (calculated from the table). No change
of the map format, the commands, the MCP tools or the look.

### Gate: measure, then decide

After step 1 the two maps of "Done when" are measured in the release build. If both goals are met, the
phase ends here. Step 2 is built only if they are not, or if the maintainer wants maps with a thousand
colours to need less memory.

**Result** 2026-12-12 (`docs/behavior/perf-objects.md`):

| Goal                                 | Before  | After step 1 | Met                                |
| ------------------------------------ | ------- | ------------ | ---------------------------------- |
| 1,268 colours: at most 3 s longer    | 19–23 s | 6–8 s        | no                                 |
| Abbey: copies of objects at most 3 s | 32 s    | about 4 s    | no (as difference of two previews) |
| The same pixels                      | –       | equal        | yes                                |

The maintainer accepted these times (Q-170 (a)): step 2 is not built. Next is the question why the abbey
takes 21 s without any object colours (P19-06).

### Step 2: colours in the shader, for objects only (only after the gate)

- A batcher `recolor` next to the default one: each corner carries the row of its colour in a table (a
  small float texture: hue matrix, tint, values, limits of the colourable part, up to 8 gradient stops).
- Only objects and their drop shadows use it. Walls, paths, floors, doors and terrain keep their copies:
  they are few, and each has a shader of its own.
- `recolorPixels` stays the reference: a browser test compares the shader with it, kind by kind.
- It needs an addition to ADR-0027 and new measurements of the frame time (`objects-perf` with 0, 20 and
  200 colours).
- **Cost:** colours then exist twice, in TypeScript and in GLSL; the code relies on inner parts of
  PixiJS; some pixels at the limit of "colourable" differ, so reference images may need approval.

### Not chosen

- **Copies made on the graphics card:** fastest to make, but also a second implementation, and after step 1
  the loop is a small part of the time.
- **Rounding similar colours** (Q-166 (a)): changes the look a little and is not needed if copies are
  cheap.
- **A worker for the loop:** the app would not stand still, but the preview would wait just as long. Can be
  added later if the rest still disturbs.

## Tests

- **Same result:** the present loop moves into the test as the reference. A property test compares both on
  random pixels, colours, gradients and limits, byte for byte.
- **Speed:** recolouring 4 million pixels stays under a generous limit, which the present loop misses. The
  test is checked against the old code first.
- **Decoding once:** several colours of one image asked for together read its file once; a copy asked for
  later still works; the pixels are let go.
- All screenshot tests pass with unchanged references.

## Tasks

| ID     | Task                                                              | Depends on   |
| ------ | ----------------------------------------------------------------- | ------------ |
| P19-01 | `recolorPixels` without arrays per pixel, with both tests         | approval     |
| P19-02 | Decode each image once for copies asked for together              | P19-01       |
| P19-03 | Measure both maps in the release build; gate; docs and advice     | P19-02       |
| P19-04 | Only after the gate: batcher, colour table, ADR, comparison tests | Q after gate |
| P19-06 | Find out why the abbey takes 21 s without object colours          | P19-03       |
| P19-07 | Draw once in the hidden app; keep shadows, outlines and copies    | Q-171        |
| P19-08 | Pictures do not depend on earlier ones (Q-172)                    | –            |
| P19-05 | Acceptance: the maintainer opens a large map; release 0.18.1      | P19-03       |

## Risks

| Risk                                                  | Mitigation                                                    |
| ----------------------------------------------------- | ------------------------------------------------------------- |
| The faster loop rounds differently in rare cases      | Property test byte for byte; 268 million values already equal |
| Shared pixels use much memory while a large map loads | Let go when the last waiting copy is made; measured in P19-03 |
| Other engines behave differently (Windows, macOS)     | The result does not depend on the engine; only the time does  |
