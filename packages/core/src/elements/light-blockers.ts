import type { Point, Segment } from '@lumencarta/geometry';
import type { Floor } from '../model/types';
import { wallLines } from './wall-lines';

/**
 * Segments that block light on a floor (phase 8): every wall piece left after cutting out doors and
 * windows (secret doors keep the wall closed), plus each door whose bake state is closed. Windows
 * let light through; open doors leave their gap. Hidden layers do not block.
 */
export function lightBlockers(floor: Floor): Segment[] {
  const out: Segment[] = [];
  const add = (points: readonly Point[], closed: boolean) => {
    const n = points.length;
    const count = closed ? n : n - 1;
    for (let i = 0; i < count; i++) {
      const a = points[i];
      const b = points[(i + 1) % n];
      if (a && b && (a.x !== b.x || a.y !== b.y)) out.push({ a, b });
    }
  };
  const { pieces, chords } = wallLines(floor);
  for (const piece of pieces) add(piece.points, piece.closed);
  for (const { portal, a, b } of chords)
    if (portal.portal === 'door' && portal.bakeState === 'closed') out.push({ a, b });
  return out;
}
