import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isAssetElement } from '../../src/elements/asset';
import type { MapState } from '../../src/model/types';
import { executeAndUndo, freshMap, run, runFailing } from '../helpers';

const rock = { pack: 'mini0001', path: 'textures/objects/crate_1x1.png' };
const table = { pack: 'mini0001', path: 'textures/objects/table_2x1.png' };
const assets = (m: MapState) => m.floors[0]?.layers[0]?.elements.filter(isAssetElement) ?? [];
const stroke = {
  idPrefix: 'r',
  layerId: 'id-3',
  assets: [rock, table],
  points: [
    { x: 2, y: 2 },
    { x: 10, y: 4 },
  ],
  size: 3,
  density: 1,
  seed: 7,
};

describe('assets.scatter', () => {
  it('execute: one command places many objects along the stroke; undo restores exactly', () => {
    const r = executeAndUndo(freshMap(), 'assets.scatter', stroke);
    const placed = assets(r.after);
    expect(placed.length).toBeGreaterThan(15);
    expect(placed.map((a) => a.id).slice(0, 3)).toEqual(['r-1', 'r-2', 'r-3']);
    expect(new Set(placed.map((a) => a.path))).toEqual(new Set([rock.path, table.path]));
    for (const a of placed) {
      expect(a.scale).toBeGreaterThanOrEqual(0.8);
      expect(a.scale).toBeLessThanOrEqual(1.2);
      expect(a.mirror).toBe(false);
    }
    expect(r.undone).toEqual(freshMap());
  });

  it('opacity: a random range per object; without it the objects are opaque (UI-25)', () => {
    const plain = assets(run(freshMap(), 'assets.scatter', stroke).state);
    for (const a of plain) expect(a).not.toHaveProperty('opacity');
    const r = executeAndUndo(freshMap(), 'assets.scatter', {
      ...stroke,
      opacity: { min: 0.4, max: 0.9 },
    });
    const faded = assets(r.after);
    for (const a of faded) {
      expect(a.opacity).toBeGreaterThanOrEqual(0.4);
      expect(a.opacity).toBeLessThanOrEqual(0.9);
    }
    expect(new Set(faded.map((a) => a.opacity)).size).toBeGreaterThan(1);
    expect(r.undone).toEqual(freshMap());
    // A fixed value: every object gets it.
    const fixed = assets(
      run(freshMap(), 'assets.scatter', { ...stroke, opacity: { min: 0.5, max: 0.5 } }).state,
    );
    for (const a of fixed) expect(a.opacity).toBe(0.5);
    // Positions stay as without opacity (a fixed value draws no random number).
    expect(fixed.map((a) => [a.x, a.y])).toEqual(plain.map((a) => [a.x, a.y]));
  });

  it('is deterministic: the same seed gives the same objects, another seed others', () => {
    const a = run(freshMap(), 'assets.scatter', stroke).state;
    expect(run(freshMap(), 'assets.scatter', stroke).state).toEqual(a);
    expect(assets(run(freshMap(), 'assets.scatter', { ...stroke, seed: 8 }).state)).not.toEqual(
      assets(a),
    );
    // Without a seed, the seed comes from the stroke: still repeatable.
    const noSeed: Record<string, unknown> = { ...stroke };
    delete noSeed['seed'];
    expect(run(freshMap(), 'assets.scatter', noSeed).state).toEqual(
      run(freshMap(), 'assets.scatter', noSeed).state,
    );
  });

  it('fills a shape, mirrors about half when asked, and keeps the spacing', () => {
    const m = run(freshMap(), 'assets.scatter', {
      idPrefix: 's',
      layerId: 'id-3',
      assets: [rock],
      shape: { type: 'rectangle', x: 0, y: 0, width: 10, height: 10 },
      density: 2,
      spacing: 0.4,
      mirror: true,
      rotation: { min: 0, max: 0 },
      seed: 3,
    }).state;
    const placed = assets(m);
    expect(placed.length).toBeGreaterThan(100);
    const mirrored = placed.filter((a) => a.mirror).length / placed.length;
    expect(mirrored).toBeGreaterThan(0.3);
    expect(mirrored).toBeLessThan(0.7);
    for (const a of placed) expect(a.rotation).toBe(0);
  });

  it('property: objects lie within the brush, keep the spacing, and undo is exact', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            x: fc.double({ min: 0, max: 30, noNaN: true }),
            y: fc.double({ min: 0, max: 20, noNaN: true }),
          }),
          { minLength: 1, maxLength: 4 },
        ),
        fc.double({ min: 0.5, max: 5, noNaN: true }),
        fc.double({ min: 0.1, max: 3, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.nat(),
        (points, size, density, spacing, seed) => {
          const params = {
            idPrefix: 'p',
            layerId: 'id-3',
            assets: [rock],
            points,
            size,
            density,
            spacing,
            seed,
          };
          let done;
          try {
            done = run(freshMap(), 'assets.scatter', params);
          } catch {
            return; // nothing fits, or too many
          }
          const placed = assets(done.state);
          // Plain loops with one expect each (Q-104): an expect per object pair made one case
          // with a few hundred objects cost over a second; the checks are just as strict.
          let farthest = 0;
          let farthestId = '';
          for (const a of placed) {
            const d = Math.min(
              ...points.map((q, i) => {
                const b = points[i + 1] ?? q;
                const ax = q.x * 256;
                const ay = q.y * 256;
                const dx = b.x * 256 - ax;
                const dy = b.y * 256 - ay;
                const l2 = dx * dx + dy * dy;
                const t =
                  l2 > 0 ? Math.max(0, Math.min(1, ((a.x - ax) * dx + (a.y - ay) * dy) / l2)) : 0;
                return Math.hypot(a.x - ax - t * dx, a.y - ay - t * dy);
              }),
            );
            if (d > farthest) {
              farthest = d;
              farthestId = a.id;
            }
          }
          expect(farthest, `object ${farthestId} outside the brush`).toBeLessThanOrEqual(
            (size * 256) / 2 + 1e-6,
          );
          let closest = Infinity;
          let closestPair = '';
          for (let i = 0; i < placed.length; i++)
            for (let j = i + 1; j < placed.length; j++) {
              const p1 = placed[i];
              const p2 = placed[j];
              if (!p1 || !p2) continue;
              const d = Math.hypot(p1.x - p2.x, p1.y - p2.y);
              if (d < closest) {
                closest = d;
                closestPair = `${p1.id} and ${p2.id}`;
              }
            }
          if (placed.length > 1)
            expect(closest, `objects ${closestPair} too close`).toBeGreaterThanOrEqual(
              spacing * 256 - 1e-6,
            );
          expect(run(done.state, done.inverse.type, done.inverse.params).state).toEqual(freshMap());
        },
      ),
      { numRuns: 60 },
    );
  });

  it('rejects bad input with clear messages', () => {
    expect(runFailing(freshMap(), 'assets.scatter', { ...stroke, layerId: 'x' }).code).toBe(
      'not_found',
    );
    const noRegion: Record<string, unknown> = { ...stroke };
    delete noRegion['points'];
    expect(runFailing(freshMap(), 'assets.scatter', noRegion).message).toMatch(/either points/);
    expect(
      runFailing(freshMap(), 'assets.scatter', {
        ...stroke,
        shape: { type: 'rectangle', x: 0, y: 0, width: 1, height: 1 },
      }).code,
    ).toBe('invalid_params');
    expect(
      runFailing(freshMap(), 'assets.scatter', { ...stroke, scale: { min: 2, max: 1 } }).message,
    ).toMatch(/min ≤ max/);
    expect(
      runFailing(freshMap(), 'assets.scatter', { ...stroke, scale: { min: 0.01, max: 1 } }).message,
    ).toMatch(/0.05 and 20/);
    expect(
      runFailing(freshMap(), 'assets.scatter', { ...stroke, density: 60, size: 20 }).message,
    ).toMatch(/at most 2000/);
    expect(
      runFailing(freshMap(), 'assets.scatter', { ...stroke, size: 0.01, density: 0.01 }).code,
    ).toBe('no_change');
    const once = run(freshMap(), 'assets.scatter', stroke).state;
    expect(runFailing(once, 'assets.scatter', stroke).code).toBe('conflict');
  });
});
