import {
  applyInvocation,
  createBuiltinRegistry,
  createMap,
  NEW_MAP_DEFAULTS,
  sequentialIdGenerator,
  type MapState,
} from '@lumencarta/core';
import { buildLumencartaPack } from '@lumencarta/ddpack';
import { toFoundryScene } from '@lumencarta/export';
import { describe, expect, it } from 'vitest';
import { imageType, importLumencartaScene, type FoundryCalls } from '../scripts/import.mjs';

const registry = createBuiltinRegistry();
function run(state: MapState, type: string, params: unknown): MapState {
  const r = applyInvocation(registry, state, { type, params });
  if (!r.ok) throw new Error(`${type}: ${r.error.message}`);
  return r.state;
}
const rect = (x: number, y: number, width: number, height: number) => ({
  type: 'rectangle',
  x,
  y,
  width,
  height,
});

/** A two-storey house with a door, a light, stairs and an opening. */
function house(): MapState {
  let m = createMap(
    { ...NEW_MAP_DEFAULTS, widthCells: 12, heightCells: 8 },
    sequentialIdGenerator(),
  );
  m = run(m, 'room.add', { id: 'hall', layerId: 'id-3', shape: rect(1, 1, 8, 5) });
  m = run(m, 'door.place', { id: 'door', layerId: 'id-3', near: { x: 4, y: 1 } });
  m = run(m, 'light.add', { id: 'lamp', layerId: 'id-3', x: 1280, y: 768, range: 4 });
  m = run(m, 'floor.add', { id: 'up', layerId: 'up-main', name: 'Upper floor' });
  m = run(m, 'connection.add', {
    id: 'stairs',
    layerId: 'id-3',
    x: 6,
    y: 2,
    width: 1,
    height: 3,
    toFloor: 'up',
  });
  m = run(m, 'room.add', { id: 'loft', layerId: 'up-main', shape: rect(1, 1, 8, 5) });
  m = run(m, 'opening.add', { id: 'well', layerId: 'up-main', shape: rect(6, 2, 1, 3) });
  return m;
}

/** The element at an index, or a failed test. */
function at<T>(items: readonly T[], i: number): T {
  const item = items[i];
  if (item === undefined) throw new Error(`no item ${String(i)}`);
  return item;
}

interface Level {
  background: { src: string | null };
  foreground: { src: string | null };
}
const levelsOf = (scene: unknown) => (scene as { levels: Level[] }).levels;

const levelImage = (n: number) => Uint8Array.from({ length: 64 }, (_, i) => (i + n * 31) % 256);

/** A scene package as the app writes it: scene.json first, then one image per floor. */
function scenePackage(edit?: (file: Record<string, unknown>) => void) {
  const { file, images } = toFoundryScene(house(), { pixelsPerGrid: 100, app: '0.14.0' });
  const json = structuredClone(file) as unknown as Record<string, unknown>;
  edit?.(json);
  const bytes = buildLumencartaPack([
    { path: 'scene.json', bytes: new TextEncoder().encode(JSON.stringify(json)) },
    ...images.map((image, i) => ({ path: image.path, bytes: levelImage(i) })),
  ]);
  return { bytes, file };
}

/** A fake of the Foundry calls that records what it was asked to do. */
function fakeFoundry(existing: string[] = []) {
  const directories = new Set(existing);
  const uploads = new Map<string, Uint8Array>();
  const scenes: Record<string, unknown>[] = [];
  const log: string[] = [];
  const calls: FoundryCalls = {
    randomId: () => 'NewSceneId000001',
    directoryExists: (path) => Promise.resolve(directories.has(path)),
    createDirectory: (path) => {
      if (directories.has(path)) return Promise.reject(new Error(`EEXIST: ${path}`));
      const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
      if (parent && !directories.has(parent))
        return Promise.reject(new Error(`no parent folder ${parent}`));
      directories.add(path);
      log.push(`mkdir ${path}`);
      return Promise.resolve();
    },
    upload: (folder, name, bytes) => {
      if (!directories.has(folder)) return Promise.reject(new Error(`no folder ${folder}`));
      uploads.set(`${folder}/${name}`, bytes.slice());
      log.push(`upload ${folder}/${name}`);
      return Promise.resolve(`${folder}/${name}`);
    },
    createScene: (data) => {
      scenes.push(structuredClone(data));
      log.push('create scene');
      return Promise.resolve({ id: String(data['_id']), name: String(data['name']) });
    },
  };
  return { calls, directories, uploads, scenes, log };
}

