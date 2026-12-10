import { invoke } from '@tauri-apps/api/core';
import { join, tempDir } from '@tauri-apps/api/path';
import { open, save } from '@tauri-apps/plugin-dialog';
import type { ByteSource, PlannedFile } from '@lumencarta/ddpack';
import type { PackHost } from './pack-host';

const IMAGES = [{ name: 'Images', extensions: ['png', 'webp', 'jpg', 'jpeg'] }];
const PACKS = [{ name: 'Lumencarta pack', extensions: ['lcpack'] }];

/** The pack editor's file access in the app (Tauri dialogs and the Rust commands of ADR-0022). */
export const tauriPackHost: PackHost = {
  async pickImages() {
    const picked = await open({ multiple: true, directory: false, filters: IMAGES });
    return picked === null ? null : Array.isArray(picked) ? picked : [picked];
  },
  async pickFolder() {
    const picked = await open({ multiple: false, directory: true });
    return typeof picked === 'string' ? picked : null;
  },
  listImages: (dir) => invoke<string[]>('list_image_files', { dir }),
  async readFile(path) {
    return new Uint8Array(await invoke<ArrayBuffer>('read_file_bytes', { path }));
  },
  async pickPack() {
    const picked = await open({ multiple: false, directory: false, filters: PACKS });
    return typeof picked === 'string' ? picked : null;
  },
  async openSource(path): Promise<ByteSource> {
    const size = await invoke<number>('file_size', { path });
    return {
      size,
      read: async (offset, length) =>
        new Uint8Array(await invoke<ArrayBuffer>('read_file_range', { path, offset, length })),
    };
  },
  async pickSave(suggestedName) {
    return save({ filters: PACKS, defaultPath: `${suggestedName}.lcpack` });
  },
  tempPackPath: async (id) => join(await tempDir(), `lumencarta-try-${id}.lcpack`),
  write: (plan: readonly PlannedFile[], out: string, opened: string | null) =>
    invoke<number>('pack_write', {
      plan: plan.map((f) => (f.type === 'bytes' ? { ...f, bytes: Array.from(f.bytes) } : f)),
      out,
      opened,
    }),
};
