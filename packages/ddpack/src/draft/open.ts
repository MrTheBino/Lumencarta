import { z } from 'zod';
import { readZipIndex } from '../lcpack/zip';
import { loadPack } from '../pack/load-pack';
import { parseTolerantJson } from '../pack/tolerant-json';
import type { ByteSource } from '../pck/byte-source';
import { PackError } from '../pck/errors';
import { readEntry } from '../pck/reader';
import { createDraft, type DraftAsset, type PackDraft } from './draft';

const extraSchema = z.looseObject({
  license: z.string().default(''),
  description: z.string().optional(),
  homepage: z.string().optional(),
  cover: z.string().optional(),
});

/** Files the editor writes itself; they are made from the draft again when saving. */
const GENERATED = /^(pack\.json|tags\.json|data\/(walls|tilesets)\/.+\.json)$/;

/**
 * Opens a Lumencarta pack (`.lcpack`) as a draft (ADR-0022): every file keeps its place in the old
 * pack as its source, so saving copies unchanged files byte for byte. DungeonDraft packs are
 * refused: they are read-only in Lumencarta and are never converted (CLAUDE.md).
 */
export async function openPackDraft(source: ByteSource, fileName: string): Promise<PackDraft> {
  const magic = source.size >= 4 ? await source.read(0, 4) : new Uint8Array();
  if (!(magic[0] === 0x50 && magic[1] === 0x4b))
    throw new PackError(
      'not_a_pack',
      fileName,
      'Only Lumencarta packs (.lcpack) can be edited. DungeonDraft packs are read-only in Lumencarta and cannot be opened in the pack editor.',
    );
  const pack = await loadPack(source, fileName);
  const entries = await readZipIndex(source, fileName);
  const packJson = entries.find((e) => e.path === 'pack.json');
  const raw = packJson
    ? extraSchema.parse(
        parseTolerantJson(new TextDecoder().decode(await readEntry(source, packJson, fileName))),
      )
    : extraSchema.parse({});
  const assets: DraftAsset[] = entries
    .filter((e) => !GENERATED.test(e.path) && !e.path.endsWith('/'))
    .map((e) => ({ path: e.path, source: { type: 'pack', offset: e.offset, size: e.size } }));
  const known = new Set(assets.map((a) => a.path));
  const draft = createDraft({
    id: pack.info.id,
    name: pack.info.name,
    version: pack.info.version,
    author: pack.info.author,
    license: raw.license,
    ...(raw.description !== undefined && { description: raw.description }),
    ...(raw.homepage !== undefined && { homepage: raw.homepage }),
  });
  return {
    ...draft,
    assets,
    cover: raw.cover !== undefined && known.has(raw.cover) ? raw.cover : null,
    tags: Object.fromEntries([...pack.tags].map(([t, ps]) => [t, [...ps]])),
    sets: Object.fromEntries([...pack.sets].map(([s, ts]) => [s, [...ts]])),
    walls: pack.walls.map((w) => ({ texture: w.texture, color: w.color })),
    tilesets: pack.tilesets.map((t) => ({
      texture: t.texture,
      name: t.name,
      type: t.type,
      color: t.color,
    })),
  };
}
