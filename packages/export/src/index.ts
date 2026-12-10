/**
 * @lumencarta/export
 *
 * PNG and dd2vtt export. Rendering goes through an interface implemented by the app.
 * Must run in Node without a window: no PixiJS, no DOM (enforced by dependency-cruiser and tsconfig).
 */
export const PACKAGE_NAME = '@lumencarta/export';

export { toBase64 } from './base64';
export {
  serializeDd2vtt,
  toDd2vtt,
  type Dd2vttFile,
  type Dd2vttOptions,
  type Dd2vttPoint,
  type Dd2vttPortal,
} from './dd2vtt';
// The reader of DungeonDraft maps (`./import/dungeondraft-map`) is not part of this package's API:
// it is a measuring tool for comparisons with DungeonDraft only, never used by the app or MCP
// (Q-074; enforced by dependency-cruiser).
export { parsePoolByteArray, parsePoolVector2Array, parseVector2, type Vec2 } from './import/godot';
export {
  compareDd2vtt,
  DEFAULT_COMPARE_TOLERANCE,
  type Dd2vttComparison,
  type DifferenceGroup,
} from './compare';
export {
  foundryId,
  toFoundryScene,
  type FoundrySceneExport,
  type FoundrySceneImage,
  type FoundrySceneOptions,
} from './foundry-scene';
