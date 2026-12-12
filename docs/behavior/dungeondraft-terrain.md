# DungeonDraft: terrain, paths and water

- **Measured on:** 2026-12-09
- **Versions:** DungeonDraft 1.2.0.1; DungeonDraft's built-in terrain textures (dirt, gravel,
  sand, snow) and built-in path `stone_12`
- **Measured by:** agent, on `beispiel_terrain` (12×8 cells) and `beispiel_terrain2` (16×16 cells,
  pack terrain `FA_Textures_A_v3.59` `Alien_A_01`, `Blood_A_02/03/06`; closed path
  `FA_Objects_A_v3.52` `Curtain_Black_Path.webp`, 716×128 px), made by the maintainer;
  `.dungeondraft_map` and PNG exports at 256 px per cell, grid on; files outside the repository.
  Pack textures were read locally for the comparison and not copied anywhere.
- **Used by:** phase 6 (ADR-0014, terrain shader, importer)

## Question

How DungeonDraft stores terrain and paths, and how it turns the stored terrain weights into the
image (phase 6, P6-01).

## Observations

### Terrain storage

Per level, `terrain`:

| Field                     | Value in the sample                         | Notes                                                                 |
| ------------------------- | ------------------------------------------- | --------------------------------------------------------------------- |
| `enabled`                 | `true`                                      |                                                                       |
| `expand_slots`            | `false`                                     | 8 slots when `true` (not measured)                                    |
| `smooth_blending`         | `true`                                      | the other samples have `false` (all unpainted)                        |
| `texture_1` … `texture_4` | `res://textures/terrain/terrain_dirt.png` … | built-ins here; pack textures as `res://packs/<id>/…`                 |
| `splat`                   | `PoolByteArray` of 6,144 bytes              | **4 × 4 splat pixels per cell**, RGBA = slots 1–4, rows top to bottom |

The weights of one splat pixel add up to 255 (1,258 pixels) or 254 (278 pixels, rounding).
253 distinct weight combinations occur: soft brushing writes intermediate weights.

### From weights to the image (`smooth_blending: true`)

The export was averaged in 16 × 16 px blocks (grid lines masked, the path area excluded) and fitted
as `colour = Σ weight_k × colour_k` with one mean colour per slot, for different ways of scaling the
splat up to 64 px per splat pixel:

| Upscaling of the weights                          | Mean error, all blocks | Mean error, transitions |
| ------------------------------------------------- | ---------------------- | ----------------------- |
| nearest splat pixel                               | 5.78                   | 6.50                    |
| **bilinear, splat pixel centres at (i + ½) × 64** | **4.74**               | **3.68**                |
| bilinear, splat pixel corners at i × 64           | 7.31                   | –                       |
| bilinear + Gaussian blur (σ 16 / 32 / 48 px)      | 4.77 / 4.97 / 5.36     | 3.73 / 4.09 / 4.85      |

The texture noise inside areas of one slot is 5.33 (error floor). Bilinear interpolation between
splat pixel centres with a linear mix of the textures explains the transitions to below that
noise; extra blurring makes the fit worse.

The second sample (`beispiel_terrain2`, pack textures, `smooth_blending: true`) gives the same
order: bilinear between centres 5.27 (transitions 4.94), nearest 5.45 (5.47), corners 5.80; its
texture noise floor is higher (5.42), so the margin is smaller but the ranking is the same.

### Texture scale and origin

In `beispiel_terrain2`, a 1024 × 1024 px patch of pure slot 1 (cells 1–5 × 11–15) was correlated
with the pack texture `Alien_A_01.webp` (1280 × 1280 px) tiled from the map origin:

| Texture scale | Normalised correlation |
| ------------- | ---------------------- |
| 0.25          | 0.004                  |
| 0.5           | 0.011                  |
| **1**         | **0.992**              |
| 2             | −0.001                 |

An FFT search for the offset finds the texture origin at map pixel (0, 0). Terrain textures are
drawn **1:1 at native size, repeated from the map's top-left corner** (at 256 px per cell), like
tilesets. (`beispiel_terrain` could not show this: DungeonDraft's built-in textures are unknown to
us, and the dotted grid dominates its autocorrelation.)

### Paths

Per level, `paths` (one path in the sample):

| Field                                                          | Example                                  | Notes                                             |
| -------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------- |
| `position`                                                     | `Vector2( 2816, 128 )`                   | origin of the path                                |
| `edit_points`                                                  | `PoolVector2Array( 0, 0, -384, 384, … )` | points relative to `position`; last point doubled |
| `rotation`, `scale`                                            | `0`, `Vector2( 1, 1 )`                   |                                                   |
| `smoothness`                                                   | `1`                                      | the curve through the points is smoothed          |
| `texture`                                                      | `res://textures/paths/stone_12.png`      | built-in                                          |
| `width`                                                        | `51`                                     | unit not measured yet                             |
| `layer`                                                        | `100`                                    | user layer 1                                      |
| `fade_in`, `fade_out`, `grow`, `shrink`, `loop`, `block_light` | `false`                                  |                                                   |

### Terrain texture alpha

