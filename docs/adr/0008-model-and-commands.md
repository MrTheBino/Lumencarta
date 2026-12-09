# ADR-0008: Immutable map model and pure commands

- **Status:** Accepted
- **Date:** 2026-12-09
- **Phase:** 1

## Context

Every change to a map must go through a command (CLAUDE.md rule 2), be undoable exactly
(ADR-0006), work headless in Node (rule 3), and be callable from the UI, MCP and later plugins.
MCP and the live bridge (ADR-0004) need commands that can travel as JSON.

## Decision

1. **Immutable model.** The map is a tree of plain, JSON-serialisable, `readonly` objects. A
   change returns a new tree that shares unchanged parts. Rendering detects changes by reference.
2. **Pure commands.** A command definition has a `type`, an MCP tool name, a title (history
   label), a description, a zod schema for its parameters, an example, and a pure
   `apply(state, params)`. `apply` returns the new state and the **inverse invocation**, or an
   error and leaves the state unchanged.
3. **Invocations are data.** `{ type, params }` is plain JSON. UI, MCP, the live bridge and the
   history all store and send invocations, never functions.
4. **Inverse data, not snapshots.** An inverse carries what it needs, e.g. removing a floor
   returns `floor.restore` with the removed floor. Such restore commands are registered like all
   others but marked `internal`: they are not offered as MCP tools.
5. **Caller-generated IDs.** Commands that create something take the new IDs as parameters.
   Callers fill missing IDs through an injectable `IdGenerator` before dispatch (the command
   declares which parameters are generated IDs). Redo therefore recreates identical IDs, and MCP
   callers learn the ID immediately.
6. **One entry point.** `MapDocument.dispatch` validates parameters, applies the command, checks
   that the result is consistent, and records the step. Nothing else changes a document.
7. **Sessions.** `EditorSession` (core) wraps a document with create, open, save, undo, redo and
   state queries over an abstract file access. The desktop app, the headless MCP server and the
   live bridge use the same session operations.

## Consequences

- Undo correctness is testable per command and by property tests over random command sequences.
- Every command automatically yields an MCP tool from its schema, description and example.
- Large data (terrain masks, phase 6) will need inverse data in tiles, not whole masks.

## Alternatives considered

- **Mutable model with change tracking (e.g. Immer patches):** convenient, but hides what an
  inverse contains and makes patches depend on the library's format.
- **Snapshots per step:** simplest, memory grows with map size (rejected in ADR-0006).
