// Local only (pnpm test:packs): reads the file table of every pack in LUMENCARTA_PACKS_DIR.
// Purchased packs never go into the repository or CI; this test only reads them.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openFileSource } from '../src/node/file-source';
import { readPckIndex } from '../src/pck/reader';

const dir = process.env['LUMENCARTA_PACKS_DIR'] ?? '';
const packs = dir
  ? readdirSync(dir)
      .filter((f) => f.endsWith('.dungeondraft_pack'))
      .sort()
  : [];

describe.skipIf(packs.length === 0)('PCK file tables of the local pack collection', () => {
  it.each(packs)('%s', async (name) => {
    const source = await openFileSource(join(dir, name));
    try {
      const started = performance.now();
      const index = await readPckIndex(source, name);
      const ms = performance.now() - started;
      expect(index.formatVersion).toBe(1);
      expect(index.entries.length).toBeGreaterThan(0);
      expect(index.entries.some((e) => /^packs\/[^/]+\/pack\.json$/.test(e.path))).toBe(true);
      console.log(
        `${name}: ${index.entries.length} files, Godot ${index.godotVersion}, table read in ${ms.toFixed(0)} ms`,
      );
    } finally {
      await source.close();
    }
  });
});
