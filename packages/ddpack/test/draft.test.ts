import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  addFiles,
  addRoofStyle,
  bumpVersion,
  checkPack,
  cleanName,
  createDraft,
  defineTileset,
  defineWall,
  diffPacks,
  hasErrors,
  kindOfPath,
  openPackDraft,
  planPack,
  removeAssets,
  removeDefinition,
  renameAsset,
  setCover,
  setKind,
  setMeta,
  setSet,
  suggestId,
  tagAssets,
  untagAssets,
  type PackDraft,
} from '../src/draft/index';
import { writePackPlan } from '../src/node/lcpack-write';
import { openFileSource } from '../src/node/file-source';
import { loadPack } from '../src/pack/load-pack';
import { memorySource } from '../src/pck/byte-source';
import { PackError } from '../src/pck/errors';
import { readEntry } from '../src/pck/reader';
import { readZipIndex } from '../src/lcpack/zip';
import { miniLcpack } from '../src/testing/lcpack';
import { miniPack } from '../src/testing/mini-pack';
import { testImage } from '../src/testing/png';

const meta = {
  id: 'mira-dark-forest',
  name: 'Dark Forest',
  version: '1.0.0',
  author: 'Mira',
  license: 'CC BY 4.0',
};

/** Writes test images to a temp folder; returns their paths. */
async function imageFiles(dir: string, names: readonly string[]): Promise<string[]> {
  return Promise.all(
    names.map(async (n, i) => {
      const file = join(dir, n);
      await writeFile(file, testImage(64, 64, [i * 30, 100, 50]));
      return file;
    }),
  );
}

describe('PackDraft edits', () => {
  it('adds files into kinds with unique names, tags, renames, moves and removes them', () => {
    let d = createDraft(meta);
    const added = addFiles(d, [
      { file: '/a/crate_1x1.png', kind: 'objects' },
      { file: '/b/crate_1x1.png', kind: 'objects' },
      { file: '/a/stone.png', kind: 'walls' },
    ]);
    d = added.draft;
    expect(added.paths).toEqual([
      'textures/objects/crate_1x1.png',
      'textures/objects/crate_1x1_2.png',
      'textures/walls/stone.png',
    ]);
    d = tagAssets(d, added.paths.slice(0, 2), 'Boxes');
    d = defineWall(d, 'textures/walls/stone.png');
    const renamed = renameAsset(d, 'textures/walls/stone.png', 'granite.png');
    if (typeof renamed === 'string') throw new Error(renamed);
    expect(renamed.walls).toEqual([{ texture: 'textures/walls/granite.png', color: null }]);
    const moved = setKind(renamed, ['textures/objects/crate_1x1_2.png'], 'terrain');
    expect(moved.tags['Boxes']).toEqual([
      'textures/objects/crate_1x1.png',
      'textures/terrain/crate_1x1_2.png',
    ]);
    const removed = removeAssets(moved, ['textures/objects/crate_1x1.png']);
    expect(removed.tags['Boxes']).toEqual(['textures/terrain/crate_1x1_2.png']);
    expect(untagAssets(removed, ['textures/terrain/crate_1x1_2.png'], 'Boxes').tags).toEqual({});
    expect(renameAsset(removed, 'textures/terrain/crate_1x1_2.png', 'granite.png')).not.toBeTypeOf(
      'string',
    ); // another folder: no clash
    expect(renameAsset(moved, 'textures/objects/crate_1x1.png', '../evil.png')).toMatchObject({});
  });

  it('suggests IDs and raises versions', () => {
    expect(suggestId('Mira Ünsal', 'The Dark Forest!')).toBe('mira-unsal-the-dark-forest');
    expect(bumpVersion('1.2.3', 'patch')).toBe('1.2.4');
    expect(bumpVersion('1.2.3', 'minor')).toBe('1.3.0');
    expect(bumpVersion('1.2', 'major')).toBe('2.0.0');
  });

  it('property: adding files and removing them again gives the draft back', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            file: fc.stringMatching(/^[a-z]{1,8}\.png$/),
            kind: fc.constantFrom('objects' as const, 'walls' as const, 'terrain' as const),
          }),
          { maxLength: 12 },
        ),
        (files) => {
          const base = tagAssets(
            addFiles(createDraft(meta), [{ file: 'keep.png', kind: 'objects' }]).draft,
            ['textures/objects/keep.png'],
            'Kept',
          );
          const { draft, paths } = addFiles(base, files);
          expect(new Set(draft.assets.map((a) => a.path)).size).toBe(draft.assets.length);
          expect(removeAssets(tagAssets(draft, paths, 'New'), paths)).toEqual(base);
        },
      ),
    );
  });
});

