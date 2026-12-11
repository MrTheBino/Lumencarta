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
import { testImage } from '../src/testing/png';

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
    // "b" matches at the start of a word only (Q-135): Barrel; not tab-l-e or o-b-jects.
    expect(catalog.search({ text: 'b' }).items.map((e) => e.name)).toEqual(['Barrel']);
    expect(catalog.search({ text: 'zzz' }).total).toBe(0);
  });

  it('matches query words at the start of words: "table" finds tables, not vegetables (Q-135)', async () => {
    const image = testImage(64, 64, [120, 84, 52]);
    const catalog = new Catalog([
      await loadPack(
        memorySource(
          miniPack({
            extra: [
              {
                path: 'packs/mini0001/textures/objects/Baskets/Basket_Wood_Walnut_Vegetables_A1_1x1.png',
                data: image,
              },
              {
                path: 'packs/mini0001/textures/objects/Crates/Crate_Wood_Walnut_Vegetables_B2_1x1.png',
                data: image,
              },
              {
                path: 'packs/mini0001/textures/objects/Tables/Table_Wood_Walnut_A1_2x1.png',
                data: image,
              },
              {
                path: 'packs/mini0001/textures/objects/Tables/WoodenTable_Round_1x1.png',
                data: image,
              },
            ],
          }),
        ),
        'mini.dungeondraft_pack',
      ),
    ]);
    // The query that found 30 vegetable baskets and crates first.
    expect(catalog.search({ text: 'Tables table wood walnut' }).items.map((e) => e.name)).toEqual([
      'Table Wood Walnut A1',
    ]);
    // Camel case starts a word ("WoodenTable").
    expect(catalog.search({ text: 'table' }).items.map((e) => e.name)).toEqual([
      'table',
      'Table Wood Walnut A1',
      'WoodenTable Round',
    ]);
    // Whole words before word starts: "Wood" before "WoodenTable".
    expect(catalog.search({ text: 'wood' }).items.map((e) => e.name)).toEqual([
      'Basket Wood Walnut Vegetables A1',
      'Crate Wood Walnut Vegetables B2',
      'Table Wood Walnut A1',
      'WoodenTable Round',
    ]);
    expect(catalog.search({ text: 'veg' }).total).toBe(2);
    expect(catalog.search({ text: 'getables' }).total).toBe(0);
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
