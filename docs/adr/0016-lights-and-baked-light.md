# ADR-0016: Lights and baked light

- **Status:** Accepted
- **Date:** 2026-12-09
- **Phase:** 8

## Context

Phase 8 bakes light into the map image and exports lights to Foundry. DungeonDraft's light is
measured (`docs/behavior/dungeondraft-lights.md`): every light is a grey light texture, scaled to
2 × `range` cells and centred on the light, multiplied with colour and intensity, summed with the
ambient light and multiplied onto the finished image; walls cut it hard at their centre line. The
look follows DungeonDraft by default (Q-054). Objects with DungeonDraft's `block_light` cast light
shadows now (Q-056). The editor previews the light map at a quarter of the resolution (Q-055).

## Decision

1. **Light element** (`kind: "light"`, on a layer like every element): `x`, `y` (centre, map
   pixels), `range` (radius in cells), `intensity`, `color` (`rrggbb`), `texture` (a pack light
   texture `{pack, path}` or a built-in `{builtin}`), `rotation` (degrees clockwise), `shadows`
   (walls block it), `bake` (part of the baked image) and `export` (written to dd2vtt). This
   replaces the plan's "bright and dim radius, falloff": DungeonDraft has neither; the falloff is the
   texture. Foundry's bright and dim radii are derived by Foundry's importer from `range`
   (`foundry-lights.md`); dd2vtt carries range, intensity, colour and shadows like DungeonDraft.
2. **Built-in light textures:** `light-soft` is DungeonDraft's `soft` as measured (linear radial
   falloff to the edge), self-made and CC0 like the other built-ins. DungeonDraft's other built-in
   light textures are not in any pack and get CC0 look-alikes when needed.
3. **Map `lighting`:** `ambient` (`rrggbb`, white = no darkening), `baked` (light map applied to the
   image) and `foundry` (`"vision"`: weak vision light, the default from CLAUDE.md, or `"full"`).
4. **Objects** get an optional `blocksLight: true` (absent = does not block), imported from
   `block_light`; they block light by their image outline (computed where the image is known, in
   rendering).
5. **File format version 11.** The migration adds the default `lighting` (ambient white, baked on,
   Foundry mode vision); old files have no lights, so they look the same.
6. **Commands:** `light.add` (`add_light`), `light.update` (`update_lights`: several lights in one
   undo step, like `update_assets`), `map.setLighting` (`set_lighting`); removing uses the
   existing element removal; `asset.update` sets `blocksLight`.
7. **Blocking** (`lightBlockers`, P8-03 part): wall pieces after cutting out portals, closed doors
   by their bake state; windows and open doors let light through; hidden layers do not block.
   Visibility polygon per light from its centre (`visibilityPolygon`, P8-04).

## Consequences

- Imported DungeonDraft lights keep their texture, so they look the same when the pack is loaded.
- A light without a loadable texture (pack missing) falls back to `light-soft` with a warning.
- Ambient light and its effect on the image are confirmed by the dimmed-ambient measurement before
  rendering relies on it.

## Alternatives considered

- **Radius plus falloff curve (Foundry's model):** cannot reproduce DungeonDraft's textured lights.
- **Lights per floor instead of per layer:** lights could not be hidden, ordered and selected like
  other elements.
- **`blocksLight` required on every asset:** a migration and changes to every place that creates
  assets, for a flag that is off almost always.
