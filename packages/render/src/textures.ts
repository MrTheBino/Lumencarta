import type { TextureRef } from '@lumencarta/core';
import { Texture } from 'pixi.js';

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
  #pending = 0;
  #idle: (() => void)[] = [];

  constructor(private readonly load: TextureBytesLoader) {}

  get(ref: TextureRef, repeat = false): Promise<Texture | null> {
    const key = `${textureKey(ref)}\0${repeat ? 'repeat' : 'clamp'}`;
    let texture = this.#cache.get(key);
    if (!texture) {
      this.#pending++;
      texture = this.#decode(ref, repeat).finally(() => {
        this.#pending--;
        if (this.#pending === 0) for (const resolve of this.#idle.splice(0)) resolve();
      });
      this.#cache.set(key, texture);
    }
    return texture;
  }

  /** Resolves when no texture is being loaded (used by screenshot tests). */
  whenIdle(): Promise<void> {
    return this.#pending === 0
      ? Promise.resolve()
      : new Promise((resolve) => this.#idle.push(resolve));
  }

  async #decode(ref: TextureRef, repeat: boolean): Promise<Texture | null> {
    try {
      const bytes = await this.load(ref);
      if (!bytes) return null;
      const bitmap = await createImageBitmap(new Blob([bytes.slice()]));
      const texture = Texture.from(bitmap);
      if (repeat) texture.source.style.addressMode = 'repeat';
      return texture;
    } catch (error) {
      console.error(`Cannot load texture ${textureKey(ref)}:`, error);
      return null;
    }
  }
}
