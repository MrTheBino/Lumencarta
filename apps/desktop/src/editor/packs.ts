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
import { builtinFile, type TextureRef } from '@lumencarta/core';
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

/** Longest side of a thumbnail in pixels. */
export const THUMB_SIZE = 96;

/**
 * Loads the pack library and catalog and serves image bytes and thumbnails (ADR-0010).
 * Full images are read from the packs on demand; only thumbnails are cached.
 */
export class PackService {
  statuses: PackStatus[] = [];
  catalog = new Catalog([]);
  #files = new Map<string, PackFile>(); // pack ID → file
  readonly #sources = new Map<string, Promise<ByteSource>>(); // pack ID → opened file
  readonly #thumbUrls = new Map<string, Promise<string | null>>();

  constructor(readonly host: PackHost) {}

  async load(onProgress?: (done: number, total: number, fileName: string) => void): Promise<void> {
    const settings = await this.host.settings();
    if (!settings.packsDir) {
      this.statuses = [];
      this.catalog = new Catalog([]);
      return;
    }
    const files = await this.host.listFiles();
    const byName = new Map(files.map((f) => [f.fileName, f]));
    this.statuses = await loadLibrary(files, {
      cache: this.host.indexCache,
      ...(onProgress && { onProgress }),
    });
    const packs = this.statuses.flatMap((s) => (s.status === 'loaded' ? [s.pack] : []));
    this.#files = new Map(
      packs.flatMap((p) => {
        const file = byName.get(p.fileName);
        return file ? [[p.info.id, file] as const] : [];
      }),
    );
    this.catalog = new Catalog(packs);
    this.#thumbUrls.clear();
    this.#sources.clear();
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
