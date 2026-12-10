# ADR-0006: Undo/redo model

- **Status:** Accepted
- **Date:** 2026-12-09
- **Phase:** 1

## Context

Undo/redo is a core requirement. Every change to the map is a command in `packages/core`
(CLAUDE.md rule 2), coming from the UI, MCP, plugins or the CLI. Some edits are large: a terrain
brush stroke touches a mask, a generator creates hundreds of elements. The maintainer asked for
redo as an MCP tool and left the rest of the design to the agent (2026-12-09).

## Decision

1. **One linear history per open map**, shared by UI, MCP, plugins and CLI. Undo in the UI
   undoes a change Claude made via MCP, and the other way round.
2. **Undo and redo stacks.** Any new command clears the redo stack.
3. **Grouping.** A transaction (begin … commit) becomes one undo step: one brush stroke, one
   generator run, one multi-step MCP call. A step carries a human-readable label
   (e.g. "Paint terrain", "Add room").
4. **Inverse data, not snapshots.** Each command stores what it needs to revert itself. Large
   raster edits store only the changed tiles. Undo restores the previous state exactly; this is
   tested for every command (execute test, undo test, property-based round trip).
5. **History lives in memory only.** It is not written into the map file, so the save format
   stays small, versioned and independent of installed plugins.
   - Saving does **not** clear the history. The history remembers the saved position; the map
     is "dirty" whenever the current position differs from it (also after undoing past a save).
   - Opening or loading a map starts with an empty history.
6. **Limit.** The history is bounded by both a step count (default 500) and a memory budget
   (default 512 MB), whichever is reached first. The oldest steps are dropped. Both limits are
   settings. Each step reports its approximate size in bytes.
7. **Not undo steps:** camera (zoom, pan), selection, panel layout and other view state. They are
   not part of the map model.
8. **MCP.** Tools `undo` and `redo`, each with an optional `steps` count (default 1). They return
   the labels of the steps undone or redone. `get_map_state` reports `canUndo`, `canRedo` and the
   labels of the next undo and redo steps.

## Consequences

- Closing and reopening a map loses its history, as in most editors. Autosave (phase 11) does not
  change this.
- Commands that cannot cheaply store their inverse must be designed until they can; there is no
  snapshot fallback.
- Defaults (500 steps, 512 MB) are starting values; adjust them by measurement, not guess, and
  record the change here.

## Alternatives considered

- **Persist history in the map file:** survives restarts, but bloats files, needs migrations
  for every command's inverse data, and breaks when a plugin that created a step is missing.
- **Snapshot per step:** simple, but memory grows with map size, not with change size.
- **Separate history per source (UI vs. MCP):** confusing when both edit the same map.
