import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadPack, memorySource, roofStyles } from '@lumencarta/ddpack';
import { miniPack, testImage } from '@lumencarta/ddpack/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { packTools } from '../src/pack-tools';
import type { ToolSpec } from '../src/tools';

let dir = '';
let tools: Map<string, ToolSpec>;
const call = async (name: string, args: Record<string, unknown> = {}) => {
  const tool = tools.get(name);
  if (!tool) throw new Error(name);
  return (await tool.run(args, () => Promise.reject(new Error('no map calls')))) as Record<
    string,
    unknown
  >;
};

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'lc-pack-tools-'));
  tools = new Map(packTools((p) => join(dir, p)).map((t) => [t.name, t]));
  await mkdir(join(dir, 'art/walls'), { recursive: true });
  for (const [name, rgb] of [
    ['art/crate_1x1.png', [200, 140, 70]],
    ['art/barrel_1x1.png', [120, 80, 40]],
    ['art/walls/granite.png', [128, 128, 128]],
    ['art/walls/granite_end.png', [100, 100, 100]],
    ['art/cover.png', [30, 60, 90]],
  ] as const)
    await writeFile(join(dir, name), testImage(64, 64, [...rgb]));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('pack tools (phase 14)', () => {
  it('Claude makes a pack from a folder of images, saves it, and it loads like any pack', async () => {
    expect(await call('save_pack', { path: 'x.lcpack' })).toMatchObject({
      ok: false,
      error: { code: 'no_pack' },
    });
    expect(
      await call('create_pack', { name: 'Dark Forest', author: 'Mira', license: 'CC BY 4.0' }),
    ).toMatchObject({ ok: true, pack: { id: 'mira-dark-forest', version: '1.0.0' } });
    expect(
      await call('add_pack_assets', {
        kind: 'objects',
        files: ['art/crate_1x1.png', 'art/barrel_1x1.png'],
      }),
    ).toMatchObject({
      added: ['textures/objects/crate_1x1.png', 'textures/objects/barrel_1x1.png'],
    });
    expect(await call('add_pack_assets', { kind: 'walls', folder: 'art/walls' })).toMatchObject({
      added: ['textures/walls/granite.png', 'textures/walls/granite_end.png'],
    });
    expect(await call('add_pack_assets', { kind: 'objects', files: ['notes.txt'] })).toMatchObject({
      ok: false,
      error: { code: 'not_images' },
    });
    await call('tag_pack_assets', {
      paths: ['textures/objects/crate_1x1.png', 'textures/objects/barrel_1x1.png'],
      tag: 'Containers',
    });
    await call('set_pack_set', { set: 'Forest', tags: ['Containers'] });
    await call('define_pack_wall', { path: 'textures/walls/granite.png' });
    await call('set_pack_info', { cover: 'art/cover.png', homepage: 'https://mira.example' });
    expect(await call('check_pack')).toEqual({ ok: true, problems: [] });
    const saved = await call('save_pack', { path: 'forest.lcpack' });
    expect(saved).toMatchObject({ ok: true, images: 4 });
    const pack = await loadPack(
      memorySource(new Uint8Array(await readFile(join(dir, 'forest.lcpack')))),
      'forest.lcpack',
    );
    expect(pack.info).toMatchObject({
      id: 'mira-dark-forest',
      name: 'Dark Forest',
      author: 'Mira',
    });
    expect([...pack.tags.keys()]).toEqual(['Containers']);
    expect(pack.walls.map((w) => w.texture)).toEqual(['textures/walls/granite.png']);
  });

  it('a new version: removed assets and an unchanged version need confirmation; the ID stays', async () => {
    await call('create_pack', { name: 'Dark Forest', author: 'Mira', license: 'CC0' });
    await call('add_pack_assets', {
      kind: 'objects',
      files: ['art/crate_1x1.png', 'art/barrel_1x1.png'],
    });
    await call('save_pack', { path: 'forest.lcpack' });
    expect(await call('open_pack', { path: 'forest.lcpack' })).toMatchObject({
      ok: true,
      counts: { objects: 2 },
    });
    expect(await call('set_pack_info', { id: 'other' })).toMatchObject({
      ok: false,
      error: { code: 'id_fixed' },
    });
    await call('remove_pack_assets', { paths: ['textures/objects/barrel_1x1.png'] });
    const refused = await call('save_pack');
    expect(refused).toMatchObject({
      ok: false,
      error: { code: 'needs_confirmation' },
      sameVersion: true,
      changes: { removed: ['textures/objects/barrel_1x1.png'] },
    });
    await call('set_pack_info', { bump: 'minor' });
    expect(await call('save_pack')).toMatchObject({
      ok: false,
      error: { code: 'needs_confirmation' },
    });
    expect(await call('save_pack', { confirm: true })).toMatchObject({ ok: true });
    expect(await call('get_pack')).toMatchObject({
      pack: { version: '1.1.0', unsaved: false },
      counts: { objects: 1 },
    });
    // Unsaved changes are not thrown away silently.
    await call('add_pack_assets', { kind: 'objects', files: ['art/barrel_1x1.png'] });
    expect(await call('create_pack', { name: 'X', author: 'Y', license: 'CC0' })).toMatchObject({
      ok: false,
      error: { code: 'unsaved' },
    });
  });

  it('refuses DungeonDraft packs and saving with errors', async () => {
    await writeFile(join(dir, 'dd.dungeondraft_pack'), miniPack());
    expect(await call('open_pack', { path: 'dd.dungeondraft_pack' })).toMatchObject({
      ok: false,
      error: {
        code: 'cannot_open',
        message: expect.stringMatching(/DungeonDraft packs are read-only/) as unknown,
      },
    });
    await call('create_pack', { name: 'Empty', author: '', license: '' });
    expect(await call('save_pack', { path: 'e.lcpack' })).toMatchObject({
      ok: false,
      error: { code: 'has_errors' },
    });
  });
});

