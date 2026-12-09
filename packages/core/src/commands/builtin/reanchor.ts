import { nearestOnPolyline, ringsOf } from '@lumencarta/geometry';
import {
  clampAt,
  hostLine,
  isPortalElement,
  portalCentre,
  type PortalElement,
} from '../../elements/portal';
import type { RoomElement } from '../../elements/structure';
import type { Element } from '../../model/types';

/**
 * After rooms changed (merged or cut), moves every portal of the old rooms onto the nearest ring of
 * the new rooms, or drops it when no ring is within a quarter cell (ADR-0012).
 *
 * @param elements the layer's new element list (rooms already replaced)
 * @param oldHosts the rooms as they were before, by ID
 * @param newRooms the rooms that replaced them
 */
export function reanchorPortals(
  elements: readonly Element[],
  oldHosts: ReadonlyMap<string, Element>,
  newRooms: readonly RoomElement[],
  cellSizePx: number,
): Element[] {
  const out: Element[] = [];
  for (const element of elements) {
    if (!isPortalElement(element) || !oldHosts.has(element.host.element)) {
      out.push(element);
      continue;
    }
    const oldLine = hostLine(oldHosts.get(element.host.element), element.host.ring);
    if (!oldLine) continue;
    const centre = portalCentre(oldLine, element.at);
    let best: { room: RoomElement; ring: number; at: number; offset: number } | undefined;
    for (const room of newRooms) {
      ringsOf(room.polygons).forEach((ring, index) => {
        const near = nearestOnPolyline(ring, true, centre);
        if (!best || near.offset < best.offset)
          best = { room, ring: index, at: near.distance, offset: near.offset };
      });
    }
    if (!best || best.offset > cellSizePx / 4) continue; // its wall is gone: the portal goes too
    const unchanged =
      best.room.id === element.host.element &&
      best.ring === element.host.ring &&
      best.at === element.at;
    if (unchanged) {
      out.push(element);
      continue;
    }
    const line = hostLine(best.room, best.ring);
    const moved: PortalElement = {
      ...element,
      host: { element: best.room.id, ring: best.ring },
      at: line ? clampAt(line, best.at, element.width) : best.at,
    };
    out.push(moved);
  }
  return out;
}
