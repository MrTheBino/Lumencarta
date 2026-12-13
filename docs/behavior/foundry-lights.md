# Foundry V14: how lights from dd2vtt arrive

- **Measured on:** 2026-12-09
- **Versions:** Foundry VTT V14 with the module "Universal Battlemap Importer" (`dd-import`) 6.1.2,
  as installed on the maintainer's machine
- **Measured by:** agent, by reading the module's code (`ddimport.js`, `GetLights`,
  `isWithinMap`, `_addLevelData`); not yet seen in a running Foundry (P8-09)
- **Used by:** phase 8 (P8-07)

## Question

How the importer turns the `lights` of a dd2vtt file into Foundry lights, so the baked light is
not doubled.

## Observations

For every light whose position lies inside `map_origin` … `map_origin + map_size` (others are
skipped), the importer creates an `AmbientLightDocument`:

| Foundry field   | From dd2vtt                                                    |
| --------------- | -------------------------------------------------------------- |
| `x`, `y`        | `(position − map_origin) × pixels per grid` + the scene offset |
| `rotation`      | `0`                                                            |
| `config.angle`  | `360`                                                          |
| `config.color`  | `#` + `color` without its first two digits (the alpha)         |
| `config.dim`    | `range × grid distance` (scene units, e.g. feet)               |
| `config.bright` | half of `dim`                                                  |
| `config.alpha`  | `0.05 × intensity` (strength of the colour)                    |

`shadows` is not read: Foundry lights are always stopped by walls that block light. `environment`
(`baked_lighting`, `ambient_light`) is only copied when several files are stitched; it does not
change the scene, so a dd2vtt file cannot switch on global illumination (Q-173). The light gets the level
of the imported floor.

## Conclusion for Lumencarta

- Writing DungeonDraft's fields 1:1 gives weak lights (alpha 0.05 at intensity 1): they light up
  darkness for vision but tint the already lit image only a little. This is the default "weak
  vision light" mode.
- The only lever on the strength in Foundry is `intensity` (→ alpha). "Full light" (for images
  exported without light) writes a stronger intensity (Q-060).
- A light's texture, rotation and `shadows: false` cannot be carried to Foundry.

## Open points

- Check in a running Foundry V14 (P8-09) that the lights sit on the image and look right in both
  modes.
