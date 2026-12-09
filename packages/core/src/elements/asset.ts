import { z } from 'zod';
import { idSchema } from '../model/schema';
import type { Element } from '../model/types';

/**
 * An image from a DungeonDraft pack placed on a layer (phase 2). Referenced by pack ID and path,
 * never copied (CLAUDE.md rule 5). Drawn at image size × cellSizePx / 256 × scale (Q-019).
 */
export interface AssetElement extends Element {
  readonly kind: 'asset';
  /** Pack ID from the pack's pack.json. */
  readonly pack: string;
  /** Texture path inside the pack folder, e.g. `textures/objects/crate_1x1.png`. */
  readonly path: string;
  /** Centre in map pixels. */
  readonly x: number;
  readonly y: number;
  /** Degrees, clockwise on screen. */
  readonly rotation: number;
  /** 1 = authored size. */
  readonly scale: number;
}

export const ASSET_SCALE_LIMITS = { min: 0.05, max: 20 } as const;

/** DungeonDraft's world units per grid cell; asset images are drawn 1:1 in these units. */
export const DD_UNITS_PER_CELL = 256;

/**
 * Factor from asset image pixels to map pixels (Q-019, measured in DungeonDraft 1.2.0.1:
 * docs/behavior/dungeondraft-map-and-scale.md). The only place this rule lives.
 */
export function assetPixelScale(cellSizePx: number, scale: number): number {
  return (cellSizePx / DD_UNITS_PER_CELL) * scale;
}

export const assetFields = {
  pack: z.string().min(1, 'Give the pack ID (see list_packs or search_assets).'),
  path: z
    .string()
    .min(1)
    .refine(
      (p) => p.startsWith('textures/'),
      'Asset paths start with "textures/" (see search_assets).',
    ),
  x: z.number(),
  y: z.number(),
  rotation: z.number(),
  scale: z.number().min(ASSET_SCALE_LIMITS.min).max(ASSET_SCALE_LIMITS.max),
};

export const assetElementSchema = z
  .object({ id: idSchema, kind: z.literal('asset'), ...assetFields })
  .strict();

export function isAssetElement(element: Element): element is AssetElement {
  return element.kind === 'asset';
}
