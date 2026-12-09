import { describe, expect, it } from 'vitest';
import { memorySource } from '../src/pck/byte-source';
import { loadLibrary } from '../src/pack/library';
import { loadPack } from '../src/pack/load-pack';
import { parseTolerantJson, stripTrailingCommas } from '../src/pack/tolerant-json';
import { buildPck } from '../src/testing/build-pack';
import { miniPack, packFile } from '../src/testing/mini-pack';

describe('parseTolerantJson', () => {
  it('accepts trailing commas, CRLF, tabs and a BOM like DungeonDraft', () => {
    expect(parseTolerantJson('﻿{\r\n\t"a": [1, 2,],\r\n\t"b": {"c": 3,},\r\n}')).toEqual({
      a: [1, 2],
      b: { c: 3 },
    });
  });

  it('keeps commas inside strings', () => {
    expect(stripTrailingCommas('{"a": "x,]", "b": "q\\",}"}')).toBe('{"a": "x,]", "b": "q\\",}"}');
    expect(parseTolerantJson('["a,]",]')).toEqual(['a,]']);
  });

  it('still rejects real syntax errors', () => {
    expect(() => parseTolerantJson('{"a": }')).toThrow(SyntaxError);
  });
});

describe('loadPack', () => {
  it('reads info, textures by kind, tags, sets, walls and tilesets', async () => {
    const pack = await loadPack(memorySource(miniPack()), 'mini.dungeondraft_pack');
    expect(pack.info).toEqual({
      id: 'mini0001',
      name: 'Mini Pack',
      version: '1.0',
      author: 'Lumencarta tests',
      allowThirdParty: null,
    });
    expect(pack.textures.map((t) => [t.path, t.kind])).toEqual([
      ['textures/objects/crate_1x1.png', 'objects'],
      ['textures/objects/table_2x1.png', 'objects'],
      ['textures/objects/Barrel.WEBP', 'objects'],
      ['textures/terrain/grass.png', 'terrain'],
      ['textures/walls/stone.png', 'walls'],
      ['textures/portals/door.png', 'portals'],
      ['textures/unknownfolder/thing.png', 'other'],
    ]);
    expect(pack.tags.get('Furniture')).toEqual([
      'textures/objects/crate_1x1.png',
      'textures/objects/table_2x1.png',
    ]);
    expect(pack.sets.get('Tavern')).toEqual(['Furniture', 'Clutter']);
    expect(pack.walls).toEqual([
      {
        file: 'data/walls/stone.dungeondraft_wall',
        texture: 'textures/walls/stone.png',
        color: 'ffffff',
      },
    ]);
    expect(pack.tilesets).toEqual([
      {
        file: 'data/tilesets/floor.dungeondraft_tileset',
        name: 'Floor',
        texture: 'textures/tilesets/floor.png',
        type: 'normal',
        color: null,
      },
    ]);
    expect(pack.warnings).toEqual([]);
  });

  it('reads the permission flag', async () => {
    expect(
      (await loadPack(memorySource(miniPack({ allow: false })), 'p')).info.allowThirdParty,
    ).toBe(false);
    expect(
      (await loadPack(memorySource(miniPack({ allow: true })), 'p')).info.allowThirdParty,
    ).toBe(true);
  });

  it('accepts numeric versions and a missing author', async () => {
    const pack = await loadPack(
      memorySource(miniPack({ packJson: '{"id":"mini0001","name":"N","version":2}' })),
      'p',
    );
    expect(pack.info).toMatchObject({ version: '2', author: '' });
  });

  it('fails clearly without a pack.json or with an invalid one', async () => {
    const none = buildPck([{ path: 'packs/x/textures/objects/a.png', data: 'x' }]);
    await expect(loadPack(memorySource(none), 'none.dungeondraft_pack')).rejects.toThrow(
      /none\.dungeondraft_pack: The pack has no pack\.json/,
    );
    await expect(
      loadPack(memorySource(miniPack({ packJson: '{"name":"no id"}' })), 'p'),
    ).rejects.toThrow(/pack\.json is invalid: id: /);
    await expect(loadPack(memorySource(miniPack({ packJson: '{ broken' })), 'p')).rejects.toThrow(
      /pack\.json is not valid JSON/,
    );
    const two = buildPck([
      { path: 'packs/a/pack.json', data: '{"id":"a","name":"A","version":"1"}' },
      { path: 'packs/b/pack.json', data: '{"id":"b","name":"B","version":"1"}' },
    ]);
    await expect(loadPack(memorySource(two), 'p')).rejects.toThrow(/contains 2 pack\.json files/);
  });

  it('turns broken optional files into warnings and still loads', async () => {
    const pack = await loadPack(
      memorySource(
        miniPack({
          tags: '{ nope',
          extra: [
            { path: 'packs/mini0001/data/walls/bad.dungeondraft_wall', data: '{"color":"fff"}' },
            { path: 'packs/mini0001/data/tilesets/bad.dungeondraft_tileset', data: '[]' },
          ],
        }),
      ),
      'p',
    );
    expect(pack.textures.length).toBeGreaterThan(0);
    expect(pack.warnings).toHaveLength(3);
    expect(pack.warnings[0]).toMatch(/^Tags file ignored: /);
  });

  it('warns when the pack folder does not match the ID in pack.json', async () => {
    const bytes = buildPck([
      { path: 'packs/folder/pack.json', data: '{"id":"other","name":"N","version":"1"}' },
    ]);
    expect((await loadPack(memorySource(bytes), 'p')).warnings).toEqual([
      'pack.json says ID "other" but lives in "packs/folder/".',
    ]);
  });
});

