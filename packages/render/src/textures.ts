import type { FontFace, TextureRef } from '@lumencarta/core';
import { loadOutlines, type LetterOutlines } from './text-outlines';
import { BufferImageSource, Texture } from 'pixi.js';
import { recolorKey, recolorPixels, type ColorableLimits, type Recolor } from './recolor';
import { straightPixels, type StraightImage } from './straight-pixels';
import { WaitingPixels } from './waiting-pixels';

/** Loads the bytes of a texture (pack file or built-in); null if it is not available. */
export type TextureBytesLoader = (ref: TextureRef) => Promise<Uint8Array | null>;

export function textureKey(ref: TextureRef): string {
  return 'builtin' in ref ? `builtin\0${ref.builtin}` : `${ref.pack}\0${ref.path}`;
}

/** The limits of an image with a colourable part; undefined for every other image. */
export type ColorLimitsOf = (ref: TextureRef) => ColorableLimits | undefined;

/** Recoloured copies nobody draws any more that are kept for undo and redo (the default). */
const IDLE_COPIES = 32;

/** Loads the bytes of a picture file by its path; null if it cannot be read. */
export type PictureBytesLoader = (path: string) => Promise<Uint8Array | null>;

/** Longest side of a tracing image as drawn (ADR-0028); larger pictures are scaled down. */
export const PICTURE_MAX_PX = 4096;

/** Pictures nobody draws any more that are kept (switching floors, undo and redo). */
const IDLE_PICTURES = 2;

/** A texture made for displays that release it, and how many draw it. */
interface SharedTexture {
  readonly texture: Promise<Texture | null>;
  users: number;
}

/** One use of a shared texture: draw `texture`, call `release` when done. */
export interface SharedUse {
  readonly texture: Promise<Texture | null>;
  readonly release: () => void;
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
  readonly #colored = new Map<string, SharedTexture>();
  /** Pixels that several recoloured copies of one image are made from (phase 19). */
  readonly #pixels = new WaitingPixels();
  /** Tracing images by path; the least recently released come first. */
  readonly #pictures = new Map<string, SharedTexture>();

  constructor(
    private readonly load: TextureBytesLoader,
    private readonly colorLimits: ColorLimitsOf = () => undefined,
    private readonly loadPicture: PictureBytesLoader = () => Promise.resolve(null),
    private readonly idleCopies = IDLE_COPIES,
  ) {}

