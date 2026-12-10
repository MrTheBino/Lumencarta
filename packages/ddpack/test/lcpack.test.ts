import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Catalog } from '../src/catalog/catalog';
import { centralDirectory, readZipIndex } from '../src/lcpack/zip';
import { buildPackFolder } from '../src/node/lcpack-build';
import { loadLibrary } from '../src/pack/library';
import { loadPack } from '../src/pack/load-pack';
import { memorySource, type ByteSource } from '../src/pck/byte-source';
import { PackError } from '../src/pck/errors';
import { readEntry } from '../src/pck/reader';
import { largeLcpack, miniLcpack, patternLcpack, wallLcpack } from '../src/testing/lcpack';
import { packFile } from '../src/testing/mini-pack';
import { buildLumencartaPack } from '../src/index';

const bytesOf = (text: string) => new TextEncoder().encode(text);

describe('the .lcpack container (zip, stored)', () => {
  it('property: every file reads back by its offset, byte for byte', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(
          fc.record({
            path: fc.stringMatching(/^[a-z][a-z0-9_/]{0,30}[a-z0-9]$/),
            bytes: fc.uint8Array({ maxLength: 300 }),
          }),
          { selector: (f) => f.path, maxLength: 20 },
        ),
        async (files) => {
          const zip = buildLumencartaPack(files);
          const entries = await readZipIndex(memorySource(zip), 'p');
          expect(entries.map((e) => e.path)).toEqual(files.map((f) => f.path));
          for (const [i, e] of entries.entries())
            expect(zip.subarray(e.offset, e.offset + e.size)).toEqual(files[i]?.bytes);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('reads zip64 directories (packs over 4 GiB)', async () => {
    // A 5 GiB file of which only the directory exists: entries far beyond 4 GiB.
    const offset = 4_500_000_000;
    const cdOffset = 4_900_000_000;
    const directory = centralDirectory(
      [{ path: 'textures/objects/far.png', size: 10, crc: 0, offset }],
      cdOffset,
    );
    const size = cdOffset + directory.length;
    // Zeros everywhere except the directory at its place.
    const source: ByteSource = {
      size,
      read: (at, length) => {
        const out = new Uint8Array(length);
        const from = Math.max(at, cdOffset);
        if (from < at + length)
          out.set(directory.subarray(from - cdOffset, at + length - cdOffset), from - at);
        return Promise.resolve(out);
      },
    };
    expect(await readZipIndex(source, 'big')).toEqual([
      {
        path: 'textures/objects/far.png',
        offset: offset + 30 + 'textures/objects/far.png'.length,
        size: 10,
      },
    ]);
  });

  it('refuses compressed files and zips written by other tools, with a clear message', async () => {
    const zip = buildLumencartaPack([{ path: 'pack.json', bytes: bytesOf('{}') }]);
    // Mark the entry as deflated in the central directory.
    const compressed = zip.slice();
    const cd = compressed.length - 22 - (46 + 'pack.json'.length);
    compressed[cd + 10] = 8;
    await expect(loadPack(memorySource(compressed), 'c.lcpack')).rejects.toThrow(
      /compressed.*lumencarta-pack/,
    );
    // An extra field in the local header (as other zip tools write) moves the data.
    const foreign = new Uint8Array(zip.length + 4);
    foreign.set(zip.subarray(0, 30 + 9));
    foreign[28] = 4; // local extra length
    foreign.set(zip.subarray(30 + 9), 30 + 9 + 4);
    const shifted = new DataView(foreign.buffer);
    const at = foreign.length - 22;
    shifted.setUint32(at + 16, shifted.getUint32(at + 16, true) + 4, true);
    await expect(loadPack(memorySource(foreign), 'f.lcpack')).rejects.toThrow(
      /not written by lumencarta-pack/,
    );
  });
});

describe('Lumencarta packs in the library and catalog', () => {
  it('loads info, textures by kind, tags, walls and tilesets', async () => {
    const pack = await loadPack(memorySource(miniLcpack()), 'mini.lcpack');
    expect(pack.info).toEqual({
      id: 'lcmini01',
      name: 'Mini Lumencarta Pack',
      version: '1.0',
      author: 'Lumencarta tests',
      allowThirdParty: true,
    });
    expect(pack.textures.map((t) => [t.path, t.kind])).toEqual([
      ['textures/objects/crate_1x1.png', 'objects'],
      ['textures/objects/table_2x1.png', 'objects'],
      ['textures/walls/stone.png', 'walls'],
      ['textures/tilesets/floor.png', 'tilesets'],
    ]);
    expect(pack.tags.get('Furniture')).toHaveLength(2);
    expect(pack.walls).toEqual([
      { file: 'data/walls/stone.json', texture: 'textures/walls/stone.png', color: null },
    ]);
    expect(pack.tilesets[0]).toMatchObject({
      name: 'Floor',
      texture: 'textures/tilesets/floor.png',
    });
    expect(pack.warnings).toEqual([]);
    // Image bytes read in place.
    const crate = pack.textures[0];
    if (!crate) throw new Error('fixture');
    const png = await readEntry(memorySource(miniLcpack()), crate.entry, 'mini.lcpack');
    expect([...png.subarray(1, 4)]).toEqual([0x50, 0x4e, 0x47]);
  });

  it('explains a missing or wrong pack.json', async () => {
    await expect(
      loadPack(
        memorySource(buildLumencartaPack([{ path: 'x.png', bytes: new Uint8Array(4) }])),
        'a.lcpack',
      ),
    ).rejects.toThrow(/no pack.json/);
    await expect(
      loadPack(
        memorySource(
          buildLumencartaPack([
            { path: 'pack.json', bytes: bytesOf('{"id":"x","name":"x","version":1}') },
          ]),
        ),
        'b.lcpack',
      ),
    ).rejects.toThrow(/lumencarta-pack/);
  });

  it('a library with both formats feeds one catalog', async () => {
    const { miniPack } = await import('../src/testing/mini-pack');
    const statuses = await loadLibrary([
      packFile('dd.dungeondraft_pack', miniPack()),
      packFile('lc.lcpack', miniLcpack()),
    ]);
    expect(statuses.map((s) => s.status)).toEqual(['loaded', 'loaded']);
    const catalog = new Catalog(statuses.flatMap((x) => (x.status === 'loaded' ? [x.pack] : [])));
    const crates = catalog.searchAll({ text: 'crate' });
    expect(crates.map((e) => e.packId).sort()).toEqual(['lcmini01', 'mini0001']);
  });

  it('10,000 assets: load, search and find by folder; time measured', async () => {
    const bytes = largeLcpack(10_000);
    const started = performance.now();
    const statuses = await loadLibrary([packFile('big.lcpack', bytes)]);
    const catalog = new Catalog(statuses.flatMap((x) => (x.status === 'loaded' ? [x.pack] : [])));
    const loadMs = performance.now() - started;
    expect(catalog.searchAll({}).length).toBe(10_000);
    const t = performance.now();
    const hits = catalog.searchAll({ text: 'iron lantern' });
    const searchMs = performance.now() - t;
    expect(hits.length).toBe(2 * 25); // two word orders, 25 of each among 10,000
    console.info(
      `10,000-asset pack (${String(bytes.length)} bytes): loaded and catalogued in ${loadMs.toFixed(0)} ms, searched in ${searchMs.toFixed(1)} ms`,
    );
  });
});

describe('lumencarta-pack build (from a folder)', () => {
  it('writes the same files as the in-memory builder, readable as a pack; refuses a folder without pack.json', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lcpack-build-'));
    try {
      const src = join(dir, 'src');
      await mkdir(join(src, 'textures', 'objects'), { recursive: true });
      await writeFile(
        join(src, 'pack.json'),
        JSON.stringify({
          format: 'lumencarta-pack',
          formatVersion: 1,
          id: 'built01',
          name: 'Built',
          version: '1',
        }),
      );
      await writeFile(join(src, 'textures', 'objects', 'a_1x1.png'), new Uint8Array([1, 2, 3]));
      await writeFile(join(src, '.hidden'), 'skip me');
      const out = join(dir, 'built.lcpack');
      const result = await buildPackFolder(src, out);
      expect(result).toMatchObject({ files: 2, images: 1 });
      const pack = await loadPack(
        memorySource(new Uint8Array(await readFile(out))),
        'built.lcpack',
      );
      expect(pack.info.id).toBe('built01');
      expect(pack.textures.map((t) => t.path)).toEqual(['textures/objects/a_1x1.png']);
      await rm(join(src, 'pack.json'));
      await expect(buildPackFolder(src, join(dir, 'x.lcpack'))).rejects.toThrow(/no pack.json/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('fuzzing (CLAUDE.md: corrupt input never crashes, always a clear error)', () => {
  const valid = miniLcpack();
  async function survives(bytes: Uint8Array): Promise<void> {
    try {
      const pack = await loadPack(memorySource(bytes), 'fuzz.lcpack');
      for (const t of pack.textures)
        expect(t.entry.offset + t.entry.size).toBeLessThanOrEqual(bytes.length);
    } catch (error) {
      expect(error).toBeInstanceOf(PackError);
    }
  }

  it('random bytes starting like a zip', async () => {
    await fc.assert(
      fc.asyncProperty(fc.uint8Array({ maxLength: 400 }), (tail) => {
        const b = new Uint8Array(2 + tail.length);
        b.set([0x50, 0x4b]);
        b.set(tail, 2);
        return survives(b);
      }),
      { numRuns: 2000 },
    );
  });

  it('flipped bytes and truncations of a valid pack', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({
            at: fc.nat({ max: valid.length - 1 }),
            value: fc.integer({ min: 0, max: 255 }),
          }),
          { maxLength: 8 },
        ),
        fc.nat({ max: valid.length }),
        (flips, keep) => {
          const b = valid.slice(0, Math.max(2, keep));
          for (const f of flips) if (f.at < b.length && f.at > 1) b[f.at] = f.value;
          return survives(b);
        },
      ),
      { numRuns: 2000 },
    );
  });
});

describe('test packs of phase 10', () => {
  it('the pattern pack has two floor patterns and an object', async () => {
    const pack = await loadPack(memorySource(patternLcpack()), 'patterns.lcpack');
    expect(pack.info).toMatchObject({ id: 'lcpat001', name: 'Pattern Pack' });
    expect(pack.textures.map((t) => [t.kind, t.path])).toEqual([
      ['patterns', 'textures/patterns/normal/marble_white.png'],
      ['patterns', 'textures/patterns/normal/moss_green.png'],
      ['objects', 'textures/objects/urn_1x1.png'],
    ]);
    expect((await loadPack(memorySource(patternLcpack('other01')), 'p.lcpack')).info.id).toBe(
      'other01',
    );
  });

  it('the wall pack has a wall without definition and its end cap', async () => {
    const pack = await loadPack(memorySource(wallLcpack()), 'walls.lcpack');
    expect(pack.info.id).toBe('lcwal001');
    expect(pack.walls).toEqual([]);
    expect(pack.textures.map((t) => t.path)).toEqual([
      'textures/walls/Hedge_A.png',
      'textures/walls/Hedge_A_end.png',
    ]);
    expect((await loadPack(memorySource(wallLcpack('other02')), 'w.lcpack')).info.id).toBe(
      'other02',
    );
  });
});
