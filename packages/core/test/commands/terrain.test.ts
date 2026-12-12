import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isTerrainElement, type TerrainElement } from '../../src/elements/terrain';
import { checkElements } from '../../src/elements/validate';
import { checkInvariants } from '../../src/model/invariants';
import { SplatRaster } from '../../src/terrain/raster';
import type { MapState } from '../../src/model/types';
import { executeAndUndo, freshMap, registry, run, runFailing } from '../helpers';

const terrainOf = (m: MapState): TerrainElement | undefined =>
  m.floors[0]?.layers[0]?.elements.find(isTerrainElement);
const stroke = {
  layerId: 'id-3',
  slot: 2,
  points: [
    { x: 2, y: 2 },
    { x: 6, y: 3 },
  ],
  size: 2,
};

describe('terrain.paint', () => {
  it('execute: the first stroke creates the terrain at the bottom of the layer', () => {
    let m = run(freshMap(), 'room.add', {
      id: 'r',
      layerId: 'id-3',
      shape: { type: 'rectangle', x: 10, y: 10, width: 2, height: 2 },
    }).state;
    m = run(m, 'terrain.paint', { id: 't', ...stroke }).state;
    const elements = m.floors[0]?.layers[0]?.elements ?? [];
    expect(elements.map((e) => e.kind)).toEqual(['terrain', 'room']);
    const t = terrainOf(m);
    expect(t?.slots).toHaveLength(4);
    expect(Object.keys(t?.tiles ?? {})).toEqual(['0,0']);
    expect([...checkInvariants(m), ...checkElements(m, registry)]).toEqual([]);
    // A second stroke changes the same element.
    const m2 = run(m, 'terrain.paint', {
      id: 'ignored',
      ...stroke,
      slot: 3,
      points: [{ x: 20, y: 15 }],
    }).state;
    expect(terrainOf(m2)?.id).toBe('t');
    expect(Object.keys(terrainOf(m2)?.tiles ?? {}).sort()).toEqual(['0,0', '1,0']);
  });

  it('undo: restores the previous map exactly (creating and changing)', () => {
    const created = executeAndUndo(freshMap(), 'terrain.paint', { id: 't', ...stroke });
    expect(created.undone).toEqual(freshMap());
    const base = run(freshMap(), 'terrain.paint', { id: 't', ...stroke }).state;
    const changed = executeAndUndo(base, 'terrain.paint', { id: 'x', ...stroke, slot: 4, fray: 1 });
    expect(changed.undone).toEqual(base);
  });

  it('property: any sequence of strokes undoes exactly, and weights stay valid', () => {
    const point = fc.record({
      x: fc.double({ min: -2, max: 32, noNaN: true }),
      y: fc.double({ min: -2, max: 22, noNaN: true }),
    });
    const strokeArb = fc.record({
      slot: fc.integer({ min: 1, max: 4 }),
      points: fc.array(point, { minLength: 1, maxLength: 4 }),
      size: fc.double({ min: 0.2, max: 6, noNaN: true }),
      softness: fc.double({ min: 0, max: 1, noNaN: true }),
      opacity: fc.double({ min: 0, max: 1, noNaN: true }),
      fray: fc.double({ min: 0, max: 1, noNaN: true }),
    });
    fc.assert(
      fc.property(fc.array(strokeArb, { minLength: 1, maxLength: 4 }), (strokes) => {
        let m = freshMap();
        const history: MapState[] = [];
        const inverses = [];
        for (const s of strokes) {
          const before = m;
          const done = (() => {
            try {
              return run(m, 'terrain.paint', { id: 't', layerId: 'id-3', ...s });
            } catch {
              return null; // no_change is allowed
            }
          })();
          if (!done) continue;
          history.push(before);
          inverses.push(done.inverse);
          m = done.state;
        }
        expect(checkElements(m, registry)).toEqual([]);
        for (let i = inverses.length - 1; i >= 0; i--) {
          const inv = inverses[i];
          if (!inv) continue;
          m = run(m, inv.type, inv.params).state;
          expect(m).toEqual(history[i]);
        }
      }),
      { numRuns: 40 },
    );
  });

  it('rejects unknown layers, missing slots, used IDs and strokes that change nothing', () => {
    expect(
      runFailing(freshMap(), 'terrain.paint', { id: 't', ...stroke, layerId: 'nope' }).code,
    ).toBe('not_found');
    expect(
      runFailing(freshMap(), 'terrain.paint', { id: 't', ...stroke, slot: 6 }).message,
    ).toMatch(/set_terrain_slot/);
    expect(runFailing(freshMap(), 'terrain.paint', { id: 'id-3', ...stroke }).code).toBe(
      'conflict',
    );
    expect(
      runFailing(freshMap(), 'terrain.paint', { id: 't', ...stroke, points: [{ x: 99, y: 99 }] })
        .code,
    ).toBe('no_change');
    const once = run(freshMap(), 'terrain.paint', { id: 't', ...stroke, softness: 0 }).state;
    expect(runFailing(once, 'terrain.paint', { id: 't', ...stroke, softness: 0 }).code).toBe(
      'no_change',
    );
  });

  it('paints in pixels too', () => {
    const m = run(freshMap(), 'terrain.paint', {
      id: 't',
      layerId: 'id-3',
      slot: 2,
      unit: 'px',
      points: [{ x: 512, y: 512 }],
      size: 256,
    }).state;
    expect(Object.keys(terrainOf(m)?.tiles ?? {})).toEqual(['0,0']);
  });
});

