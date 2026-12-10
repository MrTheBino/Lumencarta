import {
  Catalog,
  loadLibrary,
  memorySource,
  readEntry,
  type ByteSource,
  type CatalogEntry,
  type IndexCache,
  type PackFile,
  type PackStatus,
} from '@lumencarta/ddpack';
import { builtinFile, type MapState, type TextureRef } from '@lumencarta/core';
import { invoke } from '@tauri-apps/api/core';

/** Where packs, settings and caches come from: the Tauri shell, or memory in the browser build. */
export interface PackHost {
  settings(): Promise<PackSettings>;
  setPacksDir(dir: string): Promise<PackSettings>;
  listFiles(): Promise<PackFile[]>;
  readonly indexCache: IndexCache;
  thumbGet(key: string): Promise<Uint8Array | null>;
  thumbSet(key: string, bytes: Uint8Array): Promise<void>;
}

export interface PackSettings {
  readonly packsDir: string | null;
  /** "LUMENCARTA_PACKS_DIR", "settings.json" or "none". */
  readonly packsDirSource: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

async function cacheGet(area: 'index' | 'thumbs', key: string): Promise<Uint8Array | null> {
  const buffer = await invoke<ArrayBuffer>('cache_get', { area, key });
  return buffer.byteLength === 0 ? null : new Uint8Array(buffer);
}

async function cacheSet(area: 'index' | 'thumbs', key: string, bytes: Uint8Array): Promise<void> {
  await invoke('cache_set', bytes, {
    headers: { 'x-cache-area': area, 'x-cache-key': encodeURIComponent(key) },
  });
}

/** Packs through the Rust shell (range reads limited to the pack folder). */
export const tauriPackHost: PackHost = {
  settings: () => invoke<PackSettings>('get_pack_settings'),
  setPacksDir: (dir) => invoke<PackSettings>('set_packs_dir', { dir }),
  async listFiles() {
    const files = await invoke<{ fileName: string; stamp: string }[]>('list_pack_files');
    return files.map(({ fileName, stamp }) => ({
      fileName,
      stamp,
      open: async (): Promise<ByteSource> => {
        const size = await invoke<number>('pack_size', { fileName });
        return {
          size,
          read: async (offset, length) =>
            new Uint8Array(
              await invoke<ArrayBuffer>('read_pack_range', { fileName, offset, length }),
            ),
        };
      },
    }));
  },
  indexCache: {
    get: async (key) => {
      const bytes = await cacheGet('index', key);
      return bytes ? decoder.decode(bytes) : null;
    },
    // Same key → same file as the MCP server's index cache (sha256 of the key).
    set: (key, value) => cacheSet('index', key, encoder.encode(value)),
  },
  thumbGet: (key) => cacheGet('thumbs', key),
  thumbSet: (key, bytes) => cacheSet('thumbs', key, bytes),
};

/** Packs held in memory (browser build, screenshot tests). */
export function memoryPackHost(
  packs: readonly { fileName: string; bytes: Uint8Array }[],
): PackHost {
  const index = new Map<string, string>();
  const thumbs = new Map<string, Uint8Array>();
  const settings: PackSettings = { packsDir: '(built-in test packs)', packsDirSource: 'memory' };
  return {
    settings: () => Promise.resolve(settings),
    setPacksDir: () => Promise.reject(new Error('Choosing a pack folder needs the desktop app.')),
    listFiles: () =>
      Promise.resolve(
        packs.map((p) => ({
          fileName: p.fileName,
          stamp: String(p.bytes.length),
          open: () => Promise.resolve(memorySource(p.bytes)),
        })),
      ),
    indexCache: {
      get: (k) => Promise.resolve(index.get(k) ?? null),
      set: (k, v) => {
        index.set(k, v);
        return Promise.resolve();
      },
    },
    thumbGet: (k) => Promise.resolve(thumbs.get(k) ?? null),
    thumbSet: (k, b) => {
      thumbs.set(k, b);
      return Promise.resolve();
    },
  };
}

/** One pack file of the pack folder as the Packs panel lists it (UI-3). */
export interface PackSummary {
  readonly fileName: string;
  readonly status: PackStatus['status'];
  readonly id: string | null;
  readonly name: string;
  readonly author: string;
  readonly assets: number;
  /** Why it is not loaded (refused, duplicate, error). */
  readonly message: string | null;
  /** Whether the open map uses it (loaded packs only). */
  readonly used: boolean;
}

function summaryOf(s: PackStatus, used: boolean, assets: number): PackSummary {
  switch (s.status) {
    case 'loaded':
      return {
        fileName: s.fileName,
        status: s.status,
        id: s.pack.info.id,
        name: s.pack.info.name,
        author: s.pack.info.author,
        assets,
        message: null,
        used,
      };
    case 'error':
      return {
        fileName: s.fileName,
        status: s.status,
        id: null,
        name: s.fileName,
        author: '',
        assets: 0,
        message: s.message,
        used: false,
      };
    default:
      return {
        fileName: s.fileName,
        status: s.status,
        id: s.info.id,
        name: s.info.name,
        author: s.info.author,
        assets: 0,
        message: s.message,
        used: false,
      };
  }
}

/** Longest side of a thumbnail in pixels. */
export const THUMB_SIZE = 96;

/**
 * Loads the pack library and catalog and serves image bytes and thumbnails (ADR-0010).
 * Full images are read from the packs on demand; only thumbnails are cached.
 */
type PackContents = Extract<PackStatus, { status: 'loaded' }>['pack'];

/** Contents dropped from memory; the info stays for the panel. */
const EMPTY = new WeakSet<PackContents>();
function emptied(pack: PackContents): PackContents {
  const empty = {
    ...pack,
    textures: [],
    walls: [],
    tilesets: [],
    tags: new Map(),
    sets: new Map(),
  };
  EMPTY.add(empty);
  return empty;
}

export class PackService {
  /** The packs the open map uses (with their contents) and the packs that could not be loaded. */
  statuses: PackStatus[] = [];
  /** Every pack file of the pack folder, used by the map or not (UI-3). */
  summaries: PackSummary[] = [];
  catalog = new Catalog([]);
  #files = new Map<string, PackFile>(); // pack ID → file, every loadable pack
  #all: PackStatus[] = []; // the folder scan; contents of unused packs are dropped
  #chosen: ReadonlySet<string> | null = null;
  /** Packs tried from the pack editor (phase 14): always used, over a folder pack of that ID. */
  readonly #temporary = new Set<string>();
  readonly #assets = new Map<string, number>(); // pack ID → asset count, kept when unused
  readonly #sources = new Map<string, Promise<ByteSource>>(); // pack ID → opened file
  readonly #thumbUrls = new Map<string, Promise<string | null>>();

