import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  clampZoom,
  fitToViewport,
  panBy,
  screenToWorld,
  snapToGrid,
  worldToScreen,
  zoomAt,
  type Camera,
} from '../../src/view/camera';

const coord = fc.double({ min: -1e5, max: 1e5, noNaN: true });
const zoom = fc.double({ min: 0.05, max: 8, noNaN: true });
const camera = fc.record({ x: coord, y: coord, zoom });
const point = fc.record({ x: coord, y: coord });
function close(a: number, b: number): void {
  expect(Math.abs(a - b)).toBeLessThan(1e-6 * Math.max(1, Math.abs(a), Math.abs(b)));
}

describe('camera transforms', () => {
  it('maps the camera origin to the screen origin and scales by zoom', () => {
    const cam: Camera = { x: 100, y: 50, zoom: 2 };
    expect(worldToScreen(cam, { x: 100, y: 50 })).toEqual({ x: 0, y: 0 });
    expect(worldToScreen(cam, { x: 110, y: 55 })).toEqual({ x: 20, y: 10 });
  });

  it('property: screen → world → screen is the identity', () => {
    fc.assert(
      fc.property(camera, point, (cam, p) => {
        const back = worldToScreen(cam, screenToWorld(cam, p));
        close(back.x, p.x);
        close(back.y, p.y);
      }),
    );
  });

  it('property: zooming keeps the world point under the cursor fixed', () => {
    fc.assert(
      fc.property(
        camera,
        point,
        fc.double({ min: 0.1, max: 10, noNaN: true }),
        (cam, cursor, factor) => {
          const before = screenToWorld(cam, cursor);
          const after = screenToWorld(zoomAt(cam, cursor, factor), cursor);
          close(after.x, before.x);
          close(after.y, before.y);
        },
      ),
    );
  });

  it('clamps zoom to the limits', () => {
    expect(clampZoom(100)).toBe(8);
    expect(clampZoom(0.001)).toBe(0.05);
    expect(zoomAt({ x: 0, y: 0, zoom: 4 }, { x: 0, y: 0 }, 10).zoom).toBe(8);
  });

  it('pans by a screen delta', () => {
    expect(panBy({ x: 10, y: 10, zoom: 2 }, 20, -40)).toEqual({ x: 0, y: 30, zoom: 2 });
  });

  it('fits the map centred into the viewport', () => {
    const cam = fitToViewport({ width: 1000, height: 500 }, { width: 548, height: 548 }, 24);
    expect(cam.zoom).toBe(0.5);
    expect(worldToScreen(cam, { x: 500, y: 250 })).toEqual({ x: 274, y: 274 }); // map centre at screen centre
    expect(fitToViewport({ width: 10, height: 10 }, { width: 0, height: 0 }).zoom).toBe(0.1);
  });
});

describe('snapToGrid', () => {
  it('snaps to cell corners, halves and quarters', () => {
    expect(snapToGrid({ x: 130, y: 380 }, 256)).toEqual({ x: 256, y: 256 });
    expect(snapToGrid({ x: 130, y: 380 }, 256, 2)).toEqual({ x: 128, y: 384 });
    expect(snapToGrid({ x: 70, y: -70 }, 256, 4)).toEqual({ x: 64, y: -64 });
  });

  it('property: the snapped point is on the grid and at most half a step away', () => {
    fc.assert(
      fc.property(
        point,
        fc.integer({ min: 16, max: 1024 }),
        fc.constantFrom(1 as const, 2 as const, 4 as const),
        (p, cell, sub) => {
          const step = cell / sub;
          const s = snapToGrid(p, cell, sub);
          close(s.x / step, Math.round(s.x / step));
          expect(Math.abs(s.x - p.x)).toBeLessThanOrEqual(step / 2 + 1e-9);
          expect(Math.abs(s.y - p.y)).toBeLessThanOrEqual(step / 2 + 1e-9);
        },
      ),
    );
  });
});
