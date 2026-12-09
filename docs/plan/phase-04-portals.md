# Phase 4 – Doors and windows: implementation plan

**Plan state:** draft – the design is finished after the DungeonDraft measurements (P4-01) and then
submitted for approval.
**Roadmap:** [ROADMAP.md – Phase 4](ROADMAP.md#phase-4--doors-and-windows)

## Goal

Portals snap into any wall, including angled and curved ones.

## Done when (from the roadmap)

- [ ] A door in a round wall sits flush and rotates with the wall.
- [ ] Moving a room moves its doors with it.

## What is known (measured)

- Portal textures are plain images in `textures/portals/` (no definition files): 560 in
  FA_Objects_A, 99 in FA_Objects_B, a few in Skront, Dysonesque and HellScape packs.
- Widths are mostly 256 px (one cell) or 512 px (two cells); heights vary widely (43–256 px).
  Forgotten Adventures names footprints (`_2x1`, `_3x1`) whose image widths do not always equal
  256 px per cell (e.g. `Door_Frame_Double_…_3x1` is 550–590 px wide). FA ships open variants
  (`…_Open_…`).
- DungeonDraft stores portals per wall (`walls[].portals`, empty in the test maps so far).

## What must be measured first (P4-01)

| #   | Question                                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------ |
| M1  | How a portal is stored: position along the wall, direction, width, texture, flags (door/window/secret, open, flip) |
| M2  | How it is drawn: size (native image size?), position across the wall, rotation on angled and curved walls          |
| M3  | How the wall is cut at the portal (gap width = image width?)                                                       |
| M4  | Windows vs. doors: what differs in the file and in the export                                                      |
| M5  | What dd2vtt contains for doors and windows (for phase 5)                                                           |

### Test map for P4-01

12×8 cells, grid **off** in the export this time (the grid dots disturbed the wall comparison):

1. A rectangular room 6×4 cells with a Skront stone wall.
2. On its top wall: the Skronts-Crypts `Iron_Gate` (256 px); on its right wall: `Iron_Gate_Double_Wide`
   (512 px).
3. A round room (radius 2 cells) next to it with a door on the curved wall.
4. A window (e.g. Skronts-Crystals `Crystal Window Silver` or HellScape `window`) on the bottom wall.
5. If possible, one door flipped/mirrored and one marked as a secret door.

Save as `.dungeondraft_map`; export PNG at 256 px per cell without grid; also export **Universal
VTT (`.dd2vtt`)** if available.

## Design candidates (decided after P4-01)

- `portal` elements attached to a wall: the room or wall element ID, the ring (for rooms) and the
  position along it, so moving or reshaping the room keeps the door in place.
- Commands `place_door`, `place_window`, `set_portal_state` (roadmap), plus `delete_element`.
- Kind (door, secret door, window), state (open, closed, locked), bake state for lighting
  (default closed).
- Walls are drawn with a gap where a portal sits; the portal image is drawn aligned to the wall.

## Tasks (first version)

| ID            | Task                                                                     |
| ------------- | ------------------------------------------------------------------------ |
| P4-01         | Measure portals in DungeonDraft; `docs/behavior/dungeondraft-portals.md` |
| P4-02         | Finish this plan; ADR-0012 portal model; maintainer approval             |
| P4-03 onwards | Defined after P4-02                                                      |