  constructor(readonly host: PackHost) {}

  /**
   * Scans the pack folder and keeps the packs the map uses (`chosen`; null: all). The others are
   * listed in `summaries` without their contents, so they take no memory (UI-3).
   */
  async load(
    onProgress?: (done: number, total: number, fileName: string) => void,
    chosen: readonly string[] | null = null,
  ): Promise<void> {
    const settings = await this.host.settings();
    if (!settings.packsDir) {
      this.statuses = [];
      this.summaries = [];
      this.#all = [];
      this.catalog = new Catalog([]);
      return;
    }
    const files = await this.host.listFiles();
    const byName = new Map(files.map((f) => [f.fileName, f]));
    const all = await loadLibrary(files, {
      cache: this.host.indexCache,
      ...(onProgress && { onProgress }),
    });
    this.#files = new Map(
      all.flatMap((s) => {
        const file = s.status === 'loaded' ? byName.get(s.fileName) : undefined;
        return s.status === 'loaded' && file ? [[s.pack.info.id, file] as const] : [];
      }),
    );
    this.#all = all;
    this.#assets.clear();
    for (const s of all)
      if (s.status === 'loaded') this.#assets.set(s.pack.info.id, s.pack.textures.length);
    this.#thumbUrls.clear();
    this.#sources.clear();
    this.#chosen = chosen === null ? null : new Set(chosen);
    this.#apply();
  }

