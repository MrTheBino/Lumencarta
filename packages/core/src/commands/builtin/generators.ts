import {
  normalizeArea,
  polygonArea,
  simplifyRing,
  type Area,
  type Point,
  type Ring,
} from '@lumencarta/geometry';
import { z } from 'zod';
import {
  DEFAULT_FLOOR,
  DEFAULT_WALL,
  textureRefSchema,
  wallJoinSchema,
} from '../../elements/structure';
import { findLayer } from '../../model/queries';
import { idSchema } from '../../model/schema';
import { seededRandom } from '../../util/random';
import { defineCommand } from '../define';
import { fail } from '../types';
import { setLayerElements } from './layer-diff';
import { placeDoor } from './portals';
import { addRoomArea, drawWall } from './rooms';

/** A rectangle of the map in whole cells. */
export const cellRegionSchema = z
  .object({
    x: z.number().int().min(0),
    y: z.number().int().min(0),
    width: z.number().int().min(3).max(200),
    height: z.number().int().min(3).max(200),
  })
  .strict();

export type CellRegion = z.infer<typeof cellRegionSchema>;

export interface CaveOptions {
  readonly region: CellRegion;
  /** Share of rock at the start (0.3–0.7). */
  readonly fill: number;
  /** Smoothing rounds of the automaton. */
  readonly steps: number;
  /** Grid squares per cell (finer caves with more). */
  readonly resolution: number;
  readonly seed: number;
}

/**
 * The open part of a cave in grid squares: a cellular automaton (the usual cave rule: rock stays
 * rock with at least 4 of its 8 neighbours rock, open ground turns to rock with at least 5; the
 * region's edge is always rock), then only the largest connected open
 * area is kept, so the cave is one walkable piece. Deterministic for a seed.
 */
export function caveGrid(o: CaveOptions): { open: Uint8Array; width: number; height: number } {
  const width = o.region.width * o.resolution;
  const height = o.region.height * o.resolution;
  const random = seededRandom(o.seed);
  let rock = new Uint8Array(width * height);
  const edge = (x: number, y: number) => x === 0 || y === 0 || x === width - 1 || y === height - 1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) rock[y * width + x] = edge(x, y) || random() < o.fill ? 1 : 0;
  for (let step = 0; step < o.steps; step++) {
    const next = new Uint8Array(width * height);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        if (edge(x, y)) {
          next[y * width + x] = 1;
          continue;
        }
        let around = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++)
            if ((dx !== 0 || dy !== 0) && rock[(y + dy) * width + x + dx]) around++;
        next[y * width + x] = around >= (rock[y * width + x] ? 4 : 5) ? 1 : 0;
      }
    rock = next;
  }
  // Largest 4-connected open area.
  const label = new Int32Array(width * height).fill(-1);
  let best = -1;
  let bestSize = 0;
  let count = 0;
  for (let start = 0; start < width * height; start++) {
    if (rock[start] || label[start] !== -1) continue;
    const stack = [start];
    label[start] = count;
    let size = 0;
    while (stack.length > 0) {
      const i = stack.pop() ?? 0;
      size++;
      const x = i % width;
      const y = (i - x) / width;
      for (const [nx, ny] of [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ] as const) {
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const j = ny * width + nx;
        if (!rock[j] && label[j] === -1) {
          label[j] = count;
          stack.push(j);
        }
      }
    }
    if (size > bestSize) {
      best = count;
      bestSize = size;
    }
    count++;
  }
  const open = new Uint8Array(width * height);
  for (let i = 0; i < open.length; i++) open[i] = label[i] === best && best >= 0 ? 1 : 0;
  return { open, width, height };
}

/** Chaikin corner cutting on a closed ring (rounds the staircase of the grid). */
function chaikin(ring: Ring): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    if (!a || !b) continue;
    out.push(
      { x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y },
      { x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y },
    );
  }
  return out;
}

/**
 * The cave as an area in map pixels: the open grid squares merged, their staircase outline
 * rounded (two rounds of corner cutting) and simplified, then normalised so it is a valid area.
 * The open squares are one 4-connected piece, so only the largest polygon is kept: rounding a
 * hole whose rock squares touch diagonally can leave a speck inside the hole.
 */
