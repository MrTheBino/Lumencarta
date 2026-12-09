# DungeonDraft: lights

- **Measured on:** 2026-12-09 (storage only; the image measurement needs more exports)
- **Versions:** DungeonDraft 1.2.0.1; pack FA_Objects_A_v3.52 (light textures)
- **Measured by:** agent, on `licht` (16 × 16 cells, made by the maintainer; `.dungeondraft_map`
  and a PNG at 256 px per cell with baked lighting; files outside the repository)
- **Used by:** phase 8 (P8-01)

## Question

How DungeonDraft stores lights, how it draws them, and what it writes to dd2vtt.

## Observations

### Storage

Per level, `lights`; five in the sample:

| Field       | Examples                                                                         | Notes                                      |
| ----------- | -------------------------------------------------------------------------------- | ------------------------------------------ |
| `position`  | `Vector2( 964, 650 )`                                                            | centre, world units                        |
| `rotation`  | `0`                                                                              | the light texture can be rotated           |
| `range`     | `5`, `3.3`                                                                       | probably cells (not yet measured)          |
| `intensity` | `1`, `2`                                                                         |                                            |
| `color`     | `ffeccd8b`, `ff4dd569`, `ff80beff`                                               | ARGB hex                                   |
| `texture`   | `res://textures/lights/fragments.png`, `soft.png`; pack `textures/lights/…` (FA) | **every light is a texture**: its shape    |
| `shadows`   | `true`                                                                           | whether walls cast shadows from this light |

`environment` per level: `baked_lighting: true`, `ambient_light: ffffffff` (white; ambient light
was not dimmed in this sample). The level has one room wall, no doors or windows, no objects.

In the export, each light is visible as a coloured, textured glow (the "fragments" light shows its
texture's fragment pattern); the warm light inside the room stays inside its walls.

## Conclusion for Lumencarta (so far)

A DungeonDraft light is a coloured **light texture** scaled by `range`, with an intensity and an
optional wall shadow. Lumencarta's light element needs a texture (DungeonDraft's built-in textures
`soft`, `fragments` etc. are not available: own CC0 replacements), range, intensity, colour,
rotation and the shadow switch.

## Open points (needed for P8-01)

- The same map exported **without** baked lighting: only then the light contribution can be
  separated from the image (texture scale per `range`, falloff, how colour and intensity combine).
- The **dd2vtt** export: the light fields Foundry receives.
- **Ambient light dimmed** (for example 30 %), and a **closed door and a window** next to a light:
  how ambient scales the image and how portals block or pass light.
