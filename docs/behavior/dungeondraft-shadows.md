# DungeonDraft: shadows

- **Measured on:** 2026-12-09 (statement by the maintainer, not an image measurement)
- **Versions:** DungeonDraft 1.2.0.1
- **Measured by:** maintainer (experience as a DungeonDraft user)
- **Used by:** phase 7 (object and wall shadows)

## Question

Should Lumencarta's object and wall shadows match DungeonDraft's?

## Observations

DungeonDraft has object and wall shadows (`object_shadow`, `wall_shadow` in the map file), but
they look poor. Map makers usually switch to their own shadows: shadow objects and paths placed
by hand.

## Conclusion for Lumencarta

Shadows are Lumencarta's own design and are **not** compared with DungeonDraft. Their look
(direction, distance, softness, strength, wall gradient) is decided by the maintainer through
screenshots. Imported maps keep DungeonDraft's hand-made shadow objects and paths as they are.

## Open points

- How DungeonDraft's `object_shadow` / `wall_shadow` flags should map on import (probably: off,
  because the hand-made shadows are already in the map).
