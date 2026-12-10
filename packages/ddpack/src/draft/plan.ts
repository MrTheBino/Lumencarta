import { byCode } from './draft';
import { baseName, type AssetSource, type PackDraft } from './draft';

/** One file of the pack to write, in order (ADR-0022). */
export type PlannedFile =
  | { readonly path: string; readonly type: 'bytes'; readonly bytes: Uint8Array }
  | ({ readonly path: string } & AssetSource);

const encoder = new TextEncoder();
const json = (value: unknown) => encoder.encode(`${JSON.stringify(value, null, 2)}\n`);

/** A definition file name from its texture: `textures/walls/stone.png` → `stone.json`. */
const defName = (texture: string) => `${baseName(texture).replace(/\.[a-z]+$/i, '')}.json`;

/**
 * The exact file list of the pack: `pack.json` first, then the generated files (`tags.json`,
 * `data/walls/…`, `data/tilesets/…`), then every asset sorted by path. Writing it (Node or Rust)
 * gives the same bytes for the same draft. `app` is the Lumencarta version written into pack.json.
 */
export function planPack(draft: PackDraft, app: string): PlannedFile[] {
  const m = draft.meta;
  const packJson = {
    format: 'lumencarta-pack',
    formatVersion: 1,
    id: m.id,
    name: m.name,
    version: m.version,
    author: m.author,
    license: m.license,
    ...(m.description !== undefined && m.description !== '' && { description: m.description }),
    ...(m.homepage !== undefined && m.homepage !== '' && { homepage: m.homepage }),
    ...(draft.cover !== null && { cover: draft.cover }),
    lumencarta: app,
  };
  const files: PlannedFile[] = [{ path: 'pack.json', type: 'bytes', bytes: json(packJson) }];
  const sorted = <T>(o: Readonly<Record<string, T>>) =>
    Object.fromEntries(Object.entries(o).sort(([a], [b]) => byCode(a, b)));
  if (Object.keys(draft.tags).length > 0 || Object.keys(draft.sets).length > 0)
    files.push({
      path: 'tags.json',
      type: 'bytes',
      bytes: json({ tags: sorted(draft.tags), sets: sorted(draft.sets) }),
    });
  const defs: PlannedFile[] = [];
  for (const w of draft.walls)
    defs.push({
      path: `data/walls/${defName(w.texture)}`,
      type: 'bytes',
      bytes: json({ path: w.texture, ...(w.color !== null && { color: w.color }) }),
    });
  for (const t of draft.tilesets)
    defs.push({
      path: `data/tilesets/${defName(t.texture)}`,
      type: 'bytes',
      bytes: json({
        path: t.texture,
        name: t.name,
        type: t.type,
        ...(t.color !== null && { color: t.color }),
      }),
    });
  files.push(...defs.sort((a, b) => byCode(a.path, b.path)));
  for (const a of [...draft.assets].sort((a, b) => byCode(a.path, b.path)))
    files.push({ path: a.path, ...a.source });
  return files;
}
