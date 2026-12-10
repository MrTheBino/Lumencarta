# ADR-0019: Plugins: API, sandbox and permissions

- **Status:** Accepted
- **Date:** 2026-12-10
- **Phase:** 9

## Context

Phase 9 opens Lumencarta to plugins: generators, exporters and other commands written by others
(roadmap "Plugin system", CLAUDE.md "Plugins"). Plugin code is not trusted. It must not freeze
the editor, read or send the user's files without consent, or break the map model, undo/redo or
the MCP tools. Plugin commands must be usable by Claude like built-in ones. Options are in Q-065
(decided: plugins run in a worker, get a copy of the map and return a new one).

## Decision

1. **A plugin is a folder** with `plugin.json` and one bundled script (`main`), in the plugin
   folder `<config>/lumencarta/plugins/` (or `LUMENCARTA_PLUGINS_DIR`). `plugin.json` has `id`
   (lower case with dashes), `name`, `version` (semver), `apiVersion` (major version of the plugin
   API), `main`, optional `description`, `author`, `license` and `permissions`. Plugins are
   written in TypeScript against `@lumencarta/plugin-api` and bundled (esbuild, IIFE); they import
   nothing else from Lumencarta (dependency-cruiser).
2. **The API (`@lumencarta/plugin-api`, API 1):** `definePlugin({ commands, exporters })`.
   - A **command** has a name, title, description, a zod parameter schema and an example. Its
     `run(map, params, context)` gets a copy of the map and returns the new map. The type is
     `<plugin id>.<name>` and the MCP tool `<plugin_id>_<name>`.
   - An **exporter** returns the text of a file, which the host writes.
   - The **context** offers `files.read`, `files.write` (each needs a permission), `log` and
     `newId`.
   - The API re-exports the map types, helpers to read and change maps without mutating them, the
     geometry helpers, a seeded random generator and zod 4.
   - `@lumencarta/plugin-api/testing` runs commands as the host does, for the plugin's own tests.
   - The API changes only in a backward-compatible way or with a new major version (CLAUDE.md
     rule 8). The host refuses plugins of another major version with a clear message.
3. **What API 1 may change:** elements on existing layers (add, change, remove, move between
   layers). The host compares the returned map with the one it sent. A change to floors, layers
   or map settings, an invalid element or a broken invariant is refused with the reason. The
   difference becomes one `layers.patchMany` step, labelled with the command's title. Undo, redo
   and the shared history therefore work as for built-in commands. If the map changed while the
   plugin ran, the result is refused (`conflict`) and nothing changes.
4. **Sandbox.** Each plugin runs in its own worker:
   - **MCP server:** a `worker_thread` started with Node's permission model (`--permission`
     without any `--allow-*`). Measured on Node 26 (see the tests): file reads and writes, network
     and DNS, child processes, new workers, the inspector and native addons are all refused with
     `ERR_ACCESS_DENIED`. The worker gets an empty environment, and its stdout goes to the log, so
     it cannot write into the MCP protocol stream.
   - **App:** a Web Worker made from a blob. The app's content security policy gets
     `worker-src 'self' blob:` for this. A worker has no DOM and no access to Tauri's IPC (no
     invoke key). Dynamic `import()` cannot be removed from a worker; the policy's
     `script-src 'self'` refuses code from other origins (measured by `pnpm live-check`: no
     request reached a local server).
   - **In both:** a prelude removes `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`,
     `importScripts`, `indexedDB` and similar globals before the plugin's code runs.
   - **Time limit:** a command that does not answer within 30 s is stopped and the worker
     restarted, so a plugin cannot freeze the editor.
5. **Permissions** are named in `plugin.json` (`files.read`, `files.write`) and granted by the
   user in the app (Plugins panel), once. Grants are stored in `<config>/lumencarta/plugins.json`,
   which the MCP server reads on every call.
   - A permission the plugin did not ask for is never given.
   - An undecided permission counts as not granted.
   - A refused call reaches the plugin as an error with a message that says where to grant it.
   - The host performs the file access, never the plugin. Network access is not part of API 1;
     it can be added later as a new permission without breaking plugins.
6. **Registration:** the host asks the worker to describe the plugin. Parameter schemas cross the
   worker boundary as JSON Schema (`z.toJSONSchema`) and are rebuilt on the host
   (`z.fromJSONSchema`). Commands and exporters are then registered in the extension registry
   (new slots `pluginCommands` and `pluginExporters`, with types and MCP names unique among all
   commands).
   - Every plugin command and exporter becomes an MCP tool. Its description and example come from
     the plugin.
   - In live mode the call goes to the app, which runs the same plugin from the same folder.
   - Plugins are loaded when the server or app starts.
   - A plugin that fails to load is reported (MCP tool `list_plugins`, the Plugins panel); the
     others still load.

## Consequences

- Plugin commands are asynchronous. The session runs them with `runPluginCommand` and
  `runPluginExport`; built-in commands stay synchronous and pure.
- A whole map is copied to the worker and back per call: fine for the map sizes measured so far.
  Very large terrain maps may make plugin calls slower; measure before optimising.
- New element kinds, floors and layers from plugins need a later API version.
- Node's permission model is the security boundary on the MCP side. The global-removal prelude
  is only a second line of defence. In the app, the browser's worker isolation and the content
  security policy are the boundary.

## Alternatives considered

- **Plugins send built-in commands only:** safer, but generators would need hundreds of calls and
  could never add new kinds of content (Q-065 b).
- **Plugins in the main thread:** no isolation at all (Q-065 c).
- **`node:vm` contexts:** not a security boundary (Node's documentation says so); objects passed
  in let code escape.
