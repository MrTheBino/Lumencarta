import type { Dd2vttFile, Dd2vttPoint } from './dd2vtt';

/** One group of differences: same layer and kind, so one bug shows up as one group (CLAUDE.md). */
export interface DifferenceGroup {
  readonly layer: 'walls' | 'portals';
  readonly kind: 'missing' | 'extra' | 'bounds' | 'state';
  readonly count: number;
  /** Up to three examples, in cells. */
  readonly examples: readonly string[];
}

export interface Dd2vttComparison {
  readonly matchedWallSegments: number;
  readonly matchedPortals: number;
  readonly groups: readonly DifferenceGroup[];
}

/** Tolerance in cells: DungeonDraft stores whole units of 1/256 cell and writes six decimals. */
export const DEFAULT_COMPARE_TOLERANCE = 1 / 256;

const fmt = (p: Dd2vttPoint) => `(${p.x}, ${p.y})`;
const near = (a: Dd2vttPoint, b: Dd2vttPoint, tol: number) =>
  Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol;

interface Segment {
  readonly a: Dd2vttPoint;
  readonly b: Dd2vttPoint;
}

function segments(file: Dd2vttFile): Segment[] {
  const out: Segment[] = [];
  for (const line of file.line_of_sight) {
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i];
      const b = line[i + 1];
      if (a && b && (a.x !== b.x || a.y !== b.y)) out.push({ a, b });
    }
  }
  return out;
}

/**
 * Compares walls and portals of our dd2vtt with a reference (DungeonDraft's export of the same
 * map), per layer. Wall segments match regardless of direction and of how lines are split; portals
 * match by centre, then bounds (in order) and state are checked.
 */
export function compareDd2vtt(
  ours: Dd2vttFile,
  reference: Dd2vttFile,
  tolerance = DEFAULT_COMPARE_TOLERANCE,
): Dd2vttComparison {
  const groups = new Map<
    string,
    { layer: DifferenceGroup['layer']; kind: DifferenceGroup['kind']; examples: string[] }
  >();
  const add = (layer: DifferenceGroup['layer'], kind: DifferenceGroup['kind'], example: string) => {
    const key = `${layer}:${kind}`;
    const group = groups.get(key) ?? { layer, kind, examples: [] };
    group.examples.push(example);
    groups.set(key, group);
  };

  const left = segments(ours);
  const used = new Set<number>();
  let matchedWallSegments = 0;
  for (const s of segments(reference)) {
    const i = left.findIndex(
      (o, k) =>
        !used.has(k) &&
        ((near(o.a, s.a, tolerance) && near(o.b, s.b, tolerance)) ||
          (near(o.a, s.b, tolerance) && near(o.b, s.a, tolerance))),
    );
    if (i < 0) add('walls', 'missing', `${fmt(s.a)} → ${fmt(s.b)}`);
    else {
      used.add(i);
      matchedWallSegments++;
    }
  }
  left.forEach((o, k) => {
    if (!used.has(k)) add('walls', 'extra', `${fmt(o.a)} → ${fmt(o.b)}`);
  });

  const portals = [...ours.portals];
  const usedPortals = new Set<number>();
  let matchedPortals = 0;
  for (const p of reference.portals) {
    const i = portals.findIndex(
      (o, k) => !usedPortals.has(k) && near(o.position, p.position, tolerance),
    );
    const o = portals[i];
    if (!o) {
      add('portals', 'missing', fmt(p.position));
      continue;
    }
    usedPortals.add(i);
    matchedPortals++;
    if (!(near(o.bounds[0], p.bounds[0], tolerance) && near(o.bounds[1], p.bounds[1], tolerance)))
      add(
        'portals',
        'bounds',
        `${fmt(p.position)}: ${fmt(o.bounds[0])}–${fmt(o.bounds[1])}, expected ${fmt(p.bounds[0])}–${fmt(p.bounds[1])}`,
      );
    if (o.closed !== p.closed)
      add('portals', 'state', `${fmt(p.position)}: closed ${o.closed}, expected ${p.closed}`);
  }
  portals.forEach((o, k) => {
    if (!usedPortals.has(k)) add('portals', 'extra', fmt(o.position));
  });

  return {
    matchedWallSegments,
    matchedPortals,
    groups: [...groups.values()].map((g) => ({
      layer: g.layer,
      kind: g.kind,
      count: g.examples.length,
      examples: g.examples.slice(0, 3),
    })),
  };
}
