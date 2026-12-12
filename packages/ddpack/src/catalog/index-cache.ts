import { z } from 'zod';
import type { PackContents } from '../pack/types';

/** Bump when the cached shape changes; old cache entries are then ignored and rebuilt. */
export const INDEX_CACHE_VERSION = 2;

/** Stores the parsed contents of packs so a warm start does not reread the pack files. */
export interface IndexCache {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

const cachedSchema = z.object({
  cacheVersion: z.literal(INDEX_CACHE_VERSION),
  fileName: z.string(),
  folder: z.string(),
  info: z.object({
    id: z.string(),
    name: z.string(),
    version: z.string(),
    author: z.string(),
    allowThirdParty: z.boolean().nullable(),
  }),
  textures: z.array(z.tuple([z.string(), z.string(), z.number(), z.number()])),
  tags: z.array(z.tuple([z.string(), z.array(z.string())])),
  sets: z.array(z.tuple([z.string(), z.array(z.string())])),
  walls: z.array(z.object({ file: z.string(), texture: z.string(), color: z.string().nullable() })),
  tilesets: z.array(
    z.object({
      file: z.string(),
      name: z.string(),
      texture: z.string(),
      type: z.string(),
      color: z.string().nullable(),
    }),
  ),
  colorLimits: z
    .object({ minRedness: z.number(), minSaturation: z.number(), redTolerance: z.number() })
    .optional(),
  warnings: z.array(z.string()),
});

/** Compact JSON form of a pack's contents (textures as tuples to keep large packs small). */
export function serializePackContents(pack: PackContents): string {
  return JSON.stringify({
    cacheVersion: INDEX_CACHE_VERSION,
    fileName: pack.fileName,
    folder: packFolderOf(pack),
    info: pack.info,
    textures: pack.textures.map((t) => [t.path, t.kind, t.entry.offset, t.entry.size]),
    tags: [...pack.tags],
    sets: [...pack.sets],
    walls: pack.walls,
    tilesets: pack.tilesets,
    colorLimits: pack.colorLimits,
    warnings: pack.warnings,
  });
}

/** Restores cached contents; `null` if the text is not a valid cache entry of this version. */
export function parsePackContents(text: string): PackContents | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = cachedSchema.safeParse(raw);
  if (!parsed.success) return null;
  const c = parsed.data;
  const folder = c.folder;
  return {
    fileName: c.fileName,
    info: c.info,
    textures: c.textures.map(([path, kind, offset, size]) => ({
      path,
      kind: kind as PackContents['textures'][number]['kind'],
      entry: { path: `${folder}${path}`, offset, size },
    })),
    tags: new Map(c.tags),
    sets: new Map(c.sets),
    walls: c.walls,
    tilesets: c.tilesets,
    ...(c.colorLimits && { colorLimits: c.colorLimits }),
    warnings: c.warnings,
  };
}

/** The `packs/<folder>/` prefix of a pack's entries. */
function packFolderOf(pack: PackContents): string {
  const first = pack.textures[0];
  return first
    ? first.entry.path.slice(0, first.entry.path.length - first.path.length)
    : `packs/${pack.info.id}/`;
}