The pack terrain textures are mostly transparent (`Alien_A_01.webp`: mean alpha 34 of 255, minimum
13; `Blood_A_06.webp`: mean 50). The slot colours fitted from DungeonDraft's export equal the
textures' plain RGB means (Alien (36, 15, 2) vs RGB mean (36.3, 15.4, 2.2); Blood_A_06 (223, 131, 4)
vs (222.6, 131.2, 4.2)): **DungeonDraft ignores the alpha of terrain textures** and draws the stored
colours.

### Lumencarta against DungeonDraft (`beispiel_terrain2`)

`packages/mcp/scripts/dd-compare.mjs` reads the map with the internal measuring reader (the app
cannot import DungeonDraft maps, Q-074), opens it in the running app, exports a PNG at
256 px per cell and compares 16 × 16 px block colours with DungeonDraft's export (grid lines
masked), per area:

| Area                         | Blocks | Mean | p95  | p99   | Max   |
| ---------------------------- | ------ | ---- | ---- | ----- | ----- |
| Terrain (path area excluded) | 61,258 | 3.12 | 4.48 | 5.17  | 8.53  |
| Path area                    | 4,278  | 3.96 | 7.71 | 17.53 | 28.82 |

(0–255 per channel, before the alpha fix the terrain mean was 29.2.) Our terrain is on average
about 4 levels darker (signed mean RGB −4.2, −3.7, −1.4). The path follows the same curve with the
same width; its texture pattern is shifted along the path (texture phase along the curve).

**Solved (2026-12-12, phase 18):** the remaining 4 levels came from loading the textures in
WebKitGTK, which multiplies colours by alpha and back even when told not to (measured in ADR-0027).
Pixel by pixel, DungeonDraft equals the texture exactly. Since terrain is read through an image
element, the same comparison (all 65,536 blocks, path included) gives:

| Lumencarta | Mean | p50  | p95  | p99  | Max   |
| ---------- | ---- | ---- | ---- | ---- | ----- |
| 0.17.0     | 3.17 | 3.18 | 4.51 | 5.47 | 28.82 |
| phase 18   | 0.59 | 0.38 | 1.61 | 2.97 | 27.73 |

The largest differences lie on the path (texture phase, below). `pnpm live-check` draws a see-through
terrain texture in the real app and compares it with its stored colours.

### Path curve and width (`beispiel_terrain2`)

A closed path (`loop: true`, `smoothness: 1`, `width: 128`) with 7 edit points. Its pixels (grey,
unsaturated, against the saturated terrain) were compared with candidate centre lines:

| Centre line through the edit points              | Pixels → line, p50 / p95 | Line → nearest pixel, max |
| ------------------------------------------------ | ------------------------ | ------------------------- |
| straight polyline                                | 15.4 / 60.5              | 98.1                      |
| Catmull-Rom (uniform, centripetal, chordal)      | 63–79 / 103–122          | 98–101                    |
| cubic Bézier, handles (next − prev) × k          | 42–92 / 88–149           | 99–156                    |
| cubic uniform B-spline                           | 28.6 / 54.1              | 29.4                      |
| **quadratic uniform B-spline** (= Chaikin limit) | **9.4 / 22.0**           | **4.7**                   |

The drawn path does **not** pass through the edit points (up to 97 px away); it is the quadratic
B-spline with the edit points as control points (the curve passes through the midpoints of the
segments). Chaikin corner cutting converges to the same curve (2 iterations: 10.4 / 21.4, 5.0).

The texture's opaque band is 45 rows (38–83 of 128); the drawn path covers ±22 px around the
curve: the texture is drawn at **native height across the path**, and `width: 128` equals the
texture height (scale 1).

### Open path ends (`beispiel_terrain`)

The open path in the first sample (11 edit points, the last one stored twice, `width: 51`,
built-in texture) has drawn pixels 2 px from its first and 1 px from its last edit point. A
quadratic B-spline that runs only between segment midpoints would start 192 px away from the first
point. The open path is therefore **clamped**: a straight piece from the first point to the first
segment midpoint, the quadratic B-spline between midpoints, and a straight piece from the last
midpoint to the last point (the curve follows the drawn pixels within 4.7 px). The doubled last
point adds a zero-length piece and changes nothing.

## Conclusion for Lumencarta

- Store terrain weights at 4 × 4 per cell (Q-032), 4 slots (8 with expansion).
- Render with `smooth_blending`: bilinear interpolation of the weights between splat pixel
  centres, then a linear mix of the slot textures.
- Terrain textures: colours as stored, alpha ignored; native size, repeated from the map origin (× cellSizePx / 256 on maps with
  another cell size, like all pack images, Q-019).
- Paths with `smoothness: 1`: quadratic uniform B-spline through the edit points as control points
  (closed when `loop`; open paths clamped to their first and last points); the texture is drawn at
  native height across the curve; `width` is that height in DungeonDraft units.

## Open points

- `smooth_blending: false` (sharper or height-based blending?): needs an export with it off.
- Paths: texture phase along the curve; other `smoothness` values, how `width` other than the texture height
  scales the texture, texture repeat and phase along the curve, `fade_in/out`, `grow/shrink`.
- Water: not in the sample yet.
