import { z } from 'zod';
import { idSchema } from '../model/schema';
import type { Element } from '../model/types';
import { BUILTIN_TEXTURES } from './builtin-styles';
import { pointSchema, type TextureRef } from './structure';

/**
 * A roof (ADR-0024): an outline in map pixels, drawn above everything else of its floor. Hip roofs
 * for any outline, gable roofs for rectangles (Q-118); Lumencarta's own layout (Q-110).
 */
export const ROOF_FORMS = ['hip', 'gable'] as const;
export const ROOF_PARTS = ['tiles', 'edge', 'ridge', 'hip'] as const;
export type RoofPart = (typeof ROOF_PARTS)[number];

const assetPath = z.string().startsWith('textures/roofs/');

/**
 * A roof style: a built-in one, or a pack's folder `textures/roofs/<name>/` with the paths of its
 * four images (as list_roof_styles gives them; the core does not read packs).
 */
export const roofStyleSchema = z.union([
  z
    .object({ builtin: z.string().min(1) })
    .strict()
    .refine((r) => BUILTIN_TEXTURES.some((t) => t.kind === 'roof' && t.id === r.builtin), {
      error: `Unknown built-in roof style. Known: ${BUILTIN_TEXTURES.filter(
        (t) => t.kind === 'roof',
      )
        .map((t) => t.id)
        .join(', ')}`,
    }),
  z
    .object({
      pack: z.string().min(1),
      folder: assetPath,
      parts: z
        .object({ tiles: assetPath, edge: assetPath, ridge: assetPath, hip: assetPath })
        .strict(),
    })
    .strict(),
]);
export type RoofStyle = z.infer<typeof roofStyleSchema>;

export const ROOF_LIMITS = {
  pitch: { min: 15, max: 60 },
  overhang: { min: 0, max: 1 },
} as const;

export const roofFields = {
  form: z.enum(ROOF_FORMS),
  style: roofStyleSchema,
  /** Degrees. */
  pitch: z.number().min(ROOF_LIMITS.pitch.min).max(ROOF_LIMITS.pitch.max),
  /** Cells the eaves reach past the outline. */
  overhang: z.number().min(ROOF_LIMITS.overhang.min).max(ROOF_LIMITS.overhang.max),
  /** How strongly the slopes are lit and darkened by their direction. */
  shade: z.number().min(0).max(1),
};

export const roofElementSchema = z
  .object({
    id: idSchema,
    kind: z.literal('roof'),
    outline: z.array(pointSchema).min(3, 'A roof outline needs at least 3 points'),
    ...roofFields,
  })
  .strict();

export type RoofElement = z.infer<typeof roofElementSchema> & Element;

export const DEFAULT_ROOF: Omit<z.infer<typeof roofElementSchema>, 'id' | 'kind' | 'outline'> = {
  form: 'hip',
  style: { builtin: 'roof-red-tiles' },
  pitch: 35,
  overhang: 0.2,
  shade: 0.5,
};

export function isRoofElement(element: Element): element is RoofElement {
  return element.kind === 'roof';
}

/** The texture of one part of a roof style. */
export function roofPartRef(style: RoofStyle, part: RoofPart): TextureRef {
  return 'builtin' in style
    ? { builtin: `${style.builtin}-${part}` }
    : { pack: style.pack, path: style.parts[part] };
}
