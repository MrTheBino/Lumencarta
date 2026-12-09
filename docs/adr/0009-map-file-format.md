# ADR-0009: Map file format

- **Status:** Accepted
- **Date:** 2026-12-09
- **Phase:** 1

## Context

CLAUDE.md rule 4: the save format is versioned JSON, every change needs a new version number and a
migration with a test. Assets are referenced, never embedded (rule 5).

## Decision

- Extension `.lumencarta` (Q-011), UTF-8 JSON, two-space indent, keys sorted, trailing newline.
  Stable output keeps git diffs and reference files meaningful.
- Envelope: `{ "format": "lumencarta-map", "version": <integer>, "map": { … } }`.
- Loading validates the envelope, runs migrations `vN → vN+1` up to the current version,
  validates the map against its schema and the model invariants, and reports errors with the
  JSON path and an actionable message.
- A file with a newer version than the app knows is rejected with a message to update the app;
  it is never partially loaded.
- The undo history is not stored (ADR-0006). View state (camera, grid visibility) is not stored
  in phase 1.

## Consequences

- Each format change ships with: version bump, migration, migration test, updated reference file
  (maintainer approval).
- Files stay readable by humans and by Claude.
