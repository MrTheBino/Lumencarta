import { join } from 'node:path';
import {
  Catalog,
  displayName,
  searchWords,
  roofStyles,
  type RoofPart,
  IMAGE_HEADER_BYTES,
  loadLibrary,
  readImageSize,
  type AssetKind,
  type CatalogEntry,
  type CatalogSummary,
  type PackStatus,
} from '@lumencarta/ddpack';
import { directoryIndexCache, listPackFiles, openFileSource } from '@lumencarta/ddpack/node';

export interface CatalogServiceOptions {
  /** Resolves the pack folder at load time (settings can change while the server runs). */
  readonly packsDir: () => Promise<{ dir: string | null; source: string }>;
  /** Directory for the index cache; null disables it. */
  readonly indexCacheDir: string | null;
}

export interface PackReport {
  readonly packsDir: string;
  readonly packs: readonly {
    readonly fileName: string;
    readonly status: PackStatus['status'];
    readonly id?: string;
    readonly name?: string;
    readonly author?: string;
    readonly version?: string;
    readonly assets?: number;
    /** Whether the open map uses this pack (UI-3). */
    readonly usedByMap?: boolean;
    readonly message?: string;
  }[];
}

export interface AssetResult {
  readonly pack: string;
  readonly path: string;
  readonly name: string;
  readonly kind: AssetKind;
  readonly tags: readonly string[];
  /** From the `_WxH` file name, if present. */
  readonly footprint: { readonly width: number; readonly height: number } | null;
  readonly imageSizePx: { readonly width: number; readonly height: number } | null;
  /** Size on the map at scale 1 (Q-019: 256 image pixels per cell). */
  readonly sizeInCells: { readonly width: number; readonly height: number } | null;
}

export interface PackStyle {
  readonly ref: { readonly pack: string; readonly path: string };
  readonly title: string;
}

export interface SearchInput {
  readonly query?: string;
  readonly kind?: AssetKind;
  readonly pack?: string;
  readonly tag?: string;
  readonly set?: string;
  readonly offset?: number;
  readonly limit?: number;
}

export class NoPacksDirError extends Error {
  constructor() {
    super(
      'No pack folder is set. Choose one in the Lumencarta app (Settings), or set LUMENCARTA_PACKS_DIR for the MCP server.',
    );
  }
}

interface Loaded {
  readonly dir: string;
  readonly statuses: PackStatus[];
  readonly catalog: Catalog;
  readonly fileByPackId: Map<string, string>;
}

/** Loads the pack catalog once (index-cached) and answers list and search requests. */
export class CatalogService {
  #loaded: Promise<Loaded> | null = null;

  constructor(private readonly options: CatalogServiceOptions) {}

  /**
   * The packs in the pack folder. With `chosen` (the open map's packs, UI-3), each loaded pack says
   * whether the map uses it.
   */
  async listPacks(reload = false, chosen: readonly string[] | null = null): Promise<PackReport> {
    const loaded = await this.#load(reload);
    const counts = new Map(loaded.catalog.summary().packs.map((p) => [p.id, p.assets]));
    return {
      packsDir: loaded.dir,
      packs: loaded.statuses.map((s) => {
        if (s.status === 'loaded') {
          const { id, name, author, version } = s.pack.info;
          return {
            fileName: s.fileName,
            status: s.status,
            id,
            name,
            author,
            version,
            assets: counts.get(id) ?? 0,
            usedByMap: chosen === null || chosen.includes(id),
          };
        }
        if (s.status === 'error')
          return { fileName: s.fileName, status: s.status, message: s.message };
        return {
          fileName: s.fileName,
          status: s.status,
          id: s.info.id,
          name: s.info.name,
          author: s.info.author,
          message: s.message,
        };
      }),
    };
  }

