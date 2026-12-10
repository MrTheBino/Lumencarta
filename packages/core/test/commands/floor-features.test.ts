import { areaOf } from '@lumencarta/geometry';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createExampleMap } from '../../src/commands/example-map';
import { isConnectionElement, isOpeningElement } from '../../src/elements/floors';
import type { MapState } from '../../src/model/types';
import { executeAndUndo, freshMap, run, runFailing } from '../helpers';

const rect = (x: number, y: number, width: number, height: number) => ({
  type: 'rectangle',
  x,
  y,
  width,
  height,
});
const all = (m: MapState) => m.floors.flatMap((f) => f.layers.flatMap((l) => l.elements));
const connections = (m: MapState) => all(m).filter(isConnectionElement);
const openings = (m: MapState) => all(m).filter(isOpeningElement);
/** A fresh map with a second floor `id-5` (layer `id-6`). */
const twoFloors = () =>
  run(freshMap(), 'floor.add', { id: 'id-5', layerId: 'id-6', name: 'Upper floor' }).state;

describe('map.setStoryHeight', () => {
  it('sets the height; undo removes the field again exactly', () => {
    const before = freshMap();
    const r = executeAndUndo(before, 'map.setStoryHeight', { cells: 3 });
    expect(r.after.storyHeightCells).toBe(3);
    expect(r.undone).toEqual(before);
    expect('storyHeightCells' in r.undone).toBe(false);
  });

  it('null goes back to the default; undo brings the old height back', () => {
    const three = run(freshMap(), 'map.setStoryHeight', { cells: 3 }).state;
    const r = executeAndUndo(three, 'map.setStoryHeight', { cells: null });
    expect('storyHeightCells' in r.after).toBe(false);
    expect(r.undone).toEqual(three);
  });

  it('rejects heights out of range', () => {
    for (const cells of [0, 101, 2.5])
      expect(runFailing(freshMap(), 'map.setStoryHeight', { cells }).code).toBe('invalid_params');
  });
});

describe('connection.add', () => {
  it('adds stairs in cells with the defaults; undo restores exactly', () => {
    const before = twoFloors();
    const r = executeAndUndo(before, 'connection.add', {
      id: 's1',
      layerId: 'id-3',
      x: 3,
      y: 2,
      width: 1,
      height: 2,
      toFloor: 'id-5',
    });
    expect(connections(r.after)).toEqual([
      {
        id: 's1',
        kind: 'connection',
        type: 'stairs',
        x: 768,
        y: 512,
        width: 256,
        height: 512,
        toFloor: 'id-5',
        texture: null,
      },
    ]);
    expect(r.undone).toEqual(before);
  });

  it('takes pixels, a type and a pack texture; works from the upper floor down', () => {
    const texture = { pack: 'mini0001', path: 'textures/objects/crate_1x1.png' };
    const after = run(twoFloors(), 'connection.add', {
      id: 'l1',
      layerId: 'id-6',
      type: 'ladder',
      x: 10,
      y: 20,
      width: 30,
      height: 40,
      unit: 'px',
      toFloor: 'id-2',
      texture,
    }).state;
    expect(connections(after)[0]).toMatchObject({
      type: 'ladder',
      x: 10,
      y: 20,
      width: 30,
      height: 40,
      toFloor: 'id-2',
      texture,
    });
    expect(after.floors[1]?.layers[0]?.elements.map((e) => e.id)).toEqual(['l1']);
  });

  it('fails clearly for an unknown layer or floor, its own floor and a used ID', () => {
    const map = twoFloors();
    const base = { id: 's1', layerId: 'id-3', x: 1, y: 1, width: 1, height: 1, toFloor: 'id-5' };
    expect(runFailing(map, 'connection.add', { ...base, layerId: 'nope' })).toMatchObject({
      code: 'not_found',
      message: expect.stringMatching(/No layer with ID "nope"/) as unknown,
    });
    expect(runFailing(map, 'connection.add', { ...base, toFloor: 'nope' })).toMatchObject({
      code: 'not_found',
      message: expect.stringMatching(/No floor with ID "nope"/) as unknown,
    });
    expect(runFailing(map, 'connection.add', { ...base, toFloor: 'id-2' })).toMatchObject({
      code: 'invalid_params',
      message: expect.stringMatching(/another floor/) as unknown,
    });
    expect(runFailing(map, 'connection.add', { ...base, id: 'id-3' }).code).toBe('conflict');
    expect(runFailing(map, 'connection.add', { ...base, width: 0 }).code).toBe('invalid_params');
    expect(runFailing(map, 'connection.add', { ...base, type: 'lift' }).code).toBe(
      'invalid_params',
    );
  });
});

