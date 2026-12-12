import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createBuiltinRegistry, sequentialIdGenerator, type MapState } from '@lumencarta/core';
import { buildLumencartaPack } from '@lumencarta/ddpack';
import { miniPack, testImage } from '@lumencarta/ddpack/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CatalogService } from '../src/catalog-service';
import { createHeadlessCall } from '../src/headless';
import { nodeFiles } from '../src/node-files';
import { createServer } from '../src/server';
import { configDir, resolvePacksDir } from '../src/settings';

let dir: string;
let client: Client;
let packsDir: string | null;

async function connect(): Promise<void> {
  const headless = createHeadlessCall(nodeFiles, sequentialIdGenerator());
  const server = createServer({
    registry: createBuiltinRegistry(),
    call: headless.call,
    mode: () => 'headless',
    resolvePath: (p) => p,
    catalog: new CatalogService({
      packsDir: () => Promise.resolve({ dir: packsDir, source: 'test' }),
      indexCacheDir: join(dir, 'cache'),
    }),
  });
  const [c, s] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '1.0.0' });
  await Promise.all([server.connect(s), client.connect(c)]);
}

async function call(name: string, args: Record<string, unknown> = {}) {
  const r = (await client.callTool({ name, arguments: args })) as {
    isError?: boolean;
    content: { text: string }[];
  };
  const text = r.content[0]?.text ?? '';
  return {
    isError: r.isError === true,
    text,
    data: (text.startsWith('{') ? JSON.parse(text) : {}) as Record<string, unknown>,
  };
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'lumencarta-mcp-catalog-'));
  packsDir = join(dir, 'packs');
  await mkdir(packsDir);
  await writeFile(join(packsDir, 'mini.dungeondraft_pack'), miniPack());
  await writeFile(
    join(packsDir, 'tokens.dungeondraft_pack'),
    miniPack({ id: 'tok00001', name: 'Tokens', author: 'Someone', allow: false }),
  );
  await connect();
});

afterEach(async () => {
  await client.close();
  await rm(dir, { recursive: true, force: true });
});

