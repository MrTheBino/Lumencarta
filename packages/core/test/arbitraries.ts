import fc from 'fast-check';
import type { Invocation } from '../src/commands/types';
import type { MapState } from '../src/model/types';

/**
 * Random editing intents. An intent picks its targets from the current map by index (modulo the
 * number of candidates), so most generated invocations are valid; invalid ones are fine too,
 * because failing commands must leave the state unchanged.
 */
export type Intent =
  | { readonly op: 'addFloor'; readonly at: number; readonly name: string }
  | {
      readonly op: 'removeFloor' | 'renameFloor' | 'moveFloor';
      readonly pick: number;
      readonly to: number;
      readonly name: string;
    }
  | { readonly op: 'addLayer'; readonly pick: number; readonly at: number; readonly name: string }
  | {
      readonly op: 'removeLayer' | 'renameLayer' | 'moveLayer' | 'toggleLayer' | 'lockLayer';
      readonly pick: number;
      readonly to: number;
      readonly name: string;
    }
  | {
      readonly op: 'placeAsset';
      readonly pick: number;
      readonly x: number;
      readonly y: number;
      readonly rot: number;
    }
  | { readonly op: 'removeElement'; readonly pick: number }
  | {
      readonly op: 'addRoom' | 'subtractRoom' | 'drawWall';
      readonly pick: number;
      readonly x: number;
      readonly y: number;
      readonly w: number;
      readonly h: number;
    }
  | {
      readonly op: 'placeDoor' | 'moveRoom' | 'toggleDoor';
      readonly pick: number;
      readonly x: number;
      readonly y: number;
    }
  | {
      readonly op: 'mapProps';
      readonly name: string;
      readonly w: number;
      readonly h: number;
      readonly cell: number;
    }
  | { readonly op: 'setPacks'; readonly packs: readonly string[] | null }
  | { readonly op: 'storyHeight'; readonly cells: number | null }
  | {
      readonly op: 'addConnection' | 'addOpening' | 'closeOpening';
      readonly pick: number;
      readonly to: number;
      readonly x: number;
      readonly y: number;
      readonly w: number;
      readonly h: number;
    }
  | { readonly op: 'updateConnection'; readonly pick: number; readonly to: number }
  | {
      readonly op: 'setTracing';
      readonly pick: number;
      readonly x: number;
      readonly path: string | null | undefined;
      readonly place: 'under' | 'over';
    }
  | { readonly op: 'setLook'; readonly preset: string; readonly exposure: number | null }
  | {
      readonly op: 'addText' | 'updateText';
      readonly pick: number;
      readonly text: string;
      readonly x: number;
      readonly width: number | null;
      readonly gm: boolean;
    }
  | {
      readonly op: 'paintMood';
      readonly pick: number;
      readonly x: number;
      readonly y: number;
      readonly mode: 'darken' | 'tint' | 'lighten';
      readonly erase: boolean;
    };

const name = fc.string({ minLength: 1, maxLength: 12 }).filter((s) => s.trim().length > 0);
const small = fc.nat({ max: 20 });

