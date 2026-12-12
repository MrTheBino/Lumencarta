import { z } from 'zod';
import { idSchema } from '../model/schema';
import type { Element } from '../model/types';
import { surfaceColorSchema } from './surface-color';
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
    /** Phase 17: the texture mirrored across the path; absent: as it is. */
    flip: z.literal(true).optional(),
    /** Phase 17: where in the texture the path starts, as a share of its length; absent: 0. */
    offset: z.number().positive().lt(1).optional(),
    /** Phase 17: length (map pixels) over which an open path widens from a point; absent: blunt. */
    taperStart: z.number().positive().optional(),
    /** Phase 17: length (map pixels) over which an open path narrows to a point; absent: blunt. */
    taperEnd: z.number().positive().optional(),
    /** Phase 17: how round the corners run; 0 straight pieces, absent: 1, DungeonDraft's curve. */
    smoothness: z.number().min(0).lt(1).optional(),
    /** Colours of the texture (phase 17); absent: as it is. */
    color: surfaceColorSchema.optional(),
  })
  .strict();

export type PathElement = z.infer<typeof pathElementSchema> & Element;

export function isPathElement(element: Element): element is PathElement {
  return element.kind === 'path';
}
