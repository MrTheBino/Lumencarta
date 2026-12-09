import { ringsOf, type Point, type Segment } from '@lumencarta/geometry';
import type { Floor } from '../model/types';
import { cutHostLine, isPortalElement, type PortalElement } from './portal';
import { isRoomElement, isWallElement } from './structure';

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
  for (const layer of floor.layers) {
    if (!layer.visible) continue;
    const portals = new Map<string, PortalElement[]>();
    for (const e of layer.elements)
      if (isPortalElement(e))
        portals.set(e.host.element, [...(portals.get(e.host.element) ?? []), e]);
    const lines: { points: readonly Point[]; closed: boolean; portals: PortalElement[] }[] = [];
    for (const e of layer.elements) {
      const own = portals.get(e.id) ?? [];
      if (isRoomElement(e))
        ringsOf(e.polygons).forEach((points, ring) =>
          lines.push({ points, closed: true, portals: own.filter((p) => p.host.ring === ring) }),
        );
      else if (isWallElement(e)) lines.push({ points: e.points, closed: e.closed, portals: own });
    }
    for (const line of lines) {
      const { pieces, chords } = cutHostLine(line, line.portals);
      for (const piece of pieces) add(piece.points, piece.closed);
      for (const { portal, a, b } of chords)
        if (portal.portal === 'door' && portal.bakeState === 'closed') out.push({ a, b });
    }
  }
  return out;
}
