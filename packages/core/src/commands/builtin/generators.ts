import {
  normalizeArea,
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
import { addRoomArea } from './rooms';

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
  return normalizeArea(
    normalizeArea(squares).map((poly) => ({
      outer: place(poly.outer),
      holes: poly.holes.map(place),
    })),
  );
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
