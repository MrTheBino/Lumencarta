# Phase 4 – Doors and windows: implementation plan

**Plan state:** done – accepted by the maintainer 2026-12-09
**Roadmap:** [ROADMAP.md – Phase 4](ROADMAP.md#phase-4--doors-and-windows)
**Measurements:** [docs/behavior/dungeondraft-portals.md](../behavior/dungeondraft-portals.md)

## Goal

Portals snap into any wall, including angled and curved ones. Curved walls go beyond
DungeonDraft, which does not allow doors there (measured).

## Done when (from the roadmap)

- [x] A door in a round wall sits flush and rotates with the wall.
- [x] Moving a room moves its doors with it.

Additional exit checks derived from CLAUDE.md and the measurements:

- [x] The wall is cut over the portal's width and gets end caps at the cut; the portal image is
      drawn at native size, centred on the wall line, rotated with the wall (as DungeonDraft).
- [x] Doors stay on their wall when rooms are merged or cut; a portal whose wall disappears is
      removed in the same undo step.
- [x] Every new command: execute and undo tests and an MCP tool.

## Design (ADR-0012 in P4-02)

### Model

```ts
interface PortalElement extends Element {
  readonly kind: 'portal';
  /** The wall it sits on: a room (with the ring index, outer rings and holes in order) or a free wall. */
  readonly host: { readonly element: Id; readonly ring: number };
  /** Distance along the ring or wall line from its first point to the portal centre, map pixels. */
  readonly at: number;
  /** Width along the wall (DungeonDraft: 2 × radius), map pixels. */
  readonly width: number;
  readonly texture: TextureRef;
  readonly portal: 'door' | 'secret-door' | 'window';
  readonly state: 'open' | 'closed' | 'locked';
  /** State used when light is baked (phase 8); default "closed" (roadmap). */
  readonly bakeState: 'open' | 'closed';
  readonly flip: boolean;
}
```

- A portal is anchored by **distance along its wall**, not by a map position: moving the room
  (new command `room.move`) moves its doors automatically.
- When rooms are merged or cut, every portal on an affected room is re-anchored to the nearest
  point of the new outline (within a quarter cell). Portals whose wall is gone are removed in the
  same command, so undo restores them.
- **Curved walls:** the wall is cut over the portal width measured along the ring; the door is
  drawn on the chord between the two cut points, centred and rotated along it, so it sits flush
  with both wall ends.
- File format **version 4** (portal elements) with a migration from version 3.

### Geometry (`packages/geometry`)

- `pointAtDistance(polyline, closed, d)` and `nearestOnPolyline(polyline, closed, p)`.
- `cutPolyline(polyline, closed, intervals)`: the wall pieces left after cutting out the portal
  intervals (wrapping around for closed rings). Property tests: total length is preserved minus
  the cut, pieces never overlap.

### Rendering

- Room walls and free walls are drawn as their pieces after cutting (open pieces get end caps).
- Portals: sprite on the chord between the two cut points, native size × `cellSizePx / 256`,
  rotated with the wall, mirrored when `flip`.
- **Secret doors (Q-024):** drawn as a continuous wall (no gap, no door image) in the map image.

### Commands and MCP

| Command           | MCP tool           | Effect                                                                                |
| ----------------- | ------------------ | ------------------------------------------------------------------------------------- |
| `door.place`      | `place_door`       | Door (or secret door) on the nearest wall to a point; texture from a pack or built-in |
| `window.place`    | `place_window`     | Window on the nearest wall to a point                                                 |
| `portal.setState` | `set_portal_state` | Kind, state (open/closed/locked), bake state, flip                                    |
| `room.move`       | `move_room`        | Moves a room (and with it its doors) by an offset                                     |
| `wall.move`       | `move_wall`        | Moves a free wall (and its doors)                                                     |
| –                 | `delete_element`   | Existing; deleting a room or wall also deletes its portals                            |

Width defaults to the texture's width (× cell size / 256); a `width` parameter overrides it.

### Built-in textures (Q-021)

A self-made door, double door and window texture are added to the built-ins, so doors work
without packs.

### Desktop

- **Door tool (D)** and **Window tool:** moving the mouse near a wall shows where the portal
  would go (snapped along the wall in half cells when snapping is on); clicking places it.
- **Asset browser:** dragging a portal asset (kind `portals`) onto a wall places it as a door.
- **Move tool (M):** drag a room or free wall; its doors move with it (one undo step).
- Right-click on a portal: open/close, lock, door/secret/window, flip.

## Tasks

| ID    | Task                                                                                                                                   | Depends on          |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| P4-01 | Measure portals in DungeonDraft (done: `dungeondraft-portals.md`)                                                                      | –                   |
| P4-02 | ADR-0012 portal model                                                                                                                  | approval            |
| P4-03 | Geometry: point at distance, nearest point, cutting polylines; property tests                                                          | P4-02               |
| P4-04 | Model and commands: portal element, place door/window, set state, move room/wall, re-anchoring on merge/cut, cascade delete; format v4 | P4-03               |
| P4-05 | Built-in door, double door and window textures                                                                                         | –                   |
| P4-06 | Rendering: wall gaps with end caps, portals on straight and curved walls, secret doors                                                 | P4-04, P4-05        |
| P4-07 | Desktop: door and window tools, drag portal assets onto walls, move tool, portal menu                                                  | P4-06               |
| P4-08 | MCP tools and tests                                                                                                                    | P4-04               |
| P4-09 | Screenshot tests (straight, angled, round walls; moved room) and comparison with the DungeonDraft test map                             | P4-06               |
| P4-10 | Acceptance: door in a round wall, moving a room moves its doors                                                                        | P4-07, P4-08, P4-09 |

## Open questions for this phase

- **Q-024:** how secret doors appear in the map image (OPEN_QUESTIONS.md).

## Out of scope

Lighting through doors and windows (phase 8), dd2vtt export of portals (phase 5; measurement M5
still open), free-standing portals.

## Implementation notes

- **Strictly simple rings (2026-12-09):** property tests found two outputs of Clipper2 that are
  valid for Clipper but not for walls: a ring touching itself at a repeated vertex (two ellipses
  touching in one point) and a vertex lying on another edge of its own ring (a 1 px rectangle
  grazing a circle). Boolean results now insert such touching vertices and split the ring there.
  Both counterexamples are regression tests; 40 extra randomised runs passed.
- **Process slip:** commit `3c3adfa` (P4-07) was made although `pnpm check` had failed, because
  the commit command was not chained to the check. The failure was a screenshot test that could not
  be reproduced afterwards (it ran 7.5 s instead of 2 s); the next check run then exposed the
  geometry counterexample above. Commits are now only made with `pnpm check && git commit`.
- **Unreproduced e2e failure:** `editor.spec.ts › shows the new map fitted with its grid` failed
  once under load and passed in 5 full repeats and with a cleared Vite cache. Cause unknown; watch.
- **Comparison with DungeonDraft (P4-09):** the gap rule (wall cut over position ± half width) is
  taken from the stored `radius` and was checked against the export: the wall outline ends 127 px
  from the centre of a 256 px door (expected 128). A wider automated comparison like the wall test
  was not possible: door and window images overlap the wall outline in the export. Screenshot tests
  cover straight, angled and curved walls, secret doors and a moved room.
- **Acceptance feedback:** dropping a pack door from the asset browser seemed not to cut the wall;
  the browser was filtered to kind "objects" (doors stored as objects are placed freely, only kind
  "portals" goes into walls). The browser now says so; dropdown lists were hard to read (light text
  on the light system list) and now use a dark colour scheme.
