# DungeonDraft: lights

- **Measured on:** 2026-12-09 (storage; light map with white ambient light; dd2vtt)
- **Versions:** DungeonDraft 1.2.0.1; pack FA_Objects_A_v3.52 (light textures)
- **Measured by:** agent, on `licht` (16 × 16 cells, made by the maintainer; `.dungeondraft_map`
  and two PNGs at 256 px per cell, `licht.png` with and `licht_ohne.png` without baked lighting;
  files outside the repository). Pack light textures were extracted only into a temporary folder.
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
| `range`     | `5`, `3.3`                                                                       | radius in cells (measured below)           |
| `intensity` | `1`, `2`                                                                         |                                            |
| `color`     | `ffeccd8b`, `ff4dd569`, `ff80beff`                                               | ARGB hex                                   |
| `texture`   | `res://textures/lights/fragments.png`, `soft.png`; pack `textures/lights/…` (FA) | **every light is a texture**: its shape    |
| `shadows`   | `true`                                                                           | whether walls cast shadows from this light |

`environment` per level: `baked_lighting: true`, `ambient_light: ffffffff` (white; ambient light
was not dimmed in this sample). The level has one room wall, no doors or windows, no objects.

In the export, each light is visible as a coloured, textured glow (the "fragments" light shows its
texture's fragment pattern); the warm light inside the room stays inside its walls.

### Light map (white ambient light)

Method: per pixel, `lit / unlit − 1` divided by the light colour gives the light texture value the
pixel received. Outside the room the two exports are identical where no light falls; inside the
room they differ even without light, because DungeonDraft picks **different random floor-tile
variants in each export**. Inside the room only block averages are usable.

- **Combination: multiplicative, additive between lights.** For every pixel
  `lit = clamp(unlit × (ambient + Σ intensity × colour × texture), 0, 255)` with ambient = 1 here.
  At the centre of `Circle_A` (intensity 2, texture value 1) the factor is 2.00 in every channel;
  at the centre of `soft` (intensity 1, colour `4dd569`) it is `1 + colour` = (1.30, 1.83, 1.41).
  Overexposed pixels clip at 255.
- **Everything is lit:** floor, terrain, grid lines and walls are multiplied alike (the light acts
  on the finished image).
- **Size:** the square light texture is scaled to **2 × `range` cells** and centred on `position`
  (`range` is the radius in cells). `soft` with range 5 falls off exactly linearly from the centre
  to 0 at 5 cells (1280 px): measured 0.90, 0.80, 0.60, 0.40, 0.20, 0.10, 0.05 at 0.5 … 4.75 cells,
  model `1 − r / range`.
- **Texture value:** red channel × alpha of the light texture (the FA light textures are grey with
  opaque alpha). Model for `Circle_A`, `Canopy_A1`, `Overlay_Ice3_D2` (FA_Objects_A 3.52, bilinear
  scaling) plus `soft` as linear falloff, over the whole image outside the room: mean error
  0.13 levels, 99.9 % ≤ 1.9 levels, max 9.6 levels (sharp leaf edges of `Canopy_A1`; the
  difference in resampling).
- **Walls cut the light hard.** The room light (`fragments`, inside the room) ends exactly at the
  wall's centre line (x = 512 px): from 0 outside to full value inside within one pixel, no
  penumbra. The inner half of the wall band is lit, the outer half is not.

### dd2vtt

Measured on DungeonDraft's own dd2vtt exports in the maintainer's map folder (408 lights in
several maps; `dragonbane_the_haunted_tombs` also has the `.dungeondraft_map` of the same state):

```json
{
  "position": { "x": 3.48425, "y": 4.950049 },
  "range": 5,
  "intensity": 1,
  "color": "ffeccd8b",
  "shadows": true
}
```

- Always exactly these five keys. `position` is in cells (world units / 256, six decimals),
  `range`, `intensity`, `color` (ARGB) and `shadows` are the map file's values unchanged.
- The light texture and rotation are not written.
- Lights outside the map are written too (one at x = −2); the importer skips them.
- `environment` is the level's `{baked_lighting, ambient_light}` (one map: `ffd9d4ff`).

## Conclusion for Lumencarta

- Light element: texture (pack path or our own built-in), position, range (radius in cells),
  intensity, colour, rotation, shadow switch.
- Light map: `ambient + Σ intensity × colour × texture(scaled to 2 × range, centred)`, clipped per
  light by its visibility polygon from the light's centre against the blockers (wall centre lines)
  when `shadows` is on; the final image is the unlit image multiplied by the light map, then
  clamped.
- DungeonDraft's built-in light textures (`soft`, `fragments` and others) are not in any pack:
  `soft` is measured exactly (linear radial falloff) and is rebuilt as a CC0 texture; the others
  get our own CC0 textures of similar character.

## Verified in Lumencarta

- `e2e/lights.spec.ts`: exported pixels follow the model (ambient, colour, intensity, linear
  `soft` falloff), walls and closed doors stop light, windows and doors baked open let it through.
- `dd-compare licht` (2026-12-09, local, with `licht_ohne.png`): the sample imported through the
  app and exported with and without light; the light factor lit / unlit per pixel against
  DungeonDraft's. Outside the room (four lights with `soft` and FA pack textures): mean difference
  0.006, p95 0.013; lit in only one of the two images 0.65 % / 0.48 % of the lit pixels (edges).
  `Canopy_A1` alone: mean 0.025, p95 0.079 (its sharp leaf edges; resampling). Inside the room the
  light uses DungeonDraft's built-in `fragments` texture, which Lumencarta does not have (replaced
  by `soft`, with an import warning): mean 0.263 there, as expected.
- Whole image of `licht` (2026-12-10, for later comparison): mean 0.069, p95 0.275; lit only in
  ours 7.29 %, only in DungeonDraft 0.43 % (mostly the room with the replaced `fragments` light).
  Identical before and after `dd-compare` switched to the internal reader (Q-074).

## Open points

- **Ambient light dimmed** (for example 30 %): whether ambient multiplies as assumed above.
- A **closed door and a window** next to a light: how portals block or pass light.
- An object with `block_light`: whether its shadow follows the image outline and whether the
  object itself stays lit (Lumencarta: outline at 50 % alpha, the object's far side is dark).
- Rotation (all lights in the sample have rotation 0) and whether a light with `shadows: false`
  passes walls.
