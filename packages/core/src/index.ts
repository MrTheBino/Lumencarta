/**
 * @lumencarta/core
 *
 * Map model, commands, undo/redo, save/load and the extension registry.
 * Must run in Node without a window: no PixiJS, no DOM (enforced by dependency-cruiser and tsconfig).
 */
export const PACKAGE_NAME = '@lumencarta/core';
export { LUMENCARTA_VERSION } from './version';

export type {
  Element,
  Floor,
  Id,
  Layer,
  Lighting,
  MapState,
  ObjectShadowStyle,
  ShadowStyle,
  WallShadowStyle,
} from './model/types';
export { LIMITS } from './model/types';
export { randomIdGenerator, sequentialIdGenerator, type IdGenerator } from './model/ids';
export {
  createMap,
  DEFAULT_LIGHTING,
  DEFAULT_SHADOWS,
  NEW_MAP_DEFAULTS,
  type NewMapOptions,
} from './model/factory';
export { checkInvariants } from './model/invariants';
export {
  alignTracing,
  fitTracing,
  TRACING_EXTENSIONS,
  TRACING_LIMITS,
  tracingSchema,
  type TracingImage,
} from './model/tracing';
export { findFloor, findLayer } from './model/queries';

export type {
  CommandDefinition,
  CommandError,
  CommandErrorCode,
  CommandOutcome,
  Invocation,
} from './commands/types';
export { defineCommand } from './commands/define';
export { applyInvocation, fillGeneratedIds } from './commands/dispatch';
export { createExampleMap } from './commands/example-map';
export { BUILTIN_COMMANDS } from './commands/builtin';

export {
  MapDocument,
  HistoryCorruptionError,
  type ChangeReason,
  type DispatchResult,
  type DocumentListener,
  type HistorySummary,
} from './document/document';
export { DEFAULT_HISTORY_LIMITS, type HistoryLimits } from './document/history';

export {
  ExtensionRegistry,
  RegistrySlot,
  type ElementKindDefinition,
  type ExporterDefinition,
  type GeneratorDefinition,
  type ImporterDefinition,
  type ToolDefinition,
} from './registry/registry';
export { createBuiltinRegistry, registerBuiltins } from './registry/builtins';
export type {
  PluginCommandDefinition,
  PluginError,
  PluginExporterDefinition,
  PluginRunResult,
} from './plugin-commands/definitions';
export { pluginResultPatch, type ResultPatch } from './plugin-commands/result-patch';
export { deepEqual } from './util/equal';

export {
  CURRENT_FORMAT,
  FILE_EXTENSION,
  FILE_FORMAT,
  parseMap,
  serializeMap,
  type FileError,
  type FileErrorCode,
  type FormatSpec,
  type Migration,
  type ParseResult,
} from './file/format';

export {
  EditorSession,
  type FileAccess,
  type SessionError,
  type SessionOptions,
  type SessionResult,
  type DispatchSnapshot,
  type SessionSnapshot,
} from './session/session';
export {
  DEFAULT_WEBP_QUALITY,
  handleSessionRequest,
  SESSION_PROTOCOL_VERSION,
  sessionRequestSchema,
  webpQualitySchema,
  type WebpQuality,
  type ExportSessionRequest,
  type PreviewSessionRequest,
  type SessionHostHandlers,
  type SessionRequest,
} from './session/protocol';

export {
  clampZoom,
  DEFAULT_ZOOM_LIMITS,
  fitToViewport,
  panBy,
  screenToWorld,
  snapToGrid,
  worldToScreen,
  zoomAt,
  type Camera,
  type Point,
  type Size,
  type SnapSubdivisions,
  type ZoomLimits,
} from './view/camera';

export {
  assetColor,
  ASSET_SCALE_LIMITS,
  assetElementSchema,
  assetOpacity,
  assetPixelScale,
  DD_UNITS_PER_CELL,
  opacitySchema,
  isAssetElement,
  type AssetElement,
  type AssetShadow,
} from './elements/asset';
export {
  cleanAdjust,
  cleanSurfaceColor,
  colorAdjustSchema,
  GRADIENT_LIMITS,
  gradientColor,
  gradientReader,
  gradientSchema,
  sortedGradient,
  type Gradient,
  type GradientStop,
  surfaceColorSchema,
  tintModeSchema,
  type ColorAdjust,
  type SurfaceColor,
  type TintMode,
} from './elements/surface-color';
export {
  BUILTIN_GRADIENTS,
  GRADIENT_EXTENSION,
  namedGradientSchema,
  parseGradients,
  serializeGradients,
  type NamedGradient,
} from './elements/gradient-file';
export { translateElement } from './elements/translate';
export {
  footprint,
  FOOTPRINT_KINDS,
  type FootprintKind,
  type ImageSizeOf,
} from './elements/footprint';
export {
  ALIGN_MODES,
  alignBox,
  alignMoves,
  DISTRIBUTE_MODES,
  distributeMoves,
  outerBox,
  rotatedBox,
  type AlignMode,
  type Box,
  type BoxedElement,
  type DistributeMode,
  type ElementMove,
} from './elements/align';
export { checkElements } from './elements/validate';
export {
  DEFAULT_FLOOR,
  DEFAULT_POSTS,
  DEFAULT_WALL,
  postsSchema,
  type Posts,
  isRoomElement,
  isWallElement,
  roomElementSchema,
  textureRefSchema,
  wallElementSchema,
  type RoomElement,
  type TextureRef,
  type WallElement,
} from './elements/structure';
export { shapeArea, shapeSchema, type Shape } from './commands/builtin/rooms';
export {
  BUILTIN_TEXTURES,
  builtinFile,
  findBuiltin,
  packWallEndPath,
  type BuiltinTexture,
} from './elements/builtin-styles';
export {
  clampAt,
  cutHostLine,
  hostLine,
  hostLines,
  isPortalElement,
  nearestHost,
  portalCentre,
  portalElementSchema,
  type HostLine,
  type PortalChord,
  type PortalElement,
} from './elements/portal';

