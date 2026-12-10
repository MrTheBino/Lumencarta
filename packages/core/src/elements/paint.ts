import { z } from 'zod';
import { colorSchema } from '../model/color';
import { idSchema } from '../model/schema';
import type { Element } from '../model/types';
import { decodeTile, TILE_KEY } from '../terrain/codec';

/** Raster pixels per cell edge of the mood brush, twice the terrain's (Q-090). */
export const PAINT_PER_CELL = 8;

/**
 * darken: multiplies with the colour (gloom, soot, grime); tint: the colour laid over (blood, moss);
 * lighten: screen (a lit patch, mist).
 */
export const PAINT_MODES = ['darken', 'tint', 'lighten'] as const;
export type PaintMode = (typeof PAINT_MODES)[number];

/** Colour a new paint gets per mode when none is given. */
export const DEFAULT_PAINT_COLOR: Record<PaintMode, string> = {
  darken: '0e1018',
  tint: '6e1a1a',
  lighten: 'fff0d0',
};

/**
 * Mood paint on a layer (ADR-0021): one colour and blend mode, and a strength raster of 8 × 8 pixels
 * per cell in 64 × 64 tiles, stored like the terrain splat with two weights per pixel (none, paint);
 * missing tiles are unpainted.
 */
export const paintElementSchema = z
  .object({
    id: idSchema,
    kind: z.literal('paint'),
    mode: z.enum(PAINT_MODES),
    color: colorSchema,
    opacity: z.number().min(0).max(1),
    tiles: z.record(z.string().regex(TILE_KEY, 'Tile keys are "tx,ty"'), z.string().min(1)),
  })
  .strict()
  .superRefine((p, ctx) => {
    for (const [key, text] of Object.entries(p.tiles)) {
      if (!decodeTile(text, 2)) {
        ctx.addIssue({ code: 'custom', path: ['tiles', key], message: 'Tile data is not valid.' });
      }
    }
  });

export type PaintElement = z.infer<typeof paintElementSchema> & Element;

export function isPaintElement(element: Element): element is PaintElement {
  return element.kind === 'paint';
}
