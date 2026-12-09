import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  areasConnect,
  intersectAreas,
  normalizeArea,
  subtractArea,
  unionAreas,
} from '../src/boolean';
import { areaOf, ringSelfIntersects, ringsOf, segmentsIntersect, signedArea } from '../src/measure';
import {
  circleSegments,
  curveTolerancePx,
  DEFAULT_CURVE_TOLERANCE_DD,
  ellipse,
  flattenClosedCurve,
  flattenCubic,
  polygon,
  rectangle,
} from '../src/shapes';
import type { Area, Polygon } from '../src/types';

function close(a: number, b: number, eps = 1e-6): void {
  expect(Math.abs(a - b)).toBeLessThanOrEqual(eps * Math.max(1, Math.abs(a), Math.abs(b)));
}

describe('shapes', () => {
  it('reproduces DungeonDraft: 28 segments for a circle of one cell radius (docs/behavior)', () => {
    expect(circleSegments(256, DEFAULT_CURVE_TOLERANCE_DD)).toBe(28);
    expect(circleSegments(128, curveTolerancePx(128))).toBe(28); // same ratio on a 128 px map
    expect(circleSegments(512, DEFAULT_CURVE_TOLERANCE_DD)).toBe(40); // larger circles get more
    expect(circleSegments(1, 5)).toBe(8); // tiny circles get a minimum
  });

  it('builds rectangles, ellipses and polygons', () => {
    expect(areaOf([rectangle(0, 0, 10, 20)])).toBe(200);
    const circle = ellipse(0, 0, 256, 256, DEFAULT_CURVE_TOLERANCE_DD);
    expect(circle.outer).toHaveLength(28);
    for (const p of circle.outer) close(Math.hypot(p.x, p.y), 256);
    expect(areaOf([circle])).toBeGreaterThan(
      (0.99 * Math.PI * 256 * 256 * (Math.sin((2 * Math.PI) / 28) * 28)) / (2 * Math.PI),
    );
    expect(
      areaOf([
        polygon([
          { x: 0, y: 0 },
          { x: 4, y: 0 },
          { x: 0, y: 3 },
        ]),
      ]),
    ).toBe(6);
  });

  it('flattens cubic curves within the tolerance and keeps both end points', () => {
    const pts = flattenCubic(
      { x: 0, y: 0 },
      { x: 0, y: 100 },
      { x: 100, y: 100 },
      { x: 100, y: 0 },
      0.5,
    );
    expect(pts[0]).toEqual({ x: 0, y: 0 });
    expect(pts.at(-1)).toEqual({ x: 100, y: 0 });
    expect(pts.length).toBeGreaterThan(8);
    expect(
      flattenCubic({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }, 0.5),
    ).toHaveLength(2); // straight
  });

  it('flattens a closed curve of anchors with handles', () => {
    const ring = flattenClosedCurve(
      [
        { point: { x: 0, y: 0 }, in: { x: -20, y: 0 }, out: { x: 20, y: 0 } },
        { point: { x: 100, y: 100 }, in: { x: 100, y: 80 }, out: { x: 100, y: 120 } },
      ],
      1,
    );
    expect(ring.length).toBeGreaterThan(4);
    expect(ring[0]).toEqual({ x: 0, y: 0 });
  });
});

