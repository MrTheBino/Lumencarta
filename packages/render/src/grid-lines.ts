/** A straight line segment in map pixel coordinates. */
export interface Segment {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export interface GridSpec {
  /** Map width in grid cells. Positive integer. */
  readonly widthCells: number;
  /** Map height in grid cells. Positive integer. */
  readonly heightCells: number;
  /** Size of one grid cell in pixels. Positive. */
  readonly cellSize: number;
}

/**
 * Computes the lines of a square grid covering the whole map, borders included.
 * Pure function: no PixiJS, no DOM, so it can be tested in Node.
 *
 * @throws RangeError if the spec is not a positive, finite grid.
 */
export function computeGridLines(spec: GridSpec): Segment[] {
  const { widthCells, heightCells, cellSize } = spec;
  if (!Number.isInteger(widthCells) || widthCells < 1) {
    throw new RangeError(`widthCells must be a positive integer, got ${widthCells}`);
  }
  if (!Number.isInteger(heightCells) || heightCells < 1) {
    throw new RangeError(`heightCells must be a positive integer, got ${heightCells}`);
  }
  if (!Number.isFinite(cellSize) || cellSize <= 0) {
    throw new RangeError(`cellSize must be a positive number, got ${cellSize}`);
  }

  const width = widthCells * cellSize;
  const height = heightCells * cellSize;
  const lines: Segment[] = [];
  for (let col = 0; col <= widthCells; col++) {
    const x = col * cellSize;
    lines.push({ x1: x, y1: 0, x2: x, y2: height });
  }
  for (let row = 0; row <= heightCells; row++) {
    const y = row * cellSize;
    lines.push({ x1: 0, y1: y, x2: width, y2: y });
  }
  return lines;
}