describe('terrain.fill', () => {
  it('fills a shape or a room, and undoes exactly', () => {
    const withRoom = run(freshMap(), 'room.add', {
      id: 'r',
      layerId: 'id-3',
      shape: { type: 'rectangle', x: 2, y: 2, width: 4, height: 3 },
    }).state;
    const byRoom = executeAndUndo(withRoom, 'terrain.fill', {
      id: 't',
      layerId: 'id-3',
      slot: 3,
      roomId: 'r',
    });
    expect(byRoom.undone).toEqual(withRoom);
    expect(Object.keys(terrainOf(byRoom.after)?.tiles ?? {})).toEqual(['0,0']);
    const byShape = executeAndUndo(freshMap(), 'terrain.fill', {
      id: 't',
      layerId: 'id-3',
      slot: 2,
      shape: { type: 'ellipse', cx: 20, cy: 10, rx: 3, ry: 3 },
      softEdge: 0.5,
    });
    expect(byShape.undone).toEqual(freshMap());
    expect(terrainOf(byShape.after)).toBeDefined();
  });

  it('rejects ambiguous or unknown areas', () => {
    const shape = { type: 'rectangle', x: 1, y: 1, width: 1, height: 1 };
    expect(runFailing(freshMap(), 'terrain.fill', { id: 't', layerId: 'id-3', slot: 2 }).code).toBe(
      'invalid_params',
    );
    expect(
      runFailing(freshMap(), 'terrain.fill', {
        id: 't',
        layerId: 'id-3',
        slot: 2,
        shape,
        roomId: 'r',
      }).code,
    ).toBe('invalid_params');
    expect(
      runFailing(freshMap(), 'terrain.fill', { id: 't', layerId: 'id-3', slot: 2, roomId: 'id-3' })
        .code,
    ).toBe('not_found');
  });
});

