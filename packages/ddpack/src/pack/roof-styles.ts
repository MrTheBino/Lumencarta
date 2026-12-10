import type { AssetKind } from './types';

/** The four images of a DungeonDraft roof style, as named in DungeonDraft's own styles (P15-01). */
export const ROOF_PARTS = ['tiles', 'edge', 'ridge', 'hip'] as const;
export type RoofPart = (typeof ROOF_PARTS)[number];

/**
 * A roof style of a pack: the folder `textures/roofs/<name>/` (phase 15). How the parts are laid
 * on a roof is measured in P15-01; this only reports what the folder holds.
 */
export interface RoofStyle {
  /** The folder, e.g. `textures/roofs/thatched`. */
  readonly folder: string;
  readonly name: string;
  /** Path of each known part found (by file name without extension, any case). */
  readonly parts: Partial<Record<RoofPart, string>>;
  /** Known parts that are missing. */
  readonly missing: readonly RoofPart[];
  /** Other images in the folder (not one of the four parts). */
  readonly other: readonly string[];
}

const PREFIX = 'textures/roofs/';

/** The roof styles among a pack's textures, sorted by folder. Images directly in `textures/roofs/` belong to no style and are left out. */
export function roofStyles(
  textures: readonly { readonly path: string; readonly kind: AssetKind }[],
): RoofStyle[] {
  const byFolder = new Map<string, string[]>();
  for (const t of textures) {
    if (t.kind !== 'roofs' || !t.path.startsWith(PREFIX)) continue;
    const slash = t.path.lastIndexOf('/');
    const folder = t.path.slice(0, slash);
    if (folder.length <= PREFIX.length - 1) continue;
    byFolder.set(folder, [...(byFolder.get(folder) ?? []), t.path]);
  }
  return [...byFolder.keys()]
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((folder) => {
      const parts: Partial<Record<RoofPart, string>> = {};
      const other: string[] = [];
      for (const path of byFolder.get(folder) ?? []) {
        const base = (path.split('/').pop() ?? '').replace(/\.[^.]+$/, '').toLowerCase();
        const part = ROOF_PARTS.find((p) => p === base);
        if (part && parts[part] === undefined) parts[part] = path;
        else other.push(path);
      }
      return {
        folder,
        name: folder.slice(PREFIX.length),
        parts,
        missing: ROOF_PARTS.filter((p) => parts[p] === undefined),
        other,
      };
    });
}
