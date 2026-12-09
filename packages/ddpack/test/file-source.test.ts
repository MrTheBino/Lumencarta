import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openFileSource } from '../src/node/file-source';
import { readEntry, readPckIndex } from '../src/pck/reader';
import { buildPck } from './support/build-pack';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'lumencarta-ddpack-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('openFileSource', () => {
  it('reads a pack file from disk', async () => {
    const path = join(dir, 'mini.dungeondraft_pack');
    await writeFile(path, buildPck([{ path: 'packs/m/pack.json', data: '{"id":"m"}' }]));
    const source = await openFileSource(path);
    try {
      const index = await readPckIndex(source, 'mini');
      const entry = index.entries[0];
      if (!entry) throw new Error('fixture');
      expect(new TextDecoder().decode(await readEntry(source, entry, 'mini'))).toBe('{"id":"m"}');
    } finally {
      await source.close();
    }
  });

  it('rejects reads past the end of the file', async () => {
    const path = join(dir, 'short.bin');
    await writeFile(path, new Uint8Array(10));
    const source = await openFileSource(path);
    try {
      await expect(source.read(5, 10)).rejects.toThrow(/Unexpected end of file at 10/);
    } finally {
      await source.close();
    }
  });
});
