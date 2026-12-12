import { memorySource } from '../pck/byte-source';
import type { PackFile } from '../pack/library';
import { encodePng, testImage } from './png';
import { buildPck, type PackFile as PckFile } from './build-pack';

export interface MiniPackOptions {
  readonly id?: string;
  readonly name?: string;
  readonly author?: string;
  readonly allow?: boolean;
  /** Raw pack.json text, overriding the generated one. */
  readonly packJson?: string;
  /** Raw tags file text, overriding the generated one. */
  readonly tags?: string;
  readonly extra?: readonly PckFile[];
}

/**
 * A colourable object of mixed colours (phase 17): a red cushion (pure red, darker at the left) in
 * a brown wooden frame, 256 × 256.
 */
export function cushionImage(): Uint8Array {
  const n = 256;
  const px = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const frame = x < 48 || y < 48 || x >= n - 48 || y >= n - 48;
      px.set(frame ? [140, 92, 50, 255] : [x < n / 2 ? 120 : 220, 0, 0, 255], (y * n + x) * 4);
    }
  return encodePng(n, n, px);
}

/**
 * Self-made test pack in DungeonDraft layout (no purchased content). Images are generated:
 * crate 256×256 (1×1 cell), table 512×256 (2×1), barrel 200×200 (a non-256 creator size).
 */
export function miniPack(options: MiniPackOptions = {}): Uint8Array {
  const id = options.id ?? 'mini0001';
  const base = `packs/${id}`;
  const packJson =
    options.packJson ??
    JSON.stringify({
      name: options.name ?? 'Mini Pack',
      id,
      version: '1.0',
      author: options.author ?? 'Lumencarta tests',
      ...(options.allow !== undefined && {
        allow_3rd_party_mapping_software_to_read: options.allow,
      }),
    });
  // Trailing comma and CRLF on purpose: both occur in real packs (docs/behavior).
  const tags =
    options.tags ??
    '{\r\n  "tags": {\r\n    "Furniture": ["textures/objects/crate_1x1.png", "textures/objects/table_2x1.png",],\r\n    "Clutter": ["textures/objects/crate_1x1.png"]\r\n  },\r\n  "sets": { "Tavern": ["Furniture", "Clutter",] }\r\n}';
  return buildPck([
    { path: `packs/${id}.json`, data: packJson },
    { path: `${base}/pack.json`, data: packJson },
    { path: `${base}/data/default.dungeondraft_tags`, data: tags },
    {
      path: `${base}/data/walls/stone.dungeondraft_wall`,
      data: '{"path":"textures/walls/stone.png","color":"ffffff"}',
    },
    {
      path: `${base}/data/tilesets/floor.dungeondraft_tileset`,
      data: '{"path":"textures/tilesets/floor.png","name":"Floor","type":"normal"}',
    },
    { path: `${base}/textures/objects/crate_1x1.png`, data: testImage(256, 256, [196, 140, 72]) },
    { path: `${base}/textures/objects/table_2x1.png`, data: testImage(512, 256, [120, 84, 52]) },
    { path: `${base}/textures/objects/Barrel.WEBP`, data: testImage(200, 200, [90, 120, 150]) },
    // Mostly transparent like many pack terrain textures; DungeonDraft ignores the alpha (measured).
    { path: `${base}/textures/terrain/grass.png`, data: testImage(64, 64, [90, 160, 60], 48) },
    { path: `${base}/textures/walls/stone.png`, data: testImage(64, 64, [128, 128, 128]) },
    { path: `${base}/textures/portals/door.png`, data: testImage(64, 64, [128, 128, 128]) },
    { path: `${base}/textures/unknownfolder/thing.png`, data: testImage(64, 64, [128, 128, 128]) },
    { path: `${base}/textures/objects/readme.txt`, data: 'not an image' },
    ...(options.extra ?? []),
  ]);
}

/**
 * A pack with colourable images (phase 17): a mixed cushion with the tag "Colorable", and a brown
 * box whose colour fits the red rule (green and blue nearly equal) but which is not colourable.
 * Its terrain texture is see-through, in half of it completely (phase 18).
 */
export function colorPack(overrides?: Record<string, unknown>): Uint8Array {
  const base = 'packs/color001';
  return buildPck([
    {
      path: `${base}/pack.json`,
      data: JSON.stringify({
        name: 'Colour Pack',
        id: 'color001',
        version: '1.0',
        author: 'Lumencarta tests',
        ...(overrides && { custom_color_overrides: overrides }),
      }),
    },
    {
      path: `${base}/data/default.dungeondraft_tags`,
      data: '{"tags":{"Colorable":["textures/objects/cushion_1x1.png"]},"sets":{}}',
    },
    {
      path: `${base}/data/tilesets/simple.dungeondraft_tileset`,
      data: '{"path":"textures/tilesets/simple.png","name":"Simple","type":"custom_color"}',
    },
    { path: `${base}/textures/objects/cushion_1x1.png`, data: cushionImage() },
    { path: `${base}/textures/objects/box_1x1.png`, data: testImage(256, 256, [150, 80, 76]) },
    {
      path: `${base}/textures/patterns/colorable/carpet.png`,
      data: testImage(64, 64, [200, 0, 0]),
    },
    { path: `${base}/textures/tilesets/simple.png`, data: testImage(64, 64, [200, 0, 0]) },
    { path: `${base}/textures/terrain/faint.png`, data: encodePng(64, 64, faintTerrain()) },
  ]);
}

/** The pixels of the see-through terrain texture: 64 × 64, alpha 0 on the left, 48 on the right. */
export function faintTerrain(): Uint8Array {
  const px = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++)
      px.set([60 + x * 2, 200 - y, 20 + ((x * y) % 64), x < 32 ? 0 : 48], (y * 64 + x) * 4);
  return px;
}

export function packFile(fileName: string, bytes: Uint8Array): PackFile {
  return { fileName, open: () => Promise.resolve(memorySource(bytes)) };
}
