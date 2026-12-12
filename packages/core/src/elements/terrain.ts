import { z } from 'zod';
import { idSchema } from '../model/schema';
import type { Element } from '../model/types';
import { decodeTile, TILE_KEY } from '../terrain/codec';
import { textureRefSchema, type TextureRef } from './structure';
import { surfaceColorSchema } from './surface-color';

const SLOT_NUMBERS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;
export type SlotNumber = (typeof SLOT_NUMBERS)[number];

/** Built-in default slots of a new terrain (self-made CC0 textures, P6-03). */
export const DEFAULT_TERRAIN_SLOTS: readonly TextureRef[] = [
  { builtin: 'terrain-dirt' },
  { builtin: 'terrain-grass' },
  { builtin: 'terrain-sand' },
  { builtin: 'terrain-rock' },
];

/**
 * Painted ground of a layer (ADR-0014): 4 or 8 texture slots and a splat raster of 4 × 4 weights
 * per cell, stored as run-length encoded 64 × 64 tiles; missing tiles are all slot 1.
 */
export const terrainElementSchema = z
  .object({
    id: idSchema,
    kind: z.literal('terrain'),
    slots: z
      .array(textureRefSchema)
      .refine((s) => s.length === 4 || s.length === 8, { error: 'Terrain has 4 or 8 slots.' }),
    /** Colours of single slots by their number, "1" to "8" (phase 18); absent: as the textures are. */
    colors: z.partialRecord(z.enum(SLOT_NUMBERS), surfaceColorSchema).optional(),
    tiles: z.record(z.string().regex(TILE_KEY, 'Tile keys are "tx,ty"'), z.string().min(1)),
  })
  .strict()
  .superRefine((t, ctx) => {
    for (const [key, text] of Object.entries(t.tiles)) {
      if (!decodeTile(text, t.slots.length)) {
        ctx.addIssue({ code: 'custom', path: ['tiles', key], message: 'Tile data is not valid.' });
      }
    }
  });

export type TerrainElement = z.infer<typeof terrainElementSchema> & Element;

export function isTerrainElement(element: Element): element is TerrainElement {
  return element.kind === 'terrain';
}