export {
  DEFAULT_TERRAIN_SLOTS,
  isTerrainElement,
  terrainElementSchema,
  type SlotNumber,
  type TerrainElement,
} from './elements/terrain';
export {
  decodeTile,
  defaultTile,
  encodeTile,
  isDefaultTile,
  SPLAT_PER_CELL,
  SPLAT_TILE,
  TILE_KEY,
} from './terrain/codec';
export { SplatRaster } from './terrain/raster';
export {
  fillArea,
  mixPixel,
  paintStroke,
  StrokePainter,
  strokeCoverage,
  type BrushStroke,
} from './terrain/brush';
export { fromBase64, toBase64 } from './util/base64';
export { DEFAULT_PATH, isPathElement, pathElementSchema, type PathElement } from './elements/path';
export {
  DEFAULT_WATER,
  hexColorSchema,
  isWaterElement,
  waterElementSchema,
  type WaterElement,
} from './elements/water';
export {
  FLOOR_EDGE_LIMITS,
  floorEdgeSchema,
  isPatternElement,
  patternElementSchema,
  type FloorEdge,
  type PatternElement,
} from './elements/pattern';
export { lightBlockers } from './elements/light-blockers';
export { wallLines, type WallLines } from './elements/wall-lines';
export {
  DEFAULT_ROOF,
  isRoofElement,
  ROOF_FORMS,
  ROOF_LIMITS,
  ROOF_PARTS,
  roofElementSchema,
  roofPartRef,
  roofStyleSchema,
  type RoofElement,
  type RoofPart,
  type RoofStyle,
} from './elements/roof';
export {
  gmTextCount,
  isTextElement,
  shownTexts,
  TEXT_BORDER,
  TEXT_MAX_LENGTH,
  TEXT_SIZE_LIMITS,
  textCorners,
  textElementSchema,
  textExtent,
  textLayout,
  type TextBox,
  type TextElement,
  type TextOutline,
} from './elements/text';
export {
  DEFAULT_FONT,
  findFont,
  fontFace,
  MAP_FONTS,
  type FaceName,
  type FontFace,
  type MapFont,
} from './text/fonts';
export {
  layoutText,
  measureText,
  MISSING_LETTER_WIDTH,
  type PlacedLetter,
  type TextAlign,
  type TextLayout,
  type TextLine,
} from './text/layout';
export { roofProblem } from './commands/builtin/roofs';
export {
  defaultObjectHeight,
  dropShadowFactor,
  objectHeight,
  OBJECT_HEIGHT_LIMITS,
  shadowLengthCells,
  SUN_PRESET_NAMES,
  SUN_PRESETS,
  sunSchema,
  type Sun,
  type SunPreset,
} from './model/sun';
export {
  gradeColor,
  hexRgb,
  LOOK_PRESET_NAMES,
  LOOK_PRESETS,
  lookSchema,
  lookValues,
  NEUTRAL_LOOK,
  presetOf,
  type Look,
  type LookPreset,
  type Rgb,
} from './model/look';
export {
  DEFAULT_PAINT_COLOR,
  isPaintElement,
  PAINT_MODES,
  PAINT_PER_CELL,
  paintElementSchema,
  type PaintElement,
  type PaintMode,
} from './elements/paint';
export {
  CONNECTION_TYPES,
  connectionElementSchema,
  DEFAULT_STORY_HEIGHT_CELLS,
  isConnectionElement,
  isOpeningElement,
  openingElementSchema,
  type ConnectionElement,
  type OpeningElement,
} from './elements/floors';
export {
  DEFAULT_LIGHT,
  isLightElement,
  LIGHT_LIMITS,
  lightElementSchema,
  lightTextureSchema,
  type LightElement,
  type LightTexture,
} from './elements/light';
export { findStylePreset, STYLE_PRESETS, type StylePreset } from './styles/presets';
export {
  parseRecording,
  Recorder,
  RECORDING_FORMAT,
  RECORDING_VERSION,
  replayRecording,
  serializeRecording,
  type Recording,
  type RecordingResult,
  type RecordingStep,
  type ReplayResult,
} from './session/recording';
export type { DocumentStep, StepObserver } from './document/document';