  /**
   * Switches to the packs another map uses, without a restart: newly used packs are loaded (from
   * the index cache), unused ones dropped.
   */
  async choose(chosen: readonly string[] | null): Promise<void> {
    const next = chosen === null ? null : new Set(chosen);
    for (const [index, status] of this.#all.entries()) {
      if (status.status !== 'loaded' || !this.#isEmpty(status)) continue;
      const id = status.pack.info.id;
      const file = this.#files.get(id);
      if (!file || (next !== null && !next.has(id))) continue;
      const [loaded] = await loadLibrary([file], { cache: this.host.indexCache });
      if (loaded) this.#all[index] = loaded;
    }
    this.#chosen = next;
    this.#apply();
  }

  /**
   * Loads a pack from outside the pack folder for this session – a draft tried from the pack
   * editor – used on every map and replacing a folder pack with the same ID until reload.
   */
  async addTemporary(file: PackFile): Promise<string> {
    const [loaded] = await loadLibrary([file]);
    if (loaded?.status !== 'loaded')
      throw new Error(
        loaded?.status === 'error' ? loaded.message : 'The pack could not be loaded.',
      );
    const id = loaded.pack.info.id;
    this.#all = [
      ...this.#all.filter((s) => s.status !== 'loaded' || s.pack.info.id !== id),
      loaded,
    ];
    this.#files.set(id, file);
    this.#assets.set(id, loaded.pack.textures.length);
    this.#temporary.add(id);
    this.#sources.delete(id);
    for (const key of [...this.#thumbUrls.keys()])
      if (key.startsWith(`${id}\n`)) this.#thumbUrls.delete(key);
    this.#apply();
    return id;
  }

  /** Whether the pack folder has a loadable pack with this ID. */
  has(packId: string): boolean {
    return this.#files.has(packId);
  }

  #isEmpty(status: Extract<PackStatus, { status: 'loaded' }>): boolean {
    return EMPTY.has(status.pack);
  }

  #apply(): void {
    const used = (id: string) =>
      this.#chosen === null || this.#chosen.has(id) || this.#temporary.has(id);
    this.summaries = this.#all.map((s) =>
      s.status === 'loaded'
        ? summaryOf(s, used(s.pack.info.id), this.#assets.get(s.pack.info.id) ?? 0)
        : summaryOf(s, false, 0),
    );
    // Unused packs keep their summary only: their contents are released.
    this.#all = this.#all.map((s) =>
      s.status === 'loaded' && !used(s.pack.info.id) && !this.#isEmpty(s)
        ? { ...s, pack: emptied(s.pack) }
        : s,
    );
    this.statuses = this.#all.filter((s) => s.status !== 'loaded' || used(s.pack.info.id));
    this.catalog = new Catalog(
      this.statuses.flatMap((s) => (s.status === 'loaded' ? [s.pack] : [])),
    );
  }

  /** Bytes of a texture: from a pack, or a built-in default shipped with the app (Q-021). */
  async loadTexture(ref: TextureRef): Promise<Uint8Array | null> {
    if ('builtin' in ref) {
      const response = await fetch(`./builtin/${builtinFile(ref.builtin)}`);
      return response.ok ? new Uint8Array(await response.arrayBuffer()) : null;
    }
    return this.loadBytes(ref.pack, ref.path);
  }

  /** Full image bytes of an asset, or null if its pack or file is not available. */
  async loadBytes(pack: string, path: string): Promise<Uint8Array | null> {
    const entry = this.catalog.get(pack, path);
    const file = this.#files.get(pack);
    if (!entry || !file) return null;
    let source = this.#sources.get(pack);
    if (!source) {
      source = file.open();
      this.#sources.set(pack, source);
    }
    return readEntry(await source, entry.entry, file.fileName);
  }

  /** A preview of any texture: the built-in file itself, or the thumbnail of a pack image. */
  textureThumbUrl(ref: TextureRef): Promise<string | null> {
    if ('builtin' in ref) return Promise.resolve(`./builtin/${builtinFile(ref.builtin)}`);
    const entry = this.catalog.get(ref.pack, ref.path);
    return entry ? this.thumbnailUrl(entry) : Promise.resolve(null);
  }

  /** Object URL of a cached thumbnail; created and cached on first use. */
  thumbnailUrl(entry: CatalogEntry): Promise<string | null> {
    const key = `${entry.packId}\n${entry.path}\n${String(entry.entry.size)}`;
    let url = this.#thumbUrls.get(key);
    if (!url) {
      url = this.#thumbnail(entry, key).catch((error: unknown) => {
        console.error(`Thumbnail for ${entry.packId}/${entry.path} failed:`, error);
        return null;
      });
      this.#thumbUrls.set(key, url);
    }
    return url;
  }

  async #thumbnail(entry: CatalogEntry, key: string): Promise<string | null> {
    const cacheKey = await sha256Hex(key);
    let bytes = await this.host.thumbGet(cacheKey);
    if (!bytes) {
      const image = await this.loadBytes(entry.packId, entry.path);
      if (!image) return null;
      bytes = await makeThumbnail(image);
      await this.host.thumbSet(cacheKey, bytes);
    }
    // No fixed type: WebKit cannot encode WebP and falls back to PNG; <img> detects the format.
    return URL.createObjectURL(new Blob([bytes.slice()]));
  }
}

