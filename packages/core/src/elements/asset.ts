import { z } from 'zod';
import { colorSchema, idSchema } from '../model/schema';
import { OBJECT_HEIGHT_LIMITS } from '../model/sun';
import type { Element } from '../model/types';
import {
  cleanAdjust,
  colorAdjustSchema,
  tintModeSchema,
  type TintMode,
  type ColorAdjust,
  gradientSchema,
  sortedGradient,
  type Gradient,
  type SurfaceColor,
} from './surface-color';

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
  /** Mirrored horizontally (before rotation). */
  readonly mirror: boolean;
  /** Colour (`rrggbb`) of the colourable part, or of the whole image without one; or null. */
  readonly tint: string | null;
  /** The tint keeps the image's own colours visible (Q-154); absent: it replaces them. */
  readonly tintMode?: 'multiply';
  /** Changes of the image's own colours (phase 17); absent: none. */
  readonly adjust?: ColorAdjust;
  /** Instead of a tint: a colour for every brightness (phase 18); absent: none. */
  readonly gradient?: Gradient;
  /** Drop shadow: the map's style, none, or the map's style with some values replaced. */
  readonly shadow: AssetShadow;
  /** Casts light shadows by its image outline (DungeonDraft's `block_light`); absent = no. */
  readonly blocksLight?: true;
  /** Height in cells for long shadows (ADR-0023); absent: the default for its kind. */
  readonly height?: number;
  /**
   * How opaque the image is, 0–1 (UI-25, Q-140); absent: 1. Its drop shadow fades with it; long
   * shadows and light blocking do not change.
   */
  readonly opacity?: number;
}

export type AssetShadow = z.infer<typeof assetShadowSchema>;

export const ASSET_SCALE_LIMITS = { min: 0.05, max: 20 } as const;

/** Opacity of an object (UI-25): 0 invisible, 1 opaque. */
export const opacitySchema = z.number().min(0).max(1);

/** The opacity an object is drawn with (absent: opaque). */
export function assetOpacity(asset: { readonly opacity?: number }): number {
  return asset.opacity ?? 1;
}

/** Tint mode, changes and gradient as stored: only what differs from a plain object. */
export function storedAssetColor(
  tint: string | null,
  mode: TintMode | undefined,
  adjust: ColorAdjust | null | undefined,
  gradient: Gradient | null | undefined,
): Pick<AssetElement, 'tintMode' | 'adjust' | 'gradient'> {
  const clean = cleanAdjust(adjust);
  return {
    ...(tint !== null && mode === 'multiply' && { tintMode: mode }),
    ...(clean && { adjust: clean }),
    ...(tint === null && gradient && { gradient: sortedGradient(gradient) }),
  };
}

/** The colours an object is drawn with. */
export function assetColor(asset: AssetElement): SurfaceColor | undefined {
  const { gradient, adjust } = asset;
  if (gradient) return { gradient, ...(adjust && { adjust }) };
  if (asset.tint === null && !adjust) return undefined;
  return {
    ...(asset.tint !== null && { tint: asset.tint }),
    tintMode: asset.tintMode ?? 'recolor',
    ...(adjust && { adjust }),
  };
}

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

export const assetShadowSchema = z.union([
  z.literal('default'),
  z.literal('none'),
  z
    .object({
      direction: z.number().min(-360).max(360).optional(),
      distance: z.number().min(0).max(4).optional(),
      softness: z.number().min(0).max(2).optional(),
      strength: z.number().min(0).max(1).optional(),
    })
    .strict(),
]);

/** Fields added in phase 7 (ADR-0015). */
export const assetStyleFields = {
  mirror: z.boolean(),
  tint: colorSchema.nullable(),
  shadow: assetShadowSchema,
};

export const assetElementSchema = z
  .object({
    id: idSchema,
    kind: z.literal('asset'),
    ...assetFields,
    ...assetStyleFields,
    // Commands write the mode only when it is not the default, and only changes that are not 0.
    tintMode: tintModeSchema.extract(['multiply']).optional(),
    adjust: colorAdjustSchema.optional(),
    gradient: gradientSchema.optional(),
    blocksLight: z.literal(true).optional(),
    height: z.number().min(OBJECT_HEIGHT_LIMITS.min).max(OBJECT_HEIGHT_LIMITS.max).optional(),
    // Commands do not write 1: an opaque object has no opacity field.
    opacity: opacitySchema.optional(),
  })
  .strict()
  .refine((a) => a.tint === null || a.gradient === undefined, {
    error: 'An object has either a tint or a gradient, not both.',
  });

export function isAssetElement(element: Element): element is AssetElement {
  return element.kind === 'asset';
}
