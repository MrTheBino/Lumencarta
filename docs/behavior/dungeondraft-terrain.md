# DungeonDraft: terrain, paths and water

- **Measured on:** 2026-12-09
- **Versions:** DungeonDraft 1.2.0.1; DungeonDraft's built-in terrain textures (dirt, gravel,
  sand, snow) and built-in path `stone_12`
- **Measured by:** agent, on `beispiel_terrain` (12×8 cells, made by the maintainer;
  `.dungeondraft_map` and PNG export at 256 px per cell, grid on; files outside the repository)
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

### Texture scale

Not measurable from this sample: the export includes the dotted grid (period 8 px dominates the
autocorrelation), and DungeonDraft's built-in terrain textures are not available to compare with.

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

## Conclusion for Lumencarta

- Store terrain weights at 4 × 4 per cell (Q-032), 4 slots (8 with expansion).
- Render with `smooth_blending`: bilinear interpolation of the weights between splat pixel
  centres, then a linear mix of the slot textures.

## Open points

- `smooth_blending: false` (sharper or height-based blending?): needs an export with it off.
- Terrain texture scale and origin: needs an export with **pack** terrain textures and the grid
  off.
- Paths: unit of `width`, texture orientation along the curve, end caps, smoothing algorithm:
  needs a path with a **pack** texture (ours can be compared, DungeonDraft's built-ins cannot).
- Water: not in the sample yet.
