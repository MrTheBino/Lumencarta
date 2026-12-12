import { z } from 'zod';
import { assetFields, isAssetElement } from '../../elements/asset';
import { clampAt, hostLine, isPortalElement, portalKindSchema } from '../../elements/portal';
import {
  isRoomElement,
  isWallElement,
  textureRefSchema,
  wallJoinSchema,
  postsSchema,
  type Posts,
} from '../../elements/structure';
import {
  cleanSurfaceColor,
  COLOR_TEXT,
  surfaceColorSchema,
  type SurfaceColor,
} from '../../elements/surface-color';
import { hexColorSchema, isWaterElement } from '../../elements/water';
import { idSchema } from '../../model/schema';
import type { Element, MapState } from '../../model/types';
import { defineCommand } from '../define';
import { fail, type CommandOutcome } from '../types';
import { setLayerElements } from './layer-diff';

/**
 * Replaces one element found by ID with `change(element)` (one exact undo step). `change` returns a
 * string to fail with that message, or the new element.
 */
export function changeElement(
  state: MapState,
  id: string,
  what: string,
  is: (e: Element) => boolean,
  change: (e: Element, layer: readonly Element[]) => Element | string,
): CommandOutcome {
  for (const floor of state.floors) {
    for (const layer of floor.layers) {
      const element = layer.elements.find((e) => e.id === id);
      if (!element) continue;
      if (!is(element))
        return fail('invalid_params', `Element "${id}" is a ${element.kind}, not a ${what}.`);
      const next = change(element, layer.elements);
      if (typeof next === 'string') return fail('invalid_params', next);
      if (JSON.stringify(next) === JSON.stringify(element))
        return fail('no_change', `Nothing changed: the ${what} already looks like this.`);
      return setLayerElements(
        state,
        layer.id,
        layer.elements.map((e) => (e === element ? next : e)),
      );
    }
  }
  return fail('not_found', `No ${what} with ID "${id}". Use get_map_state to list elements.`);
}

/** Copies only the given (not undefined) values over the element. */
function merged<T extends Element>(e: T, change: Record<string, unknown>): T {
  return {
    ...e,
    ...Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined)),
  };
}

const colorParam = surfaceColorSchema.nullable().optional();
/** Sets or removes (null, or nothing left) the colours in `field`; undefined keeps them. */
function withColor<T extends Element>(
  e: T,
  field: 'color' | 'wallColor' | 'floorColor',
  value: SurfaceColor | null | undefined,
): T {
  if (value === undefined) return e;
  const rest = Object.fromEntries(Object.entries(e).filter(([key]) => key !== field));
  const color = cleanSurfaceColor(value);
  return (color ? { ...rest, [field]: color } : rest) as T;
}

const wallShadowParam = z.enum(['default', 'none']).optional();
const postsParam = postsSchema.nullable().optional();
/** null removes the posts; undefined keeps them. */
function withPosts<T extends Element>(e: T, value: Posts | null | undefined): T {
  if (value === undefined) return e;
  const rest: Record<string, unknown> = { ...e };
  delete rest['posts'];
  return (value === null ? rest : { ...rest, posts: value }) as T;
}
/** "default" removes the field (the map's style applies); "none" switches the shadow off. */
function withWallShadow<T extends Element>(e: T, value: 'default' | 'none' | undefined): T {
  if (value === undefined) return e;
  const rest: Record<string, unknown> = { ...e };
  delete rest['wallShadow'];
  return (value === 'none' ? { ...rest, wallShadow: 'none' } : rest) as T;
}

export const setRoomStyle = defineCommand({
  type: 'room.setStyle',
  mcpName: 'set_room_style',
  title: 'Change room',
  description:
    'Changes the look of a room (one undo step): wall texture, floor texture (null for no floor), corner join ("bevel" or "mitre") ' +
    'and wallShadow ("default": the map\'s style, "none": no wall shadow in this room). Textures: see list_wall_styles. ' +
    'posts: posts at the corners, {"texture": {"builtin": "post-wood"} or "post-stone" or a pack object {"pack", "path"}, "size": cells (0.1 … 2, e.g. 0.4)}; null removes them. Leave out what stays the same. ' +
    `wallColor and floorColor: ${COLOR_TEXT}`,
  params: z
    .object({
      id: idSchema,
      wall: textureRefSchema.optional(),
      wallColor: colorParam,
      floor: textureRefSchema.nullable().optional(),
      floorColor: colorParam,
      join: wallJoinSchema.optional(),
      wallShadow: wallShadowParam,
      posts: postsParam,
    })
    .strict(),
  example: { id: 'id-8', floor: { builtin: 'floor-wood' }, wallShadow: 'none' },
  apply: (state, p) =>
    changeElement(state, p.id, 'room', isRoomElement, (e) =>
      withPosts(
        withWallShadow(
          withColor(
            withColor(
              merged(e, { wall: p.wall, floor: p.floor, join: p.join }),
              'wallColor',
              p.wallColor,
            ),
            'floorColor',
            p.floorColor,
          ),
          p.wallShadow,
        ),
        p.posts,
      ),
    ),
});

