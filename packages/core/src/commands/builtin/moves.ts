import { z } from 'zod';
import {
  isRoomElement,
  isWallElement,
  type RoomElement,
  type WallElement,
} from '../../elements/structure';
import { idSchema } from '../../model/schema';
import type { Element, MapState } from '../../model/types';
import { defineCommand } from '../define';
import { fail, type CommandOutcome } from '../types';
import { setLayerElements } from './layer-diff';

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
