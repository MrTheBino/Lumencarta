# Architecture decision records

Short records of decisions that shape the architecture. One file per decision, numbered,
never renumbered. A decision is changed by a new ADR that supersedes the old one; the old one
stays and gets the status `Superseded by ADR-NNNN`.

Write an ADR when a choice is hard to reverse, affects more than one package, or someone will
later ask "why is it like this?". Copy [0000-template.md](0000-template.md).

| ADR                                                     | Title                                                | Status   |
| ------------------------------------------------------- | ---------------------------------------------------- | -------- |
| [0001](0001-record-architecture-decisions.md)           | Record architecture decisions                        | Accepted |
| [0002](0002-tech-stack.md)                              | Tech stack                                           | Accepted |
| [0003](0003-monorepo-and-package-boundaries.md)         | Monorepo and package boundaries                      | Accepted |
| [0004](0004-mcp-connection-to-the-app.md)               | MCP server connection to the app                     | Accepted |
| [0005](0005-plan-and-coordination-in-the-repository.md) | Plan and coordination live in the repository         | Accepted |
| [0006](0006-undo-redo-model.md)                         | Undo/redo model                                      | Accepted |
| [0007](0007-app-shell-tauri-vs-electron.md)             | Stay on Tauri after the Linux performance spike      | Accepted |
| [0008](0008-model-and-commands.md)                      | Immutable map model and pure commands                | Accepted |
| [0009](0009-map-file-format.md)                         | Map file format                                      | Accepted |
| [0010](0010-dungeondraft-pack-access.md)                | Access to DungeonDraft packs                         | Accepted |
| [0011](0011-rooms-and-walls.md)                         | Rooms as merged areas, walls derived from them       | Accepted |
| [0012](0012-portals.md)                                 | Portals anchored by distance along their wall        | Accepted |
| [0013](0013-export.md)                                  | Export architecture (image and dd2vtt)               | Accepted |
| [0014](0014-terrain-and-paths.md)                       | Terrain as a splat element, paths as smoothed curves | Accepted |
| [0015](0015-objects-and-shadows.md)                     | Object properties and our own shadows                | Accepted |
| [0016](0016-lights-and-baked-light.md)                  | Lights as textures, baked light map                  | Accepted |
| [0017](0017-rendering-without-the-editor.md)            | Rendering without the editor: hidden render mode     | Accepted |
| [0018](0018-lumencarta-pack-format.md)                  | Lumencarta pack format: stored zip, directory index  | Accepted |
| [0019](0019-plugins.md)                                 | Plugins: API, sandbox and permissions                | Accepted |
| [0020](0020-floors-and-foundry-scene.md)                | Floors, the scene package and the Foundry module     | Accepted |
| [0021](0021-mood.md)                                    | Mood: colour grading, glow of lights, mood brush     | Accepted |
| [0022](0022-pack-editor.md)                             | Pack editor: draft model, writer, format additions   | Accepted |
| [0023](0023-directional-light.md)                       | Directional light: moon and sun with long shadows    | Accepted |
| [0024](0024-roofs.md)                                   | Roofs: hip and gable roofs, own layout, format 18    | Accepted |
| [0025](0025-live-bridge-traces-recordings.md)           | Frame traces and recorded actions                    | Accepted |
| [0026](0026-ui-fonts.md)                                | The UI ships its own fonts                           | Accepted |
| [0027](0027-recoloured-textures.md)                     | Recoloured copies of textures                        | Accepted |
| [0028](0028-tracing-image.md)                           | Tracing image of a floor                             | Accepted |
| [0029](0029-text.md)                                    | Text on maps                                         | Accepted |