  /**
   * A copy of the image in other colours, made once per image and colour. Call `release` when the
   * display that draws it is destroyed: copies without users are freed, oldest first.
   */
  colored(ref: TextureRef, repeat: boolean, color: Recolor): SharedUse {
    const key = `${textureKey(ref)}\0${repeat ? 'repeat' : 'clamp'}\0${recolorKey(color)}`;
    return this.#share(this.#colored, key, this.idleCopies, () =>
      this.#decodeColored(ref, repeat, color),
    );
  }

  /**
   * A picture file (a tracing image, ADR-0028), decoded once and at most PICTURE_MAX_PX on its
   * longer side; null when it cannot be read. Call `release` when it is no longer drawn.
   */
  picture(path: string): SharedUse {
    return this.#share(this.#pictures, path, IDLE_PICTURES, () => this.#decodePicture(path));
  }

  /** Reads the picture again at its next use (the file was changed or put back). */
  forgetPicture(path: string): void {
    const held = this.#pictures.get(path);
    this.#pictures.delete(path);
    if (held?.users === 0) void held.texture.then((t) => t?.destroy(true));
  }

  /** One more user of a texture, made when it is not there yet. */
  #share(
    held: Map<string, SharedTexture>,
    key: string,
    keepIdle: number,
    make: () => Promise<Texture | null>,
  ): SharedUse {
    const used = held.get(key) ?? { texture: this.#track(make()), users: 0 };
    held.set(key, used);
    used.users++;
    let released = false;
    return {
      texture: used.texture,
      release: () => {
        if (released) return;
        released = true;
        used.users--;
        if (used.users > 0) return;
        if (held.get(key) !== used) {
          void used.texture.then((t) => t?.destroy(true)); // forgotten meanwhile
          return;
        }
        held.delete(key);
        held.set(key, used); // now the most recently released
        const idle = [...held].filter(([, c]) => c.users === 0);
        for (const [k, c] of idle.slice(0, Math.max(0, idle.length - keepIdle))) {
          held.delete(k);
          void c.texture.then((t) => t?.destroy(true));
        }
      },
    };
  }

  async #decodePicture(path: string): Promise<Texture | null> {
    try {
      const bytes = await this.loadPicture(path);
      if (!bytes) return null;
      const full = await createImageBitmap(new Blob([bytes.slice()]));
      const k = Math.min(1, PICTURE_MAX_PX / Math.max(full.width, full.height));
      let bitmap = full;
      if (k < 1) {
        const canvas = new OffscreenCanvas(
          Math.max(1, Math.round(full.width * k)),
          Math.max(1, Math.round(full.height * k)),
        );
        const context = canvas.getContext('2d');
        if (!context) throw new Error('no 2D canvas');
        context.imageSmoothingQuality = 'high';
        context.drawImage(full, 0, 0, canvas.width, canvas.height);
        full.close();
        bitmap = canvas.transferToImageBitmap();
      }
      const texture = Texture.from(bitmap);
      // Seen from far away, a picture with a grid of its own flickers without smaller copies.
      texture.source.autoGenerateMipmaps = true;
      texture.source.updateMipmaps();
      return texture;
    } catch (error) {
      console.error(`Cannot load the picture "${path}":`, error);
      return null;
    }
  }

  /** How many recoloured copies are held (tests, measurements). */
  get coloredCopies(): number {
    return this.#colored.size;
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
      const pixels = await this.#pixels.copy(textureKey(ref), () => this.#readPixels(ref));
      if (!pixels) return null;
      const { width, height, rgba } = pixels;
      recolorPixels(rgba, color, this.colorLimits(ref));
      const image = new ImageData(rgba, width, height);
      const texture = Texture.from(await createImageBitmap(image));
      if (repeat) texture.source.style.addressMode = 'repeat';
      this.#sizes.set(textureKey(ref), { width, height });
      return texture;
    } catch (error) {
      console.error(`Cannot recolour texture ${textureKey(ref)}:`, error);
      return null;
    }
  }

  /** The colours of an image as a 2D canvas gives them. */
  async #readPixels(ref: TextureRef): Promise<StraightImage | null> {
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
    return { width, height, rgba: context.getImageData(0, 0, width, height).data };
  }

  get(ref: TextureRef, repeat = false): Promise<Texture | null> {
    const key = `${textureKey(ref)}\0${repeat ? 'repeat' : 'clamp'}`;
    return this.#once(key, ref, () => this.#decode(ref, repeat));
  }

  /** The image with its colours as stored, not multiplied by its alpha (light textures). */
  straight(ref: TextureRef): Promise<Texture | null> {
    return this.#once(`${textureKey(ref)}\0straight`, ref, () => this.#decodeStraight(ref, null));
  }

  /**
   * A terrain texture, repeating, with its colours as stored and not multiplied by alpha:
   * DungeonDraft ignores the alpha of terrain textures (measured, dungeondraft-terrain.md), and
   * pack terrain textures are often mostly transparent. With a colour it is a copy of its own,
   * like `colored`; call `release` when it is no longer drawn.
   */
  terrain(ref: TextureRef, color: Recolor | null): SharedUse {
    const key = `${textureKey(ref)}\0terrain`;
    if (color)
      return this.#share(this.#colored, `${key}\0${recolorKey(color)}`, this.idleCopies, () =>
        this.#decodeStraight(ref, { color }),
      );
    return {
      texture: this.#once(key, ref, () => this.#decodeStraight(ref, { color: null })),
      release: () => undefined,
    };
  }

  /** The texture under `key`, decoded at its first use. */
  #once(
    key: string,
    ref: TextureRef,
    decode: () => Promise<Texture | null>,
  ): Promise<Texture | null> {
    let texture = this.#cache.get(key);
    if (!texture) {
      texture = this.#track(
        decode().then((t) => {
          if (t) this.#sizes.set(textureKey(ref), { width: t.width, height: t.height });
          return t;
        }),
      );
      this.#cache.set(key, texture);
    }
    return texture;
  }

  /** `terrain`: the image repeats, its alpha does not count, and it may have other colours. */
  async #decodeStraight(
    ref: TextureRef,
    terrain: { readonly color: Recolor | null } | null,
  ): Promise<Texture | null> {
    try {
      const key = `${textureKey(ref)}\0straight\0${terrain ? 'terrain' : 'light'}`;
      const pixels = await this.#pixels.copy(key, async () => {
        const bytes = await this.load(ref);
        return bytes && straightPixels(bytes, terrain === null);
      });
      if (!pixels) return null;
      const { width, height, rgba } = pixels;
      if (terrain?.color) recolorPixels(rgba, terrain.color, this.colorLimits(ref), true);
      return new Texture({
        source: new BufferImageSource({
          resource: new Uint8Array(rgba.buffer),
          width,
          height,
          alphaMode: 'no-premultiply-alpha',
          scaleMode: 'linear',
          addressMode: terrain ? 'repeat' : 'clamp-to-edge',
        }),
      });
    } catch (error) {
      console.error(`Cannot load texture ${textureKey(ref)}:`, error);
      return null;
    }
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

  /**
   * The outlines of a font's letters (ADR-0029), or undefined while they load: then `onLoad` is
   * called once when they are there, however often it was given. `whenIdle` waits for them.
   */
  outlines(face: FontFace, onLoad: () => void): LetterOutlines | undefined {
    const key = `${face.font} ${face.name}`;
    const held = this.#outlines.get(key) ?? { waiting: new Set<() => void>(), ready: undefined };
    if (held.ready) return held.ready;
    held.waiting.add(onLoad);
    if (this.#outlines.has(key)) return undefined;
    this.#outlines.set(key, held);
    void this.#track(
      loadOutlines(face).then(
        (outlines) => {
          held.ready = outlines;
          for (const tell of held.waiting) tell();
          held.waiting.clear();
        },
        (error: unknown) => {
          console.error(`Cannot load the font ${key}:`, error);
        },
      ),
    );
    return undefined;
  }
  readonly #outlines = new Map<
    string,
    { readonly waiting: Set<() => void>; ready: LetterOutlines | undefined }
  >();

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
      const texture = Texture.from(await createImageBitmap(new Blob([bytes.slice()])));
      if (repeat) texture.source.style.addressMode = 'repeat';
      return texture;
    } catch (error) {
      console.error(`Cannot load texture ${textureKey(ref)}:`, error);
      return null;
    }
  }
}
