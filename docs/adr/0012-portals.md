# ADR-0012: Portals anchored by distance along their wall

- **Status:** Accepted
- **Date:** 2026-12-09
- **Phase:** 4

## Context

Doors and windows must snap into any wall, including curved ones (DungeonDraft does not allow
those), and must move with their room. DungeonDraft stores portals on their wall with a position,
a segment index and a fraction along the wall, and cuts the wall over the portal's width
([measurement](../behavior/dungeondraft-portals.md)).

## Decision

1. A `portal` element references its host (a room with a ring index, or a free wall) and stores the
   **distance along that ring or line** to its centre, plus its width, texture, portal kind (door,
   secret door, window), state (open, closed, locked), bake state (default closed) and flip.
2. The map position of a portal is derived from its host. Moving a room or wall (new commands)
   therefore moves its portals without touching them.
3. Commands that change a room's outline (merge, cut) re-anchor every portal of the affected rooms
   to the nearest point of the new outline within a quarter cell, or remove it; the change is part
   of the same command and undoes exactly.
4. Deleting a room or wall deletes its portals in the same command.
5. Walls are drawn as the pieces that remain after cutting out the portal widths (measured along
   the line); each piece gets end caps. Portals are drawn on the chord between the two cut points:
   on curved walls the door sits flush with both wall ends.
6. Secret doors leave the wall continuous in the map image (Q-024). The editor marks them with a
   violet band and diamond over the wall (maintainer request, 2026-12-09); the map image and
   exports never contain the marker.
7. File format version 4 adds portal elements; version 3 files migrate unchanged.

## Consequences

- Portal positions never drift from their walls, and moving rooms is trivial.
- Re-anchoring after merges is a heuristic; portals far from the new outline are removed, which
  the user sees and can undo.
- Export (phase 5) converts anchors to positions and segment indices as DungeonDraft and dd2vtt
  expect.

## Alternatives considered

- **Portals at fixed map positions, snapped when drawn:** moving rooms would leave doors behind.
- **Portals stored inside room and wall elements:** every portal change would replace the whole
  room element; history and MCP become heavier.
