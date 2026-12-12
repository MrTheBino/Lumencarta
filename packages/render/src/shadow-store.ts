import type { Area, Ring } from '@lumencarta/geometry';

/**
 * What the light maps of one texture cache share (phase 19): the outlines of images, and the long
 * shadows of objects. The editor's light map, previews and exports each have a light map of their
 * own, and a preview without the editor gets its map anew every time; without this, every one of
 * them computes thousands of equal shadows again.
 */
export class ShadowStore {
  /** Outline rings by image; missing until loaded, empty when the image is not available. */
  readonly outlines = new Map<string, readonly Ring[]>();
  #kept = new Map<string, Area>();
  #used = new Map<string, Area>();
  #complete = true;

  /** How many shadows are held (tests). */
  get size(): number {
    return new Set([...this.#kept.keys(), ...this.#used.keys()]).size;
  }

  /** Begins a pass over all objects of a floor. */
  begin(): void {
    this.#used = new Map();
    this.#complete = true;
  }

  /**
   * The shadow under `key`, which holds everything it depends on; `make` runs only when no earlier
   * pass had it.
   */
  shadow(key: string, make: () => Area): Area {
    const area = this.#used.get(key) ?? this.#kept.get(key) ?? make();
    this.#used.set(key, area);
    return area;
  }

  /** An object's outline is still loading: this pass does not tell which shadows are needed. */
  incomplete(): void {
    this.#complete = false;
  }

  /**
   * Ends the pass. Only the shadows of the last complete pass are kept, so moving an object or the
   * sun does not pile up old ones.
   */
  end(): void {
    if (this.#complete) this.#kept = this.#used;
    else for (const [key, area] of this.#used) this.#kept.set(key, area);
    this.#used = new Map();
  }
}
