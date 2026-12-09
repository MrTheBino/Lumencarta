import { describe, expect, it } from 'vitest';
import { areaOf, distanceToEdges, offsetArea, rectangle, subtractArea } from '../src/index';

/** Round joins are polygons (arc tolerance 0.25 px), so curved areas are compared within 0.2 %. */
const near = (actual: number, expected: number) => {
  expect(Math.abs(actual - expected) / expected).toBeLessThan(0.002);
};

describe('offsetArea', () => {
  it('shrinks and grows a square; islands grow when the water shrinks', () => {
    const square = [rectangle(0, 0, 100, 100)];
    expect(areaOf(offsetArea(square, -10))).toBeCloseTo(80 * 80, 0);
    // Growing rounds the corners: 120² minus the four corner squares plus a circle of radius 10.
    near(areaOf(offsetArea(square, 10)), 120 * 120 - 400 + Math.PI * 100);
    const withHole = subtractArea([rectangle(0, 0, 100, 100)], [rectangle(40, 40, 20, 20)]);
    expect(withHole[0]?.holes).toHaveLength(1);
    const shrunk = offsetArea(withHole, -5);
    near(areaOf(shrunk), 90 * 90 - (30 * 30 - 100 + Math.PI * 25));
    expect(offsetArea(square, -60)).toEqual([]);
  });
});

describe('distanceToEdges', () => {
  it('measures to the nearest outline or hole edge', () => {
    const area = [{ ...rectangle(0, 0, 100, 100), holes: [rectangle(40, 40, 20, 20).outer] }];
    expect(distanceToEdges(area, { x: 10, y: 50 })).toBe(10);
    expect(distanceToEdges(area, { x: 35, y: 50 })).toBe(5);
    expect(distanceToEdges(area, { x: 100, y: 100 })).toBe(0);
    expect(distanceToEdges([], { x: 0, y: 0 })).toBe(Infinity);
  });
});
