import {
  GRADIENT_EXTENSION,
  parseGradients,
  serializeGradients,
  type Gradient,
  type NamedGradient,
} from '@lumencarta/core';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';

const FILTERS = [
  { name: 'Lumencarta gradients', extensions: [GRADIENT_EXTENSION.slice(1)] },
] as const;
const filters = () => FILTERS.map((f) => ({ ...f, extensions: [...f.extensions] }));

/**
 * The user's own gradients (phase 18, Q-163): kept in the app's settings, for every map. The colour
 * fields of every panel share them.
 */
export class SavedGradients {
  list = $state.raw<readonly NamedGradient[]>([]);
  /** What went wrong or was done last, for the user; null: nothing. */
  message = $state<string | null>(null);
  #store: (list: NamedGradient[]) => Promise<boolean> = () => Promise.resolve(true);

  /** Takes the list from the settings, and how to store it there. */
  connect(
    list: readonly NamedGradient[],
    store: (list: NamedGradient[]) => Promise<boolean>,
  ): void {
    this.list = list;
    this.#store = store;
  }

  /** Saves a gradient; one of the same name is replaced. */
  add(name: string, stops: Gradient): Promise<boolean> {
    const trimmed = name.trim().slice(0, 60);
    if (trimmed === '') return Promise.resolve(false);
    return this.#set([
      ...this.list.filter((g) => g.name !== trimmed),
      { name: trimmed, stops: stops.map((s) => ({ ...s })) },
    ]);
  }

  remove(name: string): Promise<boolean> {
    return this.#set(this.list.filter((g) => g.name !== name));
  }

  /** Adds the gradients of a file; those of the same name are replaced. */
  async importText(text: string): Promise<boolean> {
    const read = parseGradients(text);
    if (!read.ok) {
      this.message = read.message;
      return false;
    }
    const names = read.gradients.map((g) => g.name);
    const done = await this.#set([
      ...this.list.filter((g) => !names.includes(g.name)),
      ...read.gradients,
    ]);
    if (done) this.message = `Imported: ${names.join(', ')}.`;
    return done;
  }

  async importFile(): Promise<void> {
    if (!isTauri()) return;
    const path = await open({ multiple: false, directory: false, filters: filters() });
    if (typeof path !== 'string') return;
    try {
      await this.importText(await invoke<string>('read_text_file', { path }));
    } catch (error) {
      this.message = `Cannot read "${path}": ${String(error)}`;
    }
  }

  /** Writes all saved gradients to a file the user chooses. */
  async exportFile(): Promise<void> {
    if (!isTauri() || this.list.length === 0) return;
    const chosen = await save({
      filters: filters(),
      defaultPath: `gradients${GRADIENT_EXTENSION}`,
    });
    if (chosen === null) return;
    const path = chosen.endsWith(GRADIENT_EXTENSION) ? chosen : `${chosen}${GRADIENT_EXTENSION}`;
    try {
      await invoke('write_text_file', { path, contents: serializeGradients(this.list) });
      this.message = `Saved to ${path}.`;
    } catch (error) {
      this.message = `Cannot write "${path}": ${String(error)}`;
    }
  }

  async #set(list: readonly NamedGradient[]): Promise<boolean> {
    const next = [...list].sort((a, b) => a.name.localeCompare(b.name));
    if (!(await this.#store(next))) return false;
    this.list = next;
    this.message = null;
    return true;
  }
}

export const savedGradients = new SavedGradients();
