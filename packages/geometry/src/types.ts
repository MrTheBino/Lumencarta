/** A point in map pixels. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** A closed ring of points; the closing edge from the last to the first point is implicit. */
export type Ring = readonly Point[];

/**
 * One connected region: an outer ring and holes. Orientation is normalised by the boolean
 * operations: outer rings have positive signed area (shoelace), holes negative.
 */
export interface Polygon {
  readonly outer: Ring;
  readonly holes: readonly Ring[];
}

/** A possibly disconnected region made of polygons with holes. */
export type Area = readonly Polygon[];