export function caveArea(o: CaveOptions, cellSizePx: number): Area {
  const { open, width, height } = caveGrid(o);
  const squares: Area[number][] = [];
  for (let y = 0; y < height; y++) {
    let start = -1;
    for (let x = 0; x <= width; x++) {
      const isOpen = x < width && open[y * width + x] === 1;
      if (isOpen && start < 0) start = x;
      if (!isOpen && start >= 0) {
        squares.push({
          outer: [
            { x: start, y },
            { x, y },
            { x, y: y + 1 },
            { x: start, y: y + 1 },
          ],
          holes: [],
        });
        start = -1;
      }
    }
  }
  if (squares.length === 0) return [];
  const scale = cellSizePx / o.resolution;
  const place = (ring: Ring): Point[] =>
    simplifyRing(chaikin(chaikin(ring)), 0.05).map((p) => ({
      x: o.region.x * cellSizePx + p.x * scale,
      y: o.region.y * cellSizePx + p.y * scale,
    }));
  const smooth = normalizeArea(
    normalizeArea(squares).map((poly) => ({
      outer: place(poly.outer),
      holes: poly.holes.map(place),
    })),
  );
  const largest = smooth.reduce<Area[number] | undefined>(
    (best, poly) => (best === undefined || polygonArea(poly) > polygonArea(best) ? poly : best),
    undefined,
  );
  return largest ? [largest] : [];
}

export const generateCave = defineCommand({
  type: 'generate.cave',
  mcpName: 'generate_cave',
  title: 'Generate cave',
  description:
    'Generates a natural cave inside a region of the map (whole cells: x, y, width, height) and adds it as a room with walls, ' +
    'merged with rooms it touches. fill (0.3–0.7, default 0.45) is the share of rock: more gives narrower passages; steps (default 4) smooths it; ' +
    'resolution (grid squares per cell, default 2) makes the outline finer. The cave is always one connected piece. ' +
    'The same seed gives the same cave: change seed for another one. wall and floor choose textures (list_wall_styles). Check it with render_preview.',
  params: z
    .object({
      id: idSchema,
      layerId: idSchema,
      region: cellRegionSchema,
      fill: z.number().min(0.3).max(0.7).default(0.45),
      steps: z.number().int().min(0).max(10).default(4),
      resolution: z.number().int().min(1).max(4).default(2),
      seed: z.number().int().default(1),
      wall: textureRefSchema.default(DEFAULT_WALL),
      floor: textureRefSchema.nullable().default(DEFAULT_FLOOR),
      join: wallJoinSchema.default('bevel'),
    })
    .strict(),
  generatedIds: ['id'],
  example: { id: 'cave-1', layerId: 'id-3', region: { x: 2, y: 2, width: 12, height: 8 }, seed: 7 },
  apply(state, p) {
    if (!findLayer(state, p.layerId))
      return fail(
        'not_found',
        `No layer with ID "${p.layerId}". Use get_map_state to list layers.`,
      );
    const r = p.region;
    if (r.x + r.width > state.widthCells || r.y + r.height > state.heightCells)
      return fail(
        'invalid_params',
        `The region reaches beyond the map (${String(state.widthCells)} × ${String(state.heightCells)} cells).`,
      );
    const area = caveArea(p, state.cellSizePx);
    if (area.length === 0)
      return fail(
        'invalid_params',
        'The cave came out solid rock: use a lower fill, fewer steps or another seed.',
      );
    return addRoomArea(state, { ...p, area });
  },
});

/** A rectangle in cells. */
export interface CellRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface RoomsOptions {
  readonly region: CellRegion;
  readonly rooms: number;
  readonly minSize: number;
  readonly maxSize: number;
  readonly corridorWidth: number;
  readonly seed: number;
}

export interface RoomsLayout {
  readonly rooms: CellRect[];
  readonly corridors: CellRect[];
  /** Where a corridor meets a room's side: a door goes here (cells, along the side). */
  readonly mouths: { a: Point; b: Point }[];
}

/**
 * A room complex in cells: rooms placed at random without touching (one cell apart at least),
 * joined along a minimum spanning tree of their centres plus a few loops, each by an L-shaped
 * corridor. A door goes where a corridor leaves its first room and where it enters its last one,
 * when the corridor meets that room's side square on. Undefined when the rooms do not fit.
 */
