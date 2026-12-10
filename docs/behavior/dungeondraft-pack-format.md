# DungeonDraft: pack file format and asset scale

- **Measured on:** 2026-12-09
- **Versions:** 50 `.dungeondraft_pack` files from the maintainer's local collection (creators:
  Forgotten Adventures, HellScape, Krager, Lost Lands, PeaPu, Skront, Dyson-style, TygerBar), built
  with Godot 3.1.0 to 3.4.2
- **Measured by:** agent (Claude Code), read-only Python inspection outside the repository
- **Used by:** `packages/ddpack` (phase 2), Q-013 (default cell size)

No pack content is reproduced here; only structure, field names and counts.

## Question

How are DungeonDraft packs structured, which metadata do they carry, and at how many pixels per
grid cell are assets authored?

## Container

- All 50 packs are Godot PCK **format version 1** (`GDPC` magic, version, Godot major/minor/patch,
  16 reserved 32-bit words, file count, then per file: path length, path (`res://…`, NUL-padded),
  64-bit offset, 64-bit size, 16-byte MD5). No pack uses PCK version 2.
- File counts range from 19 to 258,246 (FA Objects A). The reader must stream the file table and
  must not load whole packs into memory (largest collection total: 11 GB for 50 packs).

## Layout inside a pack

Paths are under `res://packs/<pack id>/`:

| Path                                              | Content                                                                                                          | Seen in  |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------- |
| `pack.json`                                       | `name`, `id`, `version`, `author`; optional `custom_color_overrides`, `allow_3rd_party_mapping_software_to_read` | 50/50    |
| `res://packs/<id>.json` (outside the pack folder) | Same content as `pack.json`                                                                                      | 50/50    |
| `data/default.dungeondraft_tags`                  | `{ "tags": { tag: [texture paths] }, "sets": { set: [tag names] } }`                                             | 49/50    |
| `data/walls/*.dungeondraft_wall`                  | `{ "path", "color" }`                                                                                            | 26 files |
| `data/tilesets/*.dungeondraft_tileset`            | `{ "path", "name", "type", "color" }`                                                                            | 37 files |
| `textures/<kind>/…`                               | Images (`.png`, `.webp`, a few `.jpg`/`.JPG`)                                                                    | all      |
| `thumbnails/<32 hex>.png`                         | One thumbnail per texture (FA packs)                                                                             | FA       |
| `preview.png`                                     | Pack preview                                                                                                     | some     |

Texture kinds by top folder (file counts over all packs): `objects` 166,141, `paths` 2,578,
`patterns` 2,317, `terrain` 2,242, `portals` 706, `walls` 558, `tilesets` 364, `lights` 192,
`roofs` 80, `materials` 44, `caves` 10. The asset kind is given by this folder; there are no data
files for objects, paths, portals, lights or terrain.

## Deviations a reader must tolerate

- **Invalid JSON:** `FA_Objects_A_v3.52` has a trailing comma inside an array in its tags file
  (line 54,072). Strict JSON parsers reject it; DungeonDraft evidently accepts it.
- **Line endings and tabs:** both CRLF and LF, tabs and spaces occur.
- **Duplicate pack IDs:** `Skronts-Village.dungeondraft_pack` and `Skronts-Village (1).dungeondraft_pack`
  share ID `MjkMDtW0` and version `1` (a duplicated download).
- **Upper-case extensions:** `.JPG` occurs.

## Third-party permission flag

`pack.json` may contain `allow_3rd_party_mapping_software_to_read`. In this collection:

- 1 pack sets it explicitly to `false` (PeaPu Tokens Cyberpunk 01 Policing, author PeaPu).
- 49 packs do not contain the key.
- No pack sets it to `true`.

What DungeonDraft and pack creators intend when the key is **absent** is not measured. Public
discussion of the DungeonDraft 1.0.4 release (November 2022) describes the setting, but the
sources found disagree about the default, and the original thread could not be read. See Q-016.

## Asset scale (pixels per grid cell)

Forgotten Adventures encodes the footprint in object file names (`…_2x3.webp`). For 400 randomly
chosen such objects in `FA_Objects_B_v3.81`, 399 have exactly **256 px per cell** in both
directions (e.g. `1x1` → 256×256, `2x3` → 512×768); one image deviates. Other creators do not put
footprints in file names; their object images have arbitrary sizes (e.g. 295×295).

## Room floors, tileset images and patterns

Counted in the maintainer's packs (2026-12-10, read only): `FA_Textures_A` has 321 images under
`textures/tilesets/simple/…` (e.g. `Marble_Tiles_A_Black`) and 2,121 under `textures/patterns/…`,
but no `data/tilesets/*.dungeondraft_tileset`; `FA_Textures_B` has 88 patterns and nothing else.

