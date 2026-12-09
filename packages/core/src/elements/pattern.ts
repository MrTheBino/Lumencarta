import { z } from 'zod';
import { idSchema } from '../model/schema';
import type { Element } from '../model/types';
import { pointSchema, textureRefSchema } from './structure';

const ringSchema = z.array(pointSchema).min(3, 'A ring needs at least 3 points');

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
  })
  .strict();

export type PatternElement = z.infer<typeof patternElementSchema> & Element;

export function isPatternElement(element: Element): element is PatternElement {
  return element.kind === 'pattern';
}
