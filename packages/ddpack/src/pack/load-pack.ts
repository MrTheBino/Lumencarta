import { z } from 'zod';
import type { ByteSource } from '../pck/byte-source';
import { PackError } from '../pck/errors';
import { readEntry, readPckIndex, type PckEntry } from '../pck/reader';
import { parseTolerantJson } from './tolerant-json';
import {
  ASSET_KINDS,
  type AssetKind,
  type PackContents,
  type PackInfo,
  type TextureEntry,
  type TilesetDefinition,
  type WallDefinition,
} from './types';

const IMAGE = /\.(png|webp|jpe?g)$/i;
const decoder = new TextDecoder('utf-8');

const packJsonSchema = z.looseObject({
  id: z.string().min(1),
  name: z.string().min(1),
  version: z.union([z.string(), z.number()]).transform(String),
  author: z.string().default(''),
  allow_3rd_party_mapping_software_to_read: z.boolean().optional(),
});

const tagsSchema = z.looseObject({
  tags: z.record(z.string(), z.array(z.string())).default({}),
  sets: z.record(z.string(), z.array(z.string())).default({}),
});

const wallSchema = z.looseObject({ path: z.string().min(1), color: z.string().optional() });
const tilesetSchema = z.looseObject({
  path: z.string().min(1),
  name: z.string().default(''),
  type: z.string().default('normal'),
  color: z.string().optional(),
});

/**
 * Reads a pack's metadata and texture list. Image data is not read.
 *
 * @throws PackError if the pack has no readable `pack.json`; problems in optional files become
 *   warnings so the rest of the pack still loads.
 */
export async function loadPack(source: ByteSource, fileName: string): Promise<PackContents> {
  const index = await readPckIndex(source, fileName);
  const packJsons = index.entries.filter((e) => /^packs\/[^/]+\/pack\.json$/.test(e.path));
  const packJson = packJsons[0];
  if (!packJson) {
    throw new PackError(
      'corrupt',
      fileName,
      'The pack has no pack.json (expected packs/<id>/pack.json).',
    );
  }
  if (packJsons.length > 1) {
    throw new PackError(
      'corrupt',
      fileName,
      `The pack contains ${packJsons.length} pack.json files; expected one.`,
    );
  }
  const folder = packJson.path.slice(0, -'pack.json'.length); // "packs/<id>/"
  const info = parsePackInfo(await readJson(source, packJson, fileName), fileName);
  const warnings: string[] = [];
  if (`packs/${info.id}/` !== folder) {
    warnings.push(`pack.json says ID "${info.id}" but lives in "${folder}".`);
  }

  const textures: TextureEntry[] = [];
  let tagsEntry: PckEntry | undefined;
  const wallEntries: PckEntry[] = [];
  const tilesetEntries: PckEntry[] = [];
  for (const entry of index.entries) {
    if (!entry.path.startsWith(folder)) continue;
    const rel = entry.path.slice(folder.length);
    if (rel.startsWith('textures/') && IMAGE.test(rel)) {
      textures.push({ path: rel, kind: kindOf(rel), entry });
    } else if (rel === 'data/default.dungeondraft_tags') {
      tagsEntry = entry;
    } else if (rel.startsWith('data/walls/') && rel.endsWith('.dungeondraft_wall')) {
      wallEntries.push(entry);
    } else if (rel.startsWith('data/tilesets/') && rel.endsWith('.dungeondraft_tileset')) {
      tilesetEntries.push(entry);
    }
  }

  let tags = new Map<string, readonly string[]>();
  let sets = new Map<string, readonly string[]>();
  if (tagsEntry) {
    try {
      const parsed = tagsSchema.parse(await readJson(source, tagsEntry, fileName));
      tags = new Map(Object.entries(parsed.tags));
      sets = new Map(Object.entries(parsed.sets));
    } catch (error) {
      warnings.push(`Tags file ignored: ${messageOf(error)}`);
    }
  }

  const walls: WallDefinition[] = [];
  for (const entry of wallEntries) {
    try {
      const w = wallSchema.parse(await readJson(source, entry, fileName));
      walls.push({
        file: entry.path.slice(folder.length),
        texture: w.path,
        color: w.color ?? null,
      });
    } catch (error) {
      warnings.push(`Wall definition ${entry.path} ignored: ${messageOf(error)}`);
    }
  }
  const tilesets: TilesetDefinition[] = [];
  for (const entry of tilesetEntries) {
    try {
      const t = tilesetSchema.parse(await readJson(source, entry, fileName));
      tilesets.push({
        file: entry.path.slice(folder.length),
        name: t.name,
        texture: t.path,
        type: t.type,
        color: t.color ?? null,
      });
    } catch (error) {
      warnings.push(`Tileset definition ${entry.path} ignored: ${messageOf(error)}`);
    }
  }

  return { fileName, info, textures, tags, sets, walls, tilesets, warnings };
}

function parsePackInfo(raw: unknown, fileName: string): PackInfo {
  const parsed = packJsonSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('; ');
    throw new PackError('corrupt', fileName, `pack.json is invalid: ${details}`);
  }
  const p = parsed.data;
  return {
    id: p.id,
    name: p.name,
    version: p.version,
    author: p.author,
    allowThirdParty: p.allow_3rd_party_mapping_software_to_read ?? null,
  };
}

async function readJson(source: ByteSource, entry: PckEntry, fileName: string): Promise<unknown> {
  const text = decoder.decode(await readEntry(source, entry, fileName));
  try {
    return parseTolerantJson(text);
  } catch (error) {
    throw new PackError(
      'corrupt',
      fileName,
      `${entry.path} is not valid JSON: ${messageOf(error)}`,
    );
  }
}

function kindOf(rel: string): AssetKind {
  const folder = rel.split('/')[1] ?? '';
  return (ASSET_KINDS as readonly string[]).includes(folder) ? (folder as AssetKind) : 'other';
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
