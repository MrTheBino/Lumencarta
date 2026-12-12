import type { TracingImage } from '@lumencarta/core';
import { Container, Sprite, Texture } from 'pixi.js';
import type { TextureCache } from './textures';

/** Draws a floor's tracing image (ADR-0028) in map pixels; nothing while there is none. */
export class TracingView {
  readonly root = new Container({ label: 'tracing' });
  readonly #sprite = new Sprite({ texture: Texture.EMPTY, label: 'tracing-image' });
  #path: string | null = null;
  #release: (() => void) | undefined;
  #image: Texture | null = null;

  constructor(private readonly textures: TextureCache) {
    this.root.addChild(this.#sprite);
    this.root.visible = false;
  }

  /** Shows the picture as placed; `opacity` replaces its own. Null hides it. */
  update(tracing: TracingImage | null, cellSizePx: number, opacity = tracing?.opacity ?? 1): void {
    this.root.visible = tracing !== null;
    if (!tracing) {
      this.#load(null);
      return;
    }
    this.#load(tracing.path);
    this.root.alpha = opacity;
    this.root.position.set(tracing.x * cellSizePx, tracing.y * cellSizePx);
    this.root.scale.set(tracing.width * cellSizePx);
  }

  /** Whether the picture is loaded (false: not yet, or the file is missing). */
  get ready(): boolean {
    return this.#image !== null;
  }

  /** Loads the picture again at the next update. */
  reload(): void {
    this.#load(null);
  }

  destroy(): void {
    this.#load(null);
    this.root.destroy({ children: true });
  }

  #load(path: string | null): void {
    if (path === this.#path) return;
    this.#path = path;
    this.#release?.();
    this.#release = undefined;
    this.#show(null);
    if (path === null) return;
    const picture = this.textures.picture(path);
    this.#release = picture.release;
    void picture.texture.then((texture) => {
      if (this.#path === path && !this.root.destroyed) this.#show(texture);
    });
  }

  /** The sprite is one unit wide; `root` scales it to the picture's width. */
  #show(texture: Texture | null): void {
    this.#image = texture;
    this.#sprite.texture = texture ?? Texture.EMPTY;
    this.#sprite.visible = texture !== null;
    if (texture) this.#sprite.scale.set(1 / texture.width);
  }
}
