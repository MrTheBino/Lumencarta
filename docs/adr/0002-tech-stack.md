# ADR-0002: Tech stack

- **Status:** Accepted (app shell pending the Linux performance spike P0-10)
- **Date:** 2026-12-09
- **Phase:** 0

## Context

Lumencarta needs a cross-platform desktop app (Windows, Linux, macOS) with GPU rendering of large
maps, polygon boolean operations, and a core that runs headless in Node for tests and MCP.

## Decision

| Area      | Choice                         |
| --------- | ------------------------------ |
| App shell | Tauri 2                        |
| Language  | TypeScript, strict             |
| UI        | Svelte 5                       |
| Rendering | PixiJS v8 (WebGL2)             |
| Geometry  | Clipper2 (JS port)             |
| Tests     | Vitest, fast-check, Playwright |
| MCP       | official TypeScript SDK        |
| Packages  | pnpm workspaces                |
| License   | MIT                            |

## Consequences

- One language for core, UI, MCP and plugins; plugins can be TypeScript modules in Web Workers.
- Tauri uses the system webview. On Linux that is WebKitGTK, whose WebGL performance varies.
- Compute-heavy parts may later move to Tauri's Rust backend if measurements justify it.

## Alternatives considered

- **Electron:** bundles Chromium, predictable WebGL everywhere, larger downloads. Kept as the
  fallback if P0-10 shows WebKitGTK is too slow; the TypeScript code stays the same.
- **Native engine (Godot, Rust + wgpu):** stronger rendering, but loses the shared TypeScript
  core with MCP and the web-based plugin sandbox.
