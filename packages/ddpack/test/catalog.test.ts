import { describe, expect, it } from 'vitest';
import { Catalog, displayName } from '../src/catalog/catalog';
import {
  INDEX_CACHE_VERSION,
  parsePackContents,
  serializePackContents,
  type IndexCache,
} from '../src/catalog/index-cache';
import { memorySource } from '../src/pck/byte-source';
import { loadLibrary, type PackFile } from '../src/pack/library';
import { loadPack } from '../src/pack/load-pack';
import { miniPack, packFile } from '../src/testing/mini-pack';

const pack = () => loadPack(memorySource(miniPack()), 'mini.dungeondraft_pack');
const other = () =>
  loadPack(
    memorySource(
      miniPack({
        id: 'other001',
        name: 'Other',
        tags: '{"tags":{"Furniture":["textures/objects/crate_1x1.png"]},"sets":{}}',
      }),
    ),
    'other.dungeondraft_pack',
  );

describe('displayName', () => {
  it('turns file names into readable names without footprint and extension', () => {
    expect(displayName('Bench_Wood_Ashen_Fabric_Red_B1_2x1.webp')).toBe(
      'Bench Wood Ashen Fabric Red B1',
    );
    expect(displayName('chest-1.png')).toBe('chest 1');
  });
});

describe('Catalog', () => {
  it('indexes every texture with kind, tags and footprint', async () => {
    const catalog = new Catalog([await pack()]);
    expect(catalog.size).toBe(7);
    expect(catalog.get('mini0001', 'textures/objects/table_2x1.png')).toMatchObject({
      name: 'table',
      kind: 'objects',
      tags: ['Furniture'],
      footprint: { width: 2, height: 1 },
    });
    expect(catalog.get('mini0001', 'textures/objects/Barrel.WEBP')?.footprint).toBeNull();
    expect(catalog.get('nope', 'x')).toBeUndefined();
  });

  it('searches words case-insensitively in name and path and ranks name prefixes first', async () => {
    const catalog = new Catalog([await pack()]);
    expect(catalog.search({ text: 'CRATE' }).items.map((e) => e.path)).toEqual([
      'textures/objects/crate_1x1.png',
    ]);
    expect(catalog.search({ text: 'objects ta' }).items.map((e) => e.name)).toEqual(['table']);
    // "b": name starts with it (Barrel), name contains it (table), only the path contains it (crate)
    expect(catalog.search({ text: 'b' }).items.map((e) => e.name)).toEqual([
      'Barrel',
      'table',
      'crate',
    ]);
    expect(catalog.search({ text: 'zzz' }).total).toBe(0);
  });

  it('filters by kind, pack, tag and set, and pages results', async () => {
    const catalog = new Catalog([await pack(), await other()]);
    expect(catalog.search({ kinds: ['terrain'] }).items.map((e) => e.path)).toEqual([
      'textures/terrain/grass.png',
      'textures/terrain/grass.png',
    ]);
    expect(catalog.search({ kinds: ['objects'], packIds: ['other001'] }).total).toBe(3);
    expect(catalog.search({ tags: ['Clutter'] }).items.map((e) => e.packId)).toEqual(['mini0001']);
    expect(catalog.search({ set: 'Tavern' }).items.map((e) => e.name)).toEqual(['crate', 'table']);
    expect(catalog.search({ set: 'Unknown' }).total).toBe(0);
    const page = catalog.search({ kinds: ['objects'], offset: 2, limit: 2 });
    expect(page).toMatchObject({ total: 6, offset: 2 });
    expect(page.items).toHaveLength(2);
    expect(catalog.search({ limit: 100000 }).items.length).toBeLessThanOrEqual(500);
    expect(catalog.searchAll({ kinds: ['objects'] })).toHaveLength(6);
  });

  it('summarises packs, kinds, tags and sets', async () => {
    const summary = new Catalog([await pack()]).summary();
    expect(summary.packs).toEqual([expect.objectContaining({ id: 'mini0001', assets: 7 })]);
    expect(summary.kinds).toEqual({ objects: 3, terrain: 1, walls: 1, portals: 1, other: 1 });
    expect(summary.tags).toEqual({ Furniture: 2, Clutter: 1 });
    expect(summary.sets).toEqual(['Tavern']);
  });
});

describe('index cache', () => {
  it('round-trips pack contents exactly', async () => {
    const original = await pack();
    expect(parsePackContents(serializePackContents(original))).toEqual(original);
  });

  it('ignores invalid or outdated cache entries', () => {
    expect(parsePackContents('{ nope')).toBeNull();
    expect(parsePackContents(JSON.stringify({ cacheVersion: INDEX_CACHE_VERSION + 1 }))).toBeNull();
  });

  it('a warm load uses the cache and does not open the pack file', async () => {
    const store = new Map<string, string>();
    const cache: IndexCache = {
      get: (k) => Promise.resolve(store.get(k) ?? null),
      set: (k, v) => {
        store.set(k, v);
        return Promise.resolve();
      },
    };
    let opens = 0;
    const bytes = miniPack();
    const file: PackFile = {
      ...packFile('mini.dungeondraft_pack', bytes),
      stamp: '123@1',
      open: () => {
        opens++;
        return Promise.resolve(memorySource(bytes));
      },
    };
    const cold = await loadLibrary([file], { cache });
    const warm = await loadLibrary([file], { cache });
    expect(opens).toBe(1);
    expect(warm).toEqual(cold);
    await loadLibrary([{ ...file, stamp: '124@2' }], { cache }); // file changed → reread
    expect(opens).toBe(2);
  });
});