describe('connection.update', () => {
  it('changes only what is given (cells by default); undo restores exactly', () => {
    const before = createExampleMap();
    const r = executeAndUndo(before, 'connection.update', { id: 'id-16', type: 'ladder', x: 5 });
    expect(connections(r.after)[0]).toEqual({
      ...connections(before)[0],
      type: 'ladder',
      x: 1280,
    });
    expect(r.undone).toEqual(before);
  });

  it('sets and clears a texture; pixels with unit px', () => {
    const texture = { pack: 'mini0001', path: 'textures/objects/crate_1x1.png' };
    const withTexture = run(createExampleMap(), 'connection.update', {
      id: 'id-16',
      texture,
      height: 100,
      unit: 'px',
    }).state;
    expect(connections(withTexture)[0]).toMatchObject({ texture, height: 100 });
    const cleared = run(withTexture, 'connection.update', { id: 'id-16', texture: null }).state;
    expect(connections(cleared)[0]?.texture).toBeNull();
  });

  it('fails clearly: unknown element, wrong kind, unknown or own floor, no change', () => {
    const map = createExampleMap();
    expect(runFailing(map, 'connection.update', { id: 'nope', type: 'ladder' }).code).toBe(
      'not_found',
    );
    expect(runFailing(map, 'connection.update', { id: 'id-8', type: 'ladder' })).toMatchObject({
      code: 'invalid_params',
      message: 'Element "id-8" is a room, not a connection.',
    });
    expect(runFailing(map, 'connection.update', { id: 'id-16', toFloor: 'nope' }).code).toBe(
      'not_found',
    );
    expect(runFailing(map, 'connection.update', { id: 'id-16', toFloor: 'id-2' })).toMatchObject({
      code: 'invalid_params',
      message: expect.stringMatching(/another floor/) as unknown,
    });
    expect(runFailing(map, 'connection.update', { id: 'id-16', type: 'stairs' }).code).toBe(
      'no_change',
    );
  });

  it('is removed by element.remove, and undo brings it back', () => {
    const before = createExampleMap();
    const r = executeAndUndo(before, 'element.remove', { id: 'id-16' });
    expect(connections(r.after)).toEqual([]);
    expect(r.undone).toEqual(before);
  });
});

describe('opening.add / opening.subtract', () => {
  it('cuts an opening; touching openings merge; undo restores exactly', () => {
    const one = run(twoFloors(), 'opening.add', {
      id: 'a',
      layerId: 'id-6',
      shape: rect(1, 1, 2, 2),
    }).state;
    expect(openings(one)).toEqual([expect.objectContaining({ id: 'a', kind: 'opening' })]);
    const r = executeAndUndo(one, 'opening.add', {
      id: 'b',
      layerId: 'id-6',
      shape: rect(3, 1, 1, 2),
    });
    expect(openings(r.after).map((o) => o.id)).toEqual(['a']);
    expect(areaOf(openings(r.after)[0]?.polygons ?? [])).toBe(3 * 2 * 256 * 256);
    expect(r.undone).toEqual(one);
    // Apart: a second opening.
    const two = run(one, 'opening.add', { id: 'c', layerId: 'id-6', shape: rect(8, 8, 1, 1) });
    expect(openings(two.state).map((o) => o.id)).toEqual(['a', 'c']);
  });

  it('closes part of an opening, and a whole one; undo restores exactly', () => {
    const before = createExampleMap();
    const part = executeAndUndo(before, 'opening.subtract', {
      layerId: 'id-6',
      shape: rect(3, 4, 1, 1),
    });
    expect(areaOf(openings(part.after)[0]?.polygons ?? [])).toBe(256 * 256);
    expect(part.undone).toEqual(before);
    const whole = executeAndUndo(before, 'opening.subtract', {
      layerId: 'id-6',
      shape: rect(0, 0, 10, 10),
    });
    expect(openings(whole.after)).toEqual([]);
    expect(whole.undone).toEqual(before);
  });

  it('fails clearly: unknown layer, empty shape, used ID, nothing to close', () => {
    const map = createExampleMap();
    expect(
      runFailing(map, 'opening.add', { id: 'x', layerId: 'nope', shape: rect(1, 1, 1, 1) }).code,
    ).toBe('not_found');
    expect(
      runFailing(map, 'opening.add', {
        id: 'x',
        layerId: 'id-6',
        shape: {
          type: 'polygon',
          points: [
            { x: 0, y: 0 },
            { x: 1, y: 1 },
            { x: 2, y: 2 },
          ],
        },
      }).code,
    ).toBe('invalid_params');
    expect(
      runFailing(map, 'opening.add', { id: 'id-8', layerId: 'id-6', shape: rect(9, 9, 1, 1) }).code,
    ).toBe('conflict');
    expect(
      runFailing(map, 'opening.subtract', { layerId: 'nope', shape: rect(1, 1, 1, 1) }).code,
    ).toBe('not_found');
    expect(
      runFailing(map, 'opening.subtract', { layerId: 'id-6', shape: rect(20, 15, 1, 1) }),
    ).toMatchObject({
      code: 'not_found',
      message: expect.stringMatching(/nothing was closed/) as unknown,
    });
  });

  it('property: openings never overlap, their area is the union of the shapes, undo is exact', () => {
    const shape = fc.record({
      x: fc.integer({ min: 0, max: 8 }),
      y: fc.integer({ min: 0, max: 8 }),
      w: fc.integer({ min: 1, max: 4 }),
      h: fc.integer({ min: 1, max: 4 }),
    });
    fc.assert(
      fc.property(fc.array(shape, { minLength: 1, maxLength: 6 }), (shapes) => {
        let map = twoFloors();
        const cells = new Set<string>();
        shapes.forEach((s, i) => {
          const before = map;
          const r = executeAndUndo(before, 'opening.add', {
            id: `o${String(i)}`,
            layerId: 'id-6',
            shape: rect(s.x, s.y, s.w, s.h),
          });
          expect(r.undone).toEqual(before);
          map = r.after;
          for (let x = s.x; x < s.x + s.w; x++)
            for (let y = s.y; y < s.y + s.h; y++) cells.add(`${String(x)},${String(y)}`);
        });
        const areas = openings(map).map((o) => areaOf(o.polygons));
        expect(areas.reduce((a, b) => a + b, 0)).toBe(cells.size * 256 * 256);
      }),
      { numRuns: 100 },
    );
  });
});
