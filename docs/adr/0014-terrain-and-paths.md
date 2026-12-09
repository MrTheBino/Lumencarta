# ADR-0014: Terrain as a splat element, paths as smoothed curves

- **Status:** Accepted
- **Date:** 2026-12-09
- **Phase:** 6

## Context

Phase 6 adds painted terrain and paths. DungeonDraft stores one terrain per level: 4 (or 8)
texture slots and a weight raster of 4 × 4 pixels per cell; it draws the weights bilinearly
interpolated between pixel centres as a linear mix of the textures, each texture at native size
repeated from the map origin. Paths are quadratic B-splines through their edit points as control
points, with the texture at native height across the curve
([measurement](../behavior/dungeondraft-terrain.md)). A brush stroke must be exactly one undo step
and run at 60 fps on a 40 × 40 map.

## Decision

1. **Terrain is an element** of kind `terrain` on a layer (at most one per layer, drawn first on
   its layer), with `slots` (4 or 8 texture refs) and a **splat raster** at 4 × 4 pixels per cell
   (Q-032). Commands, undo, files and the registry work for it like for every other element.
2. **Storage (Q-034):** the raster is split into tiles of 64 × 64 splat pixels, keyed `"tx,ty"`.
   A tile holds one byte per slot per pixel (weights summing to 255), run-length encoded per pixel
   and base64. Tiles that are entirely slot 1 are not stored. Tile strings are immutable values: a
   change replaces only the touched tiles, so undo history shares the rest.
3. **Brush and fill are pure functions** in `packages/core` (`terrain/`). A stroke is a point list
   with size, softness, opacity, fray and a target slot (or erase = back to slot 1). The coverage of
   each splat pixel is computed from its distance to the whole stroke (not by stamping), so the
   result does not depend on point spacing. Fray adds deterministic value noise, seeded per
   stroke. Weights are rounded so they always sum to 255. The editor runs the same functions for
   its live preview, so preview and command result are identical.
4. **Commands:** `terrain.paint` (one stroke), `terrain.fill` (a shape or a room's area, optional
   soft edge), `terrain.setSlot`. The first paint on a layer creates the terrain element. Inverses
   restore the previous element exactly (`layer.patchElements`).
5. **Rendering:** a splat shader samples the raster bilinearly between pixel centres (as measured
   for `smooth_blending`) and mixes the slot textures, each at native size × cellSizePx / 256,
   repeated from the map origin. While painting, only changed tiles are re-uploaded.
6. **Paths** are elements of kind `path`: control points (map pixels), closed flag, texture and
   width (default: the texture height). They are drawn along the quadratic uniform B-spline of the
   control points (Chaikin limit), flattened to a polyline, as a band like walls.
7. **Water** (addendum after the measurement, `dungeondraft-water.md`): elements of kind `water`
   with merged polygons (holes are islands), deep and shallow colour, blend distance in cells and a
   shoreline switch. Touching water on a layer merges (`water.add`), islands are cut
   (`water.subtract`). The fill is a colour field sampled every 32 px at 256 px per cell
   (shallow → deep, linear over the blend distance, × 0.867) and filtered linearly; the shoreline
   is a 12 px outline plus our own broken ripple lines 56–136 px inside. File format version 7.
8. **File format version 5** adds the `terrain` kind, **version 6** the `path` kind and
   **version 7** the `water` kind; older files migrate unchanged.

## Consequences

- Terrain imports from and compares with DungeonDraft 1:1 (same raster).
- Painting cost is proportional to the stroke's area, not the map size.
- Files stay one JSON document; an unpainted map stores no terrain at all.
- `smooth_blending: false` is not supported until it is measured.

## Alternatives considered

- **Terrain as a map-level property instead of an element:** would need its own commands, undo
  and file handling outside the element system.
- **Finer raster (16 × 16 per cell):** 16 times the memory; no 1:1 import (Q-032).
- **Stamping the brush along the stroke:** results depend on point spacing and speed.
- **Separate binary file for the raster:** breaks the one-file map (Q-034).
