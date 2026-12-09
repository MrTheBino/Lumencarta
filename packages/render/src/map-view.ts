import type { Camera, MapState } from '@lumencarta/core';
import { Container, Graphics } from 'pixi.js';
import { FloorContent } from './floor-content';
import type { TextureCache } from './textures';
import { createGridLayer, DEFAULT_GRID_STYLE } from './grid-layer';

/** View settings: not part of the map, not undoable (ADR-0006). */
export interface ViewState {
  readonly camera: Camera;
  readonly gridVisible: boolean;
  /** Floor shown in the editor; null = the first floor. */
  readonly floorId: string | null;
}

export const MAP_BACKGROUND = 0x232833;

/**
 * Draws a map: its area and grid, seen through the camera. Reads the model only; never changes
 * it (CLAUDE.md rule 1). Parts are rebuilt only when the data they depend on changed.
 */
export class MapView {
  /** Add this to the stage. */
  readonly root = new Container({ label: 'map-view' });
  readonly #world = new Container({ label: 'world' });
  /** Drawn above the map in map pixels (tool previews). */
  readonly overlay = new Container({ label: 'overlay' });
  readonly #background = new Graphics({ label: 'map-background' });
  readonly #content: FloorContent | undefined;
  readonly #textures: TextureCache | undefined;
  #grid: Graphics | undefined;
  #gridKey = '';

  /** Without textures, map elements are not drawn (e.g. the grid-only fixture). */
  constructor(textures?: TextureCache) {
    this.#world.addChild(this.#background);
    this.#textures = textures;
    if (textures) {
      this.#content = new FloorContent(textures, { markSecretDoors: true });
      this.#world.addChild(this.#content.root);
    }
    this.#world.addChild(this.overlay);
    this.root.addChild(this.#world);
  }

  update(map: MapState, view: ViewState): void {
    const width = map.widthCells * map.cellSizePx;
    const height = map.heightCells * map.cellSizePx;

    const gridKey = `${map.widthCells}x${map.heightCells}@${map.cellSizePx}`;
    if (gridKey !== this.#gridKey) {
      this.#gridKey = gridKey;
      this.#background.clear().rect(0, 0, width, height).fill({ color: MAP_BACKGROUND });
      this.#grid?.destroy();
      this.#grid = createGridLayer(
        { widthCells: map.widthCells, heightCells: map.heightCells, cellSize: map.cellSizePx },
        { ...DEFAULT_GRID_STYLE, pixelLine: true },
      );
      this.#world.addChild(this.#grid);
      this.#world.addChild(this.overlay); // keep previews above the grid
    }
    if (this.#grid) this.#grid.visible = view.gridVisible;
    this.#content?.update(map, view.floorId);
    this.#content?.setZoom(view.camera.zoom);

    const { x, y, zoom } = view.camera;
    this.#world.scale.set(zoom);
    this.#world.position.set(-x * zoom, -y * zoom);
  }

  /** The texture cache of this view (shared with image export, so textures decode once). */
  get textures(): TextureCache | undefined {
    return this.#textures;
  }

  /** Resolves when no asset texture is loading. */
  whenIdle(): Promise<void> {
    return this.#textures?.whenIdle() ?? Promise.resolve();
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
