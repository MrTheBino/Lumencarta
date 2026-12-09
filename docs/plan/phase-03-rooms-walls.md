# Phase 3 – Rooms and walls: implementation plan

**Plan state:** done – accepted by the maintainer 2026-12-09
**Roadmap:** [ROADMAP.md – Phase 3](ROADMAP.md#phase-3--rooms-and-walls)
**Measurements:** [docs/behavior/dungeondraft-walls.md](../behavior/dungeondraft-walls.md)

## Goal

Rooms of any shape, with clean, textured walls that look like DungeonDraft's.

## Done when (from the roadmap)

- [x] A round room, an angled corridor and an L-shaped room merge without gaps or double walls.
- [x] Screenshot tests for acute angles, tight curves and corners.

Additional exit checks derived from CLAUDE.md and the measurements:

- [x] Walls are drawn as measured in DungeonDraft: texture height as thickness, centred, 1:1 along
      the length, bevelled outer corners (Q-022), square ends with the end texture; floors with
      tileset images 1:1, repeating from the map origin.
- [x] Property tests: unions without gaps, no self-intersections, undo restores exactly.
- [x] Every new command: execute and undo tests and an MCP tool (`add_room`, `subtract_room`,
      `draw_wall`, `delete_element`).

## Design (ADR-0011 in P3-02)

### Model: rooms as merged areas, walls derived; free walls explicit

DungeonDraft stores walls as explicit polylines, rooms included (measured). Lumencarta keeps the
same information but avoids double walls by construction:

```ts
interface RoomElement extends Element {
  readonly kind: 'room';
  /** Outer boundary and holes, counter-clockwise outer, clockwise holes, map pixels. */
  readonly polygons: readonly { readonly outer: Ring; readonly holes: readonly Ring[] }[];
  readonly wall: TextureRef; // wall texture (pack wall or Lumencarta default, Q-021)
  readonly floor: TextureRef | null; // tileset; null = no floor fill
}

interface WallElement extends Element {
  readonly kind: 'wall';
  readonly points: readonly Point[]; // map pixels
  readonly closed: boolean;
  readonly wall: TextureRef;
}

type TextureRef = { readonly pack: string; readonly path: string } | { readonly builtin: string };
```

- **Room walls are derived** from the room outline when drawing (and when exporting in phase 5),
  so overlapping rooms can never produce double walls: adding a room merges it (union) with the
  rooms on the same layer that it touches; subtracting cuts it (difference) from them.
- **Free walls** (`draw_wall`) are explicit polylines, open or closed, like DungeonDraft's walls.
- Curves are flattened when a room is created: a circle of one cell radius gets 28 segments
  (measured), larger ones proportionally more; precision is a setting (roadmap).
- File format **version 3** (room and wall elements) with a migration from version 2.

### Geometry (`packages/geometry`)

- Clipper2 (JS port, `clipper2-js`) for union and difference, in integer map coordinates scaled by
  a fixed factor; pure functions over plain point arrays.
- Shape builders: rectangle, polygon, circle/ellipse (segment count by size and precision),
  cubic Bézier curves.
- Wall band geometry: for a polyline, triangles and texture coordinates for a band of a given
  thickness, bevelled outer corners, square ends; texture coordinate `u` runs 1:1 along the length.
- Property tests (fast-check): union and difference never leave gaps or produce
  self-intersections; area is preserved where expected; band geometry has no degenerate or
  flipped triangles.

### Rendering (`packages/render`)

- Walls: PixiJS `Mesh` per wall from the band geometry, wall texture repeating along `u`, end
  texture at open ends, colour tint.
- Floors: room polygons filled with the tileset texture, repeating from the map origin, 1:1 in
  units of 256 per cell scaled to `cellSizePx`.
- Draw order per layer: floors, then walls (as in DungeonDraft); the wall shadow band is phase 7.

### Desktop tools

- A tool bar on the left of the map: Select (none yet), Room (rectangle, polygon, circle/ellipse,
  curve), Subtract, Wall.
- Rectangle and circle: drag; polygon and curve: click points, close on the first point or Enter;
  snapping uses the existing grid snap. Escape cancels; the result is one undo step.
- Style chooser: wall texture (from packs' wall definitions or a default) and floor tileset.

### MCP

| Tool               | Effect                                                                                                                            |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `add_room`         | Shape (`rectangle`, `polygon`, `circle`, `ellipse`, `curve`) in cells or pixels, wall and floor style; merges with touching rooms |
| `subtract_room`    | Same shapes; cuts them out of the rooms on the layer                                                                              |
| `draw_wall`        | Free wall from points, open or closed, with a wall style                                                                          |
| `delete_element`   | Existing tool; now also for rooms and walls                                                                                       |
| `list_wall_styles` | Wall and floor textures available from packs and defaults                                                                         |

### Defaults (Q-021)

Lumencarta ships a few self-made default wall and floor textures (free licence) so rooms work
without packs; pack walls and tilesets appear in the style chooser when packs are loaded.

## Tasks

| ID    | Task                                                                                                   | Depends on          |
| ----- | ------------------------------------------------------------------------------------------------------ | ------------------- |
| P3-01 | Measure walls, rooms and floors in DungeonDraft (done: `dungeondraft-walls.md`)                        | –                   |
| P3-02 | ADR-0011 room and wall model                                                                           | approval            |
| P3-03 | Geometry: Clipper2 binding, shape builders, curve flattening, property tests                           | P3-02               |
| P3-04 | Geometry: wall band (bevel corners, square ends, 1:1 `u`), property tests                              | P3-03               |
| P3-05 | Model and commands: room and wall elements, add/subtract room, draw wall; format v3                    | P3-03               |
| P3-06 | Default wall and floor textures (self-made), style references                                          | P3-05               |
| P3-07 | Rendering: walls and floors                                                                            | P3-04, P3-06        |
| P3-08 | Desktop: room, subtract and wall tools; style chooser                                                  | P3-07               |
| P3-09 | MCP: `add_room`, `subtract_room`, `draw_wall`, `list_wall_styles`                                      | P3-05               |
| P3-10 | Screenshot tests (acute angles, tight curves, corners) and a comparison with the DungeonDraft test map | P3-07               |
| P3-11 | Acceptance: round room, angled corridor and L-room merged; Claude builds a room via MCP                | P3-08, P3-09, P3-10 |

## Risks

| Risk                                                               | Handling                                                             |
| ------------------------------------------------------------------ | -------------------------------------------------------------------- |
| Overlapping rooms and subtraction are not measured in DungeonDraft | Behaviour follows the roadmap (one shared wall); compared in phase 5 |
| Bevel geometry at very acute angles                                | Property tests for degenerate triangles; screenshot tests at 20°–30° |
| Clipper2 JS port precision and speed                               | Integer coordinates; measure with 200 rooms                          |

## Open questions for this phase

- **Q-021:** default walls and floors (OPEN_QUESTIONS.md).
- **Q-022:** corner style: the roadmap says mitred corners ("Gehrung"); DungeonDraft bevels outer
  corners (measured). See OPEN_QUESTIONS.md.

## Out of scope

Doors and windows (phase 4), wall shadows (phase 7), terrain painting (phase 6), DungeonDraft map
import (phase 5).
