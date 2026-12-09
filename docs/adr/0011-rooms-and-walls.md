# ADR-0011: Rooms as merged areas, walls derived from them

- **Status:** Accepted
- **Date:** 2026-12-09
- **Phase:** 3

## Context

The roadmap requires rooms of any shape that merge without gaps or double walls, plus free walls.
DungeonDraft stores every wall, including room outlines, as an explicit polyline
([measurement](../behavior/dungeondraft-walls.md)); overlapping rooms there depend on the editing
tool. Walls are drawn with the texture height as thickness, 1:1 along the length, with bevelled
outer corners.

## Decision

1. **Room elements hold areas.** A `room` element stores polygons with holes (map pixels), a wall
   style and an optional floor style. Adding a room unites it with the rooms on the same layer it
   overlaps or touches, using the room style of the new room for the merged result; subtracting
   cuts it out of all rooms on the layer. Each operation is one command (one undo step) whose
   inverse restores the previous room elements exactly.
2. **Room walls are derived** from the room outlines (outer rings and holes) when drawing and when
   exporting. Double walls between overlapping rooms are impossible by construction.
3. **Free walls** are explicit `wall` elements: a polyline, open or closed, with a wall style.
4. **Curves are flattened at creation** with an adjustable precision; a one-cell circle gets 28
   segments by default, matching DungeonDraft.
5. **Geometry** lives in `packages/geometry`: Clipper2 (TypeScript port `clipper2-ts`, Boost
   licence, no dependencies) on integer coordinates (1/100 px) for boolean operations. The older
   `clipper2-js` was rejected: last updated 2024 and it pulls in Angular as peer dependencies.
   Points on straight edges are removed after each operation so walls get no needless kinks; shape builders; wall band triangulation with bevel (default, Q-022) or
   mitre corners and square ends; texture `u` 1:1 along the length.
6. **Styles** reference a pack texture (pack ID and path) or a Lumencarta built-in default
   (Q-021). Wall thickness comes from the wall texture's height.
7. **File format version 3** adds `room` and `wall` elements; version 2 files migrate unchanged.

## Consequences

- Merging rooms changes element IDs: the merged room keeps the ID of the first room it touched;
  the others are removed (and restored by undo).
- Exporting to DungeonDraft or dd2vtt (phase 5) turns room outlines into wall polylines.
- Editing a single wall of a room (e.g. moving one corner) is an operation on the room polygon,
  not on a wall element; this is a later tool.

## Alternatives considered

- **Store walls only, like DungeonDraft:** merging would require repairing wall lines after every
  overlap; double walls become possible.
- **Store room primitives and derive everything:** non-destructive, but rebuilding the union on
  every change grows with the room count and complicates portals (phase 4).
