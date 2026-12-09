import { invoke, isTauri } from '@tauri-apps/api/core';
import { ask, open, save } from '@tauri-apps/plugin-dialog';
import type { FileAccess } from '@lumencarta/core';

/** File access through the Tauri shell (only `.lumencarta` files, written atomically). */
export const tauriFiles: FileAccess = {
  read: (path) => invoke<string>('read_map_file', { path }),
  write: (path, contents) => invoke<undefined>('write_map_file', { path, contents }),
};

/** In-memory files for the browser build (screenshot tests, `vite` dev server). */
export function memoryFiles(): FileAccess {
  const files = new Map<string, string>();
  return {
    read: (path) => {
      const text = files.get(path);
      return text === undefined ? Promise.reject(new Error('No such file')) : Promise.resolve(text);
    },
    write: (path, text) => {
      files.set(path, text);
      return Promise.resolve();
    },
  };
}

const FILTERS = [{ name: 'Lumencarta map', extensions: ['lumencarta'] }];

/** Asks for a map file to open. `null` when cancelled or outside Tauri. */
export async function chooseFileToOpen(): Promise<string | null> {
  if (!isTauri()) return null;
  const path = await open({ multiple: false, directory: false, filters: FILTERS });
  return typeof path === 'string' ? path : null;
}

/** Asks where to save a map. Adds the extension if the user left it out. */
export async function chooseFileToSave(suggestedName: string): Promise<string | null> {
  if (!isTauri()) return null;
  const path = await save({ filters: FILTERS, defaultPath: `${suggestedName}.lumencarta` });
  if (path === null) return null;
  return path.endsWith('.lumencarta') ? path : `${path}.lumencarta`;
}

/** Asks for a folder (e.g. the pack folder). `null` when cancelled or outside Tauri. */
export async function chooseFolder(): Promise<string | null> {
  if (!isTauri()) return null;
  const path = await open({ multiple: false, directory: true });
  return typeof path === 'string' ? path : null;
}

/** Asks whether unsaved changes may be discarded. */
export async function confirmDiscard(): Promise<boolean> {
  const message = 'The map has unsaved changes. Discard them?';
  if (!isTauri()) return window.confirm(message);
  return ask(message, {
    title: 'Unsaved changes',
    kind: 'warning',
    okLabel: 'Discard',
    cancelLabel: 'Cancel',
  });
}
