/**
 * Autosave and recovery (P11-03, Q-076): while the map has unsaved changes, a copy goes to a
 * recovery file every few minutes – never into the user's own file. After a crash the next start
 * offers it back.
 */
import { invoke } from '@tauri-apps/api/core';
import { parseMap, serializeMap, type ExtensionRegistry, type MapState } from '@lumencarta/core';

/** Where recovery files live: the Tauri cache folder, or the browser's local storage. */
export interface RecoveryStore {
  write(mapId: string, text: string): Promise<void>;
  remove(mapId: string): Promise<void>;
  list(): Promise<{ id: string; text: string }[]>;
}

export const tauriRecoveryStore: RecoveryStore = {
  write: (mapId, text) => invoke<undefined>('recovery_write', { mapId, text }),
  remove: (mapId) => invoke<undefined>('recovery_remove', { mapId }),
  list: () => invoke<{ id: string; text: string }[]>('recovery_list'),
};

const PREFIX = 'lumencarta.recovery.';

/** Recovery in local storage (browser build; survives a reload like a crash). */
export function localRecoveryStore(storage: Storage = localStorage): RecoveryStore {
  return {
    write: (mapId, text) => {
      storage.setItem(PREFIX + mapId, text);
      return Promise.resolve();
    },
    remove: (mapId) => {
      storage.removeItem(PREFIX + mapId);
      return Promise.resolve();
    },
    list: () => {
      const found: { id: string; text: string }[] = [];
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key?.startsWith(PREFIX))
          found.push({ id: key.slice(PREFIX.length), text: storage.getItem(key) ?? '' });
      }
      return Promise.resolve(found);
    },
  };
}

/** One recovery file: the map as a map file, the file it belongs to and when it was written. */
export interface Recovery {
  readonly mapId: string;
  readonly name: string;
  /** The map's own file, or null if it was never saved. */
  readonly path: string | null;
  readonly savedAt: string;
  readonly mapText: string;
}

const FORMAT = 'lumencarta-recovery';

/** The text of a recovery file. */
export function recoveryText(map: MapState, path: string | null, now: Date): string {
  return JSON.stringify({
    format: FORMAT,
    version: 1,
    name: map.name,
    path,
    savedAt: now.toISOString(),
    map: serializeMap(map),
  });
}

/** Reads a recovery file; null if it is not one (it is then ignored). */
export function parseRecovery(mapId: string, text: string): Recovery | null {
  try {
    const raw = JSON.parse(text) as Record<string, unknown>;
    if (raw['format'] !== FORMAT || typeof raw['map'] !== 'string') return null;
    return {
      mapId,
      name: typeof raw['name'] === 'string' ? raw['name'] : 'Untitled map',
      path: typeof raw['path'] === 'string' ? raw['path'] : null,
      savedAt: typeof raw['savedAt'] === 'string' ? raw['savedAt'] : '',
      mapText: raw['map'],
    };
  } catch {
    return null;
  }
}

/** The map of a recovery file, checked and migrated like an opened file. */
export function recoveredMap(
  recovery: Recovery,
  registry: ExtensionRegistry,
): { ok: true; map: MapState } | { ok: false; message: string } {
  const parsed = parseMap(recovery.mapText, undefined, registry);
  return parsed.ok ? { ok: true, map: parsed.map } : { ok: false, message: parsed.error.message };
}

/**
 * Writes a recovery copy when the map has unsaved changes it has not written yet; removes it when
 * the map is saved or left.
 */
export class Autosaver {
  #written: MapState | null = null;

  constructor(
    private readonly store: RecoveryStore,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Called every interval. Returns whether it wrote a copy. */
  async tick(state: { map: MapState; path: string | null; dirty: boolean }): Promise<boolean> {
    if (!state.dirty || state.map === this.#written) return false;
    await this.store.write(state.map.id, recoveryText(state.map, state.path, this.now()));
    this.#written = state.map;
    return true;
  }

  /** The map was saved, or left after the user agreed to discard it: its copy goes. */
  async forget(mapId: string): Promise<void> {
    this.#written = null;
    await this.store.remove(mapId);
  }
}
