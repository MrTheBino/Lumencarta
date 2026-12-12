import { ringsOf, type LinePiece, type Point } from '@lumencarta/geometry';
import type { Floor } from '../model/types';
import { cutHostLine, isPortalElement, type PortalChord, type PortalElement } from './portal';
import { isRoomElement, isWallElement } from './structure';

/** The walls of a floor as lines, cut open at its doors and windows. */
export interface WallLines {
  /** The wall pieces between doors and windows. */
  readonly pieces: LinePiece[];
  /** Doors and windows that cut their wall; with `cutSecretDoors` the secret doors too. */
  readonly chords: PortalChord[];
  /** Secret doors that leave their wall whole (empty with `cutSecretDoors`). */
  readonly secrets: PortalChord[];
}

/**
 * The wall lines of a floor's visible layers: what light stops at, what the exports write and what
 * the outline view shows (UI-28). One function for all of them, so they always agree. Secret
 * doors leave the wall whole (dd2vtt, Q-026) unless `cutSecretDoors` (Foundry scenes know them).
 */
export function wallLines(floor: Floor, options: { cutSecretDoors?: boolean } = {}): WallLines {
  const out: WallLines = { pieces: [], chords: [], secrets: [] };
  for (const layer of floor.layers) {
    if (!layer.visible) continue;
    const byHost = new Map<string, PortalElement[]>();
    for (const e of layer.elements)
      if (isPortalElement(e))
        byHost.set(e.host.element, [...(byHost.get(e.host.element) ?? []), e]);
    for (const e of layer.elements) {
      const own = byHost.get(e.id) ?? [];
      const lines: { points: readonly Point[]; closed: boolean; portals: PortalElement[] }[] = [];
      if (isRoomElement(e))
        ringsOf(e.polygons).forEach((points, ring) =>
          lines.push({ points, closed: true, portals: own.filter((p) => p.host.ring === ring) }),
        );
      else if (isWallElement(e)) lines.push({ points: e.points, closed: e.closed, portals: own });
      for (const line of lines) {
        // Cut like doors; the chord keeps the original portal with its kind.
        const portals = options.cutSecretDoors
          ? line.portals.map((p) =>
              p.portal === 'secret-door' ? { ...p, portal: 'door' as const } : p,
            )
          : line.portals;
        const original = new Map(line.portals.map((p) => [p.id, p]));
        const cut = cutHostLine(line, portals);
        out.pieces.push(...cut.pieces);
        for (const c of cut.chords)
          out.chords.push({ ...c, portal: original.get(c.portal.id) ?? c.portal });
        out.secrets.push(...cut.secrets);
      }
    }
  }
  return out;
}
