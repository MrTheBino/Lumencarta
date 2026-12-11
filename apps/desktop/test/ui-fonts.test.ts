import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Q-129: the UI ships its fonts, so panels look the same on every system and their screenshots
// match on CI. A character that none of them has falls back to a system font again.

const root = join(import.meta.dirname, '../../..');
const fonts = join(root, 'apps/desktop/src/fonts');

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? files(join(dir, e.name))
      : /\.(svelte|ts)$/.test(e.name)
        ? [join(dir, e.name)]
        : [],
  );
}

describe('UI fonts (Q-129)', () => {
  it('every character of the UI sources is in a font the UI ships', () => {
    const listing = JSON.parse(readFileSync(join(fonts, 'symbols.json'), 'utf8')) as Record<
      string,
      number[]
    >;
    const shipped = new Set(Object.values(listing).flat());
    const missing = new Map<string, string>();
    for (const file of [
      ...files(join(root, 'apps/desktop/src')),
      ...files(join(root, 'packages/core/src')),
    ])
      for (const ch of readFileSync(file, 'utf8')) {
        const code = ch.codePointAt(0) ?? 0;
        if (code > 127 && !shipped.has(code)) missing.set(ch, file.slice(root.length + 1));
      }
    expect(
      [...missing].map(
        ([ch, file]) => `${ch} (U+${ch.codePointAt(0)?.toString(16) ?? ''}) in ${file}`,
      ),
      'run python3 apps/desktop/scripts/ui-fonts.py to add these to the UI fonts',
    ).toEqual([]);
  });

  it('the panels use the shipped fonts, not the system font', () => {
    const generic = /font(-family)?:[^;]*\b(system-ui|sans-serif|monospace|serif)\b[^;]*;/g;
    for (const file of files(join(root, 'apps/desktop/src')))
      for (const [rule] of readFileSync(file, 'utf8').matchAll(generic))
        expect(rule, file).toMatch(/'Lumencarta (Sans|Mono)'/);
  });
});
