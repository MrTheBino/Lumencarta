# ADR-0023: Directional light – moon and sun with long shadows

- **Status:** Accepted
- **Date:** 2026-12-10
- **Phase:** 15

## Context

Phase 15 lights a map by the moon or the sun from one direction, with long shadows of walls and
objects baked into the image (Q-109). DungeonDraft has no directional light, so, like the object
and wall shadows (ADR-0015), it is Lumencarta's own design, judged by the maintainer on
screenshots. Decided with the plan:

- the light falls wherever nothing shades it (Q-112);
- object drop shadows follow the sun (Q-113);
- objects have a height: a default per kind of object plus an override per object (Q-115).

Roofs cast shadows too. They follow in their own ADR once DungeonDraft's roofs and Foundry's
ceilings are measured (P15-01, P15-02), so the light does not wait for those measurements.

## Decision

1. **`map.lighting.sun`:** `{enabled, direction, elevation, color, intensity, softness}`.
   - `direction` is where the shadows fall, in degrees clockwise from +x, as for object shadows
     (ADR-0015), so both read the same.
   - `elevation` is the light's height above the horizon in degrees (5–85).
   - `color` is `rrggbb`, `intensity` runs 0–2.
   - `softness` is the blur of the shadow edges in cells.

   The sun is one setting for the whole map, the same on every floor.

2. **Shadow length:** a caster of height _h_ cells throws a shadow _h_ ÷ tan(elevation) cells
   long, in `direction`. The casters are:
   - **Walls:** the light-blocking wall pieces of the floor (`lightBlockers`: walls and room
     outlines with the doors and windows cut out, closed doors by their bake state), with the
     story height (Q-081) as their height. Windows and open doors cast no shadow, so the light
     falls through them onto the floor.
   - **Objects:** each object with a height above 0, by the outline of its opaque part. This is
     the same outline that light-blocking objects use (alpha ≥ 50 %), placed as the object is
     drawn.
3. **Shadow geometry** (`longShadows` in `packages/geometry`, pure): each caster segment swept
   along the shadow vector is a parallelogram (its own outline for closed objects, too), and the
   union of all parallelograms and object outlines (Clipper2) is the shadow area of the floor. It
   is geometry in map pixels, independent of tiles and zoom. Hidden layers cast no shadow.
4. **Light map** (ADR-0016): light = ambient + lights + sun × (1 − shadow). The sun's part is
   drawn as follows:
   - a mask is drawn per region: white, with the shadow area in black, blurred by `softness`;
   - the sun's colour × intensity × mask is added onto the light map before the multiply;
   - glow and the look (ADR-0021) follow as before.

   Tiled export widens its margin by 3 × `softness`, so blurred edges have no seams. The shadow
   area itself needs no margin, because it is computed for the whole map.

5. **Object height:** an optional `height` in cells on placed objects (absent: the default for
   its kind). `defaultObjectHeight(path)` in `packages/core` derives the default from words in the
   image's path, first match wins:
   - 0 for flat things: rug, carpet, decal, stain, blood, puddle, leaf, grass, flower, path, floor;
   - 4: tree, pine, oak;
   - 2: statue, pillar, column, tower, pole;
   - 1: rock, boulder, wagon, cart;
   - 0.75: table, chair, bench, bed, crate, barrel, chest, shelf;
   - 0.5 for anything else.

   A per-object `height` overrides it.

6. **Drop shadows follow the sun** (ADR-0015, Q-113): while the sun is on, the object drop shadow
   falls in the sun's `direction`, and its distance is multiplied by 1 ÷ tan(elevation), clamped
   to 0.5–3. Strength, softness and colour stay as set.
7. **File format version 17.** The migration adds the sun switched off (presets below as values,
   `enabled: false`); objects get no `height`, so they take their default. Old maps look the same,
   because the sun is off.
8. **Commands:**
   - `map.setSun` (MCP `set_sun`): any fields of the sun; one undo step.
   - `asset.update` takes `height`; `null` returns to the default.

   Presets `SUN_PRESETS` ("moon", "sun") set the sun and the ambient light together. Moonlight
   only shows when the ambient is dark, and full sun needs a lower ambient, so that lit areas do
   not wash out. The values are tuned by the maintainer on screenshots:

   | Preset | ambient  | sun colour | intensity | elevation | softness |
   | ------ | -------- | ---------- | --------- | --------- | -------- |
   | moon   | `303848` | `a0b0d8`   | 0.55      | 25°       | 0.15     |
   | sun    | `9a9aa6` | `fff2dc`   | 0.5       | 50°       | 0.1      |

## Consequences

- The light is baked into the image, so dd2vtt and the Foundry scene need nothing new.
- A building without a roof is lit inside except where its walls shade the floor. Roofs (P15-07)
  add their own shadows, so roofed houses become dark inside (Q-112).
- Long shadows of objects are as good as their outline. An object without a loadable image casts
  no long shadow, as it blocks no light.
- Sun beams through windows come for free, because windows let light through (ADR-0016).

## Alternatives considered

- **A height map raymarched per pixel:** one mechanism for walls, objects and roofs, but thin walls
  need small steps, so it costs thousands of texture reads per pixel at export resolution. The
  geometry is exact and cheap.
- **Clipper2's Minkowski sum** (named in the plan): for a segment and a sweep vector it is the same
  parallelogram; computing the parallelograms directly avoids converting each segment to a path.
- **One height for the whole map:** trees and tables would throw equally long shadows (Q-115).
