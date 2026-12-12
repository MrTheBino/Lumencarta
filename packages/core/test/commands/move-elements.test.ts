import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createExampleMap } from '../../src/commands/example-map';
import type { Element, MapState } from '../../src/model/types';
import { executeAndUndo, run, runFailing } from '../helpers';

const elements = (map: MapState): Element[] =>
  map.floors.flatMap((f) => f.layers.flatMap((l) => l.elements));
const find = (map: MapState, id: string) =>
  JSON.parse(JSON.stringify(elements(map).find((e) => e.id === id))) as Record<string, unknown>;

/** Every kind in the example map that has a place of its own. */
const MOVABLE = [
  'id-7',
  'id-8',
  'id-10',
  'id-12',
  'id-13',
  'id-14',
  'id-15',
  'id-16',
  'id-17',
  'id-19',
];

describe('elements.move', () => {
  it('moves every kind in one step, across layers and floors, and undoes exactly', () => {
    const map = createExampleMap();
    const { after, undone } = executeAndUndo(map, 'elements.move', {
      moves: MOVABLE.map((id) => ({ id, dx: 1, dy: -0.5 })),
    });
    expect(undone).toEqual(map);
    // Every x grew by a cell and every y shrank by half a cell; nothing else changed.
    const shifted = (v: unknown): unknown => {
      if (Array.isArray(v)) return v.map(shifted);
      if (typeof v !== 'object' || v === null) return v;
      return Object.fromEntries(
        Object.entries(v).map(([k, x]) => [
          k,
          k === 'x' ? Number(x) + 256 : k === 'y' ? Number(x) - 128 : shifted(x),
        ]),
      );
    };
    for (const id of MOVABLE) expect(find(after, id), id).toEqual(shifted(find(map, id)));
    const rest = (m: MapState) => elements(m).filter((e) => !MOVABLE.includes(e.id));
    expect(rest(after)).toEqual(rest(map));
    // The order of the elements stays.
    expect(elements(after).map((e) => e.id)).toEqual(elements(map).map((e) => e.id));
  });

  it('each element moves by its own distance, in pixels too', () => {
    const after = run(createExampleMap(), 'elements.move', {
      unit: 'px',
      moves: [
        { id: 'id-7', dx: 10, dy: 0 },
        { id: 'id-15', dx: 0, dy: 0 },
      ],
    }).state;
    const before = createExampleMap();
    expect(find(after, 'id-7')['x']).toBe(Number(find(before, 'id-7')['x']) + 10);
    expect(find(after, 'id-15')).toEqual(find(before, 'id-15'));
  });

  it('refuses doors, terrain, unknown and repeated elements, and no movement', () => {
    const map = createExampleMap();
    const move = (...ids: string[]) =>
      runFailing(map, 'elements.move', { moves: ids.map((id) => ({ id, dx: 1, dy: 0 })) });
    expect(move('id-9').message).toMatch(/moves with its room or wall/);
    expect(move('id-11').message).toMatch(/terrain\) cannot be moved/);
    expect(move('id-7', 'nope').code).toBe('not_found');
    expect(move('id-7', 'id-7').message).toMatch(/only once/);
    expect(runFailing(map, 'elements.move', { moves: [{ id: 'id-7', dx: 0, dy: 0 }] }).code).toBe(
      'no_change',
    );
  });

  it('property: undo is exact for any selection and distances', () => {
    const map = createExampleMap();
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.constantFrom(...MOVABLE), { minLength: 1 }),
        fc.double({ min: -50, max: 50, noNaN: true }),
        (ids, d) => {
          const { undone } = executeAndUndo(map, 'elements.move', {
            moves: ids.map((id, i) => ({ id, dx: d + 0.1, dy: i })),
          });
          expect(undone).toEqual(map);
        },
      ),
    );
  });
});
