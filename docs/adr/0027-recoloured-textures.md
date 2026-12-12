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

## Addition (phase 18): terrain, and colour gradients

**Terrain** shows the stored colours of its textures without regard to alpha
(`docs/behavior/dungeondraft-terrain.md`), and many pack textures are mostly transparent. Reading them
for a recoloured copy needs the exact colours under any alpha. Measured with an image holding every
colour value at eight alphas (largest difference per channel):

| Way to read the pixels                                  | Chromium         | WebKitGTK 2.54                          |
| ------------------------------------------------------- | ---------------- | --------------------------------------- |
| 2D canvas                                               | 255 at alpha 0–1 | 255 at alpha 0–1                        |
| `createImageBitmap`, `premultiplyAlpha: 'none'`, WebGL  | 0                | 255 at alpha 0, 32 at alpha 8, 2 at 128 |
| image element uploaded to WebGL                         | 0                | 0; WebP at alpha 0 comes back black     |
| the same, the alpha part of a lossy WebP removed before | 0                | 0                                       |

So `straightPixels` (`packages/render/src/straight-pixels.ts`) loads terrain through an image element
and WebGL, after dropping the alpha of lossy WebP files. `recolorPixels` then makes the copy, as for
every other texture: one implementation of the colours stays enough, and the terrain shader did not
change. The same reading also draws terrain without colours, which was visibly wrong in the app until
then (see the terrain measurements). Colours as uniforms of the terrain shader were not needed.

What remains: completely transparent pixels of a lossless WebP come back black in WebKitGTK. Of the
2,349 terrain images in the maintainer's packs, 61 are lossless WebP, and 4 of those have such pixels:
0.14 % of the image at most. Not worth a decoder of our own.

**Gradients** are one more step in `recolorPixels`: each pixel takes the gradient's colour at its
brightness, after the changes of hue, saturation, brightness and contrast. On a colourable image only
the colourable part takes it, by its red channel, as for a tint.