async function makeThumbnail(image: Uint8Array): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(new Blob([image.slice()]));
  const ratio = THUMB_SIZE / Math.max(bitmap.width, bitmap.height, 1);
  const width = Math.max(1, Math.round(bitmap.width * Math.min(1, ratio)));
  const height = Math.max(1, Math.round(bitmap.height * Math.min(1, ratio)));
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas context for thumbnails');
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.85 });
  return new Uint8Array(await blob.arrayBuffer());
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** A pack the map's elements use that is not available: switched off for the map, or not installed. */
export interface PackOff {
  readonly id: string;
  readonly name: string;
  readonly reason: 'off' | 'missing';
  /** How many elements use it. */
  readonly elements: number;
}

/** Pack IDs an element refers to (an asset's pack, texture references in any field). */
function packsOfElement(value: unknown, out: Set<string>): void {
  if (Array.isArray(value)) {
    for (const v of value) packsOfElement(v, out);
    return;
  }
  if (typeof value !== 'object' || value === null) return;
  const record = value as Record<string, unknown>;
  if (typeof record['pack'] === 'string' && typeof record['path'] === 'string')
    out.add(record['pack']);
  for (const v of Object.values(record)) if (typeof v === 'object') packsOfElement(v, out);
}

/** The packs the map's elements use that are switched off for it or not installed (UI-3). */
export function packsOff(
  map: MapState,
  packs: {
    readonly statuses: readonly PackStatus[];
    has(packId: string): boolean;
    readonly summaries: readonly PackSummary[];
  },
): PackOff[] {
  const used = new Map<string, number>();
  for (const floor of map.floors)
    for (const layer of floor.layers)
      for (const element of layer.elements) {
        const ids = new Set<string>();
        packsOfElement(element, ids);
        for (const id of ids) used.set(id, (used.get(id) ?? 0) + 1);
      }
  const loaded = new Set(
    packs.statuses.flatMap((s) => (s.status === 'loaded' ? [s.pack.info.id] : [])),
  );
  const names = new Map(packs.summaries.flatMap((s) => (s.id ? [[s.id, s.name] as const] : [])));
  return [...used]
    .filter(([id]) => !loaded.has(id))
    .map(([id, elements]) => ({
      id,
      name: names.get(id) ?? id,
      reason: packs.has(id) ? ('off' as const) : ('missing' as const),
      elements,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
