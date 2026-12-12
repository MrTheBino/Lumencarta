import type { AssetKind, ColorLimits, PackContents, PackInfo } from '../pack/types';
import { colorableImages, DEFAULT_COLOR_LIMITS } from '../pack/colorable';
import type { PckEntry } from '../pck/reader';

/** Size in grid cells, from the `_WxH` file name convention (Forgotten Adventures). */
export interface Footprint {
  readonly width: number;
  readonly height: number;
}

export interface CatalogEntry {
  readonly packId: string;
  /** Path inside the pack folder; together with `packId` this is how maps reference an asset. */
  readonly path: string;
  readonly kind: AssetKind;
  /** Readable name derived from the file name. */
  readonly name: string;
  readonly tags: readonly string[];
  readonly footprint: Footprint | null;
  readonly entry: PckEntry;
}

export interface CatalogQuery {
  /** Words that must all occur in the name or path (case-insensitive). */
  readonly text?: string;
  readonly kinds?: readonly AssetKind[];
  readonly packIds?: readonly string[];
  /** Entry must have at least one of these tags. */
  readonly tags?: readonly string[];
  /** Entry must have a tag that belongs to this set (sets are per pack). */
  readonly set?: string;
  readonly offset?: number;
  readonly limit?: number;
}

export interface CatalogPage {
  readonly total: number;
  readonly offset: number;
  readonly items: readonly CatalogEntry[];
}

export interface CatalogSummary {
  readonly packs: readonly (PackInfo & { readonly assets: number })[];
  readonly kinds: Readonly<Partial<Record<AssetKind, number>>>;
  readonly tags: Readonly<Record<string, number>>;
  readonly sets: readonly string[];
}

const FOOTPRINT = /_(\d{1,2})x(\d{1,2})(?=[_.]|$)/i;
const MAX_LIMIT = 500;

interface Indexed {
  readonly entry: CatalogEntry;
  /** Words of the name and of the path, lower case (Q-135). */
  readonly nameWords: readonly string[];
  readonly pathWords: readonly string[];
  readonly lowerName: string;
}

/**
 * The words of a name or path, lower case: split at `_`, `/`, `-`, `.`, spaces and where camel
 * case starts a new word ("WoodenTable" → "wooden", "table"). Search words match at their start
 * (Q-135: "table" finds "Tables" and "Table", not "Vegetables").
 */
export function searchWords(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[\s_/\-.]+/)
    .filter(Boolean);
}

/** Searchable index over the textures of all loaded packs. Pure data; no image access. */
export class Catalog {
  readonly #items: Indexed[];
  readonly #byKey = new Map<string, CatalogEntry>();
  readonly #setTags = new Map<string, Set<string>>(); // "packId\0set" → tags
  readonly #packs: PackContents[];
  /** Colourable images by key, with their pack's limits. */
  readonly #colorable = new Map<string, ColorLimits>();

