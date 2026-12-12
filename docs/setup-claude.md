# Using Lumencarta with Claude

Lumencarta has an MCP server, so Claude can build, check and export maps. This guide connects it
to Claude Code and Claude Desktop.

**Installed from a release?** The app brings the server along: Settings → "Claude (MCP)" shows the
finished lines for both, see [install.md](install.md#connect-claude-optional). Continue below with
"Check the connection". The next three sections are for working from this repository.

## What you need

- Lumencarta installed (or built from this repository: `pnpm install`, `pnpm smoke`), so previews
  and exports can be rendered.
- Node.js 26 or newer (as the repository requires).
- The MCP server: in the repository, build it with `pnpm build:mcp`; it is
  `packages/mcp/dist/server.js`.
- Optional: the folder with your asset packs, set once in the Lumencarta app ("Packs") or with the
  environment variable `LUMENCARTA_PACKS_DIR`. Without packs, Claude uses the built-in textures and
  has no objects to place.

## Claude Code

Inside this repository nothing is needed: `.mcp.json` starts the server
(`node packages/mcp/dist/server.js`). Elsewhere, add it once:

```bash
claude mcp add --scope user lumencarta -- node /path/to/lumencarta/packages/mcp/dist/server.js
```

## Claude Desktop

Add the server to Claude Desktop's configuration file and restart Claude Desktop:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`
- Linux: `~/.config/Claude/claude_desktop_config.json`

```json
{
  "mcpServers": {
    "lumencarta": {
      "command": "node",
      "args": ["/path/to/lumencarta/packages/mcp/dist/server.js"]
    }
  }
}
```

If Lumencarta is not where the server expects it (the repository build, the app that installed the
server, or `lumencarta-desktop` on the PATH), add `"env": { "LUMENCARTA_APP": "/path/to/lumencarta-desktop" }`.

## Check the connection

Ask Claude: "Create a 10 × 8 map with one room and show me a preview." Claude calls `create_map`,
`add_room` and `render_preview` and shows the image.

## Two ways of working

- **Live:** with the Lumencarta editor open, Claude edits the map you see. Every change appears at
  once and is in the editor's undo history (`History`). Tool results say `"mode": "live"`.
- **Without the editor:** Claude works on a map in the MCP server (`"mode": "headless"`) and saves
  it with `save_map`. Previews and exports start Lumencarta hidden in the background; the first
  takes a few seconds, later ones are fast. It ends a minute after the last one.

## Skills

The folder `skills/` has instructions that help Claude design good maps: `dungeon-design` and
`adventure-to-map`, and one for extending Lumencarta with plugins: `write-a-plugin`. In Claude Code, copy or link them into `.claude/skills/` of your project (or
`~/.claude/skills/`); in Claude Desktop, add them as skills in the settings.

## Plugins

Plugins add tools (ADR-0019). Put a built plugin folder into `~/.config/lumencarta/plugins/` (or
`LUMENCARTA_PLUGINS_DIR`), e.g. with `pnpm build:plugins random-traps --install`, and restart the
MCP server. `list_plugins` shows what was loaded and why a plugin was not. File access of a plugin
must be allowed by you in the app under Plugins.

## Problems

- `needs_app`: Lumencarta could not be started for rendering. Install it, or set `LUMENCARTA_APP`.
- No objects found: set the pack folder (see above); `list_packs` shows what is loaded.
- Settings live in `~/.config/lumencarta/` (all systems; `XDG_CONFIG_HOME` moves it).
