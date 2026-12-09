import type { Camera, MapState } from '@lumencarta/core';
import { Container, Graphics } from 'pixi.js';
import { createGridLayer, DEFAULT_GRID_STYLE } from './grid-layer';

/** View settings: not part of the map, not undoable (ADR-0006). */
export interface ViewState {
  readonly camera: Camera;
  readonly gridVisible: boolean;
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
  readonly #background = new Graphics({ label: 'map-background' });
  #grid: Graphics | undefined;
  #gridKey = '';

  constructor() {
    this.#world.addChild(this.#background);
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
    }
    if (this.#grid) this.#grid.visible = view.gridVisible;

    const { x, y, zoom } = view.camera;
    this.#world.scale.set(zoom);
    this.#world.position.set(-x * zoom, -y * zoom);
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
