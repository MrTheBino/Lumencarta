# ADR-0025: Frame traces and recorded actions

- **Status:** Accepted
- **Date:** 2026-12-11
- **Phase:** 16

## Context

Phase 16 builds three ideas from storytold's `craft-automation` into Lumencarta's own live
bridge (Q-094, Q-123): frame traces per gesture, controls by name, and recorded actions. Decided
with the plan:

- brushes are measured with a scripted stroke and real strokes (Q-124);
- no MCP tools click the UI (Q-125);
- a recording holds the start map and the commands (Q-126).

Controls by name need no architecture decision; they are a test rule (phase plan, part B).

## Decision

1. **Frame trace** (`apps/desktop/src/editor/frame-tracer.ts`):
   - **Gesture:** from pointer down to pointer up on the map, or one scripted stroke.
   - **Per frame:** the interval since the previous frame, and the work time. Work time is the
     time from the first ticker callback of the frame to the end of PixiJS's render, measured
     with a high- and a lowest-priority ticker listener around the application's render.
   - **Per gesture:** tool, map size in cells, frame count, and mean, p95 and worst of both.
   - **Kept:** the last 20 gestures. The statistics are a pure function with tests.
2. **Session operations** (`packages/core/src/session/protocol.ts`), live mode only; headless
   mode has no frames and says so:
   - `frameTrace` `{clear?}` returns the kept gestures; MCP tool `get_frame_trace`.
   - `stroke` `{tool: "terrain" | "mood", points (cells), size?, …}` paints along the points,
     one point per frame, through the same stroke code as the mouse. It commits as one undo step
     and returns the gesture's trace; MCP tool `measure_stroke`.
3. **Recording format** (`.lcrec`, `packages/core/src/session/recording.ts`), versioned JSON:
   `{format: "lumencarta-recording", version: 1, app, started, map, steps, end}`.
   - `map` is the map at the start, as in the map file format (with its format version).
   - `steps` hold:
     - `{do: invocation}`: a command as it was applied, with the IDs the session filled in;
     - `{transaction: label, steps: [invocation…]}`: one undo step of several commands, such as
       a brush stroke or a plugin command's result;
     - `{undo: n}` and `{redo: n}`, with the number of steps really undone or redone;
     - `{replace: map}`: a new or opened map.
   - `end` is the map when the recording stopped.
   - Packs are referenced by ID as in maps, never included.
   - A newer version is refused with a clear message; every version gets a parse test.
4. **Recording** hooks into `MapDocument`, the one place every change passes (ADR-0008):
   - A step observer gets each applied command, each completed transaction (a rolled-back one
     is not recorded), undo and redo with their counts, and replacements.
   - So UI, MCP, the live bridge and plugins are recorded alike. A plugin command is recorded as
     the commands it produced, so replaying needs no plugin.
5. **Replay** (`replayRecording`, pure, in `packages/core`):
   - It opens the start map in a new document and applies the steps.
   - It stops at the first step that fails and names it.
   - It reports whether the result equals `end`; a recording that does not replay exactly is
     itself a bug.
   - The session operation `replay` (MCP `replay_recording`) replaces the open map with the
     replayed one, as one opened map: its history is not replayed.
6. **App:** Help → "Record actions…" starts and "Stop and save…" writes the `.lcrec`. The status
   bar shows while it records.

## Consequences

- A bug report with a recording reproduces exactly, as long as the packs it uses are there.
  Images of missing packs show as placeholders, but the map data replays.
- Recording costs memory for the steps only. Terrain strokes are stored as their parameters (the
  strokes), not as rasters, because commands store what they are given.
- Frame numbers depend on the machine; tests check the statistics and the session operations, not
  times.

## Alternatives considered

- **Recording mouse and key events (Q-126 b):** they replay the UI too, but depend on screen size,
  layout and timing. The commands are the stable record.
- **Recording at the session instead of the document:** changes that go to the document directly
  (strokes, transactions in the controller) would be missed.
