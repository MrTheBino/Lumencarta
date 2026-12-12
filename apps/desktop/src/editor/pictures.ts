import { TRACING_EXTENSIONS } from '@lumencarta/core';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';

/** Reads the picture files a map refers to (tracing images, ADR-0028). */
export interface PictureFiles {
  /** The file's bytes; null when it cannot be read. */
  read(path: string): Promise<Uint8Array | null>;
}

export const tauriPictures: PictureFiles = {
  read: async (path) => {
    try {
      return new Uint8Array(await invoke<ArrayBuffer>('read_picture', { path }));
    } catch (error) {
      console.error(String(error));
      return null;
    }
  },
};

/** Pictures in memory for the browser build (tests put them in). */
export class MemoryPictures implements PictureFiles {
  readonly files = new Map<string, Uint8Array>();
  read(path: string): Promise<Uint8Array | null> {
    return Promise.resolve(this.files.get(path) ?? null);
  }
}

/** Asks for a picture file. `null` when cancelled or outside Tauri. */
export async function choosePicture(): Promise<string | null> {
  if (!isTauri()) return null;
  const path = await open({
    multiple: false,
    directory: false,
    filters: [{ name: 'Picture', extensions: [...TRACING_EXTENSIONS] }],
  });
  return typeof path === 'string' ? path : null;
}