describe('catalog tools', () => {
  it('list_packs reports loaded and refused packs', async () => {
    const { data } = await call('list_packs');
    expect(data).toMatchObject({
      ok: true,
      packsDir,
      packs: [
        {
          fileName: 'mini.dungeondraft_pack',
          status: 'loaded',
          id: 'mini0001',
          name: 'Mini Pack',
          assets: 7,
        },
        { fileName: 'tokens.dungeondraft_pack', status: 'refused', id: 'tok00001' },
      ],
    });
  });

  it('search_assets finds assets with image size and size in cells', async () => {
    const { data } = await call('search_assets', { query: 'table', kind: 'objects' });
    expect(data).toMatchObject({
      ok: true,
      total: 1,
      items: [
        {
          pack: 'mini0001',
          path: 'textures/objects/table_2x1.png',
          name: 'table',
          tags: ['Furniture'],
          footprint: { width: 2, height: 1 },
          imageSizePx: { width: 512, height: 256 },
          sizeInCells: { width: 2, height: 1 },
        },
      ],
    });
    const barrel = await call('search_assets', { query: 'barrel' });
    expect(barrel.data).toMatchObject({
      items: [{ footprint: null, sizeInCells: { width: 0.78, height: 0.78 } }],
    });
    expect((await call('search_assets', { set: 'Tavern', limit: 1 })).data).toMatchObject({
      total: 2,
      items: [{ name: 'crate' }],
    });
    expect((await call('search_assets', { tag: 'Clutter', pack: 'mini0001' })).data).toMatchObject({
      total: 1,
    });
  });

  it('the tools follow the packs the open map uses (UI-3)', async () => {
    await writeFile(
      join(packsDir ?? '', 'second.dungeondraft_pack'),
      miniPack({ id: 'second01', name: 'Second' }),
    );
    await call('list_packs', { reload: true });
    expect((await call('search_assets', { query: 'table' })).data).toMatchObject({ total: 2 });
    expect((await call('set_map_packs', { packs: ['second01'] })).isError).toBe(false);
    const listed = (await call('list_packs')).data['packs'] as {
      id?: string;
      usedByMap?: boolean;
    }[];
    expect(listed.filter((p) => p.usedByMap === true).map((p) => p.id)).toEqual(['second01']);
    expect((await call('search_assets', { query: 'table' })).data).toMatchObject({
      total: 1,
      items: [{ pack: 'second01' }],
    });
    expect((await call('search_assets', { query: 'table', pack: 'mini0001' })).data).toMatchObject({
      total: 0,
    });
    const styles = (await call('list_wall_styles')).data['walls'] as { ref: { pack?: string } }[];
    expect(styles.filter((w) => w.ref.pack !== undefined).map((w) => w.ref.pack)).toEqual([
      'second01',
    ]);
    await call('set_map_packs', { packs: [] });
    expect((await call('search_assets', { query: 'table' })).data).toMatchObject({ total: 0 });
    await call('set_map_packs', { packs: null });
    expect((await call('search_assets', { query: 'table' })).data).toMatchObject({ total: 2 });
  });

  it('search then place: Claude puts a found asset on the map', async () => {
    const found = (await call('search_assets', { query: 'crate' })).data as {
      items: { pack: string; path: string }[];
    };
    const asset = found.items[0];
    if (!asset) throw new Error('crate not found');
    const placed = await call('place_asset', {
      layerId: 'id-3',
      pack: asset.pack,
      path: asset.path,
      x: 640,
      y: 896,
    });
    expect(placed.isError).toBe(false);
    expect(placed.data).toMatchObject({ ok: true, step: 'Place asset' });
    expect((await call('get_map_state')).data).toMatchObject({
      map: { floors: [{ layers: [{ elements: [{ kind: 'asset', pack: 'mini0001', x: 640 }] }] }] },
    });
  });

  it('refuses an asset path the pack does not have, with the closest ones (Q-134)', async () => {
    const before = (await call('get_map_state')).data;
    // One folder too few, as in the call that added a floor without texture.
    const floor = await call('paint_floor', {
      layerId: 'id-3',
      shape: { type: 'rectangle', x: 2, y: 2, width: 3, height: 3 },
      texture: { pack: 'mini0001', path: 'textures/grass.png' },
    });
    expect(floor.isError).toBe(true);
    expect(floor.data).toMatchObject({ ok: false, error: { code: 'unknown_asset' } });
    expect(floor.text).toContain('is not an asset of pack mini0001 (Mini Pack)');
    expect(floor.text).toContain('Closest: textures/terrain/grass.png.');
    // Nothing was added.
    expect((await call('get_map_state')).data).toEqual(before);
  });

  it('refuses a pack that is not loaded, and checks references at any depth (Q-134)', async () => {
    const unknownPack = await call('place_asset', {
      layerId: 'id-3',
      pack: 'nope0001',
      path: 'textures/objects/crate_1x1.png',
      x: 0,
      y: 0,
    });
    expect(unknownPack.isError).toBe(true);
    expect(unknownPack.text).toContain('Pack \\"nope0001\\" is not loaded');
    expect(unknownPack.text).toContain('mini0001 (Mini Pack)');
    const scatter = await call('scatter_assets', {
      layerId: 'id-3',
      assets: [
        { pack: 'mini0001', path: 'textures/objects/crate_1x1.png' },
        { pack: 'mini0001', path: 'textures/objects/barrel.webp' },
      ],
      points: [
        { x: 2, y: 2 },
        { x: 4, y: 3 },
      ],
      size: 2,
    });
    expect(scatter.isError).toBe(true);
    expect(scatter.text).toContain('Closest: textures/objects/Barrel.WEBP');
  });

  it('checks nothing without a pack folder: maps stay editable (Q-134)', async () => {
    packsDir = null;
    await client.close();
    await connect();
    const placed = await call('place_asset', {
      layerId: 'id-3',
      pack: 'other001',
      path: 'textures/objects/anything.png',
      x: 0,
      y: 0,
    });
    expect(placed.data).toMatchObject({ ok: true });
  });

  it('the catalog resource summarises packs, kinds, tags and sets', async () => {
    const result = await client.readResource({ uri: 'lumencarta://catalog' });
    const content = result.contents[0];
    const summary = JSON.parse(content && 'text' in content ? content.text : '{}') as Record<
      string,
      unknown
    >;
    expect(summary).toMatchObject({
      kinds: { objects: 3 },
      tags: { Furniture: 2 },
      sets: ['Tavern'],
    });
  });

  it('explains what to do when no pack folder is set, and recovers after one is set', async () => {
    packsDir = null;
    await client.close();
    await connect();
    const missing = await call('list_packs');
    expect(missing.isError).toBe(true);
    expect(missing.text).toMatch(/No pack folder is set/);
    packsDir = join(dir, 'packs');
    expect((await call('list_packs')).isError).toBe(false);
  });

  it('reports an unreadable pack folder', async () => {
    packsDir = join(dir, 'does-not-exist');
    await client.close();
    await connect();
    expect((await call('search_assets', { query: 'x' })).text).toMatch(
      /Cannot read the pack folder/,
    );
  });

  it('reload picks up new packs', async () => {
    await call('list_packs');
    await writeFile(
      join(dir, 'packs', 'more.dungeondraft_pack'),
      miniPack({ id: 'more0001', name: 'More' }),
    );
    expect(((await call('list_packs')).data['packs'] as unknown[]).length).toBe(2);
    expect(((await call('list_packs', { reload: true })).data['packs'] as unknown[]).length).toBe(
      3,
    );
  });
});