describe('boolean operations', () => {
  const sq = (x: number, y: number, s = 10): Area => [rectangle(x, y, s, s)];

  it('merges an L-shape from two overlapping rectangles into one polygon without holes', () => {
    const l = unionAreas([rectangle(0, 0, 40, 10)], [rectangle(0, 0, 10, 30)]);
    expect(l).toHaveLength(1);
    expect(l[0]?.holes).toEqual([]);
    expect(areaOf(l)).toBe(400 + 300 - 100);
    expect(l[0]?.outer).toHaveLength(6);
  });

  it('merges rectangles that only share an edge (no seam, no double wall)', () => {
    const merged = unionAreas(sq(0, 0), sq(10, 0));
    expect(merged).toHaveLength(1);
    expect(areaOf(merged)).toBe(200);
    expect(merged[0]?.outer).toHaveLength(4);
  });

  it('subtracts, producing holes when cut from the inside', () => {
    const ring = subtractArea(sq(0, 0, 30), sq(10, 10));
    expect(ring).toHaveLength(1);
    expect(ring[0]?.holes).toHaveLength(1);
    expect(areaOf(ring)).toBe(800);
    expect(ringsOf(ring)).toHaveLength(2);
    expect(subtractArea(sq(0, 0), sq(0, 0))).toEqual([]);
  });

  it('normalises orientation: outer rings positive, holes negative', () => {
    const reversed: Area = [{ outer: [...rectangle(0, 0, 30, 30).outer].reverse(), holes: [] }];
    const n = normalizeArea(reversed);
    expect(signedArea(n[0]?.outer ?? [])).toBeGreaterThan(0);
    const holed = subtractArea(sq(0, 0, 30), sq(10, 10));
    expect(signedArea(holed[0]?.holes[0] ?? [])).toBeLessThan(0);
  });

  it('keeps islands inside holes as separate polygons', () => {
    const donut = subtractArea(sq(0, 0, 50), sq(10, 10, 30));
    const withIsland = unionAreas(donut, sq(20, 20, 10));
    expect(withIsland).toHaveLength(2);
    expect(areaOf(withIsland)).toBe(2500 - 900 + 100);
  });

  it('knows which areas connect', () => {
    expect(areasConnect(sq(0, 0), sq(5, 5))).toBe(true); // overlap
    expect(areasConnect(sq(0, 0), sq(10, 0))).toBe(true); // shared edge
    expect(areasConnect(sq(0, 0), sq(20, 0))).toBe(false);
    expect(areasConnect([], sq(0, 0))).toBe(false);
  });

  it('detects self-intersections and segment crossings', () => {
    expect(ringSelfIntersects(rectangle(0, 0, 10, 10).outer)).toBe(false);
    expect(
      ringSelfIntersects([
        { x: 0, y: 0 },
        { x: 10, y: 10 },
        { x: 10, y: 0 },
        { x: 0, y: 10 },
      ]),
    ).toBe(true); // bow tie
    expect(
      segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 0 }, { x: 15, y: 0 }),
    ).toBe(true); // collinear overlap
    expect(
      segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 1 }, { x: 10, y: 1 }),
    ).toBe(false);
  });
});

