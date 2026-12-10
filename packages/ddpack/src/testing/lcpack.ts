import { buildZip } from '../lcpack/zip';
import { encodePng, testImage } from './png';

const json = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));

/** A small Lumencarta pack (ADR-0018) with the same assets as the mini DungeonDraft pack. */
export function miniLcpack(id = 'lcmini01'): Uint8Array {
  return buildZip([
    {
      path: 'pack.json',
      bytes: json({
        format: 'lumencarta-pack',
        formatVersion: 1,
        id,
        name: 'Mini Lumencarta Pack',
        version: '1.0',
        author: 'Lumencarta tests',
        license: 'CC0-1.0',
      }),
    },
    {
      path: 'tags.json',
      bytes: json({
        tags: { Furniture: ['textures/objects/crate_1x1.png', 'textures/objects/table_2x1.png'] },
        sets: { Tavern: ['Furniture'] },
      }),
    },
    { path: 'data/walls/stone.json', bytes: json({ path: 'textures/walls/stone.png' }) },
    {
      path: 'data/tilesets/floor.json',
      bytes: json({ path: 'textures/tilesets/floor.png', name: 'Floor' }),
    },
    { path: 'textures/objects/crate_1x1.png', bytes: testImage(256, 256, [196, 140, 72]) },
    { path: 'textures/objects/table_2x1.png', bytes: testImage(512, 256, [120, 84, 52]) },
    { path: 'textures/walls/stone.png', bytes: testImage(64, 64, [128, 128, 128]) },
    { path: 'textures/tilesets/floor.png', bytes: testImage(64, 64, [140, 120, 90]) },
  ]);
}

/**
 * A tiny self-made Lumencarta pack with two floor patterns (marble, moss) and one object, for
 * tests of patterns as room floors and pack choices (phase 10).
 */
export function patternLcpack(id = 'lcpat001'): Uint8Array {
  return buildZip([
    {
      path: 'pack.json',
      bytes: json({
        format: 'lumencarta-pack',
        formatVersion: 1,
        id,
        name: 'Pattern Pack',
        version: '1.0',
        author: 'Lumencarta tests',
        license: 'CC0-1.0',
      }),
    },
    {
      path: 'textures/patterns/normal/marble_white.png',
      bytes: testImage(128, 128, [226, 222, 214]),
    },
    { path: 'textures/patterns/normal/moss_green.png', bytes: testImage(128, 128, [70, 120, 60]) },
    { path: 'textures/objects/urn_1x1.png', bytes: testImage(256, 256, [150, 110, 80]) },
  ]);
}

/**
 * A tiny self-made Lumencarta pack with a wall image that has no wall definition, and its end
 * cap: such walls are offered like in DungeonDraft (UI-6).
 */
export function wallLcpack(id = 'lcwal001'): Uint8Array {
  return buildZip([
    {
      path: 'pack.json',
      bytes: json({
        format: 'lumencarta-pack',
        formatVersion: 1,
        id,
        name: 'Wall Pack',
        version: '1.0',
        author: 'Lumencarta tests',
        license: 'CC0-1.0',
      }),
    },
    { path: 'textures/walls/Hedge_A.png', bytes: testImage(256, 64, [60, 110, 50]) },
    { path: 'textures/walls/Hedge_A_end.png', bytes: testImage(64, 64, [60, 110, 50]) },
  ]);
}

const WORDS = [
  'stone',
  'wooden',
  'iron',
  'old',
  'broken',
  'red',
  'blue',
  'green',
  'small',
  'large',
  'barrel',
  'crate',
  'table',
  'chair',
  'lantern',
  'statue',
  'rock',
  'bush',
  'tree',
  'chest',
];

/**
 * A generated Lumencarta pack with `count` small images (8 × 8 px, CC0: made here) named from
 * word pairs, in folders of 500, for load and search tests at scale (phase 9: 10,000 assets).
 */
export function largeLcpack(count: number, id = 'lcbig001'): Uint8Array {
  const pixel = (n: number): Uint8Array => {
    const rgba = new Uint8Array(8 * 8 * 4);
    for (let i = 0; i < 64; i++)
      rgba.set([(n * 37) % 256, (n * 91) % 256, (n * 13) % 256, 255], i * 4);
    return encodePng(8, 8, rgba);
  };
  const files: { path: string; bytes: Uint8Array }[] = [
    {
      path: 'pack.json',
      bytes: json({
        format: 'lumencarta-pack',
        formatVersion: 1,
        id,
        name: 'Generated test pack',
        version: '1',
        author: 'Lumencarta tests',
        license: 'CC0-1.0',
      }),
    },
  ];
  for (let n = 0; n < count; n++) {
    const a = WORDS[n % WORDS.length] ?? 'thing';
    const b = WORDS[Math.floor(n / WORDS.length) % WORDS.length] ?? 'thing';
    files.push({
      path: `textures/objects/set_${String(Math.floor(n / 500)).padStart(3, '0')}/${a}_${b}_${String(n)}.png`,
      bytes: pixel(n),
    });
  }
  return buildZip(files);
}