describe('settings', () => {
  it('reads the pack folder from LUMENCARTA_PACKS_DIR, then settings.json', async () => {
    expect(await resolvePacksDir({ LUMENCARTA_PACKS_DIR: '/p' })).toEqual({
      dir: '/p',
      source: 'LUMENCARTA_PACKS_DIR',
    });
    const env = { XDG_CONFIG_HOME: join(dir, 'config') };
    expect(await resolvePacksDir(env)).toEqual({ dir: null, source: 'none' });
    await mkdir(configDir(env), { recursive: true });
    await writeFile(
      join(configDir(env), 'settings.json'),
      JSON.stringify({ packsDir: '/from/settings' }),
    );
    expect(await resolvePacksDir(env)).toEqual({ dir: '/from/settings', source: 'settings.json' });
  });
});

describe('list_roof_styles (phase 15)', () => {
  it('lists the roof style folders of loaded packs with their parts', async () => {
    const json = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));
    const image = testImage(64, 64, [150, 60, 40]);
    await writeFile(
      join(packsDir ?? '', 'roofs.lcpack'),
      buildLumencartaPack([
        {
          path: 'pack.json',
          bytes: json({
            format: 'lumencarta-pack',
            formatVersion: 1,
            id: 'roofs001',
            name: 'Roofs',
            version: '1',
            author: 'tests',
            license: 'CC0-1.0',
          }),
        },
        { path: 'textures/roofs/red_tiles/tiles.png', bytes: image },
        { path: 'textures/roofs/red_tiles/edge.png', bytes: image },
        { path: 'textures/roofs/red_tiles/ridge.png', bytes: image },
      ]),
    );
    await call('list_packs', { reload: true });
    const { data } = await call('list_roof_styles');
    expect(data).toEqual({
      mode: 'headless',
      ok: true,
      roofs: [
        { title: 'Red tiles roof (built-in)', style: { builtin: 'roof-red-tiles' } },
        { title: 'Slate roof (built-in)', style: { builtin: 'roof-slate' } },
        { title: 'Thatch roof (built-in)', style: { builtin: 'roof-thatch' } },
        {
          pack: 'roofs001',
          packName: 'Roofs',
          folder: 'textures/roofs/red_tiles',
          title: expect.stringContaining('(Roofs)') as unknown,
          parts: {
            tiles: 'textures/roofs/red_tiles/tiles.png',
            edge: 'textures/roofs/red_tiles/edge.png',
            ridge: 'textures/roofs/red_tiles/ridge.png',
          },
          missing: ['hip'],
          other: [],
        },
      ],
    });
  });
});

