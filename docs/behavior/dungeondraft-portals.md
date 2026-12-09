# DungeonDraft: doors and windows (portals)

- **Measured on:** 2026-12-09
- **Versions:** DungeonDraft 1.2.0.1; packs Skronts-Stone-Stuff (`SS_Window_01.png`, 256×65 px),
  built-in doors `door_06`, `door_19`
- **Measured by:** agent, on a 12×8 test map made by the maintainer (`.dungeondraft_map` and a PNG
  export at 256 px per cell; files outside the repository)
- **Used by:** phase 4 (ADR-0012), phase 5 (dd2vtt export, `.dungeondraft_map` import)

## Question

How DungeonDraft stores and draws portals (phase 4 measurements M1–M5).

## Observations

### M1 – storage

Portals are stored on their wall, in `walls[i].portals`:

| Field           | Example                                                                                    | Meaning (measured)                        |
| --------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------- |
| `position`      | `Vector2( 1152, 256 )`                                                                     | Centre on the wall line, world units      |
| `rotation`      | `0`, `1.570796`, `3.141593`                                                                | Radians, the wall direction at that point |
| `direction`     | `Vector2( 1, 0 )`                                                                          | Unit vector along the wall                |
| `scale`         | `Vector2( 1, 1 )`                                                                          |                                           |
| `texture`       | `res://textures/portals/door_06.png`, `res://packs/<id>/textures/portals/SS_Window_01.png` |                                           |
| `radius`        | `128`, `380`                                                                               | Half the width along the wall             |
| `point_index`   | `0`, `1`, `2`                                                                              | Wall segment the portal sits on           |
| `wall_distance` | `0.583333`, `1.5`, `2.583333`                                                              | Segment index + fraction along it         |
| `wall_id`       | `"0"`                                                                                      | Refers to the wall                        |
| `closed`        | `true`                                                                                     | Door state                                |

`level.portals` (free-standing portals) was empty.

### M2/M3 – drawing and wall gap

- The wall is cut out along the wall for exactly `position ± radius`: at the 256 px door the wall
  outline ends 127 px left of the centre (radius 128).
- The wall pieces on both sides of the gap get their normal end caps.
- The portal image is drawn at native size, centred on the wall line and rotated with the wall: the
  window (256×65 px) fills the 256 px gap; its opaque rows 3–61 match the wall band's position.

### M4 – windows vs. doors

In the file, the window differs from the doors only by its texture (no kind field was present).
How DungeonDraft decides between door and window (e.g. for dd2vtt) is not visible in this file.

### Curved walls

DungeonDraft does not allow portals on round walls: the round room in the test map has none, and
the maintainer reports the editor refuses them (2026-12-09). Lumencarta supports them (roadmap).

## Conclusion for Lumencarta

- A portal is anchored on its wall by position along the wall and has a width (2 × radius);
  the wall is cut over that width and gets end caps at the cut.
- The portal image is drawn at native size × cell size / 256 × scale, centred on the wall line,
  rotated with the wall.

## Open points

- M5: dd2vtt output for doors and windows (no `.dd2vtt` export in this test; needed in phase 5).
- Secret doors, mirrored doors and the open state in the image (not in this test).
- How DungeonDraft tells windows from doors (texture folder, name, or a flag set elsewhere).