export const setWallStyle = defineCommand({
  type: 'wall.setStyle',
  mcpName: 'set_wall_style',
  title: 'Change wall',
  description:
    'Changes a free wall (one undo step): texture, corner join, closed (true: the last point connects to the first), wallShadow ("default" or "none") ' +
    'and posts at its corners and ends (as in set_room_style; null removes them). ' +
    'Leave out what stays the same. ' +
    `color: ${COLOR_TEXT}`,
  params: z
    .object({
      id: idSchema,
      wall: textureRefSchema.optional(),
      color: colorParam,
      join: wallJoinSchema.optional(),
      closed: z.boolean().optional(),
      wallShadow: wallShadowParam,
      posts: postsParam,
    })
    .strict(),
  example: { id: 'id-10', wall: { builtin: 'wall-wood' } },
  apply: (state, p) =>
    changeElement(state, p.id, 'wall', isWallElement, (e) => {
      if (p.closed === true && isWallElement(e) && e.points.length < 3)
        return 'A closed wall needs at least three points.';
      return withPosts(
        withWallShadow(
          withColor(merged(e, { wall: p.wall, join: p.join, closed: p.closed }), 'color', p.color),
          p.wallShadow,
        ),
        p.posts,
      );
    }),
});

export const setPortalStyle = defineCommand({
  type: 'portal.setStyle',
  mcpName: 'set_portal_style',
  title: 'Change door or window',
  description:
    'Changes a door or window (one undo step): texture, kind ("door", "secret-door", "window"), width along the wall (cells by default, or px) and flip. ' +
    'Its open/closed state is set with set_portal_state. Leave out what stays the same. ' +
    `color: ${COLOR_TEXT}`,
  params: z
    .object({
      id: idSchema,
      texture: textureRefSchema.optional(),
      portal: portalKindSchema.optional(),
      width: z.number().positive().optional(),
      unit: z.enum(['cells', 'px']).default('cells'),
      flip: z.boolean().optional(),
      color: colorParam,
    })
    .strict(),
  example: { id: 'id-9', portal: 'secret-door' },
  apply: (state, p) =>
    changeElement(state, p.id, 'door or window', isPortalElement, (e, layer) => {
      if (!isPortalElement(e)) return e;
      const width =
        p.width === undefined ? undefined : p.width * (p.unit === 'cells' ? state.cellSizePx : 1);
      const next = withColor(
        merged(e, { texture: p.texture, portal: p.portal, width, flip: p.flip }),
        'color',
        p.color,
      );
      if (width === undefined) return next;
      const line = hostLine(
        layer.find((h) => h.id === e.host.element),
        e.host.ring,
      );
      if (!line) return next;
      return { ...next, at: clampAt(line, e.at, width) };
    }),
});

export const setWaterStyle = defineCommand({
  type: 'water.setStyle',
  mcpName: 'set_water_style',
  title: 'Change water',
  description:
    'Changes water (one undo step): deep and shallow colour ("rrggbb"), blend (cells from the shore to the deep colour) and shoreline. Leave out what stays the same.',
  params: z
    .object({
      id: idSchema,
      deep: hexColorSchema.optional(),
      shallow: hexColorSchema.optional(),
      blend: z.number().positive().max(100).optional(),
      shoreline: z.boolean().optional(),
    })
    .strict(),
  example: { id: 'id-13', deep: '1f4f8f', shoreline: false },
  apply: (state, p) =>
    changeElement(state, p.id, 'water', isWaterElement, (e) =>
      merged(e, { deep: p.deep, shallow: p.shallow, blend: p.blend, shoreline: p.shoreline }),
    ),
});

/** Swaps the image of an asset, keeping position, rotation, scale and style. */
export const replaceAsset = defineCommand({
  type: 'asset.replace',
  mcpName: 'replace_asset',
  title: 'Replace object image',
  description:
    'Replaces the image of a placed asset with another pack image (search_assets), keeping its position, rotation, scale, mirror, tint and shadow (one undo step).',
  params: z.object({ id: idSchema, pack: assetFields.pack, path: assetFields.path }).strict(),
  example: { id: 'id-7', pack: 'mini0001', path: 'textures/objects/table_2x1.png' },
  apply: (state, p) =>
    changeElement(state, p.id, 'asset', isAssetElement, (e) =>
      merged(e, { pack: p.pack, path: p.path }),
    ),
});
