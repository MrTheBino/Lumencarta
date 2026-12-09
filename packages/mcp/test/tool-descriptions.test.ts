import { createBuiltinRegistry } from '@lumencarta/core';
import { describe, expect, it } from 'vitest';
import { tmpdir } from 'node:os';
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
