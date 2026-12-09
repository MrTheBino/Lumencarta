# ADR-0004: MCP server connection to the app

- **Status:** Accepted
- **Date:** 2026-12-09
- **Phase:** 0 (implemented from phase 1)

## Context

Claude Desktop and Claude Code start MCP servers as local processes over stdio. Users want to see
Claude's changes live in the open editor, but Claude should also work on map files without the
app.

## Decision

- The MCP server (`packages/mcp`) is a small Node program started over stdio.
- If the app is running, the server connects to it over a WebSocket on localhost and sends the
  same commands the UI uses; the user sees every change live.
- If the app is not running, the server uses `packages/core` directly on the map file. Image
  previews and exports in this mode render in the app's hidden render mode (ADR-0017).
- The WebSocket listens on localhost only and requires a token the app generates at start.

## Consequences

- All map changes, from any source, are commands in `packages/core` (CLAUDE.md rule 2).
- The token handshake must be designed so other local processes cannot drive the app.
