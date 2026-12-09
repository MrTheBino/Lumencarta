import { describe, expect, it } from 'vitest';
import { compareDd2vtt, toDd2vtt, type Dd2vttFile } from '../src/index';
import { exportTestMap } from './helpers';

describe('compareDd2vtt', () => {
  const ours = toDd2vtt(exportTestMap());

  it('finds no differences between a file and itself, even with lines split and reversed', () => {
    const split: Dd2vttFile = {
      ...ours,
      line_of_sight: ours.line_of_sight.flatMap((line) =>
        line.slice(0, -1).map((p, i) => [line[i + 1] ?? p, p]),
      ),
    };
    const result = compareDd2vtt(split, ours);
    expect(result.groups).toEqual([]);
    expect(result.matchedPortals).toBe(4);
    expect(result.matchedWallSegments).toBeGreaterThan(40);
  });

  it('groups missing, extra, moved and state differences per layer', () => {
    const [p0, p1, p2, p3] = ours.portals;
    if (!p0 || !p1 || !p2 || !p3) throw new Error('test map has four portals');
    const changed: Dd2vttFile = {
      ...ours,
      line_of_sight: [
        ...ours.line_of_sight.slice(1),
        [
          { x: 0, y: 0 },
          { x: 0, y: 1 },
        ],
      ],
      portals: [
        { ...p0, closed: !p0.closed },
        { ...p1, bounds: [p1.bounds[1], p1.bounds[0]] },
        p2,
        { ...p3, position: { x: 99, y: 99 } },
      ],
    };
    const groups = compareDd2vtt(changed, ours).groups;
    expect(groups.map((g) => [g.layer, g.kind, g.count])).toEqual([
      ['walls', 'missing', (ours.line_of_sight[0]?.length ?? 0) - 1],
      ['walls', 'extra', 1],
      ['portals', 'state', 1],
      ['portals', 'bounds', 1],
      ['portals', 'missing', 1],
      ['portals', 'extra', 1],
    ]);
    expect(groups.every((g) => g.examples.length <= 3)).toBe(true);
  });
});
