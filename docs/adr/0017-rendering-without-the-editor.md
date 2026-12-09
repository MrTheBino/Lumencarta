# ADR-0017: Rendering without the editor

- **Status:** Accepted
- **Date:** 2026-12-09
- **Phase:** 9

## Context

Claude should check its maps with a preview and export them when the editor is not running
(roadmap phase 9). The image needs WebGL 2 (PixiJS v8); the MCP server is a plain Node process.
Until now previews and exports needed the running editor (ADR-0004, ADR-0013, Q-027). Options are
in Q-062.

## Decision

1. **The app has a hidden render mode** (`LUMENCARTA_SCENE=render-service`): the window is never
   shown (it is created hidden and shown only in the other modes), the frontend runs the editor's
   code without its UI and answers one kind of bridge request:
   `{op: "render", map, request}`, where `request` is a `preview` or `export` session request. The
   map is validated like a map file, taken over and rendered with the same code as the editor, so
   images are identical (checked by `pnpm live-check`: the same map exported with and without the
   editor gives identical pixels).
2. **The bridge starts only when the frontend is ready** (`render_service_ready`, after the packs
   are loaded), so no request arrives before anything listens. The render app serves exactly one
   MCP server: when that connection ends, the app exits.
3. **The MCP server starts it on demand** (`RenderService`): without a running editor, `preview`
   and `export` requests of the headless session go to the render app with the session's map. The
   app is found through `LUMENCARTA_APP`, the repository build, or `lumencarta-desktop` on the
   PATH. It gets a private discovery folder, so it never answers as the user's editor. It is
   stopped after a minute without requests and when the server exits (also on signals).
4. **`render_preview`** (MCP) shows the whole map or a region in cells, at most `maxSize` pixels per
   side, with or without light and with another ambient light; `bake_preview` stays as its phase 8
   name. `export_png` and `export_dd2vtt` work in both modes.

## Consequences

- No new dependency for MCP users: the installed app renders. Without it, previews and exports
  answer `needs_app` with how to fix it.
- The first preview without the editor takes about 1.5 s (the app starts), later ones about 40 ms
  (measured on the maintainer's Linux machine).
- A display is needed (the hidden window still belongs to the desktop session); a server without
  one cannot render.

## Alternatives considered

- **Headless Chromium (Playwright):** a large download for every MCP user and a different WebGL
  implementation than the app.
- **Native WebGL for Node (`headless-gl`):** native build and WebGL 1 only; PixiJS v8 needs WebGL 2.