describe('list_wall_styles', () => {
  it('lists wall images without a wall definition too, but not their end caps (UI-6)', async () => {
    const json = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));
    await writeFile(
      join(packsDir ?? '', 'walls.lcpack'),
      buildLumencartaPack([
        {
          path: 'pack.json',
          bytes: json({
            format: 'lumencarta-pack',
            formatVersion: 1,
            id: 'walls001',
            name: 'Walls',
            version: '1',
            author: 'tests',
            license: 'CC0-1.0',
          }),
        },
        { path: 'textures/walls/Hedge_A.png', bytes: testImage(256, 64, [60, 110, 50]) },
        { path: 'textures/walls/Hedge_A_end.png', bytes: testImage(64, 64, [60, 110, 50]) },
      ]),
    );
    await call('list_packs', { reload: true });
    const walls = (await call('list_wall_styles')).data['walls'] as {
      ref: { pack?: string; path?: string };
    }[];
    const fromPack = walls.filter((w) => w.ref.pack === 'walls001').map((w) => w.ref.path);
    expect(fromPack).toEqual(['textures/walls/Hedge_A.png']);
    // The mini pack's defined wall is listed once.
    expect(walls.filter((w) => w.ref.path === 'textures/walls/stone.png')).toHaveLength(1);
  });

  it('lists built-in styles and the walls and tilesets of loaded packs', async () => {
    const { data } = await call('list_wall_styles');
    expect(data).toMatchObject({
      ok: true,
      walls: expect.arrayContaining([
        { ref: { builtin: 'wall-stone' }, title: 'Stone wall (built-in)' },
        { ref: { pack: 'mini0001', path: 'textures/walls/stone.png' }, title: 'stone (Mini Pack)' },
      ]) as unknown,
      floors: expect.arrayContaining([
        { ref: { builtin: 'floor-flagstone' }, title: 'Flagstones (built-in)' },
        {
          ref: { pack: 'mini0001', path: 'textures/tilesets/floor.png' },
          title: 'Floor (Mini Pack)',
        },
      ]) as unknown,
      terrain: [
        { ref: { builtin: 'terrain-dirt' }, title: 'Dirt (built-in)' },
        { ref: { builtin: 'terrain-grass' }, title: 'Grass (built-in)' },
        { ref: { builtin: 'terrain-sand' }, title: 'Sand (built-in)' },
        { ref: { builtin: 'terrain-rock' }, title: 'Rock (built-in)' },
      ],
      paths: [
        { ref: { builtin: 'path-trail' }, title: 'Dirt trail (built-in)' },
        { ref: { builtin: 'path-cobble' }, title: 'Cobblestone path (built-in)' },
      ],
    });
    // Floors are floor textures only (no doors, terrain or paths).
    const floors = data['floors'] as { ref: { builtin?: string } }[];
    expect(floors.filter((f) => f.ref.builtin && !f.ref.builtin.startsWith('floor-'))).toEqual([]);
  });

  it('Claude paints terrain and draws a path with the listed built-ins', async () => {
    const state = (await call('get_map_state')).data as {
      map: { floors: { layers: { id: string }[] }[] };
    };
    const layerId = state.map.floors[0]?.layers[0]?.id ?? '';
    expect(
      (await call('set_terrain_slot', { layerId, slot: 2, texture: { builtin: 'terrain-sand' } }))
        .data,
    ).toMatchObject({ ok: true });
    expect(
      (
        await call('paint_terrain', {
          layerId,
          slot: 2,
          points: [
            { x: 2, y: 2 },
            { x: 6, y: 4 },
          ],
          size: 2,
        })
      ).data,
    ).toMatchObject({ ok: true, step: 'Paint terrain' });
    expect(
      (
        await call('fill_terrain', {
          layerId,
          slot: 3,
          shape: { type: 'ellipse', cx: 10, cy: 10, rx: 2, ry: 2 },
        })
      ).data,
    ).toMatchObject({ ok: true });
    expect(
      (
        await call('draw_path', {
          layerId,
          points: [
            { x: 1, y: 8 },
            { x: 5, y: 6 },
            { x: 9, y: 9 },
          ],
          texture: { builtin: 'path-cobble' },
        })
      ).data,
    ).toMatchObject({ ok: true, step: 'Draw path' });
  });

  it('still lists the built-ins without a pack folder, with a note', async () => {
    packsDir = null;
    await client.close();
    await connect();
    const { data } = await call('list_wall_styles');
    expect(data).toMatchObject({
      ok: true,
      note: expect.stringMatching(/^Only built-in styles: No pack folder/) as unknown,
    });
    expect((data['walls'] as unknown[]).length).toBe(2);
  });

  it('Claude builds a room with a pack wall style', async () => {
    const result = await call('add_room', {
      layerId: 'id-3',
      shape: { type: 'rectangle', x: 1, y: 1, width: 4, height: 3 },
      wall: { pack: 'mini0001', path: 'textures/walls/stone.png' },
    });
    expect(result.isError).toBe(false);
    expect((await call('get_map_state')).data).toMatchObject({
      map: { floors: [{ layers: [{ elements: [{ kind: 'room', wall: { pack: 'mini0001' } }] }] }] },
    });
  });
});

