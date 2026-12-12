import { z } from 'zod';
import {
  isRoomElement,
  isWallElement,
  type RoomElement,
  type WallElement,
} from '../../elements/structure';
import { idSchema } from '../../model/schema';
import type { Element, MapState } from '../../model/types';
import { isPortalElement } from '../../elements/portal';
import { translateElement } from '../../elements/translate';
import { defineCommand } from '../define';
import { fail, type CommandOutcome } from '../types';
import { setLayerElements } from './layer-diff';
import { layerPatch, patchLayers } from './patch';

const moveParams = z
  .object({
    id: idSchema,
    dx: z.number(),
    dy: z.number(),
    unit: z.enum(['cells', 'px']).default('cells'),
  })
  .strict();

function move(
  state: MapState,
  id: string,
  what: 'room' | 'wall',
  translate: (e: Element, dx: number, dy: number) => Element | undefined,
  dx: number,
  dy: number,
): CommandOutcome {
  for (const floor of state.floors) {
    for (const layer of floor.layers) {
      const element = layer.elements.find((e) => e.id === id);
      if (!element) continue;
      const moved = translate(element, dx, dy);
      if (!moved)
        return fail('invalid_params', `Element "${id}" is a ${element.kind}, not a ${what}.`);
      // Portals are anchored along their wall (ADR-0012), so they move with it unchanged.
      return setLayerElements(
        state,
        layer.id,
        layer.elements.map((e) => (e === element ? moved : e)),
      );
    }
  }
  return fail('not_found', `No ${what} with ID "${id}". Use get_map_state to list elements.`);
}

const shift = (p: { x: number; y: number }, dx: number, dy: number) => ({
  x: p.x + dx,
  y: p.y + dy,
});

export const moveRoom = defineCommand({
  type: 'room.move',
  mcpName: 'move_room',
  title: 'Move room',
  description:
    'Moves a room by dx, dy (cells by default, or pixels with unit "px"). Its doors and windows move with it.',
  params: moveParams,
  example: { id: 'id-8', dx: 1, dy: 0 },
  apply(state, p) {
    const k = p.unit === 'cells' ? state.cellSizePx : 1;
    return move(
      state,
      p.id,
      'room',
      (e, dx, dy) => {
        if (!isRoomElement(e)) return undefined;
        const room: RoomElement = {
          ...e,
          polygons: e.polygons.map((poly) => ({
            outer: poly.outer.map((q) => shift(q, dx, dy)),
            holes: poly.holes.map((h) => h.map((q) => shift(q, dx, dy))),
          })),
        };
        return room;
      },
      p.dx * k,
      p.dy * k,
    );
  },
});

export const moveWall = defineCommand({
  type: 'wall.move',
  mcpName: 'move_wall',
  title: 'Move wall',
  description:
    'Moves a free wall by dx, dy (cells by default). Its doors and windows move with it.',
  params: moveParams,
  example: { id: 'id-10', dx: 0, dy: 1 },
  apply(state, p) {
    const k = p.unit === 'cells' ? state.cellSizePx : 1;
    return move(
      state,
      p.id,
      'wall',
      (e, dx, dy) => {
        if (!isWallElement(e)) return undefined;
        const wall: WallElement = { ...e, points: e.points.map((q) => shift(q, dx, dy)) };
        return wall;
      },
      p.dx * k,
      p.dy * k,
    );
  },
});

export const moveElements = defineCommand({
  type: 'elements.move',
  mcpName: 'move_elements',
  title: 'Move elements',
  description:
    'Moves several elements of any kind in one undo step, each by its own dx, dy (cells by default, or pixels with unit "px"): objects, lights, rooms, free walls, paths, painted floors, water, openings, stairs and roofs. ' +
    'Doors and windows move with their room or wall. Terrain and mood paint cannot be moved.',
  params: z
    .object({
      moves: z.array(z.object({ id: idSchema, dx: z.number(), dy: z.number() }).strict()).min(1),
      unit: z.enum(['cells', 'px']).default('cells'),
    })
    .strict(),
  example: {
    moves: [
      { id: 'id-7', dx: 1, dy: 0 },
      { id: 'id-15', dx: 1, dy: 0 },
    ],
  },
  apply(state, p) {
    const k = p.unit === 'cells' ? state.cellSizePx : 1;
    const byId = new Map(p.moves.map((m) => [m.id, m]));
    if (byId.size !== p.moves.length)
      return fail('invalid_params', 'Each element may appear only once.');
    const found = new Set<string>();
    const patches = [];
    for (const floor of state.floors)
      for (const layer of floor.layers) {
        if (!layer.elements.some((e) => byId.has(e.id))) continue;
        const next: Element[] = [];
        for (const e of layer.elements) {
          const m = byId.get(e.id);
          if (!m) {
            next.push(e);
            continue;
          }
          found.add(e.id);
          const moved = translateElement(e, m.dx * k, m.dy * k);
          if (!moved)
            return fail(
              'invalid_params',
              isPortalElement(e)
                ? `"${e.id}" is a door or window: it moves with its room or wall.`
                : `Element "${e.id}" (${e.kind}) cannot be moved.`,
            );
          next.push(m.dx === 0 && m.dy === 0 ? e : moved);
        }
        patches.push(layerPatch(layer.elements, layer.id, next));
      }
    const missing = p.moves.find((m) => !found.has(m.id));
    if (missing)
      return fail(
        'not_found',
        `No element with ID "${missing.id}". Use get_map_state to list elements.`,
      );
    if (p.moves.every((m) => m.dx === 0 && m.dy === 0))
      return fail('no_change', 'Nothing changed: no element moves.');
    return patchLayers(state, patches);
  },
});
