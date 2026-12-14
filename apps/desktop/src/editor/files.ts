import { invoke, isTauri } from '@tauri-apps/api/core';
import { ask, open, save } from '@tauri-apps/plugin-dialog';
import type { FileAccess } from '@lumencarta/core';
import { readLcplugin, type PluginFile } from './plugin-install';

/** File access through the Tauri shell (`.lumencarta` maps and `.lcrec` recordings, written atomically). */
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

/**
 * Asks where to save a recording of actions (ADR-0025). Outside Tauri (tests) the suggested name
 * is used. Adds the extension if the user left it out.
 */
export async function chooseRecordingPath(suggestedName: string): Promise<string | null> {
  if (!isTauri()) return `${suggestedName}.lcrec`;
  const path = await save({
    filters: [{ name: 'Lumencarta recording', extensions: ['lcrec'] }],
    defaultPath: `${suggestedName}.lcrec`,
  });
  if (path === null) return null;
  return path.toLowerCase().endsWith('.lcrec') ? path : `${path}.lcrec`;
}

/** Asks for a folder (e.g. the pack folder). `null` when cancelled or outside Tauri. */
export async function chooseFolder(): Promise<string | null> {
  if (!isTauri()) return null;
  const path = await open({ multiple: false, directory: true });
  return typeof path === 'string' ? path : null;
}

/** Asks whether unsaved work found after a crash shall be restored. */
export async function confirmRestore(name: string, when: string): Promise<boolean> {
  const message = `Lumencarta found unsaved work on "${name}" from ${when}. Restore it?`;
  if (!isTauri()) return window.confirm(message);
  return ask(message, {
    title: 'Restore unsaved work',
    kind: 'info',
    okLabel: 'Restore',
    cancelLabel: 'Discard',
  });
}

/** Asks whether a map that cannot be opened goes from the list of recent ones (Q-179). */
export async function confirmForget(name: string, reason: string): Promise<boolean> {
  const message = `"${name}" cannot be opened.\n${reason}\n\nTake it off the list of recent maps? The file itself is not touched.`;
  if (!isTauri()) return window.confirm(message);
  return ask(message, {
    title: 'Open recent',
    kind: 'warning',
    okLabel: 'Take off the list',
    cancelLabel: 'Keep',
  });
}

const EXPORT_FILTERS = {
  png: { name: 'PNG image', extensions: ['png'] },
  webp: { name: 'WebP image', extensions: ['webp'] },
  dd2vtt: { name: 'Universal VTT (Foundry)', extensions: ['dd2vtt'] },
  lcscene: { name: 'Foundry scene with levels (Lumencarta)', extensions: ['lcscene'] },
} as const;

/** Asks where to export. Adds the extension if the user left it out. */
export async function chooseExportPath(
  format: keyof typeof EXPORT_FILTERS,
  suggestedName: string,
): Promise<string | null> {
  if (!isTauri()) return `${suggestedName}.${format}`; // the browser build keeps it in memory
  const path = await save({
    filters: [{ ...EXPORT_FILTERS[format], extensions: [...EXPORT_FILTERS[format].extensions] }],
    defaultPath: `${suggestedName}.${format}`,
  });
  if (path === null) return null;
  return path.toLowerCase().endsWith(`.${format}`) ? path : `${path}.${format}`;
}

/** Which of these files exist already (none in the browser build). */
export function existingFiles(paths: readonly string[]): Promise<string[]> {
  return isTauri() ? invoke<string[]>('existing_files', { paths }) : Promise.resolve([]);
}

/** Asks where to write a plugin export. Adds the extension if the user left it out. */
export async function choosePluginExportPath(
  extension: string,
  title: string,
  suggestedName: string,
): Promise<string | null> {
  if (!isTauri()) return `${suggestedName}.${extension}`;
  const path = await save({
    filters: [{ name: title, extensions: [extension] }],
    defaultPath: `${suggestedName}.${extension}`,
  });
  if (path === null) return null;
  return path.toLowerCase().endsWith(`.${extension}`) ? path : `${path}.${extension}`;
}

/** Asks for a `.lcplugin` file and reads its files (P11-05). `null` when cancelled. */
export async function chooseLcplugin(): Promise<PluginFile[] | null> {
  if (!isTauri()) return null;
  const path = await open({
    multiple: false,
    directory: false,
    filters: [{ name: 'Lumencarta plugin', extensions: ['lcplugin'] }],
  });
  if (typeof path !== 'string') return null;
  const bytes = new Uint8Array(await invoke<ArrayBuffer>('read_file_bytes', { path }));
  return readLcplugin(bytes, path.split(/[\\/]/).at(-1) ?? path);
}

/** Asks for a built plugin folder and reads its files. `null` when cancelled. */
export async function choosePluginFolder(): Promise<PluginFile[] | null> {
  if (!isTauri()) return null;
  const path = await open({ multiple: false, directory: true });
  if (typeof path !== 'string') return null;
  const files = await invoke<[string, string][]>('read_plugin_folder', { path });
  return files.map(([name, text]) => ({ name, text }));
}

/** Asks before installing, updating or removing a plugin. */
export async function confirmPluginInstall(question: string): Promise<boolean> {
  if (!isTauri()) return window.confirm(question);
  return ask(question, { title: 'Plugins', kind: 'info', okLabel: 'OK', cancelLabel: 'Cancel' });
}
