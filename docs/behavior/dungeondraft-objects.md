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

## Which part of an image is colourable (phase 17, 2026-12-12)

Measured on the maintainer's collection (51 packs), random samples of up to 40 images per pack and
group. The rule is the one the mod "Colour and Modify Things" 1.5.2 uses for DungeonDraft's custom
colours; a pack can set its limits in `pack.json`:

- a pixel is colourable when |green − blue| ≤ `red_tolerance`,
  1 − (green + blue) / 2 ≥ `min_saturation` and red − (green + blue) / 2 > `min_redness`
  (channels 0–1);
- `custom_color_overrides` holds these limits and `enabled`; 10 packs have them switched on.
  Otherwise 0.04, 0 and 0.1.

| Question                                                           | Result       |
| ------------------------------------------------------------------ | ------------ |
| Objects tagged "Colorable" that are mixed (5–95 % pure red)        | 617 of 1,451 |
| Tagged objects where the rule misses more than 5 % of the red part | 2 of 1,423   |
| Objects **without** the tag with more than 1 % fitting pixels      | 143 of 484   |
| … with more than 10 %                                              | 78 of 484    |

So the rule needs to know **which** images are colourable; applied to all of them it would recolour
brown wood. Packs mark them in three ways, and all three are needed:

- the tag "Colorable" (most objects);
- the word in the path: Forgotten Adventures' glassware has only that, and patterns in
  `textures/patterns/colorable/`;
- a tileset definition of the type `custom_color` (6 in the collection, e.g. Dysonesque).

Pure red images without any of the three are blood trails, red crystals and red carpets: not
colourable, and left alone.
