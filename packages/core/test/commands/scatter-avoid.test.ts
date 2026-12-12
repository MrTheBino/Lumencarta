import { areaOf, intersectAreas, offsetArea, pathCurve, type Area } from '@lumencarta/geometry';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyInvocation } from '../../src/commands/dispatch';
import { isAssetElement, type AssetElement } from '../../src/elements/asset';
import type { MapState } from '../../src/model/types';
import { executeAndUndo, freshMap, registry, run, runFailing } from '../helpers';

const CELL = 256;
const tuft = { pack: 'mini0001', path: 'textures/objects/tuft.png' };
const bench = { pack: 'mini0001', path: 'textures/objects/bench.png' };
const imageSizes = [
  { ...tuft, width: 128, height: 64 },
  { ...bench, width: 512, height: 128 },
];
const added = (m: MapState) =>
  (m.floors[0]?.layers[0]?.elements ?? [])
    .filter(isAssetElement)
    .filter((e) => e.id.startsWith('s-'));

/** The box of a placed image as an area in map pixels. */
function boxOf(a: AssetElement): Area {
  const size = imageSizes.find((s) => s.path === a.path) ?? { width: 0, height: 0 };
  const angle = (a.rotation * Math.PI) / 180;
  const w = (size.width * a.scale) / 2;
  const h = (size.height * a.scale) / 2;
  const at = (x: number, y: number) => ({
    x: a.x + x * Math.cos(angle) - y * Math.sin(angle),
    y: a.y + x * Math.sin(angle) + y * Math.cos(angle),
  });
  return [{ outer: [at(-w, -h), at(w, -h), at(w, h), at(-w, h)], holes: [] }];
}
const overlap = (a: AssetElement, area: Area) => areaOf(intersectAreas(boxOf(a), area));
const rect = (x: number, y: number, width: number, height: number) => ({
  type: 'rectangle',
  x,
  y,
  width,
  height,
});

/** A path, a pond, a house and a bench on a meadow of 30 × 20 cells. */
function meadow(): MapState {
  let m = run(freshMap(), 'path.draw', {
    id: 'path',
    layerId: 'id-3',
    points: [
      { x: 0, y: 10 },
      { x: 10, y: 6 },
      { x: 20, y: 14 },
      { x: 30, y: 10 },
    ],
    width: 1.5,
  }).state;
  m = run(m, 'water.add', {
    id: 'pond',
    layerId: 'id-3',
    shape: { type: 'ellipse', cx: 6, cy: 15, rx: 3, ry: 2 },
  }).state;
  m = run(m, 'room.add', { id: 'house', layerId: 'id-3', shape: rect(20, 2, 6, 5) }).state;
  return run(m, 'asset.place', {
    id: 'bench',
    layerId: 'id-3',
    ...bench,
    x: 12 * CELL,
    y: 12 * CELL,
    rotation: 30,
  }).state;
}

const scatter = {
  idPrefix: 's',
  layerId: 'id-3',
  assets: [tuft],
  shape: rect(0, 0, 30, 20),
  density: 1,
  spacing: 0.2,
  seed: 5,
  imageSizes,
};

