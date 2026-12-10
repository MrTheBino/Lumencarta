import { z } from 'zod';
import { idSchema } from '../model/schema';
import type { Element } from '../model/types';
import { pointSchema, textureRefSchema } from './structure';

const ringSchema = z.array(pointSchema).min(3, 'A ring needs at least 3 points');

/** Default height of a floor in cells: Foundry V14's default level height (Q-081). */
export const DEFAULT_STORY_HEIGHT_CELLS = 4;

export const CONNECTION_TYPES = ['stairs', 'ladder', 'trapdoor'] as const;

/**
 * A way between floors (phase 12): stairs, a ladder or a trapdoor in a rectangle (map pixels) on
 * its floor, leading to another floor. In Foundry it becomes a Change Level region on both floors.
 */
export const connectionElementSchema = z
  .object({
    id: idSchema,
    kind: z.literal('connection'),
    type: z.enum(CONNECTION_TYPES),
    x: z.number(),
    y: z.number(),
    width: z.number().positive(),
    height: z.number().positive(),
    /** The floor it leads to. */
    toFloor: idSchema,
    /** A pack image drawn in the rectangle; null: Lumencarta's own look. */
    texture: textureRefSchema.nullable(),
  })
  .strict();

export type ConnectionElement = z.infer<typeof connectionElementSchema> & Element;

export function isConnectionElement(element: Element): element is ConnectionElement {
  return element.kind === 'connection';
}

/**
 * An opening in a floor (phase 12): merged areas (map pixels) where the floor is cut away, so the
 * floor below shows through – galleries, holes, stairwells.
 */
export const openingElementSchema = z
  .object({
    id: idSchema,
    kind: z.literal('opening'),
    polygons: z.array(z.object({ outer: ringSchema, holes: z.array(ringSchema) }).strict()).min(1),
  })
  .strict();

export type OpeningElement = z.infer<typeof openingElementSchema> & Element;

export function isOpeningElement(element: Element): element is OpeningElement {
  return element.kind === 'opening';
}
