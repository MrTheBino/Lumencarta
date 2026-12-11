/**
 * The pack being edited (ADR-0022): metadata, assets with their sources, tags, sets, wall and
 * tileset definitions. Pure data and pure functions; no image bytes, no file access. Every edit
 * returns a new draft (the editor keeps the old ones for undo).
 */
import { ROOF_PARTS, type RoofPart } from '../pack/roof-styles';
import { ASSET_KINDS, type AssetKind } from '../pack/types';

export interface PackMeta {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly author: string;
  readonly license: string;
  readonly description?: string | undefined;
  readonly homepage?: string | undefined;
}

/** Where an asset's bytes come from: a file the user chose, or an entry of the opened pack. */
export type AssetSource =
  | { readonly type: 'file'; readonly file: string }
  | { readonly type: 'pack'; readonly offset: number; readonly size: number };

export interface DraftAsset {
  /** Path in the pack, e.g. `textures/objects/crate_1x1.png` (maps refer to it). */
  readonly path: string;
  readonly source: AssetSource;
}

export interface DraftWall {
  /** The texture's path in the pack. */
  readonly texture: string;
  readonly color: string | null;
}

export interface DraftTileset {
  readonly texture: string;
  readonly name: string;
  readonly type: string;
  readonly color: string | null;
}

export interface PackDraft {
  readonly meta: PackMeta;
  /** Images and other files of the pack (not the generated pack.json, tags.json and data files). */
  readonly assets: readonly DraftAsset[];
  /** The cover image's path among the assets, or null. */
  readonly cover: string | null;
  /** Tag → asset paths. */
  readonly tags: Readonly<Record<string, readonly string[]>>;
  /** Set → tags. */
  readonly sets: Readonly<Record<string, readonly string[]>>;
  readonly walls: readonly DraftWall[];
  readonly tilesets: readonly DraftTileset[];
}

/** The kinds an artist sorts images into (the folders under `textures/`). */
export const DRAFT_KINDS = [
  'objects',
  'walls',
  'tilesets',
  'patterns',
  'terrain',
  'paths',
  'portals',
  'lights',
] as const satisfies readonly AssetKind[];
export type DraftKind = (typeof DRAFT_KINDS)[number];

export const IMAGE_FILE = /\.(png|webp|jpe?g)$/i;
/** Pack IDs for sharing: lowercase words with dashes, e.g. `mira-dark-forest` (Q-098). */
export const PACK_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The kind of an asset path (`textures/<kind>/…`), or null for other files. */
export function kindOfPath(path: string): AssetKind | null {
  const [top, folder] = path.split('/');
  if (top !== 'textures' || folder === undefined) return null;
  return (ASSET_KINDS as readonly string[]).includes(folder) ? (folder as AssetKind) : 'other';
}

/**
 * Orders strings by their UTF-16 code units, the same in every locale and like Rust's byte order
 * for the ASCII paths of packs (planPack must give the same bytes everywhere).
 */
export const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * A path's last part, after the last slash or backslash: the user's files come with the system's
 * separator (Windows: `C:\Users\…\stone.png`), pack paths with `/` (R-02).
 */
export const baseName = (path: string): string => path.split(/[\\/]/).pop() ?? path;