describe('loadLibrary', () => {
  it('loads packs, refuses explicit false, skips duplicates, reports errors, and reports progress', async () => {
    const progress: string[] = [];
    const statuses = await loadLibrary(
      [
        packFile('c-copy.dungeondraft_pack', miniPack({ id: 'aaa', name: 'A copy' })),
        packFile('a.dungeondraft_pack', miniPack({ id: 'aaa', name: 'A' })),
        packFile(
          'b-refused.dungeondraft_pack',
          miniPack({ id: 'bbb', name: 'Tokens', author: 'Someone', allow: false }),
        ),
        packFile('d-broken.dungeondraft_pack', new Uint8Array(500)),
        {
          fileName: 'e-unreadable.dungeondraft_pack',
          open: () => Promise.reject(new Error('permission denied')),
        },
        packFile('f-allowed.dungeondraft_pack', miniPack({ id: 'fff', allow: true })),
      ],
      { onProgress: (done, total, name) => progress.push(`${done}/${total} ${name}`) },
    );
    expect(statuses.map((s) => [s.fileName, s.status])).toEqual([
      ['a.dungeondraft_pack', 'loaded'],
      ['b-refused.dungeondraft_pack', 'refused'],
      ['c-copy.dungeondraft_pack', 'duplicate'],
      ['d-broken.dungeondraft_pack', 'error'],
      ['e-unreadable.dungeondraft_pack', 'error'],
      ['f-allowed.dungeondraft_pack', 'loaded'],
    ]);
    const message = (i: number) => {
      const s = statuses[i];
      return s && 'message' in s ? s.message : '';
    };
    expect(message(1)).toMatch(
      /"Tokens" by Someone is marked as not readable by other mapping software/,
    );
    expect(message(2)).toBe(
      'c-copy.dungeondraft_pack: same pack ID "aaa" as a.dungeondraft_pack; skipped. Remove one of the two files.',
    );
    expect(message(3)).toMatch(/^d-broken\.dungeondraft_pack: Not a DungeonDraft pack/);
    expect(message(4)).toBe('e-unreadable.dungeondraft_pack: permission denied');
    expect(progress.at(0)).toBe('0/6 a.dungeondraft_pack');
    expect(progress.at(-1)).toBe('6/6 ');
  });
});
