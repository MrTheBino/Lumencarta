import type { TextureRef } from '@lumencarta/core';
import { ImageSource, Texture } from 'pixi.js';

/** Loads the bytes of a texture (pack file or built-in); null if it is not available. */
export type TextureBytesLoader = (ref: TextureRef) => Promise<Uint8Array | null>;

export function textureKey(ref: TextureRef): string {
  return 'builtin' in ref ? `builtin\0${ref.builtin}` : `${ref.pack}\0${ref.path}`;
}

/** An image's alpha channel at reduced size, with the image's own size. */
export interface AlphaMask {
  readonly alpha: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly imageWidth: number;
  readonly imageHeight: number;
}

/**
 * Decodes textures once and keeps them. Missing textures resolve to null; callers draw a visible
 * placeholder instead (never silently left out).
 */
export class TextureCache {
  readonly #cache = new Map<string, Promise<Texture | null>>();
  /** Image sizes of textures decoded so far (hit tests need them synchronously). */
  readonly #sizes = new Map<string, { width: number; height: number }>();
  readonly #masks = new Map<string, Promise<AlphaMask | null>>();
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

  /**
   * The image's alpha, scaled down to at most `maxSize` pixels per side (objects that block light
   * by their outline, ADR-0016). Null if the image is not available.
   */
  alphaMask(ref: TextureRef, maxSize = 64): Promise<AlphaMask | null> {
    const key = `${textureKey(ref)}\0${String(maxSize)}`;
    let mask = this.#masks.get(key);
    if (!mask) {
      this.#pending++;
      mask = this.#decodeMask(ref, maxSize).finally(() => {
        this.#pending--;
        if (this.#pending === 0) for (const resolve of this.#idle.splice(0)) resolve();
      });
      this.#masks.set(key, mask);
    }
    return mask;
  }

  async #decodeMask(ref: TextureRef, maxSize: number): Promise<AlphaMask | null> {
    try {
      const bytes = await this.load(ref);
      if (!bytes) return null;
      const full = await createImageBitmap(new Blob([bytes.slice()]));
      const k = Math.min(1, maxSize / Math.max(full.width, full.height));
      const width = Math.max(1, Math.round(full.width * k));
      const height = Math.max(1, Math.round(full.height * k));
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) return null;
      context.drawImage(full, 0, 0, width, height);
      const rgba = context.getImageData(0, 0, width, height).data;
      const alpha = new Uint8Array(width * height);
      for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3] ?? 0;
      const mask = { alpha, width, height, imageWidth: full.width, imageHeight: full.height };
      full.close();
      return mask;
    } catch (error) {
      console.error(`Cannot read the outline of ${textureKey(ref)}:`, error);
      return null;
    }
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