  constructor(packs: readonly PackContents[]) {
    this.#packs = [...packs];
    this.#items = [];
    for (const pack of packs) {
      for (const path of colorableImages(pack))
        this.#colorable.set(key(pack.info.id, path), pack.colorLimits ?? DEFAULT_COLOR_LIMITS);
      const tagsByPath = new Map<string, string[]>();
      for (const [tag, paths] of pack.tags) {
        for (const p of paths) {
          const list = tagsByPath.get(p);
          if (list) list.push(tag);
          else tagsByPath.set(p, [tag]);
        }
      }
      for (const [set, tags] of pack.sets)
        this.#setTags.set(`${pack.info.id}\0${set}`, new Set(tags));
      for (const texture of pack.textures) {
        const fileName = texture.path.slice(texture.path.lastIndexOf('/') + 1);
        const match = FOOTPRINT.exec(fileName);
        const entry: CatalogEntry = {
          packId: pack.info.id,
          path: texture.path,
          kind: texture.kind,
          name: displayName(fileName),
          tags: tagsByPath.get(texture.path) ?? [],
          footprint: match ? { width: Number(match[1]), height: Number(match[2]) } : null,
          entry: texture.entry,
        };
        this.#items.push({
          entry,
          nameWords: searchWords(entry.name),
          pathWords: searchWords(texture.path),
          lowerName: entry.name.toLowerCase(),
        });
        this.#byKey.set(key(entry.packId, entry.path), entry);
      }
    }
  }

  get size(): number {
    return this.#items.length;
  }

  get(packId: string, path: string): CatalogEntry | undefined {
    return this.#byKey.get(key(packId, path));
  }

  /** The limits of an image with a colourable part; undefined for every other image. */
  colorLimits(packId: string, path: string): ColorLimits | undefined {
    return this.#colorable.get(key(packId, path));
  }

  search(query: CatalogQuery = {}): CatalogPage {
    const all = this.searchAll(query);
    const offset = Math.max(0, query.offset ?? 0);
    const limit = Math.min(MAX_LIMIT, Math.max(1, query.limit ?? 50));
    return { total: all.length, offset, items: all.slice(offset, offset + limit) };
  }

  /** All matches in ranked order, without paging (for virtualised lists). */
  searchAll(query: Omit<CatalogQuery, 'offset' | 'limit'> = {}): CatalogEntry[] {
    const words = (query.text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const kinds = query.kinds && query.kinds.length > 0 ? new Set(query.kinds) : null;
    const packs = query.packIds && query.packIds.length > 0 ? new Set(query.packIds) : null;
    const tags = query.tags && query.tags.length > 0 ? new Set(query.tags) : null;
    const matches: { item: Indexed; rank: number }[] = [];
    for (const item of this.#items) {
      const e = item.entry;
      if (kinds && !kinds.has(e.kind)) continue;
      if (packs && !packs.has(e.packId)) continue;
      if (tags && !e.tags.some((t) => tags.has(t))) continue;
      if (query.set !== undefined) {
        const setTags = this.#setTags.get(`${e.packId}\0${query.set}`);
        if (!setTags || !e.tags.some((t) => setTags.has(t))) continue;
      }
      if (!words.every((w) => startsAWord(item.nameWords, w) || startsAWord(item.pathWords, w)))
        continue;
      matches.push({ item, rank: rank(item, words) });
    }
    matches.sort((a, b) => a.rank - b.rank || a.item.lowerName.localeCompare(b.item.lowerName));
    return matches.map((m) => m.item.entry);
  }

  summary(): CatalogSummary {
    const kinds: Partial<Record<AssetKind, number>> = {};
    const tags: Record<string, number> = {};
    const assetsPerPack = new Map<string, number>();
    for (const { entry } of this.#items) {
      kinds[entry.kind] = (kinds[entry.kind] ?? 0) + 1;
      for (const t of entry.tags) tags[t] = (tags[t] ?? 0) + 1;
      assetsPerPack.set(entry.packId, (assetsPerPack.get(entry.packId) ?? 0) + 1);
    }
    const sets = [...new Set(this.#packs.flatMap((p) => [...p.sets.keys()]))].sort();
    return {
      packs: this.#packs.map((p) => ({ ...p.info, assets: assetsPerPack.get(p.info.id) ?? 0 })),
      kinds,
      tags,
      sets,
    };
  }
}

/** "Bench_Wood_Ashen_Fabric_Red_B1_2x1.webp" → "Bench Wood Ashen Fabric Red B1". */
export function displayName(fileName: string): string {
  return fileName
    .replace(/\.[^.]+$/, '')
    .replace(FOOTPRINT, '')
    .replace(/[_-]+/g, ' ')
    .trim();
}

function key(packId: string, path: string): string {
  return `${packId}\0${path}`;
}

function startsAWord(words: readonly string[], query: string): boolean {
  return words.some((w) => w.startsWith(query));
}

/**
 * Lower is better (Q-135): first the query words that are whole words of the name or path (more
 * is better), then where the first query word is found: a whole word of the name, the start of a
 * word of the name, the path only.
 */
function rank(item: Indexed, words: readonly string[]): number {
  const first = words[0];
  if (first === undefined) return 0;
  const partial = words.filter(
    (w) => !item.nameWords.includes(w) && !item.pathWords.includes(w),
  ).length;
  const place = item.nameWords.includes(first) ? 0 : startsAWord(item.nameWords, first) ? 1 : 2;
  return partial * 3 + place;
}