export function roomsLayout(o: RoomsOptions): RoomsLayout | undefined {
  const random = seededRandom(o.seed);
  const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const r = o.region;
  const rooms: CellRect[] = [];
  for (let attempt = 0; attempt < o.rooms * 200 && rooms.length < o.rooms; attempt++) {
    const w = int(o.minSize, Math.min(o.maxSize, r.width - 2));
    const h = int(o.minSize, Math.min(o.maxSize, r.height - 2));
    if (w < o.minSize || h < o.minSize) return undefined;
    const x = r.x + 1 + int(0, r.width - w - 2);
    const y = r.y + 1 + int(0, r.height - h - 2);
    const apart = rooms.every(
      (q) => x + w + 1 <= q.x || q.x + q.w + 1 <= x || y + h + 1 <= q.y || q.y + q.h + 1 <= y,
    );
    if (apart) rooms.push({ x, y, w, h });
  }
  if (rooms.length < o.rooms) return undefined;
  const centre = (q: CellRect) => ({ x: q.x + Math.floor(q.w / 2), y: q.y + Math.floor(q.h / 2) });
  const roomAt = (i: number): CellRect => {
    const q = rooms[i];
    if (!q) throw new RangeError(`No room ${String(i)}`);
    return q;
  };
  const dist = (i: number, j: number) => {
    const a = centre(roomAt(i));
    const b = centre(roomAt(j));
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  // Prim's minimum spanning tree, then about one loop per four rooms.
  const edges: [number, number][] = [];
  const inTree = new Set([0]);
  while (inTree.size < rooms.length) {
    let best: [number, number] | undefined;
    for (const i of inTree)
      for (let j = 0; j < rooms.length; j++)
        if (!inTree.has(j) && (!best || dist(i, j) < dist(best[0], best[1]))) best = [i, j];
    if (!best) break;
    edges.push(best);
    inTree.add(best[1]);
  }
  const others: [number, number][] = [];
  for (let i = 0; i < rooms.length; i++)
    for (let j = i + 1; j < rooms.length; j++)
      if (!edges.some(([a, b]) => (a === i && b === j) || (a === j && b === i)))
        others.push([i, j]);
  others.sort((p, q) => dist(p[0], p[1]) - dist(q[0], q[1]));
  edges.push(...others.slice(0, Math.floor(rooms.length / 4)));

  const w = o.corridorWidth;
  const corridors: CellRect[] = [];
  for (const [i, j] of edges) {
    const a = centre(roomAt(i));
    const b = centre(roomAt(j));
    const horizontalFirst = random() < 0.5;
    // The corner of the L.
    const c = horizontalFirst ? { x: b.x, y: a.y } : { x: a.x, y: b.y };
    const strip = (p: Point, q: Point): CellRect => ({
      x: Math.min(p.x, q.x),
      y: Math.min(p.y, q.y),
      w: Math.abs(p.x - q.x) + w,
      h: Math.abs(p.y - q.y) + w,
    });
    corridors.push(strip(a, c), strip(c, b));
  }
  return { rooms, corridors, mouths: openingsOf(rooms, corridors) };
}

/**
 * Where rooms are open to corridors: runs of cell edges between a room cell and a corridor cell
 * outside every room, along one side. A corridor that crosses a side gives a run as wide as the
 * corridor; one that runs along a side gives the whole length it touches (P9-08), so a door wall
 * across each run closes the room.
 */
function openingsOf(
  rooms: readonly CellRect[],
  corridors: readonly CellRect[],
): { a: Point; b: Point }[] {
  const inside = (q: CellRect, x: number, y: number) =>
    x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h;
  const inRoom = (x: number, y: number) => rooms.some((q) => inside(q, x, y));
  const inHall = (x: number, y: number) => !inRoom(x, y) && corridors.some((q) => inside(q, x, y));
  const runs: { a: Point; b: Point }[] = [];
  for (const q of rooms) {
    // Each side: the line it lies on, its cells, and the neighbour outside for each cell.
    const sides = [
      { vertical: true, line: q.x, from: q.y, to: q.y + q.h, out: (t: number) => [q.x - 1, t] },
      {
        vertical: true,
        line: q.x + q.w,
        from: q.y,
        to: q.y + q.h,
        out: (t: number) => [q.x + q.w, t],
      },
      { vertical: false, line: q.y, from: q.x, to: q.x + q.w, out: (t: number) => [t, q.y - 1] },
      {
        vertical: false,
        line: q.y + q.h,
        from: q.x,
        to: q.x + q.w,
        out: (t: number) => [t, q.y + q.h],
      },
    ] as const;
    for (const side of sides) {
      let start = -1;
      for (let t = side.from; t <= side.to; t++) {
        const [x = 0, y = 0] = t < side.to ? side.out(t) : [];
        const open = t < side.to && inHall(x, y);
        if (open && start < 0) start = t;
        if (!open && start >= 0) {
          runs.push(
            side.vertical
              ? { a: { x: side.line, y: start }, b: { x: side.line, y: t } }
              : { a: { x: start, y: side.line }, b: { x: t, y: side.line } },
          );
          start = -1;
        }
      }
    }
  }
  return runs;
}

export const generateRooms = defineCommand({
  type: 'generate.rooms',
  mcpName: 'generate_rooms',
  title: 'Generate rooms',
  description:
    'Generates a complex of rooms joined by corridors inside a region of the map (whole cells: x, y, width, height): rooms (count, default 6) of ' +
    'minSize to maxSize cells per side (default 3–6), corridors of corridorWidth cells (default 1) along the shortest connections plus a few loops, ' +
    'and doors (doors, default true) where corridors meet rooms. Everything is one undo step: rooms and corridors become one room outline, doors sit in walls that close every opening between a corridor and a room. ' +
    'The same seed gives the same layout: change seed for another one. wall, floor and door choose textures. Refine it afterwards (add_room, subtract_room, place_door) and check it with render_preview.',
  params: z
    .object({
      id: idSchema,
      layerId: idSchema,
      region: cellRegionSchema,
      rooms: z.number().int().min(2).max(40).default(6),
      minSize: z.number().int().min(3).max(30).default(3),
      maxSize: z.number().int().min(3).max(30).default(6),
      corridorWidth: z.number().int().min(1).max(4).default(1),
      doors: z.boolean().default(true),
      seed: z.number().int().default(1),
      wall: textureRefSchema.default(DEFAULT_WALL),
      floor: textureRefSchema.nullable().default(DEFAULT_FLOOR),
      door: textureRefSchema.default({ builtin: 'door-wood' }),
      join: wallJoinSchema.default('bevel'),
    })
    .strict(),
  generatedIds: ['id'],
  example: {
    id: 'crypt',
    layerId: 'id-3',
    region: { x: 1, y: 1, width: 28, height: 18 },
    rooms: 5,
    seed: 3,
  },
  apply(state, p) {
    const found = findLayer(state, p.layerId);
    if (!found)
      return fail(
        'not_found',
        `No layer with ID "${p.layerId}". Use get_map_state to list layers.`,
      );
    const r = p.region;
    if (r.x + r.width > state.widthCells || r.y + r.height > state.heightCells)
      return fail(
        'invalid_params',
        `The region reaches beyond the map (${String(state.widthCells)} × ${String(state.heightCells)} cells).`,
      );
    if (p.maxSize < p.minSize) return fail('invalid_params', 'maxSize must be at least minSize.');
    if (p.corridorWidth > p.minSize - 2)
      return fail(
        'invalid_params',
        'corridorWidth must be at most minSize − 2, so a corridor meets a room side square on.',
      );
    const layout = roomsLayout({ ...p, rooms: p.rooms });
    if (!layout)
      return fail(
        'invalid_params',
        `${String(p.rooms)} rooms of ${String(p.minSize)}–${String(p.maxSize)} cells do not fit into the region: use a larger region, fewer or smaller rooms.`,
      );
    const k = state.cellSizePx;
    const area = normalizeArea(
      [...layout.rooms, ...layout.corridors].map((q) => ({
        outer: [
          { x: q.x * k, y: q.y * k },
          { x: (q.x + q.w) * k, y: q.y * k },
          { x: (q.x + q.w) * k, y: (q.y + q.h) * k },
          { x: q.x * k, y: (q.y + q.h) * k },
        ],
        holes: [],
      })),
    );
    let outcome = addRoomArea(state, { ...p, area });
    if (!p.doors) return outcome;
    layout.mouths.forEach((m, index) => {
      if (!outcome.ok) return;
      const n = String(index + 1);
      const walled = drawWall.apply(
        outcome.state,
        drawWall.params.parse({
          id: `${p.id}-door-wall-${n}`,
          layerId: p.layerId,
          points: [m.a, m.b],
          wall: p.wall,
        }),
      );
      if (!walled.ok) {
        outcome = walled;
        return;
      }
      outcome = placeDoor.apply(
        walled.state,
        placeDoor.params.parse({
          id: `${p.id}-door-${n}`,
          layerId: p.layerId,
          near: { x: (m.a.x + m.b.x) / 2, y: (m.a.y + m.b.y) / 2 },
          width: Math.min(p.corridorWidth, Math.abs(m.b.x - m.a.x) + Math.abs(m.b.y - m.a.y)),
          texture: p.door,
        }),
      );
    });
    if (!outcome.ok) return outcome;
    // One undo step: the layer before → the layer after.
    const after = findLayer(outcome.state, p.layerId);
    return setLayerElements(state, p.layerId, after?.layer.elements ?? found.layer.elements);
  },
});
