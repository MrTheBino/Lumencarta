# DungeonDraft: walls, rooms and floor tiles

- **Measured on:** 2026-12-09
- **Versions:** DungeonDraft 1.2.0.1; pack Skronts-Stone-Stuff (`ebVnFQfI`), wall
  "Weathered Stone Wall" (texture 1025×65 px, end 13×65 px, colour `726e65`)
- **Measured by:** agent, on a 16×12 test map made by the maintainer (`.dungeondraft_map` and a
  PNG export at 256 px per cell; files outside the repository)
- **Used by:** phase 3 (ADR-0011), phase 5 (`.dungeondraft_map` import)

## Question

How does DungeonDraft store and draw walls, rooms and floor tiles (phase 3 measurements M1–M7)?

## Observations

### M1 – storage

Walls are stored explicitly per level in `walls`, one entry per wall line:

| Field                          | Seen values                                                                        | Notes                                                |
| ------------------------------ | ---------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `points`                       | `PoolVector2Array( x1, y1, x2, y2, … )`                                            | World units (256 per cell), integers                 |
| `loop`                         | `true` / `false`                                                                   | Closed room outline or open wall                     |
| `texture`                      | `res://packs/<id>/textures/walls/….png` or `res://textures/walls/….png` (built-in) |                                                      |
| `color`                        | ARGB hex, e.g. `ff726e65`                                                          | From the wall definition                             |
| `type`                         | `1` (pack wall), `0` (built-in battlements)                                        | Meaning not measured                                 |
| `joint`                        | `1`                                                                                | Meaning not measured; corners look bevelled (see M3) |
| `normalize_uv`                 | `true`                                                                             | Texture is still drawn 1:1 (see M2)                  |
| `shadow`, `node_id`, `portals` |                                                                                    | `portals` list is empty here (phase 4)               |

Rooms are not stored as primitives: a rectangle room is a closed wall (`loop: true`) with its
four corners. Open walls can contain repeated points (a U-shape had `4096,1792` and `3328,1792`
twice). `shapes` holds polygons (here the circle's outline) with a `walls` index list; its exact
meaning is not measured.

### M2 – thickness and texture along the wall

- The wall texture is drawn at its native height, centred on the wall line. The texture's
  visible rows (4–59 of 65, 56 px) appear 56 px thick in the export around a line at y = 1280
  (rows 1252–1309).
- Along the wall the texture is drawn 1:1: fitting scale and phase over three walls of 768 and
  1024 units gave scale 1.000 each time (correlation 0.53–0.70; shadows and the grid disturb the
  fit). `normalize_uv: true` therefore does not stretch the texture.
- Where the pattern starts on each segment (its phase) could not be determined reliably.

### M3 – corners and ends

- Outer corners are bevelled (cut straight across), not mitred to a point; inner corners are sharp.
- At a 45° corner the outer tip is cut off in the same way.
- Open wall ends are square, at the end point; the `_end` texture is the cap.
- With `wall_shadow: true` a soft dark band of roughly 50 units lies on both sides of the wall.

### M5 – curves

A circular room of radius 256 (one cell) is stored as **28 points**, rounded to whole units
(radius 255.5–256.5).

### M6 – floor tiles

Floor tiles are a grid with one entry per cell (`tiles.cells`, 16×12 = 192 values, `-1` = empty),
indexing `tiles.lookup` (tileset texture paths, built-in and from packs) and `tiles.colors`. In
the test map 4 cells (columns 5–6, rows 1–2) had the tile `Skront_Stone_Weathered` (1024×1024 px).

Fitting the tile image to those cells in the export, anchored at the world origin, for candidate
scales of 128–1024 image pixels per cell: best match at **256 px per cell** (correlation 0.459;
next best 128 px with 0.234). The circular room and its wall lie over these cells and lower the
correlation. Tileset images are therefore drawn 1:1 in world units (a 1024 px tile covers 4×4
cells), repeating from the world origin.

### Comparison with Lumencarta's wall geometry (P3-10)

`packages/geometry/test-packs/dd-walls.packs.test.ts` (local, `pnpm test:packs` with
`LUMENCARTA_DD_SAMPLES`) takes the wall lines of the test map, builds Lumencarta's wall bands with
the pack texture's height, and measures the drawn wall edges in the DungeonDraft export across the
wall (dark outline pixels) at 30 %, 45 % and 60 % of each segment longer than 300 units.

- Result (2026-12-09): 16 samples on walls 0, 2 and 4, **mean deviation 1.22 px, max 3.0 px**.
- Profiles that cross a dotted grid line of the export are skipped: the first run showed outliers of
  11–31 px, and inspecting the export showed grid dots inside the profile. The axis-parallel walls
  of this map lie on grid lines and are therefore not sampled.
- The texture's top may face either side of the wall line; the better orientation is taken
  (which side DungeonDraft uses is still open).

## Conclusion for Lumencarta

- Store walls explicitly as polylines with a closed flag and a texture reference, like DungeonDraft;
  this keeps import and export (phase 5) simple (ADR-0011).
- Draw walls with the texture height as thickness, centred, 1:1 along the length, bevelled outer
  corners, square ends with the end texture.
- Flatten a one-cell circle into 28 segments by default (precision adjustable, roadmap).
- Fill floors with tileset images 1:1 in world units, repeating from the map origin.

## Junctions between separate walls

The maintainer reports (2026-12-10) that DungeonDraft does not join separate walls either: where a
free wall ends on another wall, or two walls meet, each is drawn on its own (end caps, overlap).
There is no DungeonDraft reference for clean junctions; Lumencarta's own design (UI-7) is judged on
screenshots, as for other looks of our own (Q-054).

## Open points

- M4 overlapping rooms and M7 subtracting a room: not part of the test map. Lumencarta follows the
  roadmap (Clipper2 union and difference, one shared outer wall); compare with DungeonDraft in
  phase 5.
- Meaning of `type`, `joint` and `shapes`; phase of the texture pattern along a wall.
- Curved free walls (not in the test map).
