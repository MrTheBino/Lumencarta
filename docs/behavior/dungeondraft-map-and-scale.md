# DungeonDraft: map file, export scale and object size

- **Measured on:** 2026-12-09
- **Versions:** DungeonDraft 1.2.0.1 "opulent kirin" (from the map header); packs
  FA_Objects_A_v3.52, FA_Textures_A_v3.59, Dysonesque 2.4.0
- **Measured by:** agent (Claude Code) on a test map made by the maintainer
  (10×10 cells, `.dungeondraft_map` plus PNG export). The files stay outside the repository
  because the export contains purchased artwork.
- **Used by:** Q-016, Q-019, phase 2 (asset size), phase 5 (`.dungeondraft_map` import)

## Question

How large does DungeonDraft draw objects, how are positions stored, and what does the map file
record about the third-party permission flag?

## Observations

### Export scale

- A 10×10 map exported at 256 pixels per grid cell gives a 2560×2560 px PNG: **256 px per cell**.
- World coordinates in the map file use the same unit: the camera position of the centred map is
  `Vector2( 1280, 1280 )`; objects in the centre of cell (8, 1) are at `Vector2( 2176, 384 )`.

### Object size

Each object image from the pack was scaled and correlated with the export at its stored
position (scale range 0.70–1.30, step 0.01):

| Object                         | Image size | Best scale | Correlation |
| ------------------------------ | ---------- | ---------- | ----------- |
| Dysonesque `chest_1.png`       | 295×295    | 1.00       | 1.0000      |
| FA `Treasure_Chest_…_1x1.webp` | 256×256    | 1.00       | 1.0000      |
| FA `Bench_…_2x1.webp`          | 512×256    | 1.00       | 0.9981      |

DungeonDraft draws an object image at its native pixel size (times the object's `scale`),
centred on its `position`, in a world of 256 units per cell. Images from creators that do not
author at 256 px per cell (Dysonesque: 295 px) are **not** rescaled to the cell size.

### Map file structure (format `world.format = 3`)

- JSON. `header` holds `creation_build`, `asset_manifest` (one entry per pack used) and editor
  state; `world` holds `width`, `height` (cells), grid style, `wall_shadow`, `object_shadow` and
  `levels`.
- A level has `environment` (`baked_lighting`, `ambient_light` as ARGB hex), named `layers`
  (`-400` Below Ground … `100`–`400` User Layers 1–4 … `900` Above Roofs) and lists `walls`,
  `portals`, `terrain`, `water`, `paths`, `objects`, `lights`, `roofs`, `texts` and more.
- An object: `position` and `scale` as Godot `Vector2( x, y )` strings, `rotation` in radians,
  `mirror`, `texture` as `res://packs/<pack id>/textures/…` (or `res://textures/…` for
  DungeonDraft's built-in assets), `layer`, `shadow`, `block_light`, optional `custom_color`
  (ARGB hex), `node_id` (base-36 string).

### Permission flag in the asset manifest

The map's `asset_manifest` lists `allow_3rd_party_mapping_software_to_read: false` for all three
packs used, although **none of their `pack.json` files contains this key** (see
[dungeondraft-pack-format.md](dungeondraft-pack-format.md)). DungeonDraft 1.2.0.1 therefore
treats a missing key as `false`.

## Conclusion for Lumencarta

- Asset size rule (Q-019): world size = image size × `scale`, at 256 world units per cell; drawn
  on a Lumencarta map at `image size × cellSizePx / 256 × scale`. Confirmed for 256 px exports.
- Positions are object centres in units of 1/256 cell. Rotation is stored in radians.
- Permission flag: DungeonDraft's own reading of a missing key is "not allowed". This contradicts
  the assumption behind decision Q-016 (a); the question is reopened for the maintainer.

## Open points

- Sign convention of `rotation` (clockwise or counter-clockwise on screen) and the effect of
  `mirror`: measure before the phase 5 importer.
- Exports at other pixel-per-cell settings (e.g. 100) to confirm linear scaling.
- Assets from Skront and HellScape packs were not part of this test map.
