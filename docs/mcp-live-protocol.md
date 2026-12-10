# MCP live bridge protocol (version 1)

How the MCP server (`packages/mcp/src/live.ts`) talks to the running desktop app
(`apps/desktop/src-tauri/src/bridge.rs`, `apps/desktop/src/editor/bridge.ts`). Decision:
[ADR-0004](adr/0004-mcp-connection-to-the-app.md). Both sides must change together; bump the
version for incompatible changes.

## Discovery

At start the app listens on `127.0.0.1` with a random port and writes `app.json`:

```json
{ "protocol": 1, "port": 40123, "token": "<64 hex characters>", "pid": 12345 }
```

Directory, first match wins (same rule on both sides):

1. `$LUMENCARTA_DISCOVERY_DIR` (tests, `pnpm live-check`)
2. `$XDG_RUNTIME_DIR/lumencarta` (Linux)
3. `<temp dir>/lumencarta-<user>`

The directory is created with mode `0700`, the file with `0600` (Unix). The app removes the file
on exit if it still holds its own PID. The MCP server ignores files that are malformed or whose
PID is not running, and then works headless.

## Connection

WebSocket to `ws://127.0.0.1:<port>`. All messages are JSON text frames.

1. Client → app: `{ "type": "hello", "protocol": 1, "token": "<token>" }`
2. App → client: `{ "type": "welcome", "protocol": 1 }`, or
   `{ "type": "error", "message": "…" }` and close (wrong token, wrong protocol, malformed hello).
   Tokens are compared in constant time.

## Requests

- Client → app: `{ "type": "request", "id": <number>, "request": <session request> }`
- App → client: `{ "type": "response", "id": <same number>, "result": <session result> }`

A session request is one of the operations of `sessionRequestSchema` in
`packages/core/src/session/protocol.ts` (`getState`, `createMap`, `dispatch`, `undo`, `redo`,
`open`, `save`, `importDungeondraft`, `export`, `preview`, `pluginExport`). A `dispatch` of a plugin
command (ADR-0019) runs the plugin in the app's own Web Worker; the app loads the same plugin
folder as the MCP server (`LUMENCARTA_PLUGINS_DIR` or `<config>/lumencarta/plugins`). The app runs it with `handleSessionRequest` on the editor's own session, so the
change appears in the editor at once and joins its undo history. If the editor does not answer
within 30 s, the result is `{ "ok": false, "error": { "code": "app_timeout", … } }`.

## Render mode (ADR-0017)

Without a running editor, the MCP server starts the app with `LUMENCARTA_SCENE=render-service`
and its own private `LUMENCARTA_DISCOVERY_DIR`. The app writes the discovery file only after the
frontend listens and the packs are loaded. It accepts one request kind:
`{"op": "render", "map": <map>, "request": <preview or export session request>}` and answers
like the editor would. When the MCP server's connection ends, the app exits.

## Routing in the MCP server

Each tool call checks for a live app first (cached connection, else discovery file). With an
app: live. Without: the server's own headless session. Every tool result carries
`"mode": "live"` or `"mode": "headless"`, so a switch is visible to Claude.

## Checking it

`pnpm live-check` starts the built app and the bundled MCP server, edits the map over the bridge
and keeps the window open so the shared history can be seen in the editor.