export const intentArb: fc.Arbitrary<Intent> = fc.oneof(
  fc.record({
    op: fc.constantFrom('placeDoor' as const, 'moveRoom' as const, 'toggleDoor' as const),
    pick: small,
    x: fc.integer({ min: 0, max: 10 }),
    y: fc.integer({ min: 0, max: 10 }),
  }),
  fc.record({
    op: fc.constantFrom('addRoom' as const, 'subtractRoom' as const, 'drawWall' as const),
    pick: small,
    // a small area, so rooms overlap and merge often (with other elements around them)
    x: fc.integer({ min: 0, max: 6 }),
    y: fc.integer({ min: 0, max: 6 }),
    w: fc.integer({ min: 1, max: 4 }),
    h: fc.integer({ min: 1, max: 4 }),
  }),
  fc.record({
    op: fc.constant('placeAsset' as const),
    pick: small,
    x: fc.integer({ min: -500, max: 9000 }),
    y: fc.integer({ min: -500, max: 9000 }),
    rot: fc.integer({ min: -360, max: 360 }),
  }),
  fc.record({ op: fc.constant('removeElement' as const), pick: small }),
  fc.record({ op: fc.constant('addFloor' as const), at: small, name }),
  fc.record({
    op: fc.constantFrom('removeFloor' as const, 'renameFloor' as const, 'moveFloor' as const),
    pick: small,
    to: small,
    name,
  }),
  fc.record({ op: fc.constant('addLayer' as const), pick: small, at: small, name }),
  fc.record({
    op: fc.constantFrom(
      'removeLayer' as const,
      'renameLayer' as const,
      'moveLayer' as const,
      'toggleLayer' as const,
      'lockLayer' as const,
    ),
    pick: small,
    to: small,
    name,
  }),
  fc.record({
    op: fc.constant('mapProps' as const),
    name,
    w: fc.integer({ min: 1, max: 500 }),
    h: fc.integer({ min: 1, max: 500 }),
    cell: fc.integer({ min: 16, max: 1024 }),
  }),
  fc.record({
    op: fc.constant('setPacks' as const),
    packs: fc.option(fc.array(fc.constantFrom('fa01', 'mini0001', 'lcbig001'), { maxLength: 3 })),
  }),
  fc.record({
    op: fc.constant('storyHeight' as const),
    cells: fc.option(fc.integer({ min: 1, max: 100 })),
  }),
  fc.record({
    op: fc.constantFrom('addConnection' as const, 'addOpening' as const, 'closeOpening' as const),
    pick: small,
    to: small,
    x: fc.integer({ min: 0, max: 6 }),
    y: fc.integer({ min: 0, max: 6 }),
    w: fc.integer({ min: 1, max: 4 }),
    h: fc.integer({ min: 1, max: 4 }),
  }),
  fc.record({ op: fc.constant('updateConnection' as const), pick: small, to: small }),
  fc.record({
    op: fc.constant('setTracing' as const),
    pick: small,
    x: fc.integer({ min: -20, max: 20 }),
    path: fc.constantFrom('/a.png', '/b.webp', null, undefined),
    place: fc.constantFrom('under' as const, 'over' as const),
  }),
  fc.record({
    op: fc.constantFrom('addText' as const, 'updateText' as const),
    pick: small,
    text: fc.constantFrom('1', 'Die Goblinhöhle', 'A long note\nin two lines', '  ', 'Ω'),
    x: fc.integer({ min: -2, max: 12 }),
    width: fc.option(fc.integer({ min: 1, max: 8 })),
    gm: fc.boolean(),
  }),
  fc.record({
    op: fc.constant('setLook' as const),
    preset: fc.constantFrom('none', 'gloom', 'night', 'warm', 'day'),
    exposure: fc.option(fc.integer({ min: -4, max: 4 }).map((v) => v / 2)),
  }),
  fc.record({
    op: fc.constant('paintMood' as const),
    pick: small,
    x: fc.integer({ min: 0, max: 10 }),
    y: fc.integer({ min: 0, max: 10 }),
    mode: fc.constantFrom('darken' as const, 'tint' as const, 'lighten' as const),
    erase: fc.boolean(),
  }),
);

