# Foundry VTT V14: scene levels

**Measured:** 2026-12-10, Foundry VTT 14.371 (system Shadowdark 4.1.0), P12-01.
**Source:** the official demo scene "Restored Keep" (module `restored-keep-levels`), imported into
a local world of the maintainer. Read from the world's LevelDB (`data/scenes`, the write-ahead log)
with a small decoder; nothing of the scene or its images is copied into this repository. Field names
and values below are as stored.

## Scene

- The scene has `levels`: the IDs of its level documents, and `initialLevel` (the level shown first).
  The scene's own `background` and `foreground` are `null`: each level carries its images.
- A scene without levels (e.g. one imported from dd2vtt) still has one level, `defaultLevel0000`,
  with the scene's image as its background and `elevation: {bottom: 0, top: null}`.
- Grid of the demo: `size` 140 px, `distance` 5 ft.

## Levels (`scenes.levels`, embedded documents)

| Field                  | Demo values                                                    | Meaning                                                     |
| ---------------------- | -------------------------------------------------------------- | ----------------------------------------------------------- |
| `name`                 | Dungeon, First Floor, Second Floor, Third Floor                | shown in the level list                                     |
| `elevation`            | `{bottom: -20, top: 0}`, `{0, 20}`, `{20, 40}`, `{40, 50}`     | height range in grid units (ft); 20 ft = 4 cells per storey |
| `background`           | `{src, tint, alphaThreshold: 0.75, color}`                     | the level's map image                                       |
| `foreground`           | `{src, tint, alphaThreshold: 0.75}`                            | an image over tokens on that level: roofs, overhangs        |
| `fog`                  | `{src: null}`                                                  |                                                             |
| `textures`             | `{anchorX: 0.5, anchorY: 0.5, fit: "fill", offset 0, scale 1}` | how the images fill the scene                               |
| `visibility.levels`    | every other level of the demo                                  | the levels seen from this one (below and above)             |
| `sort`, `flags`, `_id` |                                                                |                                                             |

- The storey height of the demo is 20 ft (4 cells of 5 ft), as assumed in Q-081.
- **Images:** all level images have the scene's full size (4760 × 6160). The lowest level's
  background is an opaque RGB image. The backgrounds of the levels above are RGBA and transparent
  wherever that storey has no floor (72 % of the second floor's image, 76 % of the rooftop's), so
  the levels below show through. Foreground images are mostly transparent (91–98 %) and hold the
  roofs and overhangs.

## Walls, lights, tiles

- Every wall, light and tile has `levels`: the IDs of the levels it belongs to. Most walls belong to
  one level (852 of 915); walls through several storeys list several (43 with two, 16 with three);
  4 walls with `levels: []` are the scene's outer bounds.
- Walls have no elevation of their own. Doors as before: `door` 1 (door) or 2 (secret), `ds` the
  state.
- Lights have `levels` and an `elevation` (0, 10, 20, 30, 40 in the demo: the floor of their storey
  or half way up).
- Tiles (15 in the demo: trees and a crane) have `levels`, an `elevation` above the storeys (20–70)
  and `occlusion` (`modes: [1]` fade, `[2]` radial; `alpha`): objects that hang over several
  levels and fade when a token is under them.

## Regions

- **Stairs and ladders:** a region with one behavior `{type: "changeLevel", system:
{movementActions: ["climb"]}}`. Its `shapes` are rectangles or polygons on the stairs; its
  `elevation` spans both storeys (e.g. `{bottom: 20, top: 45, topInclusive: false}`) and its
  `levels` lists both levels. 14 such regions in the demo, one per stair or ladder.
- **Floors and ceilings:** regions with `{type: "defineSurface", system: {placement, light, move,
sight, sound, occlusion, exposure, culling}}`; with all of `light`, `move`, `sight`, `sound`,
  `occlusion`, `exposure` true they block those between elevations.
  - A storey's floor: one polygon over the floor area, `elevation` bottom = top = the storey's
    bottom (e.g. 20), `placement: "bottom"` ("Second Floor Surface"). Openings – where one sees
    down – are simply not covered by the polygon; no hole shapes are used.
  - A room's ceiling (roof): the room's polygon with `elevation` from the storey's bottom to its top
    and `placement: "top"` ("Second Floor Bedroom (Red)", 20–40).
  - The lowest level: `placement: "both"`.
  - Their `levels` list the levels from which the surface matters (often all but the lowest).
