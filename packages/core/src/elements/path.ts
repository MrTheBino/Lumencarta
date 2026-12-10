import { z } from 'zod';
import { idSchema } from '../model/schema';
import type { Element } from '../model/types';
import { pointSchema, textureRefSchema, type TextureRef } from './structure';

export const DEFAULT_PATH: TextureRef = { builtin: 'path-trail' };

/**
 * A path (road, river, cliff edge) along a smoothed curve (ADR-0014): control points in map pixels,
 * drawn along their quadratic B-spline (open paths reach their end points). `width` is the band
 * width in map pixels; null draws the texture at its native height (as DungeonDraft does).
 */
export const pathElementSchema = z
  .object({
    id: idSchema,
    kind: z.literal('path'),
    points: z.array(pointSchema).min(2, 'A path needs at least 2 points'),
    closed: z.boolean(),
    texture: textureRefSchema,
    width: z.number().positive().nullable(),
    /** UI-11: length (map pixels) over which an open path fades in at its start; absent: hard. */
    fadeStart: z.number().positive().optional(),
    /** UI-11: length (map pixels) over which an open path fades out at its end; absent: hard. */
    fadeEnd: z.number().positive().optional(),
    /** UI-11: soft sides, 0…1 of the width that fades to the edges; absent: hard. */
    softEdge: z.number().positive().max(1).optional(),
  })
  .strict();

export type PathElement = z.infer<typeof pathElementSchema> & Element;

export function isPathElement(element: Element): element is PathElement {
  return element.kind === 'path';
}