describe('doors and windows via MCP', () => {
  it('Claude puts a door into a round wall, moves the room and opens the door', async () => {
    const circle = await call('add_room', {
      layerId: 'id-3',
      shape: { type: 'ellipse', cx: 6, cy: 6, rx: 2, ry: 2 },
    });
    expect(circle.isError).toBe(false);
    const door = await call('place_door', { layerId: 'id-3', near: { x: 8, y: 6.3 } });
    expect(door.isError).toBe(false);
    const state = await call('get_map_state');
    const elements =
      (
        state.data as {
          map: { floors: { layers: { elements: { id: string; kind: string }[] }[] }[] };
        }
      ).map.floors[0]?.layers[0]?.elements ?? [];
    const room = elements.find((e) => e.kind === 'room');
    const portal = elements.find((e) => e.kind === 'portal');
    expect(portal).toMatchObject({ portal: 'door', state: 'closed', host: { element: room?.id } });
    expect((await call('move_room', { id: room?.id, dx: 3, dy: 0 })).isError).toBe(false);
    expect(await call('set_portal_state', { id: portal?.id, state: 'open' })).toMatchObject({
      isError: false,
    });
    expect((await call('place_window', { layerId: 'id-3', near: { x: 20, y: 20 } })).text).toMatch(
      /No wall within 0.75 cells/,
    );
  });

  it('list_wall_styles includes the built-in door and window textures', async () => {
    const { data } = await call('list_wall_styles');
    expect(data['portals']).toEqual([
      { ref: { builtin: 'door-wood' }, title: 'Wooden door (built-in)' },
      { ref: { builtin: 'door-double' }, title: 'Double door (built-in)' },
      { ref: { builtin: 'window-glass' }, title: 'Window (built-in)' },
    ]);
  });

  it('list_wall_styles includes the built-in light textures', async () => {
    const { data } = await call('list_wall_styles');
    expect(data['lights']).toEqual([
      { ref: { builtin: 'light-soft' }, title: 'Soft light (built-in)' },
    ]);
  });
});