describe('terrain.setSlot', () => {
  const pack = { pack: 'mini0001', path: 'textures/terrain/moss.png' };

  it('sets a texture, creating the terrain if needed; undo restores exactly', () => {
    const r = executeAndUndo(freshMap(), 'terrain.setSlot', {
      id: 't',
      layerId: 'id-3',
      slot: 2,
      texture: pack,
    });
    expect(terrainOf(r.after)?.slots[1]).toEqual(pack);
    expect(r.undone).toEqual(freshMap());
    expect(
      runFailing(r.after, 'terrain.setSlot', { id: 't', layerId: 'id-3', slot: 2, texture: pack })
        .code,
    ).toBe('no_change');
  });

  it('slot 5–8 expands to 8 slots and keeps the painted weights', () => {
    const painted = run(freshMap(), 'terrain.paint', { id: 't', ...stroke }).state;
    const r = executeAndUndo(painted, 'terrain.setSlot', {
      id: 'x',
      layerId: 'id-3',
      slot: 6,
      texture: pack,
    });
    const t = terrainOf(r.after);
    expect(t?.slots).toHaveLength(8);
    expect(t?.slots[5]).toEqual(pack);
    expect(checkElements(r.after, registry)).toEqual([]);
    expect(r.undone).toEqual(painted);
    // The painted weights survive the expansion: same 4 weights, then 4 zeros.
    const four = new SplatRaster(30, 20, 4, terrainOf(painted)?.tiles ?? {});
    const eight = new SplatRaster(30, 20, 8, t?.tiles ?? {});
    for (const [x, y] of [
      [8, 8],
      [16, 10],
      [30, 30],
    ] as const) {
      expect(Array.from(eight.get(x, y))).toEqual([...Array.from(four.get(x, y)), 0, 0, 0, 0]);
    }
    expect(four.get(16, 10)[1]).toBe(255); // a painted pixel is among them
  });

  it('gives a slot colours, with or without a texture; undo restores exactly', () => {
    const at = { id: 't', layerId: 'id-3', slot: 2 };
    const brown = { adjust: { hue: -40 } };
    const first = executeAndUndo(freshMap(), 'terrain.setSlot', { ...at, color: brown });
    expect(terrainOf(first.after)).toMatchObject({
      slots: [{}, { builtin: 'terrain-grass' }, {}, {}],
      colors: { '2': brown },
    });
    expect(first.undone).toEqual(freshMap());
    // Another texture keeps the colour; another slot's colour comes beside it.
    const textured = executeAndUndo(first.after, 'terrain.setSlot', { ...at, texture: pack });
    expect(terrainOf(textured.after)).toMatchObject({ colors: { '2': brown } });
    expect(textured.undone).toEqual(first.after);
    const both = run(textured.after, 'terrain.setSlot', {
      ...at,
      slot: 7,
      color: { tint: 'ff0000', adjust: { hue: 0 } },
    }).state;
    expect(terrainOf(both)?.colors).toEqual({ '2': brown, '7': { tint: 'ff0000' } });
    expect(checkElements(both, registry)).toEqual([]);
    // null takes it away; without any colour the field is gone.
    const plain = executeAndUndo(first.after, 'terrain.setSlot', { ...at, color: null });
    expect(terrainOf(plain.after)).not.toHaveProperty('colors');
    expect(plain.undone).toEqual(first.after);
  });

  it('refuses a call without texture and colour, and one that changes nothing', () => {
    const at = { id: 't', layerId: 'id-3', slot: 2 };
    expect(runFailing(freshMap(), 'terrain.setSlot', at).message).toMatch(/a texture, a color/);
    const m = run(freshMap(), 'terrain.setSlot', { ...at, color: { tint: 'ff0000' } }).state;
    expect(runFailing(m, 'terrain.setSlot', { ...at, color: { tint: 'ff0000' } }).code).toBe(
      'no_change',
    );
  });

  it('painting keeps the colours', () => {
    const at = { id: 't', layerId: 'id-3', slot: 2 };
    const m = run(freshMap(), 'terrain.setSlot', { ...at, color: { tint: 'ff0000' } }).state;
    expect(terrainOf(run(m, 'terrain.paint', { id: 'x', ...stroke }).state)?.colors).toEqual({
      '2': { tint: 'ff0000' },
    });
  });
});