  /**
   * Wall and floor styles from the loaded packs the map uses: walls from wall definitions and the
   * other images in `textures/walls/`, floors from tileset definitions.
   */
  async packStyles(
    chosen: readonly string[] | null = null,
  ): Promise<{ walls: PackStyle[]; floors: PackStyle[] }> {
    const loaded = await this.#load(false);
    const walls: PackStyle[] = [];
    const floors: PackStyle[] = [];
    for (const s of loaded.statuses) {
      if (s.status !== 'loaded') continue;
      if (chosen !== null && !chosen.includes(s.pack.info.id)) continue;
      const { info } = s.pack;
      for (const w of s.pack.walls) {
        walls.push({
          ref: { pack: info.id, path: w.texture },
          title: `${displayName(w.texture.split('/').pop() ?? w.texture)} (${info.name})`,
        });
      }
      // Wall images without a definition, as DungeonDraft offers them (UI-6); not the end caps.
      const defined = new Set(s.pack.walls.map((w) => w.texture));
      for (const t of s.pack.textures) {
        if (t.kind !== 'walls' || defined.has(t.path) || /_end\.[a-z0-9]+$/i.test(t.path)) continue;
        walls.push({
          ref: { pack: info.id, path: t.path },
          title: `${displayName(t.path.split('/').pop() ?? t.path)} (${info.name})`,
        });
      }
      for (const t of s.pack.tilesets) {
        floors.push({
          ref: { pack: info.id, path: t.texture },
          title: `${t.name || displayName(t.texture.split('/').pop() ?? t.texture)} (${info.name})`,
        });
      }
    }
    return { walls, floors };
  }

  /**
   * The roof styles of the loaded packs (phase 15): each folder `textures/roofs/<name>/` with the
   * parts it has (tiles, edge, ridge, hip) and those it lacks. With `chosen` only those packs.
   */
  async roofStyles(chosen: readonly string[] | null = null): Promise<PackRoofStyle[]> {
    const loaded = await this.#load(false);
    const out: PackRoofStyle[] = [];
    for (const s of loaded.statuses) {
      if (s.status !== 'loaded') continue;
      if (chosen !== null && !chosen.includes(s.pack.info.id)) continue;
      for (const style of roofStyles(s.pack.textures))
        out.push({
          pack: s.pack.info.id,
          packName: s.pack.info.name,
          folder: style.folder,
          title: `${displayName(style.name)} (${s.pack.info.name})`,
          parts: style.parts,
          missing: style.missing,
          other: style.other,
        });
    }
    return out;
  }

  /**
   * Checks asset references a tool was given (Q-134): every pack must be loaded and every path
   * must be one of its assets. Returns the problems, each with the closest assets of that pack;
   * an empty list when all are known. Without a pack folder nothing can be checked.
   */
  async checkReferences(
    refs: readonly { readonly pack: string; readonly path: string }[],
  ): Promise<string[]> {
    let loaded: Loaded;
    try {
      loaded = await this.#load(false);
    } catch (error) {
      if (error instanceof NoPacksDirError) return [];
      throw error;
    }
    const problems: string[] = [];
    const packs = loaded.catalog.summary().packs;
    for (const { pack, path } of refs) {
      if (loaded.catalog.get(pack, path)) continue;
      const info = packs.find((p) => p.id === pack);
      if (!info) {
        const known = packs.map((p) => `${p.id} (${p.name})`).join(', ') || 'none';
        problems.push(
          `Pack "${pack}" is not loaded from the pack folder ${loaded.dir}. Loaded packs: ${known}.`,
        );
        continue;
      }
      const close = closestPaths(loaded.catalog, pack, path);
      problems.push(
        `"${path}" is not an asset of pack ${pack} (${info.name}).` +
          (close.length > 0 ? ` Closest: ${close.join(', ')}.` : '') +
          ' search_assets finds assets by name.',
      );
    }
    return problems;
  }