describe('boolean operations – properties (CLAUDE.md: unions without gaps, no self-intersections)', () => {
  const coord = fc.integer({ min: -500, max: 500 });
  const size = fc.integer({ min: 1, max: 300 });
  const rect: fc.Arbitrary<Polygon> = fc
    .tuple(coord, coord, size, size)
    .map(([x, y, w, h]) => rectangle(x, y, w, h));
  const circle: fc.Arbitrary<Polygon> = fc
    .tuple(coord, coord, fc.integer({ min: 20, max: 400 }), fc.integer({ min: 20, max: 400 }))
    .map(([x, y, rx, ry]) => ellipse(x, y, rx, ry, 1.61));
  const shape = fc.oneof(rect, circle);
  const area = fc.array(shape, { minLength: 1, maxLength: 4 }).map((ps) => normalizeArea(ps));

  const valid = (a: Area): void => {
    for (const ring of ringsOf(a)) {
      expect(ring.length).toBeGreaterThanOrEqual(3);
      expect(ringSelfIntersects(ring)).toBe(false);
    }
  };
  // Clipper works on a 1/100 px grid; areas may differ by rounding along the boundary.
  const tolerance = (a: Area, b: Area) =>
    0.02 * (ringsOf(a).flat().length + ringsOf(b).flat().length) + 1;

  it('union: area(a ∪ b) = area(a) + area(b) − area(a ∩ b); result is valid', () => {
    fc.assert(
      fc.property(area, area, (a, b) => {
        const u = unionAreas(a, b);
        valid(u);
        expect(
          Math.abs(areaOf(u) - (areaOf(a) + areaOf(b) - areaOf(intersectAreas(a, b)))),
        ).toBeLessThanOrEqual(tolerance(a, b) * 10);
      }),
      { numRuns: 200 },
    );
  });

  it('difference: area(a \\ b) = area(a) − area(a ∩ b); result is valid', () => {
    fc.assert(
      fc.property(area, area, (a, b) => {
        const d = subtractArea(a, b);
        valid(d);
        expect(
          Math.abs(areaOf(d) - (areaOf(a) - areaOf(intersectAreas(a, b)))),
        ).toBeLessThanOrEqual(tolerance(a, b) * 10);
      }),
      { numRuns: 200 },
    );
  });

  it('no gaps: a shape united with a copy shifted by less than its size stays one polygon without holes', () => {
    fc.assert(
      fc.property(rect, fc.integer({ min: 0, max: 99 }), (r, pct) => {
        const w = (r.outer[1]?.x ?? 0) - (r.outer[0]?.x ?? 0);
        const shifted = rectangle(
          (r.outer[0]?.x ?? 0) + Math.floor((w * pct) / 100),
          r.outer[0]?.y ?? 0,
          w,
          (r.outer[2]?.y ?? 0) - (r.outer[0]?.y ?? 0),
        );
        const u = unionAreas([r], [shifted]);
        expect(u).toHaveLength(1);
        expect(u[0]?.holes).toEqual([]);
      }),
      { numRuns: 300 },
    );
  });
});

describe('pointInArea', () => {
  it('knows inside, outside and holes', async () => {
    const { pointInArea } = await import('../src/measure');
    const donut = subtractArea([rectangle(0, 0, 30, 30)], [rectangle(10, 10, 10, 10)]);
    expect(pointInArea(donut, { x: 5, y: 5 })).toBe(true);
    expect(pointInArea(donut, { x: 15, y: 15 })).toBe(false); // in the hole
    expect(pointInArea(donut, { x: 40, y: 5 })).toBe(false);
  });
});

describe('regression: rings that touch themselves at one point', () => {
  // Found by the difference property test (seed -805545054): two ellipses touching at (31, 0).
  // Clipper2 may return a ring pinched at a repeated vertex; walls along it would overlap there.
  const a: Area = [
    {
      outer: [
        { x: 25.08, y: -11.76 },
        { x: 31, y: 0 },
        { x: 25.08, y: 11.76 },
        { x: 9.58, y: 19.02 },
        { x: -9.58, y: 19.02 },
        { x: -25.08, y: 11.76 },
        { x: -31, y: 0 },
        { x: -25.08, y: -11.76 },
        { x: -9.58, y: -19.02 },
        { x: 9.58, y: -19.02 },
      ],
      holes: [],
    },
  ];
  const b: Area = [
    {
      outer: [
        { x: -97.97, y: -19.32 },
        { x: -56, y: -17.32 },
        { x: -19.96, y: -14.14 },
        { x: 7.69, y: -10 },
        { x: 25.07, y: -5.18 },
        { x: 31, y: 0 },
        { x: 25.07, y: 5.18 },
        { x: 7.69, y: 10 },
        { x: -19.96, y: 14.14 },
        { x: -56, y: 17.32 },
        { x: -97.97, y: 19.32 },
        { x: -143, y: 20 },
        { x: -188.03, y: 19.32 },
        { x: -230, y: 17.32 },
        { x: -266.04, y: 14.14 },
        { x: -293.69, y: 10 },
        { x: -311.07, y: 5.18 },
        { x: -317, y: 0 },
        { x: -311.07, y: -5.18 },
        { x: -293.69, y: -10 },
        { x: -266.04, y: -14.14 },
        { x: -230, y: -17.32 },
        { x: -188.03, y: -19.32 },
        { x: -143, y: -20 },
      ],
      holes: [],
    },
  ];

  it('difference returns only simple rings (pinched rings are split)', () => {
    const d = subtractArea(a, b);
    for (const ring of ringsOf(d)) {
      expect(ring.length).toBeGreaterThanOrEqual(3);
      expect(ringSelfIntersects(ring)).toBe(false);
    }
    expect(Math.abs(areaOf(d) - (areaOf(a) - areaOf(intersectAreas(a, b))))).toBeLessThan(5);
  });
});