Checked by the maintainer in DungeonDraft: neither these tileset images nor the patterns appear in
the floor choice of rooms. Such floors are set with patterns, which lie on top of the floor.

Lumencarta does the same: room floors offer built-in floors and tileset definitions only; the
floor tool (pattern elements) offers the patterns as well.

## Walls without a wall definition

Counted in the maintainer's packs (2026-12-10, read only): 26 wall definitions
(`data/walls/*.dungeondraft_wall`) but 531 wall images in `textures/walls/` (without the `_end`
caps). `FA_Objects_A` has 370 and `FA_Objects_B` 107 wall images and no definition at all;
HellScape and PeaPu packs likewise.

Checked by the maintainer in DungeonDraft: such walls appear in the wall choice, e.g.
`Wall_Brick_Earthy_A` (FA_Objects_A) and the `…_Path` half walls (FA_Objects_B). Unlike floors,
DungeonDraft offers every image in `textures/walls/` as a wall. Lumencarta does the same (UI-6),
without the `<name>_end` images, which are drawn at wall ends. The definitions' `color` is not
used by Lumencarta, so walls with and without a definition look alike.

## Roof styles (measured 2026-12-10, phase 15)

- **DungeonDraft's own styles** (names listed from `Dungeondraft.pck` of DungeonDraft 1.2.0.1;
  they belong to DungeonDraft and are never used): 8 folders under `textures/roofs/`
  (`diamond_slate_gray`, `flat_clay_red`, `plank_mossy`, `plank_wood`, `round_slate_brown`,
  `round_slate_gray`, `scale_stone`, `thatched`). Each has exactly four images: `tiles`, `edge`,
  `ridge` and `hip`.
- **Pack styles** (`pnpm test:packs`, `roofs.packs.test.ts`; names and image sizes only): the
  free "WFW 5th Anniversary Free Megapack" has 3 styles. Each has exactly the same four parts, and
  no other images:

  | Style folder                | tiles     | edge     | ridge     | hip      |
  | --------------------------- | --------- | -------- | --------- | -------- |
  | `Eastern_Style_Roof_01_A`   | 512 × 512 | 655 × 4  | 512 × 57  | 512 × 57 |
  | `Roof_Straight_Angled_01_A` | 512 × 512 | 512 × 70 | 1024 × 32 | 512 × 26 |
  | `Roof_Straight_Flat_01_B`   | 512 × 512 | 512 × 70 | 1024 × 32 | 512 × 26 |

- **DungeonDraft's pack template** (`example_template.zip` in the DungeonDraft 1.2.0.1 download,
  the example for pack makers; looked at, nothing copied) has one roof style,
  `textures/roofs/roof_name/`, with the same four images:
  - `tiles` is 1024 × 1024 and opaque: the roof surface, a thatch texture. Its marks open
    upwards, so the image has an up and a down.
  - `edge` (1024 × 70), `ridge` (1024 × 107) and `hip` (1006 × 40) are horizontal strips with
    transparent parts.

  How DungeonDraft lays these strips on a roof is not visible from the images (P15-01).

- **Map file:** every level of a `.dungeondraft_map` has `roofs: {shade: true, shade_contrast:
0.5, sun_direction: 45, roofs: []}`. These are the defaults in the maintainer's 8 example maps
  (`tmp/dungeondraft_beispiele/`), none of which has a roof. So DungeonDraft shades roofs by a
  sun direction per level, with a contrast. What the values do on a roof is measured in P15-01.
- So a roof style is the folder, recognised by its four part names (`roofStyles` in
  `packages/ddpack`; `list_roof_styles`). The rest of the maintainer's collection (about 80 roof
  images, so about 20 styles) is still to be listed with the same test. How the parts are laid
  on a roof is measured in P15-01.

## Conclusion for Lumencarta

- Default `cellSizePx = 256` (Q-013) matches how the largest pack creator authors assets.
- The PCK reader handles version 1, streams the file table, and fails with a clear error on
  anything else (fuzzed, CLAUDE.md).
- The metadata parser accepts trailing commas and reports, never crashes.
- Duplicate pack IDs are detected and reported; only one copy is loaded.
- The permission flag needs a maintainer decision (Q-016) before phase 2 loads packs.

## Open points

- Confirm 256 px per cell against DungeonDraft itself: export a map from DungeonDraft and compare
  the image size with the map size in cells (needs the maintainer and DungeonDraft).
- How DungeonDraft scales objects from other creators (e.g. 295 px images): measure in
  DungeonDraft before implementing object placement.
- Meaning of a missing `allow_3rd_party_mapping_software_to_read` key.
- Meaning of `thumbnails/<hash>.png` names (which hash of which path).
