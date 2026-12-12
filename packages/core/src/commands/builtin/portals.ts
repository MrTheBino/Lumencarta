import { z } from 'zod';
import {
  cleanSurfaceColor,
  COLOR_TEXT,
  surfaceColorSchema,
  type SurfaceColor,
} from '../../elements/surface-color';
import { findBuiltin } from '../../elements/builtin-styles';
import {
  clampAt,
  isPortalElement,
  nearestHost,
  portalKindSchema,
  portalStateSchema,
  type PortalElement,
} from '../../elements/portal';
import { pointSchema, textureRefSchema, type TextureRef } from '../../elements/structure';
import { findLayer, isIdInUse } from '../../model/queries';
import { idSchema } from '../../model/schema';
import type { MapState } from '../../model/types';
import { defineCommand } from '../define';
import { fail, succeed, type CommandOutcome } from '../types';
import { setLayerElements } from './layer-diff';

/** Portals snap to a wall within this many cells of the given point. */
const SNAP_CELLS = 0.75;

const placeParams = (
  defaultTexture: string,
  kinds: readonly ['door', 'secret-door'] | readonly ['window'],
) =>
  z
    .object({
      id: idSchema,
      layerId: idSchema,
      near: pointSchema,
      unit: z.enum(['cells', 'px']).default('cells'),
      texture: textureRefSchema.default({ builtin: defaultTexture }),
      /** Width along the wall in the same unit; default: the texture's width (built-ins) or one cell. */
      width: z.number().positive().optional(),
      portal: z.enum(kinds).default(kinds[0]),
      flip: z.boolean().default(false),
      color: surfaceColorSchema.nullable().optional(),
    })
    .strict();

function place(
  state: MapState,
  p: {
    id: string;
    layerId: string;
    near: { x: number; y: number };
    unit: 'cells' | 'px';
    texture: TextureRef;
    width?: number | undefined;
    portal: PortalElement['portal'];
    flip: boolean;
    color?: SurfaceColor | null | undefined;
  },
): CommandOutcome {
  const found = findLayer(state, p.layerId);
  if (!found)
    return fail('not_found', `No layer with ID "${p.layerId}". Use get_map_state to list layers.`);
  if (isIdInUse(state, p.id)) return fail('conflict', `ID "${p.id}" is already used in this map.`);
  const k = p.unit === 'cells' ? state.cellSizePx : 1;
  const near = { x: p.near.x * k, y: p.near.y * k };
  const host = nearestHost(found.layer, near);
  if (!host || host.offset > SNAP_CELLS * state.cellSizePx) {
    return fail(
      'not_found',
      `No wall within ${String(SNAP_CELLS)} cells of (${String(p.near.x)}, ${String(p.near.y)}) on this layer. Place the portal on a room outline or a wall.`,
    );
  }
  const builtin = 'builtin' in p.texture ? findBuiltin(p.texture.builtin) : undefined;
  const width =
    p.width !== undefined
      ? p.width * k
      : builtin
        ? (builtin.width * state.cellSizePx) / 256
        : state.cellSizePx;
  const color = cleanSurfaceColor(p.color);
  const portal: PortalElement = {
    id: p.id,
    kind: 'portal',
    host: { element: host.element.id, ring: host.ring },
    at: clampAt(host.line, host.at, width),
    width,
    texture: p.texture,
    portal: p.portal,
    state: 'closed',
    bakeState: 'closed',
    flip: p.flip,
    ...(color && { color }),
  };
  return setLayerElements(state, p.layerId, [...found.layer.elements, portal]);
}

export const placeDoor = defineCommand({
  type: 'door.place',
  mcpName: 'place_door',
  title: 'Place door',
  description:
    'Places a door on the wall nearest to "near" (within 0.75 cells): any room outline or free wall on the layer, straight, angled or curved. ' +
    'The wall is cut where the door sits. Units as in add_room (cells by default). texture: a built-in ({"builtin":"door-wood"} or "door-double") ' +
    'or a pack portal texture (search_assets with kind "portals"); width defaults to the texture width for built-ins, else one cell. ' +
    `portal "secret-door" keeps the wall closed in the map image. color: ${COLOR_TEXT}`,
  params: placeParams('door-wood', ['door', 'secret-door']),
  generatedIds: ['id'],
  example: { id: 'door-1', layerId: 'id-3', near: { x: 4, y: 2 } },
  apply: (state, p) => place(state, p),
});

export const placeWindow = defineCommand({
  type: 'window.place',
  mcpName: 'place_window',
  title: 'Place window',
  description:
    'Places a window on the wall nearest to "near" (within 0.75 cells), like place_door. Default texture {"builtin":"window-glass"}.',
  params: placeParams('window-glass', ['window']),
  generatedIds: ['id'],
  example: { id: 'window-1', layerId: 'id-3', near: { x: 2, y: 4 } },
  apply: (state, p) => place(state, p),
});

export const setPortalState = defineCommand({
  type: 'portal.setState',
  mcpName: 'set_portal_state',
  title: 'Change door or window',
  description:
    'Changes a door or window: state (open, closed, locked), portal kind (door, secret-door, window), bakeState (open or closed, used when light is baked) and flip. Give only what changes.',
  params: z
    .object({
      id: idSchema,
      state: portalStateSchema.optional(),
      portal: portalKindSchema.optional(),
      bakeState: z.enum(['open', 'closed']).optional(),
      flip: z.boolean().optional(),
    })
    .strict(),
  example: { id: 'id-9', state: 'open' },
  apply(state, p) {
    for (const floor of state.floors) {
      for (const layer of floor.layers) {
        const portal = layer.elements.find((e) => e.id === p.id);
        if (!portal) continue;
        if (!isPortalElement(portal))
          return fail(
            'invalid_params',
            `Element "${p.id}" is a ${portal.kind}, not a door or window.`,
          );
        const next: PortalElement = {
          ...portal,
          ...(p.state !== undefined && { state: p.state }),
          ...(p.portal !== undefined && { portal: p.portal }),
          ...(p.bakeState !== undefined && { bakeState: p.bakeState }),
          ...(p.flip !== undefined && { flip: p.flip }),
        };
        const outcome = setLayerElements(
          state,
          layer.id,
          layer.elements.map((e) => (e === portal ? next : e)),
        );
        if (!outcome.ok) return outcome;
        return succeed(outcome.state, outcome.inverse);
      }
    }
    return fail(
      'not_found',
      `No door or window with ID "${p.id}". Use get_map_state to list elements.`,
    );
  },
});