describe('checkPack', () => {
  it('needs name, ID, version, author, licence and images; names the culprits', () => {
    const empty = checkPack(createDraft({ version: '' }));
    expect(empty.filter((p) => p.severity === 'error').map((p) => p.message)).toEqual([
      'The pack needs a name.',
      'The pack needs an ID (e.g. "mira-dark-forest").',
      'The pack needs a version (e.g. "1.0.0").',
      'The pack needs an author.',
      'The pack needs a licence: say what others may do with it (e.g. "CC BY 4.0").',
      'The pack has no images yet.',
    ]);
    let d = addFiles(createDraft({ ...meta, id: 'Dark Forest' }), [
      { file: '/a/notes.txt', kind: 'objects' },
      { file: '/a/stone.png', kind: 'walls' },
    ]).draft;
    d = defineWall(d, 'textures/walls/stone.png');
    d = defineTileset(d, 'textures/tilesets/gone.png', 'Gone');
    d = setSet(d, 'Forest', ['Trees']);
    const problems = checkPack(d, (p) => (p.endsWith('stone.png') ? 9e6 : 1000));
    expect(hasErrors(problems)).toBe(true);
    expect(problems.map((p) => [p.severity, p.message])).toEqual([
      [
        'error',
        'The ID "Dark Forest" must be lowercase words with dashes, e.g. "mira-dark-forest".',
      ],
      ['error', '"notes.txt" is not a PNG, WebP or JPEG image.'],
      ['warning', '"stone.png" is 8.6 MB; large images slow down maps.'],
      ['warning', 'The wall "stone.png" has no end cap (stone_end.png).'],
      ['error', 'A floor uses "textures/tilesets/gone.png", which is not in the pack.'],
      ['warning', 'The set "Forest" lists the tag "Trees", which has no assets.'],
      ['warning', 'The pack has no cover image (shown in the packs panel).'],
    ]);
  });

  it('a complete pack has no errors', () => {
    let d = addFiles(createDraft(meta), [{ file: '/a/crate_1x1.png', kind: 'objects' }]).draft;
    d = setCover(d, '/a/cover.webp');
    expect(d.cover).toBe('cover.webp');
    expect(checkPack(d)).toEqual([]);
  });
});

describe('roof styles in a draft (phase 15)', () => {
  it('addRoofStyle puts the four parts into textures/roofs/<name>/ under their names', () => {
    const r = addRoofStyle(createDraft(meta), 'Red tiles', [
      '/art/red/Tiles.PNG',
      '/art/red/edge.webp',
      '/art/red/ridge.png',
      '/art/red/hip.png',
      '/art/red/preview.png',
      '/art/red/notes.txt',
    ]);
    if (typeof r === 'string') throw new Error(r);
    expect(r.folder).toBe('textures/roofs/Red_tiles');
    expect(r.draft.assets).toEqual([
      {
        path: 'textures/roofs/Red_tiles/tiles.png',
        source: { type: 'file', file: '/art/red/Tiles.PNG' },
      },
      {
        path: 'textures/roofs/Red_tiles/edge.webp',
        source: { type: 'file', file: '/art/red/edge.webp' },
      },
      {
        path: 'textures/roofs/Red_tiles/ridge.png',
        source: { type: 'file', file: '/art/red/ridge.png' },
      },
      {
        path: 'textures/roofs/Red_tiles/hip.png',
        source: { type: 'file', file: '/art/red/hip.png' },
      },
    ]);
    expect(r.ignored).toEqual(['/art/red/preview.png', '/art/red/notes.txt']);
    expect(kindOfPath('textures/roofs/Red_tiles/tiles.png')).toBe('roofs');
    // A second style of the same name gets its own folder.
    const again = addRoofStyle(r.draft, 'Red tiles', ['/x/tiles.png']);
    if (typeof again === 'string') throw new Error(again);
    expect(again.folder).toBe('textures/roofs/Red_tiles_2');
    expect(addRoofStyle(createDraft(meta), 'x', ['/a/roof.png'])).toMatch(/No image named tiles/);
  });

  it('checkPack: a style lacking a part is an error; strays are warnings', () => {
    let d = setCover(createDraft(meta), '/a/cover.png');
    const r = addRoofStyle(d, 'slate', ['/s/tiles.png', '/s/edge.png', '/s/ridge.png']);
    if (typeof r === 'string') throw new Error(r);
    d = {
      ...r.draft,
      assets: [
        ...r.draft.assets,
        { path: 'textures/roofs/loose.png', source: { type: 'file', file: '/s/loose.png' } },
        { path: 'textures/roofs/slate/preview.png', source: { type: 'file', file: '/s/p.png' } },
      ],
    };
    expect(checkPack(d).map((p) => [p.severity, p.message])).toEqual([
      [
        'warning',
        '"loose.png" lies directly in the roofs folder; a roof style is a folder with tiles, edge, ridge and hip.',
      ],
      [
        'error',
        'The roof style "slate" lacks hip (a roof style needs tiles, edge, ridge and hip).',
      ],
      [
        'warning',
        '"preview.png" in the roof style "slate" is not one of its parts (tiles, edge, ridge, hip).',
      ],
    ]);
    const complete = addRoofStyle(setCover(createDraft(meta), '/a/c.png'), 'slate', [
      '/s/tiles.png',
      '/s/edge.png',
      '/s/ridge.png',
      '/s/hip.png',
    ]);
    if (typeof complete === 'string') throw new Error(complete);
    expect(checkPack(complete.draft)).toEqual([]);
  });
});

