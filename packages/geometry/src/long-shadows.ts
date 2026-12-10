import { normalizeArea, subtractArea, unionAreas } from './boolean';
import { signedArea } from './measure';
import type { Area, Point, Polygon, Ring } from './types';
import type { Segment } from './visibility';

/** Something that throws a long shadow in moon or sun light (ADR-0023). */
export interface ShadowCaster {
  /** The edges that throw the shadow: wall pieces, or the edges of an object's outline. */
  readonly segments: readonly Segment[];
  /**
   * The caster's own outline: it is lit from above, so it is not in its own shadow (an object's
   * opaque part). Other casters' shadows still fall on it.
   */
  readonly own?: readonly Ring[];
  /** Length of the shadow in map pixels. */
  readonly length: number;
}

/** Shadow edges shorter than this (map pixels) are left out: they would add slivers only. */
const MIN_AREA = 1e-6;

/**
 * The area in shadow (map pixels): every caster segment swept by its length in `direction`
 * (degrees clockwise from +x on screen, where the shadows fall) is a parallelogram; a caster's
 * shadow is the union of its parallelograms without its own outline, and the result is the union
 * over all casters. Pure; the same input gives the same area.
 */
export function longShadows(casters: readonly ShadowCaster[], direction: number): Area {
  const rad = (direction * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  let result: Area = [];
  for (const caster of casters) {
    if (!(caster.length > 0)) continue;
    const vx = ux * caster.length;
    const vy = uy * caster.length;
    const quads: Polygon[] = [];
    for (const { a, b } of caster.segments) {
      const ring: Point[] = [a, b, { x: b.x + vx, y: b.y + vy }, { x: a.x + vx, y: a.y + vy }];
      const area = signedArea(ring);
      if (Math.abs(area) < MIN_AREA) continue; // parallel to the light: no area
      quads.push({ outer: area > 0 ? ring : ring.reverse(), holes: [] });
    }
    if (quads.length === 0) continue;
    let shadow = normalizeArea(quads);
    const own = (caster.own ?? []).filter((r) => r.length >= 3);
    if (own.length > 0)
      shadow = subtractArea(
        shadow,
        normalizeArea(
          own.map((r) => ({ outer: signedArea(r) > 0 ? r : [...r].reverse(), holes: [] })),
        ),
      );
    result = result.length === 0 ? shadow : unionAreas(result, shadow);
  }
  return result;
}

/** The edges of closed rings as segments (an object's outline as a shadow caster). */
export function ringSegments(rings: readonly Ring[]): Segment[] {
  const out: Segment[] = [];
  for (const ring of rings)
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      if (b && (a.x !== b.x || a.y !== b.y)) out.push({ a, b });
    });
  return out;
}
