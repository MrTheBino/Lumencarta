# ADR-0015: Object properties and Lumencarta's own shadows

- **Status:** Accepted
- **Date:** 2026-12-09
- **Phase:** 7

## Context

Phase 7 makes objects editable (mirror, tint, transform after placing), adds a scatter brush and
drop shadows for objects and walls. DungeonDraft's shadows are poor and are replaced by hand-made
shadow objects in practice (`dungeondraft-shadows.md`): our shadows are our own design. Object
rotation and mask tint are measured (`dungeondraft-objects.md`). 5,000 objects must stay smooth.

## Decision

1. **Asset elements** gain `mirror` (horizontal), `tint` (`rrggbb` or null) and `shadow`
   (`"default"`, `"none"`, or a partial override of the map's object shadow style).
2. **The shadow style is part of the map** (Q-044): `shadows.objects` (enabled, direction in
   degrees clockwise from the +x axis, distance, softness in cells, strength 0–1, colour) and
   `shadows.walls` (enabled, width in cells, strength, colour). Defaults (Q-041): objects towards
   the lower right (45°), distance 0.08, softness 0.05, strength 0.45, black; walls 0.25 cells,
   strength 0.4, black. Tuned on screenshots by the maintainer.
3. **File format version 8.** The migration from version 7 adds the default shadow style and
   `mirror: false`, `tint: null`, `shadow: "default"` to every asset: the first migration that
   changes data; tested with the version 7 reference file.
4. **Commands:** `asset.place` takes the new fields; `asset.update` changes position, rotation,
   scale, mirror, tint, shadow, layer and order of one or several assets in one undo step;
   `assets.scatter` creates all objects of a scatter stroke from a seed in one command (Q-043);
   `map.setShadowStyle` changes the style.
5. **Rendering:** tint makes every channel the image's red channel × the tint colour, as measured
   for DungeonDraft's mask images (a per-channel multiply was wrong: it left green and blue of
   red-only images at 0; found by `dd-compare`, regression test `e2e/tint.spec.ts`). Object shadows: per layer, the shadow-casting objects are drawn again as
   silhouettes in the shadow colour, offset by direction × distance, in one container with one blur
   filter and the strength as alpha; overrides form their own groups. Wall shadows are a darkness
   field (strength × (1 − d / width) by distance to the wall) inside rooms and on both sides of
   free walls, under the walls and over the floors.

## Consequences

- One blur pass per layer (and per override group) instead of one per object keeps 5,000 objects
  fast.
- A version 7 file opened in this version shows the default shadows.
- The look of shadows can change without touching DungeonDraft compatibility.

## Alternatives considered

- **A blur filter per object:** thousands of filter passes.
- **Baked shadow sprites per asset:** memory per asset and scale; no live tuning.
- **Shadow style per floor or layer (Q-044):** more settings than needed; per-object overrides
  cover the special cases.
- **Scatter as many `asset.place` commands in a transaction (Q-043):** large history entries.