  async summary(): Promise<CatalogSummary> {
    return (await this.#load(false)).catalog.summary();
  }

  /** Searches the assets; with `chosen` (the open map's packs, UI-3) only in those packs. */
  async search(
    input: SearchInput,
    chosen: readonly string[] | null = null,
  ): Promise<{ total: number; offset: number; items: AssetResult[] }> {
    const loaded = await this.#load(false);
    const packIds =
      chosen === null
        ? input.pack === undefined
          ? undefined
          : [input.pack]
        : input.pack === undefined
          ? [...chosen]
          : chosen.filter((id) => id === input.pack);
    // An empty list means "no pack": search nothing instead of everything.
    if (packIds?.length === 0) return { total: 0, offset: input.offset ?? 0, items: [] };
    const page = loaded.catalog.search({
      ...(input.query !== undefined && { text: input.query }),
      ...(input.kind !== undefined && { kinds: [input.kind] }),
      ...(packIds !== undefined && { packIds }),
      ...(input.tag !== undefined && { tags: [input.tag] }),
      ...(input.set !== undefined && { set: input.set }),
      offset: input.offset ?? 0,
      limit: Math.min(input.limit ?? 20, 100),
    });
    const items = await this.#withImageSizes(loaded, page.items);
    return { total: page.total, offset: page.offset, items };
  }

  /** The sizes of pack images in pixels, by `pack\0path`; images that are not found are left out. */
  async imageSizes(
    refs: readonly { readonly pack: string; readonly path: string }[],
  ): Promise<Map<string, { width: number; height: number }>> {
    const loaded = await this.#load(false);
    const entries = refs.flatMap((r) => loaded.catalog.get(r.pack, r.path) ?? []);
    const sized = await this.#withImageSizes(loaded, [...new Set(entries)]);
    return new Map(
      sized.flatMap((s) =>
        s.imageSizePx ? [[`${s.pack}\0${s.path}`, s.imageSizePx] as const] : [],
      ),
    );
  }

  async #withImageSizes(loaded: Loaded, entries: readonly CatalogEntry[]): Promise<AssetResult[]> {
    const byPack = new Map<string, CatalogEntry[]>();
    for (const e of entries) byPack.set(e.packId, [...(byPack.get(e.packId) ?? []), e]);
    const sizes = new Map<CatalogEntry, { width: number; height: number } | null>();
    for (const [packId, list] of byPack) {
      const fileName = loaded.fileByPackId.get(packId);
      if (!fileName) continue;
      const source = await openFileSource(join(loaded.dir, fileName));
      try {
        for (const e of list) {
          const length = Math.min(e.entry.size, IMAGE_HEADER_BYTES * 8);
          sizes.set(e, readImageSize(await source.read(e.entry.offset, length)));
        }
      } finally {
        await source.close();
      }
    }
    return entries.map((e) => {
      const px = sizes.get(e) ?? null;
      return {
        pack: e.packId,
        path: e.path,
        name: e.name,
        kind: e.kind,
        tags: e.tags,
        footprint: e.footprint,
        imageSizePx: px,
        sizeInCells: px ? { width: round2(px.width / 256), height: round2(px.height / 256) } : null,
      };
    });
  }

  #load(reload: boolean): Promise<Loaded> {
    if (!this.#loaded || reload) {
      this.#loaded = this.#doLoad();
      this.#loaded.catch(() => {
        this.#loaded = null; // retry on the next call
      });
    }
    return this.#loaded;
  }

  async #doLoad(): Promise<Loaded> {
    const { dir } = await this.options.packsDir();
    if (!dir) throw new NoPacksDirError();
    let files;
    try {
      files = await listPackFiles(dir);
    } catch (error) {
      throw new Error(
        `Cannot read the pack folder "${dir}": ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
    const cache = this.options.indexCacheDir
      ? directoryIndexCache(this.options.indexCacheDir)
      : undefined;
    const statuses = await loadLibrary(files, cache ? { cache } : {});
    const packs = statuses.flatMap((s) => (s.status === 'loaded' ? [s.pack] : []));
    return {
      dir,
      statuses,
      catalog: new Catalog(packs),
      fileByPackId: new Map(packs.map((p) => [p.info.id, p.fileName])),
    };
  }
}

/**
 * Up to three paths of the pack that are most like `path`: the same file name first, then the
 * most words in common.
 */
function closestPaths(catalog: Catalog, pack: string, path: string): string[] {
  const fileName = path.slice(path.lastIndexOf('/') + 1).toLowerCase();
  // Words every path has say nothing about which asset was meant.
  const generic = new Set(['textures', 'png', 'webp', 'jpg', 'jpeg']);
  const words = new Set(searchWords(path).filter((w) => !generic.has(w)));
  const scored = catalog
    .searchAll({ packIds: [pack] })
    .map((e) => {
      const same = e.path.slice(e.path.lastIndexOf('/') + 1).toLowerCase() === fileName;
      const shared = searchWords(e.path).filter((w) => words.has(w)).length;
      return { path: e.path, score: (same ? 1000 : 0) + shared };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
  return scored.slice(0, 3).map((x) => x.path);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** A roof style of a loaded pack, as list_roof_styles reports it. */
export interface PackRoofStyle {
  readonly pack: string;
  readonly packName: string;
  readonly folder: string;
  readonly title: string;
  readonly parts: Partial<Record<RoofPart, string>>;
  readonly missing: readonly RoofPart[];
  readonly other: readonly string[];
}
