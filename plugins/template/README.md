# Plugin template

A working plugin to start from. See the skill
[write-a-plugin](../../skills/write-a-plugin/SKILL.md) and
[ADR-0019](../../docs/adr/0019-plugins.md).

1. Copy this folder to `plugins/<your-id>/` and set `id`, `name` and `description` in
   `plugin.json` and `name` in `package.json`.
2. Write your commands or exporters in `src/index.ts` and tests in `test/`.
3. `pnpm test` runs the tests, `pnpm build:plugins <your-id> --install` bundles the plugin and
   copies it into the plugin folder. Then reload plugins in the app (Plugins → Reload) and restart
   the MCP server.