- Other region fields: `shapes` (`{type: "rectangle", x, y, width, height, hole, rotation}` or
  `{type: "polygon", points: [x1, y1, …], hole}`), `visibility` (4 in the demo), `highlightMode`,
  `restriction`, `color`, `locked`, `attachment`.

## Ceilings: roofs that hide (measured again 2026-12-10, phase 15)

Counted over all `defineSurface` regions of the demo (same copy, same decoder):

| `placement` | flags that are true                            | regions |
| ----------- | ---------------------------------------------- | ------- |
| `top`       | `occlusion` only                               | 22      |
| `top`       | light, move, sight, sound, occlusion, exposure | 1       |
| `bottom`    | light, move, sight, sound, exposure            | 2       |
| `bottom`    | light, move, sight, sound, occlusion, exposure | 1       |
| `bottom`    | light, move, sight, sound, culling             | 1       |
| `both`      | light, move, sight, sound                      | 1       |

- The 22 occlusion-only ceilings are one per room ("First Floor Dining Hall", "Second Floor
  Bedroom (Red)", "Courtyard Stable", …): one polygon, the room's outline, `elevation` from the
  storey's bottom to its top (`topInclusive: false`; the chapel spans two storeys, 0–40), `levels`
  every level but the default one, `visibility: 4`, `restriction` off.
- Their behavior: `{type: "defineSurface", system: {placement: "top", light: false, move: false,
sight: false, sound: false, occlusion: true, exposure: false, culling: false}}`.
- So a ceiling blocks nothing (light, movement, sight and sound pass); it only matters for
  occlusion. Presumably Foundry hides the foreground image (roof) over the region while a token is
  inside. **Seen in Foundry** 2026-12-13, but only with a ceiling that ends below the height of the roof (Q-181).

## When upper levels fade (read in Foundry's code, 2026-12-13, 14.371)

From `client/canvas/layers/masks/occlusion.mjs` and `client/documents/scene.mjs`:

- While a level is viewed, the images of every level in its `visibility.levels` are drawn too, the upper
  ones on top. Without a controlled token one sees the top of the building, also from the ground level.
- A token fades the images at or above a surface with `occlusion` when one of its test points lies in the
  surface's region. A flat surface (a floor) counts only where its polygon is, so not in its openings; only
  the lowest such surfaces above the token count. A surface at the top of a region with height (a ceiling)
  counts while the token is between the region's bottom and top.
- So with floor surfaces alone, a token on stairs or under a gallery is under no surface of the next level,
  and that level is drawn over it. A ceiling over the storey, openings included, fixes it. **Seen in
  Foundry** by the maintainer with a three-storey test house, without and with ceilings (Q-174).
- Foundry fades exactly the shape of the region, all its polygons at once. What is drawn outside it, e.g. the
  drop shadow of a wall, stays. **Seen in Foundry** (Q-180).
- A level's **foreground** (our roofs) is not faded by a surface at its own elevation, only by a lower one
  (`_occludedBySameElevationSurfaces` in `client/canvas/groups/primary.mjs`); backgrounds are. **Seen in
  Foundry**: a roof stayed while its ceiling ended at the level's top, where the foreground is, and fades with
  the ceiling 0.1 ft lower (Q-181).
- A region fades as a whole, also where its polygons are far apart, and only the regions a token is in fade.
  **Seen in Foundry** with a village: one region per house opens only the house a token is in (Q-182).

## Not covered by this measurement

- Tokens (the demo has none): whether a token stores one level or several is still unknown.
  Lumencarta's scene package creates no tokens, so it does not need it.
- How Foundry treats a level whose `visibility.levels` leaves out a level in between.

## What it means for Lumencarta (P12-02, P12-06)

- One Foundry level per Lumencarta floor, bottom to top; `elevation` = floor index × story height
  in grid units (story height in cells × grid distance).
- Each floor's image: the lowest opaque; the floors above transparent wherever they have no content
  and in their openings (not only in openings).
- Walls, doors and lights of a floor get that floor's level ID.
- A connection (stairs, ladder, trapdoor) becomes one region with a `changeLevel` behavior over
  both levels.
- Each floor above the lowest gets a `defineSurface` region, placement "bottom", over its floor
  area without the openings, so tokens below do not see through floors but do see through openings.
- Roofs (foreground images, ceilings with placement "top") are not part of phase 12.
