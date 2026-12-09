import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  cutPolyline,
  nearestOnPolyline,
  pointAtDistance,
  polylineLength,
  subPolyline,
} from '../src/polyline';
import { ellipse } from '../src/shapes';

const square = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
];

describe('polyline helpers', () => {
  it('measures open and closed lines', () => {
    expect(polylineLength(square, false)).toBe(300);
    expect(polylineLength(square, true)).toBe(400);
  });

  it('finds points at a distance, wrapping closed lines and clamping open ones', () => {
    expect(pointAtDistance(square, true, 150)).toEqual({
      point: { x: 100, y: 50 },
      tangent: { x: 0, y: 1 },
      segment: 1,
      distance: 150,
    });
    expect(pointAtDistance(square, true, 450).point).toEqual({ x: 50, y: 0 });
    expect(pointAtDistance(square, true, -50).point).toEqual({ x: 0, y: 50 });
    expect(pointAtDistance(square, false, 999).point).toEqual({ x: 0, y: 100 });
    expect(
      pointAtDistance(
        [
          { x: 1, y: 1 },
          { x: 1, y: 1 },
        ],
        false,
        5,
      ).point,
    ).toEqual({ x: 1, y: 1 }); // zero length
  });

  it('finds the nearest point with its distance along the line', () => {
    expect(nearestOnPolyline(square, true, { x: 103, y: 30 })).toMatchObject({
      point: { x: 100, y: 30 },
      segment: 1,
      distance: 130,
      offset: 3,
    });
    expect(nearestOnPolyline(square, true, { x: -5, y: 60 })).toMatchObject({
      segment: 3,
      distance: 340,
      offset: 5,
    });
    expect(
      nearestOnPolyline(
        [
          { x: 2, y: 2 },
          { x: 2, y: 2 },
        ],
        false,
        { x: 5, y: 6 },
      ).offset,
    ).toBe(5);
  });

  it('cuts sub-lines including the corners in between, also across the start of a ring', () => {
    expect(subPolyline(square, true, 50, 150)).toEqual([
      { x: 50, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 50 },
    ]);
    expect(subPolyline(square, true, 350, 450)).toEqual([
      { x: 0, y: 50 },
      { x: 0, y: 0 },
      { x: 50, y: 0 },
    ]);
  });
});

describe('cutPolyline', () => {
  it('keeps an uncut line as it is', () => {
    expect(cutPolyline(square, true, [])).toEqual([{ points: square, closed: true }]);
  });

  it('cuts a door gap out of a closed ring: one open piece around the rest', () => {
    const pieces = cutPolyline(square, true, [{ start: 40, end: 60 }]);
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.closed).toBe(false);
    expect(pieces[0]?.points[0]).toEqual({ x: 60, y: 0 });
    expect(pieces[0]?.points.at(-1)).toEqual({ x: 40, y: 0 });
    expect(polylineLength(pieces[0]?.points ?? [], false)).toBeCloseTo(380, 9);
  });

  it('cuts across the ring start and merges overlapping cuts', () => {
    expect(cutPolyline(square, true, [{ start: -10, end: 10 }])[0]?.points[0]).toEqual({
      x: 10,
      y: 0,
    });
    const two = cutPolyline(square, true, [
      { start: 40, end: 60 },
      { start: 55, end: 70 },
      { start: 240, end: 260 },
    ]);
    expect(two).toHaveLength(2);
    expect(two.reduce((s, p) => s + polylineLength(p.points, false), 0)).toBeCloseTo(
      400 - 30 - 20,
      9,
    );
  });

  it('cuts open lines into separate pieces and ignores empty or whole-line cuts', () => {
    const open = cutPolyline(square, false, [{ start: 90, end: 110 }]);
    expect(open.map((p) => polylineLength(p.points, false))).toEqual([90, 190]);
    expect(cutPolyline(square, false, [{ start: 5, end: 5 }])).toEqual([
      { points: square, closed: false },
    ]);
    expect(cutPolyline(square, true, [{ start: 0, end: 400 }])).toEqual([]);
    expect(
      cutPolyline(
        [
          { x: 0, y: 0 },
          { x: 0, y: 0 },
        ],
        false,
        [],
      ),
    ).toEqual([]);
  });

  it('property: kept length = total − cut length (after merging), pieces start and end on the line', () => {
    const circle = ellipse(0, 0, 256, 256, 1.61).outer;
    const total = polylineLength(circle, true);
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            at: fc.double({ min: -500, max: 3000, noNaN: true }),
            w: fc.double({ min: 1, max: 200, noNaN: true }),
          }),
          { maxLength: 4 },
        ),
        (cuts) => {
          const intervals = cuts.map((c) => ({ start: c.at - c.w / 2, end: c.at + c.w / 2 }));
          const pieces = cutPolyline(circle, true, intervals);
          // Cut length after merging, measured on a fine sampling of the ring.
          let cut = 0;
          const steps = 4000;
          for (let i = 0; i < steps; i++) {
            const d = ((i + 0.5) / steps) * total;
            if (
              intervals.some((iv) =>
                [d, d + total, d - total].some((x) => x > iv.start && x < iv.end),
              )
            )
              cut += total / steps;
          }
          const kept = pieces.reduce((s, p) => s + polylineLength(p.points, p.closed), 0);
          expect(Math.abs(kept - (total - cut))).toBeLessThan(total / 400);
          for (const piece of pieces)
            for (const p of piece.points)
              expect(nearestOnPolyline(circle, true, p).offset).toBeLessThan(1e-6);
        },
      ),
      { numRuns: 300 },
    );
  });
});
