/**
 * What the texture picker offers (UI-1): the built-in textures and the textures of the loaded
 * packs for one kind of choice, grouped by pack, with search and "recently used".
 */
import { BUILTIN_TEXTURES, type TextureRef } from '@lumencarta/core';
import type { AssetKind, Catalog, PackStatus } from '@lumencarta/ddpack';

/** What a texture is chosen for; decides which textures are offered and how they are shown. */
export const TEXTURE_KINDS = [
  'wall',
  'floor',
  'pattern',
  'portal',
  'path',
  'terrain',
  'light',
  'connection',
] as const;
export type TextureKind = (typeof TEXTURE_KINDS)[number];

export interface TextureOption {
  readonly key: string;
  readonly ref: TextureRef;
  readonly title: string;
  /** "Built-in" or the pack's name. */
  readonly group: string;
}

export const BUILTIN_GROUP = 'Built-in';

export const textureKey = (ref: TextureRef | null): string =>
  ref === null ? 'none' : 'builtin' in ref ? `b:${ref.builtin}` : `p:${ref.pack}:${ref.path}`;

const fileName = (path: string): string =>
  (path.split('/').pop() ?? path).replace(/\.[a-z0-9]+$/i, '').replaceAll('_', ' ');

/** A wall's end cap image (`<name>_end.png`, measured in DungeonDraft, docs/behavior). */
export const isWallEnd = (path: string): boolean => /_end\.[a-z0-9]+$/i.test(path);

/** A readable name for any texture reference (also one not offered any more). */
export function textureTitle(ref: TextureRef): string {
  return 'builtin' in ref
    ? (BUILTIN_TEXTURES.find((t) => t.id === ref.builtin)?.title.replace(' (built-in)', '') ??
        ref.builtin)
    : fileName(ref.path);
}

/** Built-in kind and catalog kinds per choice. */
const SOURCES: Record<TextureKind, { builtin: string[]; catalog: AssetKind[] }> = {
  // Walls: also images without a wall definition, as DungeonDraft offers them (UI-6).
  wall: { builtin: ['wall'], catalog: ['walls'] },
  // Room floors also offer patterns: a Lumencarta extension (UI-4), DungeonDraft does not.
  floor: { builtin: ['floor'], catalog: ['patterns'] },
  pattern: { builtin: ['floor'], catalog: ['patterns'] },
  portal: { builtin: ['portal'], catalog: ['portals'] },
  path: { builtin: ['path'], catalog: ['paths'] },
  terrain: { builtin: ['terrain'], catalog: ['terrain'] },
  light: { builtin: ['light'], catalog: ['lights'] },
  // Stairs, ladders and trapdoors (phase 12): pack objects; none means Lumencarta's own look.
  connection: { builtin: [], catalog: ['objects'] },
};

export interface TextureSources {
  readonly packStatuses: readonly PackStatus[];
  readonly catalog: Catalog;
}

/** Every texture offered for `kind`: built-ins first, then per pack. */
export function textureOptions(kind: TextureKind, sources: TextureSources): TextureOption[] {
  const list: TextureOption[] = BUILTIN_TEXTURES.filter((t) =>
    SOURCES[kind].builtin.includes(t.kind),
  ).map((t) => ({
    key: textureKey({ builtin: t.id }),
    ref: { builtin: t.id },
    title: t.title.replace(' (built-in)', ''),
    group: BUILTIN_GROUP,
  }));
  const names = new Map<string, string>();
  for (const s of sources.packStatuses) {
    if (s.status !== 'loaded') continue;
    const { id, name } = s.pack.info;
    names.set(id, name);
    // Walls and room floors come from the packs' definitions (wall and tileset data).
    if (kind === 'wall')
      for (const w of s.pack.walls)
        list.push({
          key: textureKey({ pack: id, path: w.texture }),
          ref: { pack: id, path: w.texture },
          title: fileName(w.texture),
          group: name,
        });
    if (kind === 'floor' || kind === 'pattern')
      for (const t of s.pack.tilesets)
        list.push({
          key: textureKey({ pack: id, path: t.texture }),
          ref: { pack: id, path: t.texture },
          title: t.name !== '' ? t.name : fileName(t.texture),
          group: name,
        });
  }
  if (SOURCES[kind].catalog.length > 0) {
    const seen = new Set(list.map((o) => o.key));
    for (const e of sources.catalog.searchAll({ kinds: SOURCES[kind].catalog })) {
      // End caps (`<wall>_end.png`) are drawn at wall ends automatically, not chosen.
      if (kind === 'wall' && isWallEnd(e.path)) continue;
      const ref = { pack: e.packId, path: e.path };
      const key = textureKey(ref);
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({ key, ref, title: e.name, group: names.get(e.packId) ?? e.packId });
    }
  }
  return list;
}

/** The options matching a search (all words in name, pack or path) and a pack (group) filter. */
export function filterOptions(
  options: readonly TextureOption[],
  text: string,
  group: string | null,
): TextureOption[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return options.filter((o) => {
    if (group !== null && o.group !== group) return false;
    const haystack =
      `${o.title} ${o.group} ${'path' in o.ref ? o.ref.path : o.ref.builtin}`.toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
}

/** The options grouped in order of first appearance (built-ins first). */
export function groupOptions(
  options: readonly TextureOption[],
): { group: string; options: TextureOption[] }[] {
  const groups = new Map<string, TextureOption[]>();
  for (const o of options) {
    const list = groups.get(o.group) ?? [];
    list.push(o);
    groups.set(o.group, list);
  }
  return [...groups].map(([group, list]) => ({ group, options: list }));
}

/** How many recently used textures are kept per kind. */
export const RECENT_LIMIT = 8;

/** The recent list after choosing `ref`: it moves to the front, the list stays short. */
export function rememberRecent(recent: readonly TextureRef[], ref: TextureRef): TextureRef[] {
  const key = textureKey(ref);
  return [ref, ...recent.filter((r) => textureKey(r) !== key)].slice(0, RECENT_LIMIT);
}
