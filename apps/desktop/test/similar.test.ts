import { createExampleMap, type Element } from '@lumencarta/core';
import { describe, expect, it } from 'vitest';
import { similarElements } from '../src/editor/similar';

const example = createExampleMap().floors.flatMap((f) => f.layers.flatMap((l) => l.elements));
const by = (id: string): Element => {
  const e = example.find((x) => x.id === id);
  if (!e) throw new Error(id);
  return e;
};
const copy = (id: string, as: string, change: Record<string, unknown> = {}): Element => ({
  ...by(id),
  ...change,
  id: as,
});
const alike = (model: Element, others: Element[]) =>
  similarElements([model, ...others], [model]).map((e) => e.id);

describe('similar elements', () => {
  it.each([
    // id, what may differ, what may not
    ['id-7', { x: 1, scale: 2, rotation: 5, opacity: 0.1 }, { tint: 'ff0000' }], // object
    ['id-9', { at: 9, width: 300, state: 'open' }, { portal: 'window' }], // door
    ['id-10', { points: [], closed: true }, { wall: { builtin: 'wall-wood' } }], // wall
    ['id-12', { width: 99, fadeEnd: 3 }, { texture: { builtin: 'path-road' } }], // path
    ['id-14', { polygons: [] }, { texture: { builtin: 'floor-flagstone' } }], // floor
    ['id-8', { polygons: [], join: 'mitre' }, { floor: null }], // room
    ['id-15', { x: 0, rotation: 40 }, { range: 9 }], // light
    ['id-19', { pitch: 50 }, { form: 'gable' }], // roof
    ['id-13', { blend: 3 }, { deep: '000000' }], // water
  ])('%s: place and size do not matter, texture and colours do', (id, same, other) => {
    expect(alike(by(id), [copy(id, 'same', same), copy(id, 'other', other)])).toEqual([id, 'same']);
  });

  it('several models count each; kinds without a selection never match', () => {
    const all = [...example, copy('id-7', 'crate'), copy('id-10', 'wall'), copy('id-11', 'ground')];
    expect(
      similarElements(all, [by('id-7'), by('id-10')])
        .map((e) => e.id)
        .sort(),
    ).toEqual(['crate', 'id-10', 'id-7', 'wall']);
    expect(similarElements(all, [by('id-11')])).toEqual([]);
  });
});
