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
      readonly op: 'removeLayer' | 'renameLayer' | 'moveLayer' | 'toggleLayer';
      readonly pick: number;
      readonly to: number;
      readonly name: string;
    }
  | {
      readonly op: 'mapProps';
      readonly name: string;
      readonly w: number;
      readonly h: number;
      readonly cell: number;
    };

const name = fc.string({ minLength: 1, maxLength: 12 }).filter((s) => s.trim().length > 0);
const small = fc.nat({ max: 20 });

export const intentArb: fc.Arbitrary<Intent> = fc.oneof(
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
);

/** Turns an intent into an invocation against `state`. `nextId` supplies fresh IDs. */
export function toInvocation(intent: Intent, state: MapState, nextId: () => string): Invocation {
  const floors = state.floors;
  const layers = floors.flatMap((f) => f.layers);
  const floorAt = (i: number) => floors[i % floors.length];
  const layerAt = (i: number) => layers[i % layers.length];
  switch (intent.op) {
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
  }
}

/** A list of steps; each step is one or more intents (more than one = a transaction). */
export const scriptArb = fc.array(fc.array(intentArb, { minLength: 1, maxLength: 3 }), {
  minLength: 1,
  maxLength: 25,
});
