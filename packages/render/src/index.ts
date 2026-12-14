/**
 * @lumencarta/render
 *
 * PixiJS rendering. This is one of only two places (with apps/desktop) that may use PixiJS or
 * the DOM. It only reads the map model; it never changes it.
 */
export { computeGridLines, type GridSpec, type Segment } from './grid-lines';
export { createGridLayer, DEFAULT_GRID_STYLE, type GridStyle } from './grid-layer';
export { MapView, MAP_BACKGROUND, type ViewState } from './map-view';
export { OUTLINE_COLORS } from './outline-view';
export { FloorContent, type FloorContentOptions } from './floor-content';
export {
  PICTURE_MAX_PX,
  TextureCache,
  textureKey,
  type PictureBytesLoader,
  type TextureBytesLoader,
} from './textures';
export {
  isColorablePixel,
  recolorOf,
  recolorPixels,
  type ColorableLimits,
  type Recolor,
} from './recolor';
export {
  blitTile,
  exportImageSize,
  planImageBands,
  type ImageBand,
  type ImageSize,
  type ImageTile,
} from './image-plan';
export { renderMapImage, type MapImageOptions, type MapImageRows } from './map-image';
export { textCorners } from './text-marks';
export { TerrainView } from './terrain-view';
export { LightMap, type MapRegion } from './light-map';
