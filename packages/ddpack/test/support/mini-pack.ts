import { memorySource } from '../../src/pck/byte-source';
import type { PackFile } from '../../src/pack/library';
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

/** Self-made test pack in DungeonDraft layout (no purchased content). */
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
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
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
    { path: `${base}/textures/objects/crate_1x1.png`, data: png },
    { path: `${base}/textures/objects/table_2x1.png`, data: png },
    { path: `${base}/textures/objects/Barrel.WEBP`, data: png },
    { path: `${base}/textures/terrain/grass.png`, data: png },
    { path: `${base}/textures/walls/stone.png`, data: png },
    { path: `${base}/textures/portals/door.png`, data: png },
    { path: `${base}/textures/unknownfolder/thing.png`, data: png },
    { path: `${base}/textures/objects/readme.txt`, data: 'not an image' },
    ...(options.extra ?? []),
  ]);
}

export function packFile(fileName: string, bytes: Uint8Array): PackFile {
  return { fileName, open: () => Promise.resolve(memorySource(bytes)) };
}
