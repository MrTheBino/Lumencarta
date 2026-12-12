import type { StraightImage } from './straight-pixels';

interface Waiting {
  readonly image: Promise<StraightImage | null>;
  /** How many copies are still to be made from it. */
  users: number;
}

/**
 * The pixels of images while recoloured copies of them are made (phase 19): copies of one image that
 * are asked for together decode it once. The last one lets the pixels go, so they need no memory
 * afterwards.
 */
export class WaitingPixels {
  readonly #waiting = new Map<string, Waiting>();

  /** How many images are held at the moment (tests). */
  get size(): number {
    return this.#waiting.size;
  }

  /**
   * Pixels of one's own to change; null when the image is not available. `read` runs only when
   * nobody else is waiting for the same key.
   */
  async copy(
    key: string,
    read: () => Promise<StraightImage | null>,
  ): Promise<StraightImage | null> {
    const waiting = this.#waiting.get(key) ?? { image: read(), users: 0 };
    this.#waiting.set(key, waiting);
    waiting.users++;
    try {
      const image = await waiting.image;
      if (!image) return null;
      // The last one may change the pixels themselves: nobody reads them after it.
      return waiting.users === 1 ? image : { ...image, rgba: image.rgba.slice() };
    } finally {
      waiting.users--;
      if (waiting.users === 0) this.#waiting.delete(key);
    }
  }
}
