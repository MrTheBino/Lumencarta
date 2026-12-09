# Phase 3 – Rooms and walls: implementation plan

**Plan state:** draft – the design below is finished after the DungeonDraft measurements (P3-01)
and then submitted for approval.
**Roadmap:** [ROADMAP.md – Phase 3](ROADMAP.md#phase-3--rooms-and-walls)

## Goal

Rooms of any shape, with clean, textured walls that look like DungeonDraft's.

## Done when (from the roadmap)

- [ ] A round room, an angled corridor and an L-shaped room merge without gaps or double walls.
- [ ] Screenshot tests for acute angles, tight curves and corners.

Additional exit checks derived from CLAUDE.md:

- [ ] Wall geometry and floor area are compared per layer against a DungeonDraft export of the
      same test map (CLAUDE.md: compare per layer).
- [ ] Property tests: unions without gaps, no self-intersections, undo restores exactly.
- [ ] Every new command: execute and undo tests, MCP tool (`add_room`, `subtract_room`,
      `draw_wall`, `delete_element`).

## What is known (measured)

From the maintainer's packs ([pack format](../behavior/dungeondraft-pack-format.md)):

- Wall definitions (`data/walls/*.dungeondraft_wall`) name a texture and a colour.
- Wall textures are horizontal strips: length = repeating pattern, height = wall thickness
  (e.g. Skront 1025×95 px, Dysonesque 2048×14 px, Lost Lands 899×100 px), each with an `_end`
  image for wall ends (e.g. 45×95, 14×14).
- Tilesets (`textures/tilesets/simple/…`) are square images of 256–2048 px.
- DungeonDraft works in 256 units per cell ([map and scale](../behavior/dungeondraft-map-and-scale.md)).

## What must be measured first (P3-01)

Not known, and needed before the design is final (CLAUDE.md: never guess):

| #   | Question                                                                                                               | How                 |
| --- | ---------------------------------------------------------------------------------------------------------------------- | ------------------- |
| M1  | How walls and rooms are stored in `.dungeondraft_map` (points, curves, closed loops, texture, thickness, "joint" data) | Test map file       |
| M2  | Wall thickness and how the texture repeats along the wall (starting point, scale, end caps)                            | Export, per wall    |
| M3  | Corners: mitred, rounded or overlapped; acute angles                                                                   | Export              |
| M4  | Overlapping rooms: one merged outline? where do walls go?                                                              | Map file and export |
| M5  | Curved walls: how DungeonDraft subdivides circles and curves (segment count)                                           | Map file            |
| M6  | Room floor: tileset scale (image px per cell) and alignment                                                            | Export              |
| M7  | Subtracting a room from another                                                                                        | Map file and export |

The maintainer builds one test map in DungeonDraft (instructions in the phase 3 conversation and
below) and exports it; the agent measures and documents in `docs/behavior/dungeondraft-walls.md`.

### Test map for P3-01

16×12 cells, one wall texture from `Skronts-Stone-Stuff` (e.g. Castle Stone Wall), one simple
tileset from the same pack, no lights, no shadows if possible:

1. A rectangular room 4×3 cells at the top left.
2. A circular room (radius about 2 cells).
3. An L-shaped room built from two overlapping rectangles (tests merging).
4. An angled corridor (polygon with a 30° to 45° bend) that overlaps the L-room.
5. A sharp, acute corner (a triangle with a 20°–30° tip).
6. A rectangle with a smaller rectangle subtracted from one side.
7. One free-standing wall that is not part of a room, with a curve.

Save as `.dungeondraft_map`; export PNG at 256 px per cell without grid.

## Design candidates (decided after P3-01)

- **Model:** a floor's walkable area as polygons with holes, plus wall elements as polylines
  with a texture reference. Two options for how rooms are stored, to be decided with the
  measurement and recorded in an ADR:
  - (A) store the resulting area and walls (like DungeonDraft is expected to; simple to import and
    export, curves are flattened once);
  - (B) store the room primitives (rectangle, circle, polygon, curve) and derive area and walls
    (non-destructive, more complex).
- **Geometry** (`packages/geometry`): Clipper2 (JS port) for union and difference, curve
  flattening with adjustable precision, offsetting for wall bands, mitre joins; all pure and
  property-tested.
- **Rendering** (`packages/render`): walls as textured triangle strips, texture coordinate
  continuing along the wall length, end caps, floor fill from a tileset.

## Tasks (first version; refined after P3-01)

| ID    | Task                                                                                        | Depends on            |
| ----- | ------------------------------------------------------------------------------------------- | --------------------- |
| P3-01 | Measure walls, rooms and floors in DungeonDraft; `docs/behavior/dungeondraft-walls.md`      | maintainer's test map |
| P3-02 | ADR-0011 room and wall model; finish this plan; maintainer approval                         | P3-01                 |
| P3-03 | Geometry: polygons, Clipper2 binding, curve flattening, property tests                      | P3-02                 |
| P3-04 | Model and commands: rooms, walls, floor area; file format v3 with migration                 | P3-03                 |
| P3-05 | Wall rendering: textured bands, corners, end caps                                           | P3-04                 |
| P3-06 | Floor rendering from tilesets                                                               | P3-04                 |
| P3-07 | Room tools in the desktop app (rectangle, polygon, circle/ellipse, curve; add and subtract) | P3-05, P3-06          |
| P3-08 | MCP: `add_room`, `subtract_room`, `draw_wall`, `delete_element` for walls                   | P3-04                 |
| P3-09 | Comparison against the DungeonDraft export per layer; screenshot tests                      | P3-05, P3-06          |
| P3-10 | Acceptance: round room, angled corridor, L-room merged; screenshots                         | P3-07, P3-09          |

## Open questions for this phase

- **Q-021:** DungeonDraft's built-in default walls and floors (see OPEN_QUESTIONS.md).
