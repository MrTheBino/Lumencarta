import { z } from 'zod';
import type { ByteSource } from '../pck/byte-source';
import { PackError } from '../pck/errors';
import { readEntry, readPckIndex, type PckEntry } from '../pck/reader';
import { checkLocalHeader, readZipIndex } from '../lcpack/zip';
import { parseTolerantJson } from './tolerant-json';
import {
  ASSET_KINDS,
  type AssetKind,
  type ColorLimits,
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

/** Tolerant: a broken value only means that the default limits apply. */
const colorOverridesSchema = z.looseObject({
  custom_color_overrides: z.looseObject({
    enabled: z.literal(true),
    min_redness: z.number().min(0).max(1),
    min_saturation: z.number().min(0).max(1),
    red_tolerance: z.number().min(0).max(1),
  }),
});

/** A pack's `custom_color_overrides`, if it has them and they are switched on. */
function colorLimitsOf(packJson: unknown): ColorLimits | undefined {
  const parsed = colorOverridesSchema.safeParse(packJson);
  if (!parsed.success) return undefined;
  const o = parsed.data.custom_color_overrides;
  return {
    minRedness: o.min_redness,
    minSaturation: o.min_saturation,
    redTolerance: o.red_tolerance,
  };
}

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
  // A Lumencarta pack is a zip ("PK"); a DungeonDraft pack a Godot PCK ("GDPC").
  if (source.size >= 4) {
    const magic = await source.read(0, 4);
    if (magic[0] === 0x50 && magic[1] === 0x4b) return loadLumencartaPack(source, fileName);
  }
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
  const packJsonData = await readJson(source, packJson, fileName);
  const info = parsePackInfo(packJsonData, fileName);
  const colorLimits = colorLimitsOf(packJsonData);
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

  return {
    fileName,
    info,
    textures,
    tags,
    sets,
    walls,
    tilesets,
    ...(colorLimits && { colorLimits }),
    warnings,
  };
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

const lcpackJsonSchema = z.looseObject({
  format: z.literal('lumencarta-pack', {
    error: 'pack.json must say "format": "lumencarta-pack"',
  }),
  formatVersion: z.literal(1, { error: 'This Lumencarta reads pack format 1 only.' }),
  id: z.string().min(1),
  name: z.string().min(1),
  version: z.union([z.string(), z.number()]).transform(String),
  author: z.string().default(''),
  license: z.string().default(''),
});

/**
 * A Lumencarta pack (`.lcpack`, ADR-0018): `pack.json`, images under `textures/<kind>/`,
 * optional `tags.json` (tags and sets like DungeonDraft's), `data/walls/*.json` and
 * `data/tilesets/*.json` (as DungeonDraft's wall and tileset definitions).
 */
async function loadLumencartaPack(source: ByteSource, fileName: string): Promise<PackContents> {
  const entries = await readZipIndex(source, fileName);
  const packJson = entries.find((e) => e.path === 'pack.json');
  if (!packJson)
    throw new PackError('corrupt', fileName, 'The Lumencarta pack has no pack.json at its top.');
  await checkLocalHeader(source, packJson, fileName);
  const parsed = lcpackJsonSchema.safeParse(await readJson(source, packJson, fileName));
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('; ');
    throw new PackError('corrupt', fileName, `pack.json is invalid: ${details}`);
  }
  const p = parsed.data;
  const info: PackInfo = {
    id: p.id,
    name: p.name,
    version: p.version,
    author: p.author,
    allowThirdParty: true,
  };
  const warnings: string[] = [];
  const textures: TextureEntry[] = [];
  let tags = new Map<string, readonly string[]>();
  let sets = new Map<string, readonly string[]>();
  const walls: WallDefinition[] = [];
  const tilesets: TilesetDefinition[] = [];
  for (const entry of entries) {
    const rel = entry.path;
    if (rel.startsWith('textures/') && IMAGE.test(rel))
      textures.push({ path: rel, kind: kindOf(rel), entry });
  }
  const tagsEntry = entries.find((e) => e.path === 'tags.json');
  if (tagsEntry) {
    try {
      const t = tagsSchema.parse(await readJson(source, tagsEntry, fileName));
      tags = new Map(Object.entries(t.tags));
      sets = new Map(Object.entries(t.sets));
    } catch (error) {
      warnings.push(`tags.json ignored: ${messageOf(error)}`);
    }
  }
  for (const entry of entries) {
    try {
      if (entry.path.startsWith('data/walls/') && entry.path.endsWith('.json')) {
        const w = wallSchema.parse(await readJson(source, entry, fileName));
        walls.push({ file: entry.path, texture: w.path, color: w.color ?? null });
      } else if (entry.path.startsWith('data/tilesets/') && entry.path.endsWith('.json')) {
        const t = tilesetSchema.parse(await readJson(source, entry, fileName));
        tilesets.push({
          file: entry.path,
          name: t.name,
          texture: t.path,
          type: t.type,
          color: t.color ?? null,
        });
      }
    } catch (error) {
      warnings.push(`${entry.path} ignored: ${messageOf(error)}`);
    }
  }
  return { fileName, info, textures, tags, sets, walls, tilesets, warnings };
}
