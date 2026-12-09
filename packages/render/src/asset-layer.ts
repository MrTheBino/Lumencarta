import { assetPixelScale, isAssetElement, type Floor, type MapState } from '@lumencarta/core';
import { Container, Graphics, Sprite, Texture } from 'pixi.js';

/** Loads the bytes of an asset image from its pack; null if the pack or file is not available. */
export type AssetBytesLoader = (pack: string, path: string) => Promise<Uint8Array | null>;

const PLACEHOLDER_COLOR = 0xd94a8c;

/**
 * Decodes asset images once and keeps the textures. Missing assets resolve to null and are drawn
 * as a visible placeholder (never silently left out).
 */
export class AssetTextures {
  readonly #cache = new Map<string, Promise<Texture | null>>();
  #pending = 0;
  #idle: (() => void)[] = [];

  constructor(private readonly load: AssetBytesLoader) {}

  get(pack: string, path: string): Promise<Texture | null> {
    const key = `${pack}\0${path}`;
    let texture = this.#cache.get(key);
    if (!texture) {
      this.#pending++;
      texture = this.#decode(pack, path).finally(() => {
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

  async #decode(pack: string, path: string): Promise<Texture | null> {
    try {
      const bytes = await this.load(pack, path);
      if (!bytes) return null;
      const bitmap = await createImageBitmap(new Blob([bytes.slice()]));
      return Texture.from(bitmap);
    } catch (error) {
      console.error(`Cannot load asset ${pack}/${path}:`, error);
      return null;
    }
  }
}

/**
 * Draws the asset elements of one floor: visible layers bottom to top, elements in order,
 * at image size × cellSizePx / 256 × scale (Q-019), centred on (x, y), rotated clockwise.
 */
export class AssetLayer {
  readonly root = new Container({ label: 'assets' });
  readonly #sprites = new Map<string, Sprite | Graphics>();
  #floor: Floor | undefined;
  #cellSizePx = 0;

  constructor(private readonly textures: AssetTextures) {}

  update(map: MapState, floorId: string | null): void {
    const floor = map.floors.find((f) => f.id === floorId) ?? map.floors[0];
    if (floor === this.#floor && map.cellSizePx === this.#cellSizePx) return;
    this.#floor = floor;
    this.#cellSizePx = map.cellSizePx;
    const seen = new Set<string>();
    const ordered: (Sprite | Graphics)[] = [];
    for (const layer of floor?.layers ?? []) {
      if (!layer.visible) continue;
      for (const element of layer.elements) {
        if (!isAssetElement(element)) continue;
        seen.add(element.id);
        let node = this.#sprites.get(element.id);
        if (!node) {
          node = new Sprite(Texture.EMPTY);
          node.anchor.set(0.5);
          node.label = element.id;
          this.#sprites.set(element.id, node);
          const created = node;
          void this.textures.get(element.pack, element.path).then((texture) => {
            this.#applyTexture(element.id, created, texture);
          });
        }
        const factor = assetPixelScale(map.cellSizePx, element.scale);
        node.position.set(element.x, element.y);
        node.rotation = (element.rotation * Math.PI) / 180;
        node.scale.set(factor); // placeholders are drawn in the same 256-units-per-cell space
        ordered.push(node);
      }
    }
    for (const [id, node] of this.#sprites) {
      if (!seen.has(id)) {
        node.destroy();
        this.#sprites.delete(id);
      }
    }
    this.root.removeChildren();
    if (ordered.length > 0) this.root.addChild(...ordered);
  }

  #applyTexture(id: string, sprite: Sprite | Graphics, texture: Texture | null): void {
    if (this.#sprites.get(id) !== sprite || !(sprite instanceof Sprite)) return;
    if (texture) {
      sprite.texture = texture;
      return;
    }
    // Missing asset: a visible placeholder of one cell (256 DungeonDraft units) with a cross.
    const placeholder = new Graphics({ label: `${id} (missing)` })
      .rect(-128, -128, 256, 256)
      .fill({ color: PLACEHOLDER_COLOR, alpha: 0.35 })
      .stroke({ color: PLACEHOLDER_COLOR, width: 8 })
      .moveTo(-128, -128)
      .lineTo(128, 128)
      .moveTo(128, -128)
      .lineTo(-128, 128)
      .stroke({ color: PLACEHOLDER_COLOR, width: 8 });
    placeholder.position.copyFrom(sprite.position);
    placeholder.rotation = sprite.rotation;
    placeholder.scale.copyFrom(sprite.scale);
    const index = this.root.getChildIndex(sprite);
    this.root.addChildAt(placeholder, Math.max(0, index));
    sprite.destroy();
    this.#sprites.set(id, placeholder);
  }

  destroy(): void {
    this.root.destroy({ children: true });
    this.#sprites.clear();
  }
}
