# ADR-0027: Recoloured copies of textures

- **Status:** Accepted
- **Date:** 2026-12-12
- **Phase:** 17

## Context

Phase 17 lets every texture be tinted and changed in hue, saturation, brightness and contrast, and
tints only the colourable part of an image that has one
(`docs/behavior/dungeondraft-objects.md`). Until now only objects had a tint, drawn with one colour
filter per object. A filter is a render pass of its own: with 5,241 tinted objects the measuring
scene fell from 60 to 5 frames per second (`docs/behavior/perf-objects.md`). Walls, paths and floors are meshes and
fills with shaders of their own; a filter or a uniform in each of them would be five
implementations of the same colours.

## Decision

The texture cache makes a recoloured **copy of the image**, once per image and colour, and
everything draws that copy like any other texture.

- `recolorPixels` (`packages/render/src/recolor.ts`) is a pure function on pixels, tested in Node.
  It is the only place that knows how colours work, for the editor and every export.
- The copy is made on the CPU when it is first needed.
- Each display that draws a copy releases it when it is destroyed. Up to 32 unused copies stay for
  undo and redo; older ones are freed.
- Which images are colourable, and by which limits, comes from the pack (`Catalog.colorLimits`).

## Consequences

- Tinted objects batch like untinted ones. One colour costs nothing measurable; 200 different
  colours in view at once cost more work per frame, because the GPU can bind only a few textures
  per batch.
- Each colour in use needs the memory of its image: 256 KB for an object of one cell, 4 MB for a
  texture of 1024 × 1024. A map with hundreds of different colours on large textures would need
  much memory; the number of colours in a map is what counts, not the number of objects.
- While a slider moves, the map changes only when it is let go, so no copies are made for the
  values in between.

## Alternatives considered

- **A filter per element** (as before): a render pass per element, 5 frames per second with 5,241 objects.
- **A shader with the colour as uniforms:** no copies, but objects would no longer batch (one draw
  call each), and sprites, wall meshes, path meshes and fills would each need it.
- **The sprite's own tint:** multiplies only; it cannot leave the wooden frame alone, turn a hue or
  add contrast.
