import { parsePackContents, serializePackContents, type IndexCache } from '../catalog/index-cache';
import type { ByteSource } from '../pck/byte-source';
import { PackError } from '../pck/errors';
import { loadPack } from './load-pack';
import type { PackContents, PackInfo } from './types';

/** A pack file that can be opened (from disk in Node, through Rust in the app). */
export interface PackFile {
  readonly fileName: string;
  /** Changes whenever the file changes (e.g. size and modification time); enables the index cache. */
  readonly stamp?: string;
  open(): Promise<ByteSource & { close?(): Promise<void> }>;
}

export interface LoadLibraryOptions {
  readonly onProgress?: (done: number, total: number, fileName: string) => void;
  /** Cache of parsed pack contents, keyed by file name and stamp (ADR-0010). */
  readonly cache?: IndexCache;
}

export type PackStatus =
  | { readonly status: 'loaded'; readonly fileName: string; readonly pack: PackContents }
  | {
      readonly status: 'refused';
      readonly fileName: string;
      readonly info: PackInfo;
      readonly message: string;
    }
  | {
      readonly status: 'duplicate';
      readonly fileName: string;
      readonly info: PackInfo;
      readonly message: string;
    }
  | { readonly status: 'error'; readonly fileName: string; readonly message: string };

/**
 * Loads every pack file. One broken pack never stops the others. Rules (ADR-0010):
 * - `allow_3rd_party_mapping_software_to_read: false` → refused (Q-016); missing key → loaded;
 * - a second pack with an ID already loaded → duplicate (files are processed by name).
 */
export async function loadLibrary(
  files: readonly PackFile[],
  options: LoadLibraryOptions = {},
): Promise<PackStatus[]> {
  const { onProgress, cache } = options;
  const sorted = [...files].sort((a, b) => a.fileName.localeCompare(b.fileName));
  const loadedIds = new Map<string, string>();
  const result: PackStatus[] = [];
  for (const [i, file] of sorted.entries()) {
    onProgress?.(i, sorted.length, file.fileName);
    result.push(await loadOne(file, loadedIds, cache));
  }
  onProgress?.(sorted.length, sorted.length, '');
  return result;
}

async function loadOne(
  file: PackFile,
  loadedIds: Map<string, string>,
  cache: IndexCache | undefined,
): Promise<PackStatus> {
  let source: (ByteSource & { close?(): Promise<void> }) | undefined;
  try {
    const cacheKey = file.stamp === undefined ? undefined : `${file.fileName}\n${file.stamp}`;
    let pack = cacheKey && cache ? parsePackContents((await cache.get(cacheKey)) ?? '') : null;
    if (!pack) {
      source = await file.open();
      pack = await loadPack(source, file.fileName);
      if (cacheKey && cache) await cache.set(cacheKey, serializePackContents(pack));
    }
    const { info } = pack;
    if (info.allowThirdParty === false) {
      return {
        status: 'refused',
        fileName: file.fileName,
        info,
        message: `${file.fileName}: "${info.name}" by ${info.author || 'unknown author'} is marked as not readable by other mapping software (allow_3rd_party_mapping_software_to_read: false). Lumencarta respects this and does not load it.`,
      };
    }
    const first = loadedIds.get(info.id);
    if (first !== undefined) {
      return {
        status: 'duplicate',
        fileName: file.fileName,
        info,
        message: `${file.fileName}: same pack ID "${info.id}" as ${first}; skipped. Remove one of the two files.`,
      };
    }
    loadedIds.set(info.id, file.fileName);
    return { status: 'loaded', fileName: file.fileName, pack };
  } catch (error) {
    const message =
      error instanceof PackError
        ? error.message
        : `${file.fileName}: ${error instanceof Error ? error.message : String(error)}`;
    return { status: 'error', fileName: file.fileName, message };
  } finally {
    await source?.close?.();
  }
}
