/**
 * @lumencarta/ddpack
 *
 * Reader for .dungeondraft_pack files (Godot PCK) and the asset catalog.
 * Must run in Node and in the browser without a window: no PixiJS, no DOM, no Node APIs
 * (Node file access lives in `@lumencarta/ddpack/node`).
 */
export const PACKAGE_NAME = '@lumencarta/ddpack';

export { memorySource, type ByteSource } from './pck/byte-source';
export { PackError, type PackErrorCode } from './pck/errors';
export { readEntry, readPckIndex, type PckEntry, type PckIndex } from './pck/reader';

export { parseTolerantJson } from './pack/tolerant-json';
export { loadPack } from './pack/load-pack';
export { colorableImages, DEFAULT_COLOR_LIMITS } from './pack/colorable';
export { ROOF_PARTS, roofStyles, type RoofPart, type RoofStyle } from './pack/roof-styles';
export {
  loadLibrary,
  type LoadLibraryOptions,
  type PackFile,
  type PackStatus,
} from './pack/library';
export {
  ASSET_KINDS,
  type AssetKind,
  type ColorLimits,
  type PackContents,
  type PackInfo,
  type TextureEntry,
  type TilesetDefinition,
  type WallDefinition,
} from './pack/types';
export {
  Catalog,
  displayName,
  searchWords,
  type CatalogEntry,
  type CatalogPage,
  type CatalogQuery,
  type CatalogSummary,
  type Footprint,
} from './catalog/catalog';
export {
  INDEX_CACHE_VERSION,
  parsePackContents,
  serializePackContents,
  type IndexCache,
} from './catalog/index-cache';
export { IMAGE_HEADER_BYTES, readImageSize, type ImageSize } from './image/size';
export {
  buildZip as buildLumencartaPack,
  checkLocalHeader,
  crc32,
  readZipIndex,
} from './lcpack/zip';
export * from './draft/index';
