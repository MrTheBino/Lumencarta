import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openFileSource } from '../src/node/file-source';
import { readEntry, readPckIndex } from '../src/pck/reader';
import { buildPck } from '../src/testing/build-pack';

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

describe('listPackFiles and directoryIndexCache', () => {
  it('lists packs with stamps and caches pack contents on disk', async () => {
    const { listPackFiles, directoryIndexCache } = await import('../src/node/pack-folder');
    const { loadLibrary } = await import('../src/pack/library');
    await writeFile(
      join(dir, 'a.dungeondraft_pack'),
      buildPck([{ path: 'packs/a/pack.json', data: '{"id":"a","name":"A","version":"1"}' }]),
    );
    await writeFile(join(dir, 'notes.txt'), 'ignored');
    const files = await listPackFiles(dir);
    expect(files.map((f) => f.fileName)).toEqual(['a.dungeondraft_pack']);
    expect(files[0]?.stamp).toMatch(/^\d+@\d+$/);
    const cache = directoryIndexCache(join(dir, 'cache'));
    expect(await cache.get('missing')).toBeNull();
    const cold = await loadLibrary(files, { cache });
    const warm = await loadLibrary(files, { cache });
    expect(warm).toEqual(cold);
  });
});
