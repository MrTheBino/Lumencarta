import type { TextureRef } from '@lumencarta/core';
import { ImageSource, Texture } from 'pixi.js';

/** Loads the bytes of a texture (pack file or built-in); null if it is not available. */
export type TextureBytesLoader = (ref: TextureRef) => Promise<Uint8Array | null>;

export function textureKey(ref: TextureRef): string {
  return 'builtin' in ref ? `builtin\0${ref.builtin}` : `${ref.pack}\0${ref.path}`;
}

/**
 * Decodes textures once and keeps them. Missing textures resolve to null; callers draw a visible
 * placeholder instead (never silently left out).
 */
export class TextureCache {
  readonly #cache = new Map<string, Promise<Texture | null>>();
  /** Image sizes of textures decoded so far (hit tests need them synchronously). */
  readonly #sizes = new Map<string, { width: number; height: number }>();
  #pending = 0;
  #idle: (() => void)[] = [];

  constructor(private readonly load: TextureBytesLoader) {}

  /**
   * `straight`: keep the colours as stored, without multiplying them by alpha. Terrain needs this:
   * DungeonDraft ignores the alpha of terrain textures (measured, dungeondraft-terrain.md), and
   * pack terrain textures are often mostly transparent.
   */
  get(ref: TextureRef, repeat = false, straight = false): Promise<Texture | null> {
    const key = `${textureKey(ref)}\0${repeat ? 'repeat' : 'clamp'}${straight ? '\0straight' : ''}`;
    let texture = this.#cache.get(key);
    if (!texture) {
      this.#pending++;
      texture = this.#decode(ref, repeat, straight)
        .then((t) => {
          if (t) this.#sizes.set(textureKey(ref), { width: t.width, height: t.height });
          return t;
        })
        .finally(() => {
          this.#pending--;
          if (this.#pending === 0) for (const resolve of this.#idle.splice(0)) resolve();
        });
      this.#cache.set(key, texture);
    }
    return texture;
  }

  /** Size of a texture once it was loaded, else undefined. */
  sizeOf(ref: TextureRef): { width: number; height: number } | undefined {
    return this.#sizes.get(textureKey(ref));
  }

  /** Resolves when no texture is being loaded (used by screenshot tests). */
  whenIdle(): Promise<void> {
    return this.#pending === 0
      ? Promise.resolve()
      : new Promise((resolve) => this.#idle.push(resolve));
  }

  async #decode(ref: TextureRef, repeat: boolean, straight: boolean): Promise<Texture | null> {
    try {
      const bytes = await this.load(ref);
      if (!bytes) return null;
      const blob = new Blob([bytes.slice()]);
      const texture = straight
        ? new Texture({
            source: new ImageSource({
              resource: await createImageBitmap(blob, { premultiplyAlpha: 'none' }),
              alphaMode: 'no-premultiply-alpha',
            }),
          })
        : Texture.from(await createImageBitmap(blob));
      if (repeat) texture.source.style.addressMode = 'repeat';
      return texture;
    } catch (error) {
      console.error(`Cannot load texture ${textureKey(ref)}:`, error);
      return null;
    }
  }
}
