import type { TextureRef } from '@lumencarta/core';
import { ImageSource, Texture } from 'pixi.js';
import { recolorKey, recolorPixels, type ColorableLimits, type Recolor } from './recolor';

/** Loads the bytes of a texture (pack file or built-in); null if it is not available. */
export type TextureBytesLoader = (ref: TextureRef) => Promise<Uint8Array | null>;

export function textureKey(ref: TextureRef): string {
  return 'builtin' in ref ? `builtin\0${ref.builtin}` : `${ref.pack}\0${ref.path}`;
}

/** The limits of an image with a colourable part; undefined for every other image. */
export type ColorLimitsOf = (ref: TextureRef) => ColorableLimits | undefined;

/** Recoloured copies nobody draws any more that are kept for undo and redo. */
const IDLE_COPIES = 32;

/** A recoloured copy of an image (ADR-0027) and how many displays draw it. */
interface ColoredCopy {
  readonly texture: Promise<Texture | null>;
  users: number;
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

  /** Recoloured copies by image and colour; the least recently released come first. */
  readonly #colored = new Map<string, ColoredCopy>();

  constructor(
    private readonly load: TextureBytesLoader,
    private readonly colorLimits: ColorLimitsOf = () => undefined,
  ) {}

  /**
   * A copy of the image in other colours, made once per image and colour. Call `release` when the
   * display that draws it is destroyed: copies without users are freed, oldest first.
   */
  colored(
    ref: TextureRef,
    repeat: boolean,
    color: Recolor,
  ): { readonly texture: Promise<Texture | null>; readonly release: () => void } {
    const key = `${textureKey(ref)}\0${repeat ? 'repeat' : 'clamp'}\0${recolorKey(color)}`;
    let copy = this.#colored.get(key);
    if (!copy) {
      copy = { texture: this.#track(this.#decodeColored(ref, repeat, color)), users: 0 };
      this.#colored.set(key, copy);
    }
    const used = copy;
    used.users++;
    let released = false;
    return {
      texture: used.texture,
      release: () => {
        if (released) return;
        released = true;
        used.users--;
        if (used.users > 0) return;
        this.#colored.delete(key);
        this.#colored.set(key, used); // now the most recently released
        this.#freeIdleCopies();
      },
    };
  }

  /** How many recoloured copies are held (tests, measurements). */
  get coloredCopies(): number {
    return this.#colored.size;
  }

  #freeIdleCopies(): void {
    const idle = [...this.#colored].filter(([, c]) => c.users === 0);
    for (const [key, copy] of idle.slice(0, Math.max(0, idle.length - IDLE_COPIES))) {
      this.#colored.delete(key);
      void copy.texture.then((t) => t?.destroy(true));
    }
  }

  /** Counts a load, so that `whenIdle` waits for it. */
  #track<T>(load: Promise<T>): Promise<T> {
    this.#pending++;
    return load.finally(() => {
      this.#pending--;
      if (this.#pending === 0) for (const resolve of this.#idle.splice(0)) resolve();
    });
  }

  async #decodeColored(ref: TextureRef, repeat: boolean, color: Recolor): Promise<Texture | null> {
    try {
      const bytes = await this.load(ref);
      if (!bytes) return null;
      const bitmap = await createImageBitmap(new Blob([bytes.slice()]));
      const { width, height } = bitmap;
      const context = new OffscreenCanvas(width, height).getContext('2d', {
        willReadFrequently: true,
      });
      if (!context) throw new Error('no 2D canvas');
      context.drawImage(bitmap, 0, 0);
      bitmap.close();
      const image = context.getImageData(0, 0, width, height);
      recolorPixels(image.data, color, this.colorLimits(ref));
      const texture = Texture.from(await createImageBitmap(image));
      if (repeat) texture.source.style.addressMode = 'repeat';
      this.#sizes.set(textureKey(ref), { width, height });
      return texture;
    } catch (error) {
      console.error(`Cannot recolour texture ${textureKey(ref)}:`, error);
      return null;
    }
  }

  /**
   * `straight`: keep the colours as stored, without multiplying them by alpha. Terrain needs this:
   * DungeonDraft ignores the alpha of terrain textures (measured, dungeondraft-terrain.md), and
   * pack terrain textures are often mostly transparent.
   */
  get(ref: TextureRef, repeat = false, straight = false): Promise<Texture | null> {
    const key = `${textureKey(ref)}\0${repeat ? 'repeat' : 'clamp'}${straight ? '\0straight' : ''}`;
    let texture = this.#cache.get(key);
    if (!texture) {
      texture = this.#track(
        this.#decode(ref, repeat, straight).then((t) => {
          if (t) this.#sizes.set(textureKey(ref), { width: t.width, height: t.height });
          return t;
        }),
      );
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
      mask = this.#track(this.#decodeMask(ref, maxSize));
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