/** Turns an intent into an invocation against `state`. `nextId` supplies fresh IDs. */
export function toInvocation(intent: Intent, state: MapState, nextId: () => string): Invocation {
  const floors = state.floors;
  const layers = floors.flatMap((f) => f.layers);
  const floorAt = (i: number) => floors[i % floors.length];
  const layerAt = (i: number) => layers[i % layers.length];
  switch (intent.op) {
    case 'setTracing':
      return {
        type: 'floor.setTracing',
        params: {
          floorId: floorAt(intent.pick)?.id,
          path: intent.path,
          x: intent.x / 2,
          place: intent.place,
        },
      };
    case 'addFloor':
      return {
        type: 'floor.add',
        params: { id: nextId(), layerId: nextId(), name: intent.name, index: intent.at },
      };
    case 'removeFloor':
      return { type: 'floor.remove', params: { id: floorAt(intent.pick)?.id } };
    case 'renameFloor':
      return { type: 'floor.rename', params: { id: floorAt(intent.pick)?.id, name: intent.name } };
    case 'moveFloor':
      return {
        type: 'floor.move',
        params: { id: floorAt(intent.pick)?.id, index: intent.to % floors.length },
      };
    case 'addLayer':
      return {
        type: 'layer.add',
        params: {
          floorId: floorAt(intent.pick)?.id,
          id: nextId(),
          name: intent.name,
          index: intent.at,
        },
      };
    case 'removeLayer':
      return { type: 'layer.remove', params: { id: layerAt(intent.pick)?.id } };
    case 'renameLayer':
      return { type: 'layer.rename', params: { id: layerAt(intent.pick)?.id, name: intent.name } };
    case 'moveLayer':
      return { type: 'layer.move', params: { id: layerAt(intent.pick)?.id, index: intent.to % 3 } };
    case 'toggleLayer':
      return {
        type: 'layer.setVisible',
        params: { id: layerAt(intent.pick)?.id, visible: intent.to % 2 === 0 },
      };
    case 'lockLayer':
      return {
        type: 'layer.setLocked',
        params: { id: layerAt(intent.pick)?.id, locked: intent.to % 2 === 0 },
      };
    case 'placeAsset':
      return {
        type: 'asset.place',
        params: {
          id: nextId(),
          layerId: layerAt(intent.pick)?.id,
          pack: 'mini0001',
          path: 'textures/objects/crate_1x1.png',
          x: intent.x,
          y: intent.y,
          rotation: intent.rot,
        },
      };
    case 'removeElement': {
      const elements = layers.flatMap((l) => l.elements);
      return {
        type: 'element.remove',
        params: { id: elements[intent.pick % Math.max(1, elements.length)]?.id ?? 'none' },
      };
    }
    case 'addRoom':
      return {
        type: 'room.add',
        params: {
          id: nextId(),
          layerId: layerAt(intent.pick)?.id,
          shape: { type: 'rectangle', x: intent.x, y: intent.y, width: intent.w, height: intent.h },
        },
      };
    case 'subtractRoom':
      return {
        type: 'room.subtract',
        params: {
          layerId: layerAt(intent.pick)?.id,
          shape: { type: 'rectangle', x: intent.x, y: intent.y, width: intent.w, height: intent.h },
        },
      };
    case 'drawWall':
      return {
        type: 'wall.draw',
        params: {
          id: nextId(),
          layerId: layerAt(intent.pick)?.id,
          points: [
            { x: intent.x, y: intent.y },
            { x: intent.x + intent.w, y: intent.y + intent.h },
          ],
        },
      };
    case 'placeDoor':
      // near a room corner area, so it often hits a wall (otherwise the command fails cleanly)
      return {
        type: 'door.place',
        params: {
          id: nextId(),
          layerId: layerAt(intent.pick)?.id,
          near: { x: intent.x / 2, y: intent.y / 2 },
        },
      };
    case 'moveRoom': {
      const rooms = layers.flatMap((l) => l.elements).filter((e) => e.kind === 'room');
      return {
        type: 'room.move',
        params: {
          id: rooms[intent.pick % Math.max(1, rooms.length)]?.id ?? 'none',
          dx: intent.x - 5,
          dy: intent.y - 5,
          unit: 'px',
        },
      };
    }
    case 'toggleDoor': {
      const doors = layers.flatMap((l) => l.elements).filter((e) => e.kind === 'portal');
      return {
        type: 'portal.setState',
        params: {
          id: doors[intent.pick % Math.max(1, doors.length)]?.id ?? 'none',
          state: intent.x % 2 === 0 ? 'open' : 'locked',
        },
      };
    }
    case 'mapProps':
      return {
        type: 'map.setProperties',
        params: {
          name: intent.name,
          widthCells: intent.w,
          heightCells: intent.h,
          cellSizePx: intent.cell,
        },
      };
    case 'setPacks':
      return { type: 'map.setPacks', params: { packs: intent.packs } };
    case 'storyHeight':
      return { type: 'map.setStoryHeight', params: { cells: intent.cells } };
    case 'addConnection':
      return {
        type: 'connection.add',
        params: {
          id: nextId(),
          layerId: layerAt(intent.pick)?.id,
          type: (['stairs', 'ladder', 'trapdoor'] as const)[intent.to % 3],
          x: intent.x,
          y: intent.y,
          width: intent.w,
          height: intent.h,
          toFloor: floorAt(intent.to)?.id,
        },
      };
    case 'updateConnection': {
      const ways = layers.flatMap((l) => l.elements).filter((e) => e.kind === 'connection');
      return {
        type: 'connection.update',
        params: {
          id: ways[intent.pick % Math.max(1, ways.length)]?.id ?? 'none',
          toFloor: floorAt(intent.to)?.id,
          x: intent.to % 7,
        },
      };
    }
    case 'addOpening':
      return {
        type: 'opening.add',
        params: {
          id: nextId(),
          layerId: layerAt(intent.pick)?.id,
          shape: { type: 'rectangle', x: intent.x, y: intent.y, width: intent.w, height: intent.h },
        },
      };
    case 'addText':
    case 'updateText': {
      const texts = layers.flatMap((l) => l.elements).filter((e) => e.kind === 'text');
      const values = {
        text: intent.text,
        x: intent.x,
        y: intent.pick,
        width: intent.width,
        audience: intent.gm ? 'gm' : 'all',
      };
      return intent.op === 'addText'
        ? {
            type: 'text.add',
            params: { id: nextId(), layerId: layerAt(intent.pick)?.id, ...values },
          }
        : {
            type: 'text.update',
            params: { id: texts[intent.pick % Math.max(1, texts.length)]?.id ?? 'none', ...values },
          };
    }
    case 'setLook':
      return {
        type: 'map.setLook',
        params: {
          preset: intent.preset,
          ...(intent.exposure !== null && { exposure: intent.exposure }),
        },
      };
    case 'paintMood':
      return {
        type: 'paint.stroke',
        params: {
          id: nextId(),
          layerId: layerAt(intent.pick)?.id,
          points: [
            { x: intent.x, y: intent.y },
            { x: intent.x + 2, y: intent.y + 1 },
          ],
          mode: intent.mode,
          erase: intent.erase,
          size: 1, // small strokes keep the random scripts fast (a stroke costs per pixel)
        },
      };
    case 'closeOpening':
      return {
        type: 'opening.subtract',
        params: {
          layerId: layerAt(intent.pick)?.id,
          shape: { type: 'rectangle', x: intent.x, y: intent.y, width: intent.w, height: intent.h },
        },
      };
  }
}

/** A list of steps; each step is one or more intents (more than one = a transaction). */
export const scriptArb = fc.array(fc.array(intentArb, { minLength: 1, maxLength: 3 }), {
  minLength: 1,
  maxLength: 25,
});
