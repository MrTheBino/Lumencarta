import { z } from 'zod';
import { colorSchema } from './color';
import { lookSchema } from './look';
import { sunSchema } from './sun';
import { tracingSchema } from './tracing';
import { LIMITS } from './types';

/** Validation schemas for the model. Used by commands and by the file loader. */

export const idSchema = z.string().min(1, 'IDs must not be empty').max(100);

export const nameSchema = z
  .string()
  .trim()
  .min(1, 'Names must not be empty')
  .max(LIMITS.nameMaxLength, `Names are limited to ${LIMITS.nameMaxLength} characters`);

export const cellCountSchema = z
  .number()
  .int('Cell counts must be whole numbers')
  .min(LIMITS.minCells)
  .max(LIMITS.maxCells, `Maps are limited to ${LIMITS.maxCells} cells per side`);

export const cellSizeSchema = z
  .number()
  .int('Cell size must be a whole number of pixels')
  .min(LIMITS.minCellSizePx)
  .max(LIMITS.maxCellSizePx);

export const elementSchema = z.looseObject({ id: idSchema, kind: z.string().min(1) });

export const layerSchema = z.object({
  id: idSchema,
  name: nameSchema,
  visible: z.boolean(),
  locked: z.literal(true).optional(),
  elements: z.array(elementSchema),
});

export const floorSchema = z.object({
  id: idSchema,
  name: nameSchema,
  layers: z.array(layerSchema).min(1, 'A floor needs at least one layer'),
  tracing: tracingSchema.optional(),
});

export { colorSchema } from './color';

export const objectShadowSchema = z
  .object({
    enabled: z.boolean(),
    direction: z.number().min(-360).max(360),
    distance: z.number().min(0).max(4),
    softness: z.number().min(0).max(2),
    strength: z.number().min(0).max(1),
    color: colorSchema,
  })
  .strict();

export const wallShadowSchema = z
  .object({
    enabled: z.boolean(),
    width: z.number().min(0).max(4),
    strength: z.number().min(0).max(1),
    color: colorSchema,
  })
  .strict();

export const shadowStyleSchema = z
  .object({ objects: objectShadowSchema, walls: wallShadowSchema })
  .strict();

export const lightingSchema = z
  .object({
    ambient: colorSchema,
    baked: z.boolean(),
    foundry: z.enum(['vision', 'full']),
    sun: sunSchema.optional(),
  })
  .strict();

export const mapSchema = z.object({
  id: idSchema,
  name: nameSchema,
  widthCells: cellCountSchema,
  heightCells: cellCountSchema,
  cellSizePx: cellSizeSchema,
  floors: z.array(floorSchema).min(1, 'A map needs at least one floor'),
  shadows: shadowStyleSchema,
  lighting: lightingSchema,
  packs: z.array(z.string().min(1)).optional(),
  storyHeightCells: z.number().int().min(1).max(100).optional(),
  look: lookSchema.optional(),
});