describe('add_pack_roof (phase 15)', () => {
  it('a folder with tiles, edge, ridge and hip becomes a roof style that loads as one', async () => {
    await mkdir(join(dir, 'art/roofs/red_tiles'), { recursive: true });
    for (const part of ['tiles', 'edge', 'ridge', 'preview'])
      await writeFile(
        join(dir, `art/roofs/red_tiles/${part}.png`),
        testImage(64, 64, [150, 60, 40]),
      );
    await call('create_pack', { name: 'Roofs', author: 'Mira', license: 'CC0 1.0' });
    await call('set_pack_info', { cover: 'art/cover.png' });
    expect(await call('add_pack_roof', { folder: 'art/roofs/red_tiles' })).toEqual({
      ok: true,
      folder: 'textures/roofs/red_tiles',
      added: [
        'textures/roofs/red_tiles/tiles.png',
        'textures/roofs/red_tiles/edge.png',
        'textures/roofs/red_tiles/ridge.png',
      ],
      ignored: [join(dir, 'art/roofs/red_tiles/preview.png')],
    });
    expect(await call('check_pack')).toMatchObject({
      problems: [
        {
          severity: 'error',
          message:
            'The roof style "red_tiles" lacks hip (a roof style needs tiles, edge, ridge and hip).',
        },
      ],
    });
    // Start again with the hip image too.
    await call('remove_pack_assets', {
      paths: [
        'textures/roofs/red_tiles/tiles.png',
        'textures/roofs/red_tiles/edge.png',
        'textures/roofs/red_tiles/ridge.png',
      ],
    });
    await writeFile(join(dir, 'art/roofs/red_tiles/hip.png'), testImage(64, 16, [90, 40, 30]));
    await call('add_pack_roof', { name: 'Red tiles', folder: 'art/roofs/red_tiles' });
    expect(await call('check_pack')).toEqual({ ok: true, problems: [] });
    expect(await call('save_pack', { path: 'roofs.lcpack' })).toMatchObject({ ok: true });
    const pack = await loadPack(
      memorySource(new Uint8Array(await readFile(join(dir, 'roofs.lcpack')))),
      'roofs.lcpack',
    );
    expect(roofStyles(pack.textures)).toEqual([
      expect.objectContaining({ folder: 'textures/roofs/Red_tiles', missing: [], other: [] }),
    ]);
    expect(await call('add_pack_roof', { files: ['art/crate_1x1.png'], name: 'x' })).toMatchObject({
      ok: false,
      error: { code: 'no_roof_parts' },
    });
    expect(await call('add_pack_roof', { files: [] })).toMatchObject({
      ok: false,
      error: { code: 'no_name' },
    });
  });
});
