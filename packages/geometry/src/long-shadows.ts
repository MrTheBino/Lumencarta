import { normalizeArea, subtractArea, unionAll } from './boolean';
import { signedArea } from './measure';
import type { Area, Point, Polygon, Ring } from './types';
import type { Segment } from './visibility';

/** A caster edge whose ends stand at different heights: the shadow is la long at a, lb at b. */
export interface SlopedSegment extends Segment {
  readonly la: number;
  readonly lb: number;
}

/** Something that throws a long shadow in moon or sun light (ADR-0023). */
export interface ShadowCaster {
  /** The edges that throw the shadow: wall pieces, or the edges of an object's outline. */
  readonly segments: readonly (Segment | SlopedSegment)[];
  /**
   * The caster's own outline: it is lit from above, so it is not in its own shadow (an object's
   * opaque part). Other casters' shadows still fall on it.
   */
  readonly own?: readonly Ring[];
  /** Length of the shadow in map pixels (segments with own lengths keep theirs). */
  readonly length: number;
  /** Areas in shadow anyway, e.g. the ground under a roof (ADR-0024). */
  readonly covered?: readonly Ring[];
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
  return unionAll(casters.map((caster) => casterShadow(caster, direction)));
}

/**
 * The shadow of one caster (see `longShadows`): the union of its parallelograms and covered
 * areas, without its own outline. Its area as Clipper gives it, so the shadows of several
 * casters can be joined in one pass, or drawn one over the other.
 */
export function casterShadow(caster: ShadowCaster, direction: number): Area {
  const rad = (direction * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const quads: Polygon[] = [];
  for (const segment of caster.segments) {
    const { a, b } = segment;
    const la = 'la' in segment ? segment.la : caster.length;
    const lb = 'lb' in segment ? segment.lb : caster.length;
    if (!(la > 0) && !(lb > 0)) continue;
    const ring: Point[] = [
      a,
      b,
      { x: b.x + ux * lb, y: b.y + uy * lb },
      { x: a.x + ux * la, y: a.y + uy * la },
    ];
    const area = signedArea(ring);
    if (Math.abs(area) < MIN_AREA) continue; // parallel to the light: no area
    quads.push({ outer: area > 0 ? ring : ring.reverse(), holes: [] });
  }
  for (const ring of caster.covered ?? [])
    if (ring.length >= 3)
      quads.push({ outer: signedArea(ring) > 0 ? ring : [...ring].reverse(), holes: [] });
  if (quads.length === 0) return [];
  const shadow = normalizeArea(quads);
  const own = (caster.own ?? []).filter((r) => r.length >= 3);
  if (own.length === 0) return shadow;
  return subtractArea(
    shadow,
    normalizeArea(own.map((r) => ({ outer: signedArea(r) > 0 ? r : [...r].reverse(), holes: [] }))),
  );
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
