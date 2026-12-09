import { z } from 'zod';
import { idSchema } from '../model/schema';
import type { Element } from '../model/types';
import { pointSchema } from './structure';

const ringSchema = z.array(pointSchema).min(3, 'A ring needs at least 3 points');
/** Colour as six hex digits, `rrggbb`. */
export const hexColorSchema = z
  .string()
  .regex(/^[0-9a-f]{6}$/, 'Colours are six hex digits, e.g. "3aa19a"');

/** DungeonDraft's default water colours (measured, docs/behavior/dungeondraft-water.md). */
export const DEFAULT_WATER = { deep: '3aa19a', shallow: '8bceb0', blend: 1.5 } as const;

/**
 * Water (ADR-0014 addendum): merged areas (polygons with holes = islands, map pixels) whose colour
 * runs from `shallow` at the shore to `deep` at `blend` cells from it; optional shoreline.
 */
export const waterElementSchema = z
  .object({
    id: idSchema,
    kind: z.literal('water'),
    polygons: z.array(z.object({ outer: ringSchema, holes: z.array(ringSchema) }).strict()).min(1),
    deep: hexColorSchema,
    shallow: hexColorSchema,
    /** Distance from the shore to full deep colour, in cells. */
    blend: z.number().positive().max(100),
    shoreline: z.boolean(),
  })
  .strict();

export type WaterElement = z.infer<typeof waterElementSchema> & Element;

export function isWaterElement(element: Element): element is WaterElement {
  return element.kind === 'water';
}
