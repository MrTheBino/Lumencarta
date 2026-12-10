# DungeonDraft: object rotation and tint

- **Measured on:** 2026-12-09
- **Versions:** DungeonDraft 1.2.0.1; packs FA_Objects_A_v3.52, Dysonesque 2.4.0
- **Measured by:** agent, on `beispiel_10x10` (`.dungeondraft_map` and PNG export at 256 px per
  cell; files outside the repository). Pack images were read locally for the comparison only.
- **Used by:** phase 7 (objects), `.dungeondraft_map` import

## Question

Open points of `dungeondraft-map-and-scale.md`: the sign of `rotation`, and how `custom_color`
tints an object.

## Observations

### Rotation

Each object image was rotated by candidate angles and correlated with the export at its stored
position (opaque pixels only):

| Object (pack FA_Objects_A)             | Stored `rotation` | Drawn 60° counter-clockwise | 60° clockwise | 0°        | 180°      |
| -------------------------------------- | ----------------- | --------------------------- | ------------- | --------- | --------- |
| `Shield_Metal_02_A2_1x1.webp`          | −1.0472 (−60°)    | **0.933**                   | −0.058        | −0.029    | −0.048    |
| `Ladder_Wood_Light_Leaned_A2_1x1.webp` | −1.0472 (−60°)    | **0.988**                   | −0.057        | −0.003    | −0.048    |
| `Ladder_Wood_Light_Leaned_A1_1x1.webp` | −3.1416 (−180°)   | −0.066                      | −0.062        | 0.021     | **0.994** |
| `Ladder_Wood_Light_Leaned_A1_1x1.webp` | 0                 | −0.002                      | −0.001        | **0.994** | 0.022     |

`rotation` is in radians and **positive means clockwise on screen** (y down), like Lumencarta's
degrees: import as `rotation × 180 / π`.

### Tint (`custom_color`)

`Dysonesque/textures/objects/chest_1.png` with `custom_color: ff6b3834`. The image has only a red
channel (green and blue are 0 everywhere, red 0–255): a tint mask. Over its 23,512 opaque pixels
the export equals **red × tint / 255 in every channel**, exactly (mean and maximum error 0).

### Lumencarta against DungeonDraft (`beispiel_10x10`)

The map imported into the running app and exported at 256 px per cell (`dd-compare.mjs`); only the
opaque pixels of each pack object are compared (the terrain uses DungeonDraft's own textures):

| Object                                 | Rotation | Tint     | Mean abs diff |
| -------------------------------------- | -------- | -------- | ------------- |
| `Shield_Metal_02_A2_1x1.webp`          | −60°     | –        | 1.86          |
| `Ladder_Wood_Light_Leaned_A2_1x1.webp` | −60°     | –        | 1.38          |
| `Ladder_Wood_Light_Leaned_A1_1x1.webp` | −180°    | –        | 0.01          |
| `Ladder_Wood_Light_Leaned_A1_1x1.webp` | 0°       | –        | 0.01          |
| `chest_1.png`                          | 0°       | `6b3834` | 2.39          |

Rotated objects differ slightly through resampling. The tinted chest first differed by 19.19:
Lumencarta multiplied per channel; with red × tint in every channel it matches.

## Conclusion for Lumencarta

- Rotation: same sign as ours, radians → degrees.
- Tint of mask images (red channel only): colour = red × tint.

## Open points

- Tint of ordinary RGB images (multiply per channel, or red × tint as above?): needs an export
  with a tinted coloured object.
- `mirror`: no mirrored object in the sample (axis, and order with rotation).

## Decision on tint and mirror (2026-12-10)

Measuring DungeonDraft's tint of RGB images and its mirror axis (P7-01) is dropped: Lumencarta no
longer imports DungeonDraft maps (Q-074), so maps need not look the same after an import. Tint
(image × colour) and mirror (horizontal) are Lumencarta's own look. If tinted pack assets (e.g.
"Colorable" objects) look wrong to the maintainer, that becomes a UI item judged on screenshots.
