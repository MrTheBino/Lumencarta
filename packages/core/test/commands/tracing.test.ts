import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { alignTracing, fitTracing, type TracingImage } from '../../src/model/tracing';
import { openPicturePath, storedPicturePath } from '../../src/file/picture-paths';
import { EditorSession } from '../../src/session/session';
import { sequentialIdGenerator } from '../../src/model/ids';
import { executeAndUndo, freshMap, registry, run, runFailing } from '../helpers';

const picture = { floorId: 'id-2', path: '/maps/crypt.png' };
const withPicture = () => run(freshMap(), 'floor.setTracing', picture).state;

describe('floor.setTracing', () => {
  it('execute: a new picture lies under the map, as wide as it', () => {
    const { after, undone } = executeAndUndo(freshMap(), 'floor.setTracing', picture);
    expect(after.floors[0]?.tracing).toEqual({
      path: '/maps/crypt.png',
      x: 0,
      y: 0,
      width: 30,
      opacity: 0.5,
      visible: true,
      place: 'under',
    });
    expect(undone).toEqual(freshMap());
    expect(undone.floors[0]).not.toHaveProperty('tracing');
  });

  it('execute and undo: changes only what is given, another file keeps the place', () => {
    const before = withPicture();
    const { after, undone } = executeAndUndo(before, 'floor.setTracing', {
      floorId: 'id-2',
      path: '/maps/other.webp',
      x: -2,
      place: 'over',
      visible: false,
    });
    expect(after.floors[0]?.tracing).toMatchObject({
      path: '/maps/other.webp',
      x: -2,
      y: 0,
      width: 30,
      place: 'over',
      visible: false,
    });
    expect(undone).toEqual(before);
  });

  it('execute and undo: path null removes it', () => {
    const before = withPicture();
    const { after, undone } = executeAndUndo(before, 'floor.setTracing', {
      floorId: 'id-2',
      path: null,
    });
    expect(after).toEqual(freshMap());
    expect(undone).toEqual(before);
  });

  it('says what is wrong', () => {
    const fails = (params: object) =>
      runFailing(freshMap(), 'floor.setTracing', { ...picture, ...params });
    expect(fails({ floorId: 'x' }).code).toBe('not_found');
    expect(fails({ path: undefined, x: 1 }).message).toMatch(/give path/);
    expect(fails({ path: null }).code).toBe('no_change');
    expect(fails({ path: '/maps/crypt.pdf' }).message).toMatch(/PNG, WebP or JPEG/);
    expect(fails({ path: '\\\\server\\share\\a.png' }).message).toMatch(/not on a/);
    expect(fails({ width: 0 }).code).toBe('invalid_params');
    expect(runFailing(withPicture(), 'floor.setTracing', picture).code).toBe('no_change');
  });
});

describe('fitting to the grid', () => {
  const coordinate = fc.double({ min: -100, max: 100, noNaN: true });
  const point = fc.record({ x: coordinate, y: coordinate });
  const tracing: fc.Arbitrary<TracingImage> = fc.record({
    path: fc.constant('/a.png'),
    x: coordinate,
    y: coordinate,
    width: fc.double({ min: 1, max: 100, noNaN: true }),
    opacity: fc.constant(1),
    visible: fc.constant(true),
    place: fc.constant('under' as const),
  });
  /** Where a point of the picture (under `p` in placement `from`) lies in placement `to`. */
  const follow = (from: TracingImage, to: TracingImage, p: { x: number; y: number }) => ({
    x: to.x + ((p.x - from.x) * to.width) / from.width,
    y: to.y + ((p.y - from.y) * to.width) / from.width,
  });

  it('two points end exactly the given number of cells apart, the first stays', () => {
    fc.assert(
      fc.property(
        tracing,
        point,
        point,
        fc.double({ min: 0.5, max: 100, noNaN: true }),
        (t, a, b, n) => {
          fc.pre(Math.hypot(a.x - b.x, a.y - b.y) > 0.5);
          const fitted = fitTracing(t, a, b, n);
          if (!fitted) return; // beyond the limits
          const [a2, b2] = [follow(t, fitted, a), follow(t, fitted, b)];
          expect(a2.x).toBeCloseTo(a.x, 6);
          expect(a2.y).toBeCloseTo(a.y, 6);
          expect(Math.hypot(a2.x - b2.x, a2.y - b2.y)).toBeCloseTo(n, 6);
        },
      ),
    );
  });

  it('a clicked point ends on the nearest grid corner', () => {
    fc.assert(
      fc.property(tracing, point, (t, p) => {
        const q = follow(t, alignTracing(t, p), p);
        expect(q.x).toBeCloseTo(Math.round(p.x), 6);
        expect(q.y).toBeCloseTo(Math.round(p.y), 6);
      }),
    );
  });

  it('refuses two equal points and sizes beyond the limits', () => {
    const t = withPicture().floors[0]?.tracing;
    if (!t) throw new Error('no tracing');
    expect(fitTracing(t, { x: 1, y: 1 }, { x: 1, y: 1 }, 3)).toBeNull();
    expect(fitTracing(t, { x: 1, y: 1 }, { x: 2, y: 1 }, 0)).toBeNull();
    expect(fitTracing(t, { x: 1, y: 1 }, { x: 1.001, y: 1 }, 500)).toBeNull();
  });
});

describe('the path in the map file (Q-160)', () => {
  it.each([
    ['/maps/crypt.png', '/maps/crypt.lumencarta', 'crypt.png'],
    ['/maps/scans/crypt.png', '/maps/crypt.lumencarta', 'scans/crypt.png'],
    ['/other/crypt.png', '/maps/crypt.lumencarta', '/other/crypt.png'],
    ['/maps2/crypt.png', '/maps/crypt.lumencarta', '/maps2/crypt.png'],
    ['C:\\maps\\scans\\a.png', 'C:\\maps\\a.lumencarta', 'scans/a.png'],
    ['D:\\a.png', 'C:\\maps\\a.lumencarta', 'D:\\a.png'],
  ])('%s beside %s is stored as %s and found again', (path, map, stored) => {
    expect(storedPicturePath(path, map)).toBe(stored);
    expect(openPicturePath(stored, map)).toBe(path);
  });

  it('a folder with map and picture can be moved', async () => {
    const files = new Map<string, string>();
    const session = () =>
      new EditorSession({
        registry,
        ids: sequentialIdGenerator(),
        files: {
          read: (p) => Promise.resolve(files.get(p) ?? ''),
          write: (p, t) => Promise.resolve(void files.set(p, t)),
        },
      });
    const first = session();
    first.dispatch({ type: 'floor.setTracing', params: picture });
    await first.save('/maps/a.lumencarta');
    expect(first.document.state.floors[0]?.tracing?.path).toBe('/maps/crypt.png');
    files.set('/moved/a.lumencarta', files.get('/maps/a.lumencarta') ?? '');
    const second = session();
    expect((await second.open('/moved/a.lumencarta')).ok).toBe(true);
    expect(second.document.state.floors[0]?.tracing?.path).toBe('/moved/crypt.png');
    expect(second.document.history.isDirty).toBe(false);
    // Saved elsewhere, the picture stays where it is.
    await second.save('/else/b.lumencarta');
    expect(JSON.parse(files.get('/else/b.lumencarta') ?? '')).toMatchObject({
      map: { floors: [{ tracing: { path: '/moved/crypt.png' } }] },
    });
  });
});
