# Plugins

Example plugins and the plugin template (ADR-0019). Plugins may import only
`@lumencarta/plugin-api`; this is enforced by dependency-cruiser.

| Folder                        | What it shows                                                       | MCP tool               |
| ----------------------------- | ------------------------------------------------------------------- | ---------------------- |
| [random-traps](random-traps/) | A generator command: traps on free floor cells, seed, property test | `random_traps_scatter` |
| [export-json](export-json/)   | An exporter: rooms, walls, doors, lights, objects as JSON           | `export_json_map`      |
| [template](template/)         | The start of a new plugin, with a test                              | `my_plugin_add_marker` |

`pnpm build:plugins [folder…] [--install]` bundles them (`dist/plugin.js`) and installs them into
the plugin folder (`LUMENCARTA_PLUGINS_DIR` or `~/.config/lumencarta/plugins`). How to write one:
the skill [write-a-plugin](../skills/write-a-plugin/SKILL.md).