describe('importLumencartaScene (ADR-0020) against a fake Foundry API', () => {
  it('uploads each level image to lumencarta/<id>/ and creates the scene with its documents', async () => {
    const { bytes, file } = scenePackage();
    const foundry = fakeFoundry();
    const result = await importLumencartaScene(bytes, 'house.lcscene', foundry.calls);

    expect(result).toEqual({
      id: 'NewSceneId000001',
      name: house().name,
      images: [
        'lumencarta/NewSceneId000001/levels-0.webp',
        'lumencarta/NewSceneId000001/levels-1.webp',
      ],
    });
    // Folders first, then the images, the scene last: no scene points to a missing image.
    expect(foundry.log).toEqual([
      'mkdir lumencarta',
      'mkdir lumencarta/NewSceneId000001',
      'upload lumencarta/NewSceneId000001/levels-0.webp',
      'upload lumencarta/NewSceneId000001/levels-1.webp',
      'create scene',
    ]);
    expect(foundry.uploads.get('lumencarta/NewSceneId000001/levels-0.webp')).toEqual(levelImage(0));
    expect(foundry.uploads.get('lumencarta/NewSceneId000001/levels-1.webp')).toEqual(levelImage(1));

    // The scene is scene.json with the new ID and the uploaded image paths – nothing else changed.
    const expected = structuredClone(file.scene) as Record<string, unknown> & {
      levels: { background: { src: string } }[];
    };
    expected.levels.forEach((level, i) => {
      level.background.src = `lumencarta/NewSceneId000001/levels-${String(i)}.webp`;
    });
    expect(foundry.scenes).toEqual([{ ...expected, _id: 'NewSceneId000001' }]);
    const created = foundry.scenes[0] as {
      walls: unknown[];
      regions: unknown[];
      lights: unknown[];
    };
    expect(created.walls.length).toBeGreaterThan(0);
    expect(created.regions).toHaveLength(2); // the stairs and the upper floor's surface
    expect(created.lights).toHaveLength(1);
  });

  it('reuses an existing lumencarta folder', async () => {
    const foundry = fakeFoundry(['lumencarta']);
    await importLumencartaScene(scenePackage().bytes, 'house.lcscene', foundry.calls);
    expect(foundry.log.filter((l) => l.startsWith('mkdir'))).toEqual([
      'mkdir lumencarta/NewSceneId000001',
    ]);
  });

  it('refuses broken scene files before it uploads or creates anything', async () => {
    const cases: [string, Uint8Array, string][] = [
      [
        'no scene.json',
        buildLumencartaPack([{ path: 'levels/0.webp', bytes: levelImage(0) }]),
        'house.lcscene: scene.json is missing; this is not a Lumencarta scene package.',
      ],
      [
        'not JSON',
        buildLumencartaPack([{ path: 'scene.json', bytes: new TextEncoder().encode('{') }]),
        'scene.json is not valid JSON.',
      ],
      [
        'another format',
        scenePackage((f) => (f['format'] = 'something-else')).bytes,
        'scene.json is not a Lumencarta scene.',
      ],
      [
        'no version',
        scenePackage((f) => (f['formatVersion'] = '1')).bytes,
        'scene.json has no valid format version.',
      ],
      [
        'a newer format',
        scenePackage((f) => (f['formatVersion'] = 2)).bytes,
        'made by a newer Lumencarta (scene format 2); update the Lumencarta Importer module.',
      ],
      [
        'no levels',
        scenePackage((f) => ((f['scene'] as Record<string, unknown>)['levels'] = [])).bytes,
        'scene.json has no levels.',
      ],
      [
        'a level that is not an object',
        scenePackage((f) => ((f['scene'] as Record<string, unknown>)['levels'] = [3])).bytes,
        'scene.json has a level that is not an object.',
      ],
      [
        'a missing image',
        scenePackage((f) => {
          at(levelsOf(f['scene']), 1).background.src = 'levels/7.webp';
        }).bytes,
        'the image levels/7.webp of level "Upper floor" is missing.',
      ],
    ];
    for (const [name, bytes, message] of cases) {
      const foundry = fakeFoundry();
      await expect(
        importLumencartaScene(bytes, 'house.lcscene', foundry.calls),
        name,
      ).rejects.toThrow(message);
      expect(foundry.log, name).toEqual([]);
    }
  });

  it('creates no scene when an upload fails', async () => {
    const foundry = fakeFoundry();
    foundry.calls.upload = () => Promise.reject(new Error('Uploading levels-0.webp failed.'));
    await expect(
      importLumencartaScene(scenePackage().bytes, 'house.lcscene', foundry.calls),
    ).rejects.toThrow('Uploading levels-0.webp failed.');
    expect(foundry.scenes).toEqual([]);
  });

  it('uploads an image used by two levels once and takes foreground images too', async () => {
    const foundry = fakeFoundry();
    const { bytes } = scenePackage((f) => {
      at(levelsOf(f['scene']), 1).foreground.src = 'levels/0.webp';
    });
    const result = await importLumencartaScene(bytes, 'house.lcscene', foundry.calls);
    expect(result.images).toHaveLength(2);
    const levels = levelsOf(foundry.scenes[0]);
    expect(at(levels, 1).foreground.src).toBe('lumencarta/NewSceneId000001/levels-0.webp');
    expect(at(levels, 0).foreground.src).toBeNull();
  });

  it('uploads PNG and WebP level images with their own type', () => {
    expect(imageType('levels-0.webp')).toBe('image/webp');
    expect(imageType('levels-0.png')).toBe('image/png');
    expect(imageType('LEVELS-0.PNG')).toBe('image/png');
  });
});
