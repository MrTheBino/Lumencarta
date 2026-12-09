# DungeonDraft: water

- **Measured on:** 2026-12-09
- **Versions:** DungeonDraft 1.2.0.1
- **Measured by:** agent, on `wasser_enable_border` and `wasser_disable_border` (16 × 16 cells,
  made by the maintainer; the two maps are identical except `water.disable_border`; PNG exports at
  256 px per cell, grid on; files outside the repository)
- **Used by:** phase 6 (P6-08 water, importer)

## Question

How DungeonDraft stores water and how it draws it: colour across the water and the shoreline.

## Observations

### Storage

Per level, `water`:

| Field            | Value                     | Notes                              |
| ---------------- | ------------------------- | ---------------------------------- |
| `disable_border` | `false` / `true`          | shoreline on or off, for all water |
| `tree`           | root node without polygon | children are water bodies          |

Each node: `polygon` (`PoolVector2Array`, closed, world units), `deep_color` and `shallow_color`
(ARGB hex, here `ff3aa19a` and `ff8bceb0`), `blend_distance` (here `1.5`), `join`, `end`,
`is_open`, `ref`, `children`. A child of a water body with transparent colours (`00000000`) is an
**island** (a hole); the sample has three lakes (91, 94 and 114 points), one with an island
(40 points), one reaching over the map edge.

### Colour across the water (`disable_border: true`)

40,000 water pixels (grid lines masked) were compared with `colour = k × mix(shallow, deep, t)`,
`t` from the distance to the nearest shore (lake outline or island):

| Model of `t`                   | k                  | Mean abs residual  |
| ------------------------------ | ------------------ | ------------------ |
| **linear, `min(d / 384, 1)`**  | 0.8667             | **2.52**           |
| smoothstep over 384 px         | 0.8603             | 3.63               |
| square root over 384 px        | 0.9088             | 5.82               |
| linear over 256 / 320 / 448 px | 0.90 / 0.88 / 0.85 | 5.79 / 3.67 / 3.15 |

`blend_distance` is in cells (1.5 × 256 = 384 px). The colour is shallow at the shore, deep from
`blend_distance` inwards, linear in between, and multiplied by about 0.867 everywhere. The
remaining variation (standard deviation about 4 per channel) is a fine mottled pattern.

### Shoreline (`disable_border: false` minus `true`)

Changed pixels lie

- within ±6 px of the shore (inside and outside): a solid dark outline about 12 px wide;
- inside the water at 40–150 px from the shore (none at 8–40 px, none beyond 160 px): thinner,
  hand-drawn-looking, broken ripple lines roughly parallel to the shore.

### Lumencarta against DungeonDraft

Both maps imported into the running app (`dd-compare.mjs`), exported at 256 px per cell; only
pixels inside DungeonDraft's water polygons (grid lines masked) are compared, per zone:

| Map             | Zone                      | Mean colour ours    | Mean colour DD      | Mean abs diff |
| --------------- | ------------------------- | ------------------- | ------------------- | ------------- |
| border disabled | water > 160 px from shore | 65.0, 147.9, 137.3  | 66.1, 148.2, 137.6  | 2.50          |
| border disabled | shore zone 0–160 px       | 103.2, 168.7, 147.7 | 103.3, 168.5, 147.4 | 2.42          |
| border enabled  | water > 160 px from shore | 65.0, 147.9, 137.3  | 66.1, 148.2, 137.5  | 2.58          |
| border enabled  | shore zone 0–160 px       | 97.0, 158.7, 139.5  | 97.4, 159.4, 139.5  | 12.51         |

The fill matches within the mottled pattern's noise. With the shoreline, the zone's mean colour
matches (about as much dark line as DungeonDraft); the per-pixel difference comes from our own
ripple lines lying elsewhere than DungeonDraft's drawn ones.

## Conclusion for Lumencarta

- Water bodies are polygons with holes (islands), with deep and shallow colour and a blend
  distance in cells; a map-wide switch turns the shoreline off.
- Fill: `k × mix(shallow, deep, min(d / blend, 1))` with `d` the distance to the shore, k ≈ 0.867.
- Shoreline: a dark outline about 12 px wide (at 256 px per cell) centred on the shore, plus broken
  ripple lines 40–150 px inside.

## Open points

- The exact ripple line pattern and the mottled texture: DungeonDraft's own art; Lumencarta draws
  its own lines in the measured band.
- Open water (`is_open`, rivers), `join` and `end`: not in this sample.
