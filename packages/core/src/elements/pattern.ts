import { surfaceColorSchema } from './surface-color';
import { z } from 'zod';
import { idSchema } from '../model/schema';
import type { Element } from '../model/types';
import { pointSchema, textureRefSchema } from './structure';

const ringSchema = z.array(pointSchema).min(3, 'A ring needs at least 3 points');

/** Limits of a soft floor edge; the width is in cells. */
export const FLOOR_EDGE_LIMITS = { width: { min: 0.05, max: 5 } } as const;

/**
 * A painted floor's soft edge (phase 17): it fades in over `width` cells inwards from its edge and
 * its holes, so it never covers more than its shape.
 */
export const floorEdgeSchema = z
  .object({
    width: z.number().min(FLOOR_EDGE_LIMITS.width.min).max(FLOOR_EDGE_LIMITS.width.max),
    /** How round the fade runs where edges meet, 0–1; absent: 0, straight creases. */
    smoothness: z.number().min(0).max(1).optional(),
    /** Solid at the edge and see-through inside; absent: the other way round. */
    invert: z.literal(true).optional(),
  })
  .strict();
export type FloorEdge = z.infer<typeof floorEdgeSchema>;

/**
 * A painted floor without walls (like DungeonDraft's patterns): merged areas with holes (map
 * pixels) filled with a floor texture, repeated 1:1 from the map origin like room floors.
 */
export const patternElementSchema = z
  .object({
    id: idSchema,
    kind: z.literal('pattern'),
    polygons: z.array(z.object({ outer: ringSchema, holes: z.array(ringSchema) }).strict()).min(1),
    texture: textureRefSchema,
    /** Colours of the texture (phase 17); absent: as it is. */
    color: surfaceColorSchema.optional(),
    /** Soft edge (phase 17); absent: hard. */
    edge: floorEdgeSchema.optional(),
  })
  .strict();

export type PatternElement = z.infer<typeof patternElementSchema> & Element;

export function isPatternElement(element: Element): element is PatternElement {
  return element.kind === 'pattern';
}
