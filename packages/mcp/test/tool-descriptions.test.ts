import { packTools } from '../src/pack-tools';
import { createBuiltinRegistry } from '@lumencarta/core';
import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CatalogService } from '../src/catalog-service';
import { catalogTools } from '../src/catalog-tools';
import { loadPlugins } from '../src/plugins';
import { commandTools, listPluginsTool, pluginTools, sessionTools } from '../src/tools';

// The example plugins (plugins/), bundled and loaded like installed plugins: their tools must meet
// the same rules, and skills may name them.
const examples = join(import.meta.dirname, '../../../plugins');
const installed = mkdtempSync(join(tmpdir(), 'lumencarta-example-plugins-'));
for (const folder of ['random-traps', 'export-json', 'template']) {
  const manifest = JSON.parse(readFileSync(join(examples, folder, 'plugin.json'), 'utf8')) as {
    main: string;
  };
  const bundled = await build({
    entryPoints: [join(examples, folder, 'src/index.ts')],
    bundle: true,
    format: 'iife',
    platform: 'neutral',
    mainFields: ['module', 'main'],
    write: false,
    logLevel: 'silent',
  });
  mkdirSync(join(installed, folder));
  writeFileSync(join(installed, folder, 'plugin.json'), JSON.stringify(manifest));
  writeFileSync(join(installed, folder, manifest.main), bundled.outputFiles[0]?.text ?? '');
}
const registry = createBuiltinRegistry();
const loaded = await loadPlugins({
  dir: installed,
  registry,
  readFile: () => Promise.reject(new Error('no files')),
  writeFile: () => Promise.reject(new Error('no files')),
  granted: () => Promise.resolve([]),
  log: () => undefined,
});

// Every MCP tool is all Claude knows about a feature (CLAUDE.md: clear description and an example).
const tools = [
  ...sessionTools((p) => p),
  ...commandTools(registry),
  ...pluginTools(registry, (p) => p),
  ...packTools((p) => p),
  listPluginsTool(() => Promise.resolve({ dir: installed, plugins: loaded })),
  ...catalogTools(
    new CatalogService({
      packsDir: () => Promise.resolve({ dir: null, source: 'test' }),
      indexCacheDir: tmpdir(),
    }),
  ),
];

describe('MCP tool descriptions', () => {
  it('the example plugins load', () => {
    expect(loaded.map((p) => [p.folder, p.error, p.tools])).toEqual([
      ['export-json', null, ['export_json_map']],
      ['random-traps', null, ['random_traps_scatter']],
      ['template', null, ['my_plugin_add_marker']],
    ]);
  });

  it.each(tools.map((t) => [t.name, t] as const))(
    '%s has a title, a description and an example that fits its input schema',
    (_name, tool) => {
      expect(tool.title.length).toBeGreaterThan(3);
      expect(tool.description.length).toBeGreaterThan(80);
      const match = /Example: (\{.*\})/.exec(tool.description);
      expect(match, 'an "Example: {…}" line').not.toBeNull();
      const example: unknown = JSON.parse(match?.[1] ?? '{}');
      const parsed = tool.inputSchema.safeParse(example);
      expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
    },
  );

  it('tool names are unique and snake_case', () => {
    const names = tools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const n of names) expect(n).toMatch(/^[a-z]+(_[a-z0-9]+)*$/);
  });
});

describe('skills and the setup guide', () => {
  const root = join(import.meta.dirname, '../../..');
  const files = [
    join(root, 'docs/setup-claude.md'),
    ...readdirSync(join(root, 'skills'), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => join(root, 'skills', d.name, 'SKILL.md')),
  ];
  // Tool names, plus error codes the texts may mention.
  const names = new Set([...tools.map((t) => t.name), 'needs_app', 'needs_confirmation']);

  it.each(files.map((f) => [f.slice(root.length + 1), f] as const))(
    '%s names only tools that exist',
    (_name, file) => {
      const text = readFileSync(file, 'utf8');
      const mentioned = [...text.matchAll(/`([a-z]+(?:_[a-z0-9]+)+)`/g)].map((m) => m[1] ?? '');
      expect(mentioned.length).toBeGreaterThan(0);
      expect(mentioned.filter((n) => !names.has(n))).toEqual([]);
    },
  );

  it('every skill has a name and a description in its front matter', () => {
    for (const file of files.filter((f) => f.endsWith('SKILL.md'))) {
      const text = readFileSync(file, 'utf8');
      expect(text).toMatch(/^---\nname: [a-z-]+\ndescription: .{40,}\n---\n/);
    }
  });
});