describe('assets.scatter avoid', () => {
  it('a meadow keeps off the path, the pond, the house and the bench; undo is exact', () => {
    const before = meadow();
    const { after, undone } = executeAndUndo(before, 'assets.scatter', {
      ...scatter,
      avoid: { kinds: ['path', 'water', 'room', 'asset'] },
    });
    const placed = added(after);
    expect(placed.length).toBeGreaterThan(300);
    const elements = after.floors[0]?.layers[0]?.elements ?? [];
    const polygons = (id: string) => elements.find((e) => e.id === id)?.['polygons'] as Area;
    const benchOnMap = elements.filter(isAssetElement).find((e) => e.id === 'bench');
    if (!benchOnMap) throw new Error('no bench');
    const line = pathCurve(
      [
        [0, 10],
        [10, 6],
        [20, 14],
        [30, 10],
      ].map(([x = 0, y = 0]) => ({ x: x * CELL, y: y * CELL })),
      false,
      1,
    );
    for (const a of placed) {
      expect(overlap(a, polygons('pond'))).toBe(0);
      expect(overlap(a, polygons('house'))).toBe(0);
      expect(overlap(a, boxOf(benchOnMap))).toBe(0);
      const box = boxOf(a)[0]?.outer ?? [];
      for (const p of [...box, a])
        for (const q of line) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(0.7 * CELL);
    }
    expect(undone).toEqual(before);
  });

  it('property: no image overlaps a random shape or comes closer than the distance', () => {
    const point = fc.record({
      x: fc.integer({ min: 0, max: 30 }),
      y: fc.integer({ min: 0, max: 20 }),
    });
    fc.assert(
      fc.property(
        fc.array(point, { minLength: 3, maxLength: 6 }),
        fc.constantFrom(0, 0.5, 1.25),
        fc.nat(),
        (points, distance, seed) => {
          const outcome = applyInvocation(registry, freshMap(), {
            type: 'assets.scatter',
            params: {
              ...scatter,
              assets: [tuft, bench],
              density: 0.3,
              seed,
              avoid: { shapes: [{ type: 'polygon', points }], distance },
            },
          });
          if (!outcome.ok) {
            expect(outcome.error.code).toBe('no_change');
            return;
          }
          const ring = points.map((p) => ({ x: p.x * CELL, y: p.y * CELL }));
          const grown = offsetArea(
            [{ outer: ring, holes: [] }],
            Math.max(0, distance * CELL - 4), // Clipper rounds corners with straight pieces
          );
          for (const a of added(outcome.state)) expect(overlap(a, grown)).toBeLessThan(1);
        },
      ),
      { numRuns: 60 },
    );
  });

  it('without avoid the same seed gives the same objects as before', () => {
    const plain = (more: object) =>
      added(run(meadow(), 'assets.scatter', { ...scatter, ...more }).state);
    expect(plain({})).toEqual(plain({ imageSizes: undefined }));
    // The first objects of this seed as Lumencarta 0.17 placed them.
    expect(
      plain({})
        .slice(0, 2)
        .map((a) => [Math.round(a.x), Math.round(a.y), Math.round(a.rotation)]),
    ).toEqual([
      [5297, 3956, 224],
      [4548, 3687, 326],
    ]);
    const twice = () =>
      run(meadow(), 'assets.scatter', { ...scatter, avoid: { kinds: ['path'] } }).state;
    expect(twice()).toEqual(twice());
  });

  it('objects inside a room keep off its walls alone', () => {
    const { state } = run(meadow(), 'assets.scatter', {
      ...scatter,
      shape: rect(20, 2, 6, 5),
      avoid: { kinds: ['wall'], distance: 0.25 },
    });
    const placed = added(state);
    expect(placed.length).toBeGreaterThan(5);
    for (const a of placed)
      for (const p of boxOf(a)[0]?.outer ?? []) {
        expect(p.x / CELL).toBeGreaterThan(20.25);
        expect(p.x / CELL).toBeLessThan(25.75);
        expect(p.y / CELL).toBeGreaterThan(2.25);
        expect(p.y / CELL).toBeLessThan(6.75);
      }
  });

  it('keeps off lines and single elements, with the density for the free part', () => {
    const half = run(meadow(), 'assets.scatter', {
      ...scatter,
      avoid: { shapes: [rect(0, 0, 15, 20)] },
    }).state;
    // Half of 600 cells at one object per cell.
    expect(Math.abs(added(half).length - 300)).toBeLessThan(15);
    const line = run(meadow(), 'assets.scatter', {
      ...scatter,
      avoid: {
        elements: ['pond'],
        lines: [
          {
            points: [
              { x: 0, y: 3 },
              { x: 30, y: 3 },
            ],
            distance: 1,
          },
        ],
      },
    }).state;
    for (const a of added(line)) expect(Math.abs(a.y / CELL - 3)).toBeGreaterThan(1);
  });

  it('hidden layers do not count', () => {
    const hidden = run(meadow(), 'layer.setVisible', { id: 'id-3', visible: false }).state;
    const withLayer = run(hidden, 'layer.add', { id: 'top', floorId: 'id-2', name: 'Top' }).state;
    const params = { ...scatter, layerId: 'top' };
    const on = (m: MapState) => m.floors[0]?.layers[1]?.elements.length;
    const avoided = run(withLayer, 'assets.scatter', { ...params, avoid: { kinds: ['room'] } });
    const free = run(withLayer, 'assets.scatter', params);
    expect(on(avoided.state)).toBe(on(free.state));
  });

  it('says when fewer objects fit, when sizes are unknown and what is wrong', () => {
    const notes = (params: object) => {
      const outcome = applyInvocation(registry, meadow(), {
        type: 'assets.scatter',
        params: { ...scatter, ...params },
      });
      return outcome.ok ? (outcome.notes ?? []) : [outcome.error.message];
    };
    expect(notes({})).toEqual([]);
    expect(notes({ spacing: 3 })).toEqual([expect.stringMatching(/^Placed \d+ of 600 objects/)]);
    expect(notes({ avoid: { kinds: ['path'] }, imageSizes: undefined })).toEqual([
      expect.stringMatching(/image size of .*tuft\.png is not known/),
    ]);
    expect(notes({ avoid: { shapes: [rect(-1, -1, 40, 40)] } })).toEqual([
      expect.stringMatching(/nothing of it is free/),
    ]);
    expect(notes({ avoid: { elements: ['gone'] } })).toEqual([
      expect.stringMatching(/no element "gone"/),
    ]);
    const lit = run(meadow(), 'light.add', { id: 'lamp', layerId: 'id-3', x: 1, y: 1 }).state;
    expect(
      runFailing(lit, 'assets.scatter', { ...scatter, avoid: { elements: ['lamp'] } }).message,
    ).toMatch(/is a light, which takes up no ground/);
  });

  // Measures time: not while Stryker's slower code runs (Q-168).
  it.skipIf(process.env['MUTATION_RUN'])('stays quick on a full map', () => {
    let m = meadow();
    for (let i = 0; i < 4; i++)
      m = run(m, 'assets.scatter', {
        ...scatter,
        idPrefix: `full${String(i)}`,
        density: 3,
        spacing: 0,
        seed: i,
      }).state;
    const start = performance.now();
    applyInvocation(registry, m, {
      type: 'assets.scatter',
      params: { ...scatter, density: 3, avoid: { kinds: ['path', 'water', 'room', 'asset'] } },
    });
    // About 7,000 objects to keep off and nearly nothing free; took 0.3 s when written.
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
