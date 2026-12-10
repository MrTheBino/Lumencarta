/**
 * File access of the pack editor (ADR-0022): dialogs, reading images and packs, writing packs.
 * The app uses Tauri; the browser build (tests) uses files held in memory.
 */
import type { ByteSource, PlannedFile } from '@lumencarta/ddpack';

export interface PackHost {
  /** Image files the user chooses; null when cancelled. */
  pickImages(): Promise<string[] | null>;
  /** A folder the user chooses; null when cancelled. */
  pickFolder(): Promise<string | null>;
  /** Image files below a folder. */
  listImages(dir: string): Promise<string[]>;
  /** Reads a whole file (thumbnails of chosen images). */
  readFile(path: string): Promise<Uint8Array>;
  /** An `.lcpack` to open; null when cancelled. */
  pickPack(): Promise<string | null>;
  /** Reads a pack in place. */
  openSource(path: string): Promise<ByteSource>;
  /** Where to save a pack; null when cancelled. */
  pickSave(suggestedName: string): Promise<string | null>;
  /** Writes a planned pack; returns its size in bytes. */
  write(plan: readonly PlannedFile[], out: string, opened: string | null): Promise<number>;
}

/**
 * Files in memory for the browser build: tests put files in and answer the dialogs in advance.
 * A plain object, so tests can reach it through `window.__lumencarta`.
 */
export class MemoryPackHost implements PackHost {
  readonly files = new Map<string, Uint8Array>();
  /** Answers of the next dialogs, in order (a path, a list of paths or null). */
  readonly answers: (string | string[] | null)[] = [];
  /** The plans written, by output path (tests inspect them). */
  readonly written = new Map<string, readonly PlannedFile[]>();

  #answer(): string | string[] | null {
    return this.answers.shift() ?? null;
  }

  pickImages(): Promise<string[] | null> {
    const a = this.#answer();
    return Promise.resolve(a === null ? null : Array.isArray(a) ? a : [a]);
  }

  pickFolder(): Promise<string | null> {
    const a = this.#answer();
    return Promise.resolve(typeof a === 'string' ? a : null);
  }

  listImages(dir: string): Promise<string[]> {
    const prefix = dir.endsWith('/') ? dir : `${dir}/`;
    return Promise.resolve(
      [...this.files.keys()]
        .filter((p) => p.startsWith(prefix) && /\.(png|webp|jpe?g)$/i.test(p))
        .sort(),
    );
  }

  readFile(path: string): Promise<Uint8Array> {
    const bytes = this.files.get(path);
    return bytes ? Promise.resolve(bytes) : Promise.reject(new Error(`Cannot read ${path}`));
  }

  pickPack(): Promise<string | null> {
    return this.pickFolder();
  }

  async openSource(path: string): Promise<ByteSource> {
    const bytes = await this.readFile(path);
    return {
      size: bytes.length,
      read: (offset, length) => Promise.resolve(bytes.slice(offset, offset + length)),
    };
  }

  pickSave(): Promise<string | null> {
    return this.pickFolder();
  }

  write(plan: readonly PlannedFile[], out: string): Promise<number> {
    this.written.set(out, plan);
    return Promise.resolve(plan.length);
  }
}