/** `text` as lowercase words with dashes. */
export function slug(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** The ID the editor suggests from author and name (Q-098), e.g. `mira-dark-forest`. */
export function suggestId(author: string, name: string): string {
  return [slug(author), slug(name)].filter(Boolean).join('-');
}

/** A version raised by one step: "1.2.3" → patch "1.2.4", minor "1.3.0", major "2.0.0". */
export function bumpVersion(version: string, step: 'patch' | 'minor' | 'major'): string {
  const [a = 0, b = 0, c = 0] = version.split('.').map((v) => Number.parseInt(v, 10) || 0);
  if (step === 'major') return `${String(a + 1)}.0.0`;
  if (step === 'minor') return `${String(a)}.${String(b + 1)}.0`;
  return `${String(a)}.${String(b)}.${String(c + 1)}`;
}

export function createDraft(meta: Partial<PackMeta> = {}): PackDraft {
  return {
    meta: {
      id: meta.id ?? '',
      name: meta.name ?? '',
      version: meta.version ?? '1.0.0',
      author: meta.author ?? '',
      license: meta.license ?? '',
      ...(meta.description !== undefined && { description: meta.description }),
      ...(meta.homepage !== undefined && { homepage: meta.homepage }),
    },
    assets: [],
    cover: null,
    tags: {},
    sets: {},
    walls: [],
    tilesets: [],
  };
}

export function setMeta(draft: PackDraft, change: Partial<PackMeta>): PackDraft {
  const meta = { ...draft.meta, ...change };
  return { ...draft, meta };
}

/** A path that is not used yet: `name.png`, else `name_2.png`, `name_3.png`, … */
function freePath(taken: ReadonlySet<string>, folder: string, name: string): string {
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  let path = `${folder}/${name}`;
  for (let n = 2; taken.has(path); n++) path = `${folder}/${stem}_${String(n)}${ext}`;
  return path;
}

/** Keeps characters that are safe in file names inside a pack. */
export function cleanName(name: string): string {
  return baseName(name).replace(/[^A-Za-z0-9 _.()-]/g, '_');
}

/** Adds files the user chose as assets of a kind; returns the draft and the paths they got. */
export function addFiles(
  draft: PackDraft,
  files: readonly { readonly file: string; readonly kind: DraftKind }[],
): { draft: PackDraft; paths: string[] } {
  const taken = new Set(draft.assets.map((a) => a.path));
  const added: DraftAsset[] = [];
  for (const f of files) {
    const path = freePath(taken, `textures/${f.kind}`, cleanName(f.file));
    taken.add(path);
    added.push({ path, source: { type: 'file', file: f.file } });
  }
  return {
    draft: { ...draft, assets: [...draft.assets, ...added] },
    paths: added.map((a) => a.path),
  };
}

/** Replaces asset paths everywhere they are referred to (tags, walls, tilesets, cover). */
function renamePaths(draft: PackDraft, moves: ReadonlyMap<string, string>): PackDraft {
  const to = (p: string) => moves.get(p) ?? p;
  return {
    ...draft,
    assets: draft.assets.map((a) => ({ ...a, path: to(a.path) })),
    cover: draft.cover === null ? null : to(draft.cover),
    tags: Object.fromEntries(Object.entries(draft.tags).map(([t, ps]) => [t, ps.map(to)])),
    walls: draft.walls.map((w) => ({ ...w, texture: to(w.texture) })),
    tilesets: draft.tilesets.map((t) => ({ ...t, texture: to(t.texture) })),
  };
}

/** Removes assets and every reference to them (tags, definitions, cover). */
export function removeAssets(draft: PackDraft, paths: readonly string[]): PackDraft {
  const gone = new Set(paths);
  return {
    ...draft,
    assets: draft.assets.filter((a) => !gone.has(a.path)),
    cover: draft.cover !== null && gone.has(draft.cover) ? null : draft.cover,
    tags: Object.fromEntries(
      Object.entries(draft.tags)
        .map(([t, ps]) => [t, ps.filter((p) => !gone.has(p))] as const)
        .filter(([, ps]) => ps.length > 0),
    ),
    walls: draft.walls.filter((w) => !gone.has(w.texture)),
    tilesets: draft.tilesets.filter((t) => !gone.has(t.texture)),
  };
}

/** Renames an asset (its file name; the folder stays). Fails when the name is taken. */
export function renameAsset(draft: PackDraft, path: string, name: string): PackDraft | string {
  if (!draft.assets.some((a) => a.path === path)) return `There is no asset "${path}".`;
  const folder = path.slice(0, path.lastIndexOf('/'));
  const next = `${folder}/${cleanName(name)}`;
  if (next === path) return draft;
  if (draft.assets.some((a) => a.path === next)) return `"${next}" already exists.`;
  return renamePaths(draft, new Map([[path, next]]));
}

/** Moves assets into another kind (folder); names are kept, made unique when needed. */
export function setKind(draft: PackDraft, paths: readonly string[], kind: DraftKind): PackDraft {
  const moving = new Set(paths);
  const taken = new Set(draft.assets.filter((a) => !moving.has(a.path)).map((a) => a.path));
  const moves = new Map<string, string>();
  for (const a of draft.assets) {
    if (!moving.has(a.path) || kindOfPath(a.path) === kind) continue;
    const to = freePath(taken, `textures/${kind}`, baseName(a.path));
    taken.add(to);
    moves.set(a.path, to);
  }
  return moves.size === 0 ? draft : renamePaths(draft, moves);
}

export function tagAssets(draft: PackDraft, paths: readonly string[], tag: string): PackDraft {
  const name = tag.trim();
  if (name === '') return draft;
  const current = draft.tags[name] ?? [];
  const known = new Set(draft.assets.map((a) => a.path));
  const added = paths.filter((p) => known.has(p) && !current.includes(p));
  if (added.length === 0) return draft;
  return { ...draft, tags: { ...draft.tags, [name]: [...current, ...added].sort(byCode) } };
}

export function untagAssets(draft: PackDraft, paths: readonly string[], tag: string): PackDraft {
  const current = draft.tags[tag];
  if (!current) return draft;
  const left = current.filter((p) => !paths.includes(p));
  const rest = Object.fromEntries(Object.entries(draft.tags).filter(([t]) => t !== tag));
  return { ...draft, tags: left.length > 0 ? { ...rest, [tag]: left } : rest };
}

/** Sets the tags of a set (an empty list removes the set). */
export function setSet(draft: PackDraft, set: string, tags: readonly string[]): PackDraft {
  const name = set.trim();
  if (name === '') return draft;
  const rest = Object.fromEntries(Object.entries(draft.sets).filter(([s]) => s !== name));
  return { ...draft, sets: tags.length > 0 ? { ...rest, [name]: [...tags] } : rest };
}

/** Defines (or redefines) a wall made from an asset texture. */
export function defineWall(
  draft: PackDraft,
  texture: string,
  color: string | null = null,
): PackDraft {
  return {
    ...draft,
    walls: [...draft.walls.filter((w) => w.texture !== texture), { texture, color }],
  };
}

/** Defines (or redefines) a floor tileset made from an asset texture. */
export function defineTileset(
  draft: PackDraft,
  texture: string,
  name: string,
  type = 'normal',
  color: string | null = null,
): PackDraft {
  return {
    ...draft,
    tilesets: [
      ...draft.tilesets.filter((t) => t.texture !== texture),
      { texture, name, type, color },
    ],
  };
}

export function removeDefinition(draft: PackDraft, texture: string): PackDraft {
  return {
    ...draft,
    walls: draft.walls.filter((w) => w.texture !== texture),
    tilesets: draft.tilesets.filter((t) => t.texture !== texture),
  };
}

/** Sets the cover from a user file (stored as `cover.<ext>`), or removes it. */
export function setCover(draft: PackDraft, file: string | null): PackDraft {
  const assets = draft.assets.filter((a) => a.path !== draft.cover);
  if (file === null) return { ...draft, assets, cover: null };
  const ext = (/\.(png|webp|jpe?g)$/i.exec(file)?.[0] ?? '.png').toLowerCase();
  const path = `cover${ext}`;
  return { ...draft, assets: [...assets, { path, source: { type: 'file', file } }], cover: path };
}

/**
 * Adds a roof style (phase 15): of the given files, those named `tiles`, `edge`, `ridge` or `hip`
 * (any image type, any case) go into `textures/roofs/<name>/` under their part's name, as in
 * DungeonDraft's styles. Returns the draft, the new paths and the files that are not a part; or a
 * message when none is.
 */
export function addRoofStyle(
  draft: PackDraft,
  name: string,
  files: readonly string[],
): { draft: PackDraft; folder: string; paths: string[]; ignored: string[] } | string {
  const parts = new Map<RoofPart, string>();
  const ignored: string[] = [];
  for (const file of files) {
    const base = baseName(file)
      .replace(/\.[^.]+$/, '')
      .toLowerCase();
    const part = ROOF_PARTS.find((p) => p === base);
    if (part && !parts.has(part) && IMAGE_FILE.test(file)) parts.set(part, file);
    else ignored.push(file);
  }
  if (parts.size === 0)
    return 'No image named tiles, edge, ridge or hip: a roof style is a folder with these four images.';
  const stem = cleanName(name.trim() || 'roof').replace(/\s+/g, '_');
  const used = (folder: string) => draft.assets.some((a) => a.path.startsWith(`${folder}/`));
  let folder = `textures/roofs/${stem}`;
  for (let n = 2; used(folder); n++) folder = `textures/roofs/${stem}_${String(n)}`;
  const added: DraftAsset[] = [];
  for (const part of ROOF_PARTS) {
    const file = parts.get(part);
    if (file === undefined) continue;
    const ext = (/\.[^.]+$/.exec(file)?.[0] ?? '.png').toLowerCase();
    added.push({ path: `${folder}/${part}${ext}`, source: { type: 'file', file } });
  }
  return {
    draft: { ...draft, assets: [...draft.assets, ...added] },
    folder,
    paths: added.map((a) => a.path),
    ignored,
  };
}
