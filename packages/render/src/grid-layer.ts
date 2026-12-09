import { Graphics } from 'pixi.js';
import { computeGridLines, type GridSpec } from './grid-lines';

export interface GridStyle {
  /** Line colour as 0xRRGGBB. */
  readonly color: number;
  /** Line opacity, 0–1. */
  readonly alpha: number;
  /** Line width in pixels. */
  readonly width: number;
  /** Draw crisp 1-screen-pixel lines regardless of zoom (`width` is then ignored). */
  readonly pixelLine: boolean;
}

export const DEFAULT_GRID_STYLE: GridStyle = {
  color: 0x3a4250,
  alpha: 1,
  width: 1,
  pixelLine: false,
};

/** Creates a PixiJS display object that draws the grid described by `spec`. */
export function createGridLayer(spec: GridSpec, style: GridStyle = DEFAULT_GRID_STYLE): Graphics {
  const graphics = new Graphics();
  graphics.label = 'grid';
  for (const line of computeGridLines(spec)) {
    graphics.moveTo(line.x1, line.y1).lineTo(line.x2, line.y2);
  }
  graphics.stroke({
    color: style.color,
    alpha: style.alpha,
    width: style.width,
    pixelLine: style.pixelLine,
  });
  return graphics;
}