describe('splitPinchedRing', () => {
  it('splits a figure eight at the shared point and keeps simple rings unchanged', async () => {
    const { splitPinchedRing } = await import('../src/boolean');
    const eight = [
      { x: 0, y: 0 },
      { x: 10, y: -5 },
      { x: 10, y: 5 },
      { x: 0, y: 0 },
      { x: -10, y: 5 },
      { x: -10, y: -5 },
    ];
    const pieces = splitPinchedRing(eight);
    expect(pieces).toHaveLength(2);
    for (const piece of pieces) expect(ringSelfIntersects(piece)).toBe(false);
    const square = rectangle(0, 0, 1, 1).outer;
    expect(splitPinchedRing(square)).toEqual([square]);
  });
});

describe('regression: a vertex touching an edge of its own ring', () => {
  // Found by the union property test (seed 701617905): a 1 px rectangle grazing a circle.
  const a: Area = [
    {
      outer: [
        { x: -132.93, y: -102.32 },
        { x: -90, y: -100.32 },
        { x: -53.13, y: -97.14 },
        { x: -24.85, y: -93 },
        { x: -7.07, y: -88.18 },
        { x: -1, y: -83 },
        { x: -2.01, y: -82.14 },
        { x: 1.85, y: -83.64 },
        { x: 8.91, y: -75.19 },
        { x: 14.78, y: -56.59 },
        { x: 18.65, y: -30.34 },
        { x: 20, y: 0 },
        { x: 18.65, y: 30.34 },
        { x: 14.78, y: 56.59 },
        { x: 8.91, y: 75.19 },
        { x: 1.85, y: 83.64 },
        { x: -5.47, y: 80.79 },
        { x: -12.05, y: 67.03 },
        { x: -17, y: 44.22 },
        { x: -19.66, y: 15.43 },
        { x: -19.66, y: 0.82 },
        { x: -20, y: 0 },
        { x: -19.66, y: -0.82 },
        { x: -19.66, y: -15.43 },
        { x: -17, y: -44.22 },
        { x: -12.05, y: -67.03 },
        { x: -6.77, y: -78.08 },
        { x: -7.07, y: -77.82 },
        { x: -24.85, y: -73 },
        { x: -53.13, y: -68.86 },
        { x: -90, y: -65.68 },
        { x: -132.93, y: -63.68 },
        { x: -179, y: -63 },
        { x: -225.07, y: -63.68 },
        { x: -268, y: -65.68 },
        { x: -304.87, y: -68.86 },
        { x: -333.15, y: -73 },
        { x: -350.93, y: -77.82 },
        { x: -357, y: -83 },
        { x: -350.93, y: -88.18 },
        { x: -333.15, y: -93 },
        { x: -304.87, y: -97.14 },
        { x: -268, y: -100.32 },
        { x: -225.07, y: -102.32 },
        { x: -179, y: -103 },
      ],
      holes: [],
    },
  ];
  const b: Area = [
    {
      outer: [
        { x: 0, y: -82 },
        { x: -1, y: -82 },
        { x: -1, y: -84 },
        { x: 0, y: -84 },
      ],
      holes: [],
    },
  ];

  it('union returns only simple rings (T-touches are split)', () => {
    const u = unionAreas(a, b);
    for (const ring of ringsOf(u)) expect(ringSelfIntersects(ring)).toBe(false);
    expect(
      Math.abs(areaOf(u) - (areaOf(a) + areaOf(b) - areaOf(intersectAreas(a, b)))),
    ).toBeLessThan(5);
  });
});
