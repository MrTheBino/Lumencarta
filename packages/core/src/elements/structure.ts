import { z } from 'zod';
import { surfaceColorSchema } from './surface-color';
import { BUILTIN_TEXTURES, findBuiltin } from './builtin-styles';
import { idSchema } from '../model/schema';
import type { Element } from '../model/types';

/** A point in map pixels. */
export const pointSchema = z.object({ x: z.number(), y: z.number() }).strict();

const ringSchema = z.array(pointSchema).min(3, 'A ring needs at least 3 points');

/** Where a wall or floor texture comes from: a pack, or a Lumencarta built-in default (Q-021). */
export const textureRefSchema = z.union([
  z.object({ pack: z.string().min(1), path: z.string().min(1) }).strict(),
  z
    .object({ builtin: z.string().min(1) })
    .strict()
    .refine((r) => findBuiltin(r.builtin) !== undefined, {
      error: `Unknown built-in texture. Known: ${BUILTIN_TEXTURES.map((t) => t.id).join(', ')}`,
    }),
]);

export type TextureRef = z.infer<typeof textureRefSchema>;

export const wallJoinSchema = z.enum(['bevel', 'mitre']);

/**
 * Posts at the wall's corners and open ends (UI-12): a built-in post or a pack object image, a
 * square of `size` cells centred on the corner, turned with the outgoing wall.
 */
export const postsSchema = z
  .object({ texture: textureRefSchema, size: z.number().min(0.1).max(2) })
  .strict();
export type Posts = z.infer<typeof postsSchema>;
export const DEFAULT_POSTS: Posts = { texture: { builtin: 'post-wood' }, size: 0.4 };

/** Default styles (self-made textures shipped with Lumencarta, P3-06). */
export const DEFAULT_WALL: TextureRef = { builtin: 'wall-stone' };
export const DEFAULT_FLOOR: TextureRef = { builtin: 'floor-flagstone' };

/**
 * A room: merged floor area (polygons with holes, map pixels) with a wall style and an optional
 * floor style. Its walls are derived from the outlines (ADR-0011).
 */
export const roomElementSchema = z
  .object({
    id: idSchema,
    kind: z.literal('room'),
    polygons: z.array(z.object({ outer: ringSchema, holes: z.array(ringSchema) }).strict()).min(1),
    wall: textureRefSchema,
    floor: textureRefSchema.nullable(),
    /** Colours of its walls and of its floor (phase 17); absent: as the textures are. */
    wallColor: surfaceColorSchema.optional(),
    floorColor: surfaceColorSchema.optional(),
    join: wallJoinSchema,
    /** "none" switches the wall shadow off for this room (absent: the map's style, ADR-0015). */
    wallShadow: z.literal('none').optional(),
    /** Posts at its corners (UI-12); absent: none. */
    posts: postsSchema.optional(),
  })
  .strict();

/** A free wall: a polyline, open or closed (like DungeonDraft's walls). */
export const wallElementSchema = z
  .object({
    id: idSchema,
    kind: z.literal('wall'),
    points: z.array(pointSchema).min(2, 'A wall needs at least 2 points'),
    closed: z.boolean(),
    wall: textureRefSchema,
    /** Colours of the texture (phase 17); absent: as it is. */
    color: surfaceColorSchema.optional(),
    join: wallJoinSchema,
    /** "none" switches the wall shadow off for this wall (absent: the map's style). */
    wallShadow: z.literal('none').optional(),
    /** Posts at its corners and open ends (UI-12); absent: none. */
    posts: postsSchema.optional(),
  })
  .strict();

export type RoomElement = z.infer<typeof roomElementSchema> & Element;
export type WallElement = z.infer<typeof wallElementSchema> & Element;

export function isRoomElement(element: Element): element is RoomElement {
  return element.kind === 'room';
}

export function isWallElement(element: Element): element is WallElement {
  return element.kind === 'wall';
}
