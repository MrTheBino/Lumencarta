import { describe, expect, it } from 'vitest';
import { FrameTracer, KEEP } from '../src/editor/frame-tracer';

describe('FrameTracer (ADR-0025)', () => {
  it('measures intervals and work per frame of a gesture, with statistics', () => {
    const t = new FrameTracer();
    t.frameStart(0); // before the gesture: not counted
    t.frameEnd(2);
    t.begin('terrain', '100x100');
    expect(t.active).toBe(true);
    // Three frames: starts at 10, 27, 44 (intervals 17, 17); work 3, 5, 4 ms.
    for (const [start, work] of [
      [10, 3],
      [27, 5],
      [44, 4],
    ] as const) {
      t.frameStart(start);
      t.frameEnd(start + work);
    }
    const trace = t.end();
    expect(trace).toMatchObject({
      tool: 'terrain',
      map: '100x100',
      frames: 3,
      interval: { frames: 2, meanMs: 17, worstMs: 17 },
      work: { frames: 3, meanMs: 4, worstMs: 5 },
      durationMs: 34,
    });
    expect(t.active).toBe(false);
    expect(t.gestures()).toEqual([trace]);
  });

  it('a gesture without frames gives nothing; only the last gestures are kept; clear empties', () => {
    const t = new FrameTracer();
    expect(t.end()).toBeNull();
    t.begin('select', '10x10');
    expect(t.end()).toBeNull();
    for (let i = 0; i < KEEP + 5; i++) {
      t.begin(`g${String(i)}`, '10x10');
      t.frameStart(i * 20);
      t.frameEnd(i * 20 + 1);
      t.end();
    }
    expect(t.gestures()).toHaveLength(KEEP);
    expect(t.gestures()[0]?.tool).toBe('g5');
    t.clear();
    expect(t.gestures()).toEqual([]);
  });
});
