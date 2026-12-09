# DungeonDraft: Universal VTT export (.dd2vtt)

- **Measured on:** 2026-12-09
- **Versions:** DungeonDraft 1.2.0.1, export of the 12×8 portal test map (`beispiel_12x8`)
- **Measured by:** agent; files outside the repository
- **Used by:** phase 5 (dd2vtt export, comparison tool)

## Question

What DungeonDraft writes into a `.dd2vtt` file for walls, doors and windows (M5 of phase 4).

## Observations

Top-level JSON:

| Key                          | Value in the test                                   | Notes                             |
| ---------------------------- | --------------------------------------------------- | --------------------------------- |
| `format`                     | `0.3`                                               |                                   |
| `resolution.map_origin`      | `{x: 0, y: 0}`                                      | cells                             |
| `resolution.map_size`        | `{x: 12, y: 8}`                                     | cells                             |
| `resolution.pixels_per_grid` | `256`                                               |                                   |
| `line_of_sight`              | 4 polylines                                         | walls, in **cells**               |
| `objects_line_of_sight`      | `[]`                                                |                                   |
| `portals`                    | 3                                                   | the two doors **and the window**  |
| `environment`                | `{baked_lighting: true, ambient_light: "ffffffff"}` |                                   |
| `lights`                     | `[]`                                                |                                   |
| `image`                      | base64 PNG, 3072×2048                               | the full map at `pixels_per_grid` |

### Walls (`line_of_sight`)

- Coordinates are in cells (`x / 256`), with fractions such as `1.515625` (= 388 / 256).
- Walls are **cut at the portals** already: the rectangular room (one closed wall with three
  portals) becomes three open polylines that end at the portal edges. Each piece runs in the wall's
  direction from the end of one portal to the start of the next, across the ring's first point:
  `(3,5) → (1,5) → (1,1) → (4,1)`, `(5,1) → (7,1) → (7,1.515625)`, `(7,4.484375) → (7,5) → (4,5)`.
- A closed wall without portals (the round room) is one polyline whose last point repeats the first
  (29 points for the 28-segment circle).

### Portals (`portals`)

| Field          | Example                                      | Meaning                                           |
| -------------- | -------------------------------------------- | ------------------------------------------------- |
| `position`     | `{x: 7, y: 3}`                               | centre, cells                                     |
| `bounds`       | `[{x: 7, y: 1.515625}, {x: 7, y: 4.484375}]` | the two ends: centre ± `radius` from the map file |
| `rotation`     | `1.570796`                                   | radians, wall direction                           |
| `closed`       | `true`                                       |                                                   |
| `freestanding` | `false`                                      |                                                   |

The window is exported as an ordinary portal: dd2vtt has no window type (roadmap risk, phase 5).

## Conclusion for Lumencarta

- Write walls as polylines in cells, cut at every non-secret portal (as our renderer already cuts
  them), closed walls without portals with the first point repeated.
- Write each portal with centre, both ends (centre ± half width along the wall), wall rotation,
  `closed` from its state and `freestanding: false`.
- `pixels_per_grid` is the export resolution; the image is the rendered map at that resolution.

## Verified in Lumencarta

`packages/export/test/dd2vtt.test.ts` rebuilds the rectangular room of the test map with
Lumencarta commands and checks that `toDd2vtt` gives exactly DungeonDraft's walls and portals
(same points, bounds order and rotations). The local comparison
(`packages/export/test-packs/dd-dd2vtt.packs.test.ts`) imports the whole test map from its
`.dungeondraft_map` and matches all 35 wall segments and 3 portals of DungeonDraft's file.

## Open points

- ~~How Foundry V14's Universal Battlemap Importer turns portals into doors (and windows)~~ –
  checked by the maintainer on 2026-12-09 (phase 5 acceptance, Lumencarta export): doors are
  correct doors, walls and doors sit on the image, **windows become doors** (as expected: dd2vtt has
  no window type; a real window type needs the own Foundry module).
- How DungeonDraft writes secret doors and open doors (not in this export). Lights: measured in
  `dungeondraft-lights.md` (dd2vtt section).