describe('diffPacks', () => {
  it('names added, removed, renamed and retagged assets and a changed ID', () => {
    let before = addFiles(createDraft(meta), [
      { file: '/a/a.png', kind: 'objects' },
      { file: '/a/b.png', kind: 'objects' },
      { file: '/a/c.png', kind: 'objects' },
    ]).draft;
    before = tagAssets(before, ['textures/objects/c.png'], 'X');
    let after = removeAssets(before, ['textures/objects/a.png']);
    const r = renameAsset(after, 'textures/objects/b.png', 'bb.png');
    if (typeof r === 'string') throw new Error(r);
    after = tagAssets(
      addFiles(r, [{ file: '/a/d.png', kind: 'objects' }]).draft,
      ['textures/objects/c.png'],
      'Y',
    );
    expect(diffPacks(before, { ...after, meta: { ...after.meta, id: 'other' } })).toEqual({
      added: ['textures/objects/d.png'],
      removed: ['textures/objects/a.png'],
      renamed: [{ from: 'textures/objects/b.png', to: 'textures/objects/bb.png' }],
      retagged: ['textures/objects/c.png'],
      idChanged: true,
    });
  });
});

describe('planPack, writePackPlan and openPackDraft', () => {
  it('a written pack loads with every asset, tag and definition, and opens as the same draft', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lc-draft-'));
    try {
      const [crate, stone, end, floor, cover] = await imageFiles(dir, [
        'crate_1x1.png',
        'stone.png',
        'stone_end.png',
        'floor.png',
        'cover.png',
      ]);
      let d = createDraft({
        ...meta,
        description: 'Trees and stones',
        homepage: 'https://x.example',
      });
      d = addFiles(d, [
        { file: crate ?? '', kind: 'objects' },
        { file: stone ?? '', kind: 'walls' },
        { file: end ?? '', kind: 'walls' },
        { file: floor ?? '', kind: 'tilesets' },
      ]).draft;
      d = tagAssets(d, ['textures/objects/crate_1x1.png'], 'Boxes');
      d = setSet(d, 'Forest', ['Boxes']);
      d = defineWall(d, 'textures/walls/stone.png', 'aabbcc');
      d = defineTileset(d, 'textures/tilesets/floor.png', 'Moss floor');
      d = setCover(d, cover ?? '');
      expect(checkPack(d)).toEqual([]);
      const out = join(dir, 'forest.lcpack');
      const result = await writePackPlan(planPack(d, '0.14.0'), out);
      expect(result.images).toBe(4);
      const bytes = new Uint8Array(await readFile(out));
      const pack = await loadPack(memorySource(bytes), 'forest.lcpack');
      expect(pack.info).toMatchObject({ id: meta.id, name: meta.name, author: 'Mira' });
      expect(pack.textures.map((t) => t.path)).toEqual([
        'textures/objects/crate_1x1.png',
        'textures/tilesets/floor.png',
        'textures/walls/stone.png',
        'textures/walls/stone_end.png',
      ]);
      expect([...pack.tags]).toEqual([['Boxes', ['textures/objects/crate_1x1.png']]]);
      expect(pack.walls).toMatchObject([{ texture: 'textures/walls/stone.png', color: 'aabbcc' }]);
      expect(pack.tilesets).toMatchObject([
        { texture: 'textures/tilesets/floor.png', name: 'Moss floor' },
      ]);
      const opened = await openPackDraft(memorySource(bytes), 'forest.lcpack');
      const plain = (x: PackDraft) => ({ ...x, assets: x.assets.map((a) => a.path).sort() });
      expect(plain(opened)).toEqual(plain(d));
      // The same draft gives the same bytes.
      const again = join(dir, 'again.lcpack');
      await writePackPlan(planPack(d, '0.14.0'), again);
      expect(new Uint8Array(await readFile(again))).toEqual(bytes);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('a new version copies unchanged images byte for byte and can be saved over the opened pack', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lc-draft-'));
    try {
      const file = join(dir, 'mini.lcpack');
      await writeFile(file, miniLcpack());
      const source = await openFileSource(file);
      const opened = await openPackDraft(source, 'mini.lcpack');
      await source.close();
      const [extra] = await imageFiles(dir, ['barrel_1x1.png']);
      let next = addFiles(opened, [{ file: extra ?? '', kind: 'objects' }]).draft;
      next = removeAssets(next, ['textures/objects/table_2x1.png']);
      next = { ...next, meta: { ...next.meta, version: bumpVersion(next.meta.version, 'minor') } };
      expect(diffPacks(opened, next)).toMatchObject({
        added: ['textures/objects/barrel_1x1.png'],
        removed: ['textures/objects/table_2x1.png'],
      });
      const before = memorySource(new Uint8Array(await readFile(file)));
      const oldEntries = await readZipIndex(before, 'old');
      await writePackPlan(planPack(next, '0.14.0'), file, file); // over the opened pack
      const after = memorySource(new Uint8Array(await readFile(file)));
      const newEntries = await readZipIndex(after, 'new');
      for (const path of ['textures/objects/crate_1x1.png', 'textures/walls/stone.png']) {
        const a = oldEntries.find((e) => e.path === path);
        const b = newEntries.find((e) => e.path === path);
        if (!a || !b) throw new Error(path);
        expect(await readEntry(after, b, 'new')).toEqual(await readEntry(before, a, 'old'));
      }
      const pack = await loadPack(after, 'mini.lcpack');
      expect(pack.info.version).toBe('1.1.0');
      expect(pack.textures.map((t) => t.path)).not.toContain('textures/objects/table_2x1.png');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('refuses DungeonDraft packs, and a missing user file with a clear message', async () => {
    await expect(openPackDraft(memorySource(miniPack()), 'mini.dungeondraft_pack')).rejects.toThrow(
      PackError,
    );
    await expect(openPackDraft(memorySource(miniPack()), 'mini.dungeondraft_pack')).rejects.toThrow(
      /DungeonDraft packs are read-only/,
    );
    const dir = await mkdtemp(join(tmpdir(), 'lc-draft-'));
    try {
      const d = addFiles(createDraft(meta), [
        { file: join(dir, 'gone.png'), kind: 'objects' },
      ]).draft;
      await expect(writePackPlan(planPack(d, '0.14.0'), join(dir, 'x.lcpack'))).rejects.toThrow(
        /Cannot read ".*gone\.png" for textures\/objects\/gone\.png/,
      );
      await expect(readFile(join(dir, 'x.lcpack.tmp'))).rejects.toThrow(); // no broken leftovers
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('PackDraft edge cases', () => {
  const base = () =>
    addFiles(createDraft(meta), [
      { file: '/a/a.png', kind: 'objects' },
      { file: '/a/b.png', kind: 'objects' },
    ]).draft;

  it('new drafts have defaults; metadata changes keep the rest', () => {
    expect(createDraft().meta).toEqual({
      id: '',
      name: '',
      version: '1.0.0',
      author: '',
      license: '',
    });
    const d = setMeta(base(), { license: 'CC0' });
    expect(d.meta).toEqual({ ...meta, license: 'CC0' });
    expect(d.assets).toEqual(base().assets);
  });

  it('takes the file name of Windows paths too (R-02: built on Windows, packs had no walls)', () => {
    expect(cleanName('C:\\Users\\me\\Pictures\\My Rock.png')).toBe('My Rock.png');
    const d = addFiles(createDraft(meta), [
      { file: 'C:\\Users\\me\\Pictures\\stone.png', kind: 'walls' },
    ]).draft;
    expect(d.assets.map((a) => a.path)).toEqual(['textures/walls/stone.png']);
    const roof = addRoofStyle(createDraft(meta), 'Slate', [
      'C:\\roof\\tiles.png',
      'C:\\roof\\edge.png',
    ]);
    if (typeof roof === 'string') throw new Error(roof);
    expect(roof.paths).toEqual(['textures/roofs/Slate/tiles.png', 'textures/roofs/Slate/edge.png']);
  });

  it('cleans file names and knows the kind of a path', () => {
    expect(cleanName('/x/My Rock (big)!.png')).toBe('My Rock (big)_.png');
    expect(kindOfPath('textures/objects/a.png')).toBe('objects');
    expect(kindOfPath('textures/strange/a.png')).toBe('other');
    expect(kindOfPath('cover.png')).toBeNull();
  });

  it('renaming refuses unknown assets and taken names; the same name changes nothing', () => {
    const d = base();
    expect(renameAsset(d, 'textures/objects/x.png', 'y.png')).toBe(
      'There is no asset "textures/objects/x.png".',
    );
    expect(renameAsset(d, 'textures/objects/a.png', 'b.png')).toBe(
      '"textures/objects/b.png" already exists.',
    );
    expect(renameAsset(d, 'textures/objects/a.png', 'a.png')).toBe(d);
  });

  it('moving to the same kind, empty tags and unknown tags change nothing', () => {
    const d = base();
    expect(setKind(d, ['textures/objects/a.png'], 'objects')).toBe(d);
    expect(tagAssets(d, ['textures/objects/a.png'], '  ')).toBe(d);
    expect(tagAssets(d, ['textures/objects/gone.png'], 'X')).toBe(d);
    expect(untagAssets(d, ['textures/objects/a.png'], 'Nope')).toBe(d);
    // Moving into a folder where the name is taken keeps both.
    const both = addFiles(d, [{ file: '/z/a.png', kind: 'terrain' }]).draft;
    expect(setKind(both, ['textures/terrain/a.png'], 'objects').assets.map((a) => a.path)).toEqual([
      'textures/objects/a.png',
      'textures/objects/b.png',
      'textures/objects/a_2.png',
    ]);
  });

  it('sets: an empty name is ignored, an empty list removes the set', () => {
    const d = setSet(base(), 'Forest', ['Trees']);
    expect(setSet(d, ' ', ['X'])).toBe(d);
    expect(setSet(d, 'Forest', []).sets).toEqual({});
  });

  it('definitions are replaced per texture and removed; the cover is replaced and removed', () => {
    let d = defineWall(base(), 'textures/objects/a.png');
    d = defineWall(d, 'textures/objects/a.png', '112233');
    expect(d.walls).toEqual([{ texture: 'textures/objects/a.png', color: '112233' }]);
    d = defineTileset(d, 'textures/objects/b.png', 'B', 'smart', 'ffffff');
    d = defineTileset(d, 'textures/objects/b.png', 'B2');
    expect(d.tilesets).toEqual([
      { texture: 'textures/objects/b.png', name: 'B2', type: 'normal', color: null },
    ]);
    d = removeDefinition(removeDefinition(d, 'textures/objects/a.png'), 'textures/objects/b.png');
    expect([d.walls, d.tilesets]).toEqual([[], []]);
    d = setCover(setCover(d, '/c/cover.JPG'), '/c/other.png');
    expect(d.cover).toBe('cover.png');
    expect(d.assets.filter((a) => a.path.startsWith('cover'))).toHaveLength(1);
    d = setCover(d, null);
    expect(d.cover).toBeNull();
    expect(d.assets.some((a) => a.path.startsWith('cover'))).toBe(false);
  });

  it('checkPack flags duplicates, unknown folders and dangling tags', () => {
    const d = base();
    const broken: PackDraft = {
      ...d,
      assets: [
        ...d.assets,
        d.assets[0] ?? { path: '', source: { type: 'file', file: '' } },
        {
          path: 'textures/strange/x.png',
          source: { type: 'file', file: '/x.png' },
        },
      ],
      tags: { Lost: ['textures/objects/nothing.png'] },
      walls: [{ texture: 'textures/walls/none.png', color: null }],
    };
    expect(checkPack(broken).map((p) => p.message)).toEqual([
      '"textures/objects/a.png" is in the pack twice.',
      '"textures/strange/x.png" is in an unknown folder; Lumencarta will not offer it.',
      'A wall uses "textures/walls/none.png", which is not in the pack.',
      'The tag "Lost" refers to "textures/objects/nothing.png", which is not in the pack.',
      'The pack has no cover image (shown in the packs panel).',
    ]);
  });

  it('writing an opened-pack entry without the pack file is a clear error', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lc-draft-'));
    try {
      await expect(
        writePackPlan(
          [{ path: 'textures/objects/a.png', type: 'pack', offset: 0, size: 4 }],
          join(dir, 'x.lcpack'),
        ),
      ).rejects.toThrow(/comes from the opened pack, but no pack file was given/);
      const short = join(dir, 'short.lcpack');
      await writeFile(short, new Uint8Array(2));
      await expect(
        writePackPlan(
          [{ path: 'textures/objects/a.png', type: 'pack', offset: 0, size: 4 }],
          join(dir, 'y.lcpack'),
          short,
        ),
      ).rejects.toThrow(/ended early/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
