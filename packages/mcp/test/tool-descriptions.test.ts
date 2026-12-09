import { createBuiltinRegistry } from '@lumencarta/core';
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CatalogService } from '../src/catalog-service';
import { catalogTools } from '../src/catalog-tools';
import { commandTools, sessionTools } from '../src/tools';

// Every MCP tool is all Claude knows about a feature (CLAUDE.md: clear description and an example).
const tools = [
  ...sessionTools((p) => p),
  ...commandTools(createBuiltinRegistry()),
  ...catalogTools(
    new CatalogService({
      packsDir: () => Promise.resolve({ dir: null, source: 'test' }),
      indexCacheDir: tmpdir(),
    }),
  ),
];

describe('MCP tool descriptions', () => {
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
  const names = new Set([...tools.map((t) => t.name), 'needs_app']);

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