describe('list_styles', () => {
  it('lists the presets with their looks and the fitting objects of the loaded packs', async () => {
    const { data } = await call('list_styles', { style: 'crypt', perTerm: 2 });
    const styles = data['styles'] as {
      id: string;
      wall: unknown;
      ambient: string;
      objects: Record<string, unknown[]>;
    }[];
    expect(styles.map((s) => s.id)).toEqual(['crypt']);
    expect(styles[0]).toMatchObject({ wall: { builtin: 'wall-stone' }, ambient: '3a3a48' });
    // The mini pack has no crypt objects: every term is listed, with what was found.
    expect(Object.keys(styles[0]?.objects ?? {})).toContain('sarcophagus');
    expect(data['note']).toBeUndefined();
    const all = await call('list_styles');
    expect((all.data['styles'] as unknown[]).length).toBe(4);
  });

  it('finds objects by their search term', async () => {
    const { data } = await call('list_styles', { style: 'tavern' });
    const objects = (
      data['styles'] as { objects: Record<string, { pack: string; path: string }[]> }[]
    )[0]?.objects;
    // The mini pack has a table and a barrel.
    expect(objects?.['table']).toEqual([
      expect.objectContaining({ pack: 'mini0001', path: 'textures/objects/table_2x1.png' }),
    ]);
    expect(objects?.['barrel']?.[0]?.pack).toBe('mini0001');
    expect(objects?.['fireplace']).toEqual([]);
  });

  it('says so when no pack folder is set', async () => {
    packsDir = null;
    await connect();
    const { data } = await call('list_styles', { style: 'tavern' });
    expect(data['note']).toMatch(/No objects/);
  });

  it('align_elements aligns by the drawn size and spreads evenly, one undo step each', async () => {
    const state = async () => (await call('get_map_state')).data as unknown as { map: MapState };
    const layerId = (await state()).map.floors[0]?.layers[0]?.id;
    const place = async (path: string, x: number, y: number, more = {}) => {
      const r = await call('place_asset', {
        layerId,
        pack: 'mini0001',
        path: `textures/objects/${path}`,
        x,
        y,
        ...more,
      });
      return (r.data['generated'] as { id: string }).id;
    };
    const crate = await place('crate_1x1.png', 512, 512); // left edge 384
    const table = await place('table_2x1.png', 2000, 900, { rotation: 90 }); // 256 wide
    const barrel = await place('Barrel.WEBP', 3000, 300);
    const x = async () =>
      (await state()).map.floors[0]?.layers[0]?.elements.map(
        (e) => (e as unknown as { x: number }).x,
      );
    const ids = [crate, table, barrel];

    expect((await call('align_elements', { ids, align: 'left' })).data).toMatchObject({
      ok: true,
      step: 'Move elements',
    });
    expect((await x())?.map(Math.round)).toEqual([512, 512, 484]); // half widths 128, 128, 100
    await call('undo');
    expect(await x()).toEqual([512, 2000, 3000]);

    await call('align_elements', { ids, distribute: 'horizontal' });
    // Between 384 and 3100: 2716 − 256 − 256 − 200 = 2004, two gaps of 1002.
    expect((await x())?.map(Math.round)).toEqual([512, 1770, 3000]);

    const refused = async (args: Record<string, unknown>) =>
      (await call('align_elements', args)).text;
    expect(await refused({ ids })).toMatch(/either align or distribute/);
    expect(await refused({ ids: ids.slice(0, 2), distribute: 'vertical' })).toMatch(/three/);
    expect(await refused({ ids: [crate, 'nope'], align: 'top' })).toMatch(/No element/);
    expect(await refused({ ids: [crate, crate], align: 'top' })).toMatch(/already in place/);
    const room = await call('add_room', {
      layerId,
      shape: { type: 'rectangle', x: 1, y: 1, width: 3, height: 3 },
    });
    const roomId = (room.data['generated'] as { id: string }).id;
    expect(await refused({ ids: [crate, roomId], align: 'top' })).toMatch(
      /only objects and lights/,
    );
  });
});

describe('scatter_assets with avoid (Q-152, Q-162)', () => {
  const crate = { pack: 'mini0001', path: 'textures/objects/crate_1x1.png' };
  const table = { pack: 'mini0001', path: 'textures/objects/table_2x1.png' };

  it('takes the image sizes from the packs, so whole images keep apart', async () => {
    await call('place_asset', { id: 'table', layerId: 'id-3', ...table, x: 1280, y: 1280 });
    const result = await call('scatter_assets', {
      idPrefix: 's',
      layerId: 'id-3',
      assets: [crate],
      shape: { type: 'rectangle', x: 0, y: 0, width: 10, height: 10 },
      density: 1,
      spacing: 0,
      rotation: { min: 0, max: 0 },
      scale: { min: 1, max: 1 },
      avoid: { kinds: ['asset'] },
    });
    expect(result.isError).toBe(false);
    expect(JSON.stringify(result.data['notes'] ?? [])).not.toMatch(/not known/);
    const state = (await call('get_map_state')).data as unknown as { map: MapState };
    const crates = (state.map.floors[0]?.layers[0]?.elements ?? []).filter((e) =>
      e.id.startsWith('s-'),
    );
    expect(crates.length).toBeGreaterThan(30);
    // Crate 1 × 1 cells, table 2 × 1 cells, centres in map pixels.
    for (const c of crates) {
      const dx = Math.abs(Number(c['x']) - 1280);
      const dy = Math.abs(Number(c['y']) - 1280);
      expect(dx >= 384 || dy >= 256, `${String(dx)}, ${String(dy)}`).toBe(true);
    }
  });

  it('does not offer the sizes as a parameter', async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === 'scatter_assets');
    expect(Object.keys(tool?.inputSchema.properties ?? {})).toContain('avoid');
    expect(Object.keys(tool?.inputSchema.properties ?? {})).not.toContain('imageSizes');
  });
});
