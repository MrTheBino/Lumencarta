import { z } from 'zod';
import { colorSchema, idSchema } from '../model/schema';
import type { Element } from '../model/types';
import { findBuiltin } from './builtin-styles';

/** Light texture: a pack light texture (`textures/lights/…`) or a built-in light texture. */
export const lightTextureSchema = z.union([
  z
    .object({
      pack: z.string().min(1, 'Give the pack ID (see list_packs).'),
      path: z.string().min(1),
    })
    .strict(),
  z
    .object({ builtin: z.string().min(1) })
    .strict()
    .refine((r) => findBuiltin(r.builtin)?.kind === 'light', {
      error: 'Unknown built-in light texture. Known: light-soft',
    }),
]);

export type LightTexture = z.infer<typeof lightTextureSchema>;

export const LIGHT_LIMITS = {
  range: { min: 0.1, max: 100 },
  intensity: { min: 0, max: 10 },
} as const;

/** Defaults for a new light: DungeonDraft's soft light, 5 cells, intensity 1, warm white. */
export const DEFAULT_LIGHT = {
  range: 5,
  intensity: 1,
  color: 'ffe6b4',
  texture: { builtin: 'light-soft' },
  rotation: 0,
  shadows: true,
  bake: true,
  export: true,
} as const;

/** Fields a light has besides its ID (shared by the element and the commands). */
export const lightFields = {
  /** Centre in map pixels. */
  x: z.number(),
  y: z.number(),
  /** Radius in cells: the light texture covers 2 × range cells (dungeondraft-lights.md). */
  range: z.number().min(LIGHT_LIMITS.range.min).max(LIGHT_LIMITS.range.max),
  intensity: z.number().min(LIGHT_LIMITS.intensity.min).max(LIGHT_LIMITS.intensity.max),
  color: colorSchema,
  texture: lightTextureSchema,
  /** Degrees, clockwise on screen. */
  rotation: z.number(),
  /** Walls, closed doors and light-blocking objects cast shadows from this light. */
  shadows: z.boolean(),
  /** Part of the baked map image. */
  bake: z.boolean(),
  /** Written to dd2vtt as a light source. */
  export: z.boolean(),
};

/** How strongly a light glows with the map's glow (ADR-0021): 0 … 2; absent = 1. */
export const lightGlowSchema = z.number().min(0).max(2);

/**
 * A light (ADR-0016): a grey light texture, scaled to 2 × range cells and centred on (x, y),
 * multiplied with colour and intensity and added to the map's light map.
 */
export const lightElementSchema = z
  .object({
    id: idSchema,
    kind: z.literal('light'),
    ...lightFields,
    glow: lightGlowSchema.optional(),
  })
  .strict();

export type LightElement = z.infer<typeof lightElementSchema> & Element;

export function isLightElement(element: Element): element is LightElement {
  return element.kind === 'light';
}
