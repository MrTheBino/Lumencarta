import {
  applyInvocation,
  createBuiltinRegistry,
  createMap,
  NEW_MAP_DEFAULTS,
  isTextElement,
  sequentialIdGenerator,
  type MapState,
} from '@lumencarta/core';
import { describe, expect, it } from 'vitest';
import { DEFAULT_TEXT, leftOut, TEXT_STYLES, textValues } from '../src/editor/text-options';

const registry = createBuiltinRegistry();
function run(state: MapState, type: string, params: unknown): MapState {
  const r = applyInvocation(registry, state, { type, params });
  if (!r.ok) throw new Error(r.error.message);
  return r.state;
}
const empty = () => createMap(NEW_MAP_DEFAULTS, sequentialIdGenerator());

describe('values of the text tool', () => {
  it('every ready look can be written, and read back as it was', () => {
    for (const { values } of [...TEXT_STYLES, { values: DEFAULT_TEXT }]) {
      const wanted = { ...values, text: 'Crypt' };
      const map = run(empty(), 'text.add', { ...wanted, id: 't', layerId: 'id-3', x: 1, y: 1 });
      const text = map.floors[0]?.layers[0]?.elements.find(isTextElement);
      expect(text && textValues(text)).toEqual(wanted);
    }
  });
});

describe('leftOut: texts for the game master an export does not show', () => {
  let map = run(empty(), 'floor.add', { id: 'up', layerId: 'up-main', name: 'Upper' });
  const gm = { text: 'x', x: 1, y: 1, audience: 'gm' };
  map = run(map, 'text.add', { ...gm, id: 'a', layerId: 'id-3' });
  map = run(map, 'text.add', { ...gm, id: 'b', layerId: 'up-main' });
  map = run(map, 'text.add', { ...gm, id: 'c', layerId: 'up-main', audience: 'all' });
  const notes = (floorId: string | null, all = false, gmTexts?: boolean) =>
    leftOut(map.floors, { floorId, gmTexts }, all).notes;

  it('counts the floors of the export, and says nothing when there are none', () => {
    const one = ['1 text for the game master is left out; gmTexts: true draws them.'];
    expect(notes(null)).toEqual(one);
    expect(notes('up')).toEqual(one);
    expect(notes(null, true)).toEqual([
      '2 texts for the game master are left out; gmTexts: true draws them.',
    ]);
    expect(notes(null, true, true)).toBeUndefined();
    const hidden = run(map, 'layer.setVisible', { id: 'id-3', visible: false });
    expect(leftOut(hidden.floors, { floorId: null }, false)).toEqual({});
  });
});
