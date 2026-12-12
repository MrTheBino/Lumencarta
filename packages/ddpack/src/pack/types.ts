import type { PckEntry } from '../pck/reader';

/** Asset kinds, given by the folder under `textures/` (docs/behavior/dungeondraft-pack-format.md). */
export const ASSET_KINDS = [
  'objects',
  'paths',
  'patterns',
  'terrain',
  'portals',
  'walls',
  'tilesets',
  'lights',
  'roofs',
  'materials',
  'caves',
] as const;

export type AssetKind = (typeof ASSET_KINDS)[number] | 'other';

export interface PackInfo {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly author: string;
  /** `allow_3rd_party_mapping_software_to_read`: true, false, or null when the key is absent. */
  readonly allowThirdParty: boolean | null;
}

export interface TextureEntry {
  /** Path inside the pack folder, e.g. `textures/objects/crate_1x1.webp`. Used in map files. */
  readonly path: string;
  readonly kind: AssetKind;
  readonly entry: PckEntry;
}

/**
 * Which pixels of a colourable image take the chosen colour (docs/behavior/dungeondraft-objects.md):
 * green and blue nearly equal, red clearly stronger. All values 0–1.
 */
export interface ColorLimits {
  readonly minRedness: number;
  readonly minSaturation: number;
  readonly redTolerance: number;
}

export interface WallDefinition {
  readonly file: string;
  readonly texture: string;
  readonly color: string | null;
}

export interface TilesetDefinition {
  readonly file: string;
  readonly name: string;
  readonly texture: string;
  readonly type: string;
  readonly color: string | null;
}

/** Everything Lumencarta reads from one pack file. Image data stays in the pack. */
export interface PackContents {
  readonly fileName: string;
  readonly info: PackInfo;
  readonly textures: readonly TextureEntry[];
  /** Tag → texture paths. */
  readonly tags: ReadonlyMap<string, readonly string[]>;
  /** Set → tag names. */
  readonly sets: ReadonlyMap<string, readonly string[]>;
  readonly walls: readonly WallDefinition[];
  readonly tilesets: readonly TilesetDefinition[];
  /** The pack's own limits for colourable images (`custom_color_overrides`); absent: the defaults. */
  readonly colorLimits?: ColorLimits;
  /** Problems that did not stop the pack from loading, e.g. a broken definition file. */
  readonly warnings: readonly string[];
}
