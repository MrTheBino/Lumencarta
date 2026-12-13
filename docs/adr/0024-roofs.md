# ADR-0024: Roofs

- **Status:** Accepted
- **Date:** 2026-12-10
- **Phase:** 15

## Context

Phase 15 gives buildings roofs that hide their inside in Foundry until a token enters (Q-109).
The maintainer chose Lumencarta's own roof layout over DungeonDraft's (Q-110 changed, P15-01
dropped), so the look is our design, judged on screenshots. Decided with the plan:

- hip roofs for any outline, and gable roofs for rectangles (Q-118);
- roofs in PNG and dd2vtt only on request (Q-114);
- roofs shade the inside of their building (Q-112).

What is measured and used:

- **Roof styles:** a pack folder `textures/roofs/<name>/` with `tiles`, `edge`, `ridge` and `hip`.
  The template's `tiles` has an up and a down; `edge`, `ridge` and `hip` are horizontal strips
  (docs/behavior/dungeondraft-pack-format.md).
- **Foundry:** ceilings are occlusion-only regions over each room (docs/behavior/foundry-levels.md).
  How Foundry shows and hides a level's foreground is measured in P15-02; the export (decision 8)
  follows that measurement.

## Decision

1. **Roof element** (`kind: "roof"`, on a layer like rooms; drawn above everything else of its
   floor):
   - `outline`: one ring in map pixels, the building's outline as drawn (rectangle, polygon or
     ellipse, like rooms; no holes).
   - `form`: `"hip"` (default) or `"gable"`. Gable is accepted only for a rectangle (four corners
     at right angles); its ridge runs along the longer side.
   - `style`: a built-in `{builtin: id}`, or a pack style
     `{pack, folder, parts: {tiles, edge, ridge, hip}}` with the folder (e.g.
     `textures/roofs/thatched`) and the paths of its four images. The core does not read packs,
     so it cannot know whether a part is PNG or WebP; `list_roof_styles` and the editor give the
     object as it is stored.
   - `pitch`: 15–60°, default 35°.
   - `overhang`: in cells, 0–1, default 0.2. The outline is grown by it (mitred) before the roof
     is built, so the eaves reach past the walls.
   - `shade`: 0–1, default 0.5. How strongly the slopes are lit and darkened by their direction.
2. **Geometry** (`packages/geometry`, pure):
   - **Hip roof:** the straight skeleton of the grown outline. Each outline edge gets one face,
     which slopes up from that edge (its eave) at `pitch`. A point's height above the eave is
     its distance to the eave's line × tan(pitch).
   - **Gable roof:** two faces, the halves on either side of the ridge.
   - **Result:** `roofFaces(outline, form)` returns the faces, each with its eave edge, plus the
     ridge segments (between two faces that slope away from each other) and the hip segments
     (where neighbouring faces meet over a corner).
   - **Property tests:** the faces cover the outline without gaps or overlaps; every face lies on
     the inner side of its eave; the height is continuous across face borders.
3. **Drawing a roof** (`packages/render`), with pack images at the asset scale (image pixels ×
   cell size ÷ 256, Q-019):
   - `tiles` fills each face, repeated. Its "down" points towards the face's eave, and its
     vertical is shortened by cos(pitch), as seen from above.
   - `edge` runs along each eave, inside the outline.
   - `ridge` is centred on each ridge, `hip` on each hip.
   - Each face is brightened or darkened by `shade` × (its tilt towards the light), using the
     moon or sun direction (ADR-0023) when the sun is on, otherwise light from the upper left
     (direction 45°, elevation 45°).
   - Roofs are drawn after the light map (ADR-0016), lit by ambient plus the sun on their own
     faces. A roof must not lie in its own shadow, and torches below it do not light it from
     above. A tall tower's shadow on a lower roof is not drawn: a known limit.
4. **Shadows** (ADR-0023, extended):
   - A shadow segment may have a different length at each end, because a ridge is higher than an
     eave.
   - A roof casts shadows from its eaves at the story height and from its ridges and hips at the
     story height plus their height. The roof's own outline is left out of its shadow.
   - So a roofed house is dark inside (Q-112), and the floor under the roof shows that when the
     roof is hidden.
5. **Editor:**
   - **Roof tool:** draws like the room tool. It offers the shapes rectangle, polygon and ellipse,
     a hip/gable choice, a style, pitch and overhang.
   - **Show roofs:** a toggle in the tool bar (roof and select tools). When it is off, roofs are
     drawn as outlines only, so the inside stays editable.
   - **Selection:** selecting a roof shows its panel (form, style, pitch, overhang, shade).
6. **Built-in roof styles:** Lumencarta's own, CC0, generated like the other built-in textures
   (`scripts/make-builtin-textures.mjs`) as the same four images. The styles are "Red tiles",
   "Slate" and "Thatch", so maps without packs have roofs.
7. **File format version 18:** the `roof` element. Older files contain none, so nothing is
   migrated.
8. **Export:**
   - PNG and dd2vtt: an option "Roofs", off by default (Q-114).
   - `.lcscene`:
     - the roofs of a floor are rendered alone into that floor's `foreground` image, transparent
       elsewhere;
     - each roof outline gets the demo's occlusion-only ceiling region (placement `top`, from the
       floor's bottom to 0.02 cells below its top: Foundry does not fade a foreground for a surface at
       its own height, Q-181);
     - details follow P15-02.
9. **Commands and MCP:**
   - `roof.add` (`add_roof`), `roof.update` (`update_roof`), `roof.move` (`move_roof`);
   - removal through the element removal;
   - `list_roof_styles` lists the built-in styles too.

## Consequences

- Pack roof styles made for DungeonDraft are drawn in Lumencarta's layout. They may look different
  there, and the maintainer judges the result.
- The straight skeleton is the main new geometry. Its property tests guard the faces, because a
  wrong face shows as a hole or a seam in the roof.
- Roofs do not change the light inside a building beyond their shadow. They are not light
  blockers for lights on the same floor, because walls already are.

## Alternatives considered

- **Lower envelope of the eave planes** (a pixel's height = the lowest plane above it): it is
  right for convex outlines only. At a reflex corner of an L shape, a plane cuts into its
  neighbour.
- **Roofs inside the light map:** the roof would lie in its own long shadow, and torches would
  light it from below.
