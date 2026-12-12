import { surfaceColorSchema } from './surface-color';
import {
  cutPolyline,
  nearestOnPolyline,
  pointAtDistance,
  polylineLength,
  ringsOf,
  type LinePiece,
  type Point,
} from '@lumencarta/geometry';
import { z } from 'zod';
import { idSchema } from '../model/schema';
import type { Element, Layer } from '../model/types';
import { isRoomElement, isWallElement, textureRefSchema } from './structure';

export const portalKindSchema = z.enum(['door', 'secret-door', 'window']);
export const portalStateSchema = z.enum(['open', 'closed', 'locked']);

/** A door or window anchored on a wall by its distance along it (ADR-0012). */
export const portalElementSchema = z
  .object({
    id: idSchema,
    kind: z.literal('portal'),
    host: z.object({ element: idSchema, ring: z.number().int().min(0) }).strict(),
    at: z.number(),
    width: z.number().positive(),
    texture: textureRefSchema,
    portal: portalKindSchema,
    state: portalStateSchema,
    bakeState: z.enum(['open', 'closed']),
    flip: z.boolean(),
    /** Colours of the texture (phase 17); absent: as it is. */
    color: surfaceColorSchema.optional(),
  })
  .strict();

export type PortalElement = z.infer<typeof portalElementSchema> & Element;

export function isPortalElement(element: Element): element is PortalElement {
  return element.kind === 'portal';
}

export interface HostLine {
  readonly points: readonly Point[];
  readonly closed: boolean;
}

/** The line a portal sits on: a ring of a room (outer rings and holes in order) or a free wall. */
export function hostLine(host: Element | undefined, ring: number): HostLine | undefined {
  if (!host) return undefined;
  if (isRoomElement(host)) {
    const points = ringsOf(host.polygons)[ring];
    return points ? { points, closed: true } : undefined;
  }
  if (isWallElement(host) && ring === 0) return { points: host.points, closed: host.closed };
  return undefined;
}

/** All lines on a layer that portals can sit on. */
export function hostLines(layer: Layer): { element: Element; ring: number; line: HostLine }[] {
  const out: { element: Element; ring: number; line: HostLine }[] = [];
  for (const element of layer.elements) {
    if (isRoomElement(element)) {
      ringsOf(element.polygons).forEach((points, ring) =>
        out.push({ element, ring, line: { points, closed: true } }),
      );
    } else if (isWallElement(element)) {
      out.push({ element, ring: 0, line: { points: element.points, closed: element.closed } });
    }
  }
  return out;
}

/** The host line nearest to `p` on a layer, with the distance along it. */
export function nearestHost(
  layer: Layer,
  p: Point,
): { element: Element; ring: number; at: number; offset: number; line: HostLine } | undefined {
  let best:
    { element: Element; ring: number; at: number; offset: number; line: HostLine } | undefined;
  for (const h of hostLines(layer)) {
    const near = nearestOnPolyline(h.line.points, h.line.closed, p);
    if (!best || near.offset < best.offset)
      best = {
        element: h.element,
        ring: h.ring,
        at: near.distance,
        offset: near.offset,
        line: h.line,
      };
  }
  return best;
}

/** Keeps a portal of `width` fully on an open wall; closed rings wrap and need no clamping. */
export function clampAt(line: HostLine, at: number, width: number): number {
  if (line.closed) return at;
  const total = polylineLength(line.points, false);
  return Math.max(
    Math.min(width / 2, total / 2),
    Math.min(at, total - Math.min(width / 2, total / 2)),
  );
}

/** Map position of a portal's centre on its host. */
export function portalCentre(line: HostLine, at: number): Point {
  return pointAtDistance(line.points, line.closed, at).point;
}

/** A portal drawn on the chord between the two points where it cuts its wall (ADR-0012). */
export interface PortalChord {
  readonly portal: PortalElement;
  /** Cut point at `at - width / 2`. */
  readonly a: Point;
  /** Cut point at `at + width / 2`. */
  readonly b: Point;
}

/**
 * Cuts a host line open where its portals sit. Secret doors keep the wall continuous (Q-024,
 * Q-026). Returns the remaining wall pieces, the chord of every other portal, and the chords of
 * secret doors separately (the editor marks them; the map image and exports do not). The renderer
 * and the exporters use this one function, so the map image and the exported walls always agree.
 */
export function cutHostLine(
  line: HostLine,
  portals: readonly PortalElement[],
): { pieces: LinePiece[]; chords: PortalChord[]; secrets: PortalChord[] } {
  const chordOf = (portal: PortalElement): PortalChord => ({
    portal,
    a: pointAtDistance(line.points, line.closed, portal.at - portal.width / 2).point,
    b: pointAtDistance(line.points, line.closed, portal.at + portal.width / 2).point,
  });
  const open = portals.filter((p) => p.portal !== 'secret-door');
  const pieces = cutPolyline(
    line.points,
    line.closed,
    open.map((p) => ({ start: p.at - p.width / 2, end: p.at + p.width / 2 })),
  );
  return {
    pieces,
    chords: open.map(chordOf),
    secrets: portals.filter((p) => p.portal === 'secret-door').map(chordOf),
  };
}
