import {
  applyInvocation,
  createBuiltinRegistry,
  createExampleMap,
  type MapState,
} from '@lumencarta/core';
import { describe, expect, it } from 'vitest';
import { lockedLayerHit } from '../src/editor/layer-lock';

const registry = createBuiltinRegistry();
function run(map: MapState, type: string, params: unknown): MapState {
  const outcome = applyInvocation(registry, map, { type, params });
  if (!outcome.ok) throw new Error(outcome.error.message);
  return outcome.state;
}

/** The example map (room id-8 and door id-9 on layer id-3 "Main") with id-3 locked. */
const locked = () => run(createExampleMap(), 'layer.setLocked', { id: 'id-3', locked: true });

describe('lockedLayerHit', () => {
  it('names the locked layer a change by hand would touch', () => {
    const map = locked();
    expect(lockedLayerHit(map, { type: 'room.add', params: { layerId: 'id-3' } })).toBe('Main');
    expect(lockedLayerHit(map, { type: 'element.remove', params: { id: 'id-8' } })).toBe('Main');
    expect(
      lockedLayerHit(map, { type: 'lights.update', params: { lights: [{ id: 'id-9', x: 1 }] } }),
    ).toBe('Main');
    expect(
      lockedLayerHit(map, {
        type: 'layers.patchMany',
        params: { patches: [{ layerId: 'id-4', remove: ['id-8'], insert: [] }] },
      }),
    ).toBe('Main');
  });

  it('lets the layer itself be unlocked, shown, renamed and moved; other layers are free', () => {
    const map = locked();
    for (const type of ['layer.setLocked', 'layer.setVisible', 'layer.rename', 'layer.move'])
      expect(lockedLayerHit(map, { type, params: { id: 'id-3' } })).toBeNull();
    expect(lockedLayerHit(map, { type: 'room.add', params: { layerId: 'id-4' } })).toBeNull();
    expect(
      lockedLayerHit(createExampleMap(), { type: 'element.remove', params: { id: 'id-8' } }),
    ).toBeNull();
    expect(lockedLayerHit(map, { type: 'map.setProperties', params: { name: 'x' } })).toBeNull();
    expect(lockedLayerHit(map, { type: 'x', params: null })).toBeNull();
  });
});
