import {
  areaOf,
  ObstacleIndex,
  pointInArea,
  ringsOf,
  type Area,
  type Obstacle,
  type Point,
  type TurnedBox,
} from '@lumencarta/geometry';
import { z } from 'zod';
import {
  assetFields,
  assetPixelScale,
  opacitySchema,
  type AssetElement,
} from '../../elements/asset';
import { footprint, FOOTPRINT_KINDS, type ImageSizeOf } from '../../elements/footprint';
import { pointSchema } from '../../elements/structure';
import { findLayer, isIdInUse } from '../../model/queries';
import { idSchema } from '../../model/schema';
import type { Floor, MapState } from '../../model/types';
import { seededRandom, seedFrom } from '../../util/random';
import { defineCommand } from '../define';
import { fail, type CommandOutcome } from '../types';
import { patchLayer } from './patch';
import { shapeArea, shapeSchema, unitSchema } from './rooms';

/** Upper bound per command, so one stroke cannot freeze the editor. */
export const SCATTER_MAX = 2000;

const rangeSchema = z.object({ min: z.number(), max: z.number() }).strict();

/**
 * A scattered object's opacity from its range (UI-25). Draws a random number only for a real
 * range, so scatters without opacity give the same objects as before.
 */
function opacityOf(range: { min: number; max: number }, rnd: () => number): { opacity?: number } {
  const value = range.min === range.max ? range.min : range.min + rnd() * (range.max - range.min);
  return value < 1 ? { opacity: value } : {};
}

/** Distance from p to the polyline (a point for one point). */
function distanceToStroke(points: readonly Point[], p: Point): number {
  let best = Infinity;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[i + 1] ?? a;
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy));
    if (points.length === 1) break;
  }
  return best;
}

/** What scattered objects keep away from (Q-152). */
const avoidSchema = z
  .object({
    /** Elements of the same floor by ID. */
    elements: z.array(idSchema).optional(),
    /** Every element of these kinds on the visible layers of the same floor. */
    kinds: z.array(z.enum(FOOTPRINT_KINDS)).optional(),
    shapes: z.array(shapeSchema).optional(),
    lines: z
      .array(
        z.object({ points: z.array(pointSchema).min(1), distance: z.number().min(0) }).strict(),
      )
      .optional(),
    distance: z.number().min(0).default(0),
  })
  .strict();
type Avoid = z.output<typeof avoidSchema>;

const imageSizesSchema = z.array(
  z
    .object({
      pack: assetFields.pack,
      path: assetFields.path,
      width: z.number().positive(),
      height: z.number().positive(),
    })
    .strict(),
);

const sizeLookup = (sizes: z.output<typeof imageSizesSchema>): ImageSizeOf => {
  const byKey = new Map(sizes.map((s) => [`${s.pack}\0${s.path}`, s]));
  return (ref) => byKey.get(`${ref.pack}\0${ref.path}`);
};

/** The obstacles of `avoid`, or why they cannot be taken. */
function obstaclesOf(
  map: MapState,
  floor: Floor,
  avoid: Avoid,
  unit: 'cells' | 'px',
  sizeOf: ImageSizeOf,
): Obstacle[] | CommandOutcome {
  const k = unit === 'cells' ? map.cellSizePx : 1;
  const out: Obstacle[] = [];
  const kinds = new Set<string>(avoid.kinds ?? []);
  for (const layer of floor.layers) {
    if (!layer.visible) continue;
    for (const e of layer.elements) {
      // Walls are those of rooms too, so an object inside a room can keep off its walls alone.
      const walls = e.kind === 'room' && !kinds.has('room') && kinds.has('wall');
      if (!kinds.has(e.kind) && !walls) continue;
      const taken = footprint(e, map.cellSizePx, sizeOf, walls);
      if (taken) out.push(taken);
    }
  }
  for (const id of avoid.elements ?? []) {
    const element = floor.layers.flatMap((l) => l.elements).find((e) => e.id === id);
    if (!element)
      return fail(
        'not_found',
        `avoid: no element "${id}" on this floor. Use get_map_state to list its elements.`,
      );
    const taken = footprint(element, map.cellSizePx, sizeOf);
    if (!taken)
      return fail(
        'invalid_params',
        `avoid: "${id}" is a ${element.kind}, which takes up no ground. Possible: ${FOOTPRINT_KINDS.join(', ')}.`,
      );
    out.push(taken);
  }
  for (const shape of avoid.shapes ?? []) {
    const area = shapeArea(shape, unit, map.cellSizePx);
    out.push({
      lines: ringsOf(area).map((points) => ({ points, closed: true })),
      radius: 0,
      area,
    });
  }
  for (const line of avoid.lines ?? [])
    out.push({
      lines: [{ points: line.points.map((q) => ({ x: q.x * k, y: q.y * k })), closed: false }],
      radius: line.distance * k,
    });
  return out;
}

/** Share of a region that is free, from a grid of points in its box. */
function freeShare(
  box: { x0: number; y0: number; x1: number; y1: number },
  inside: (p: Point) => boolean,
  free: (p: Point) => boolean,
): { region: number; free: number } {
  const n = 64;
  let region = 0;
  let open = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const p = {
        x: box.x0 + ((i + 0.5) / n) * (box.x1 - box.x0),
        y: box.y0 + ((j + 0.5) / n) * (box.y1 - box.y0),
      };
      if (!inside(p)) continue;
      region++;
      if (free(p)) open++;
    }
  return { region: region / (n * n), free: region === 0 ? 0 : open / region };
}

/** At most this many tries per call, however little of the region is free. */
const MAX_TRIES = 300_000;

export const scatterAssets = defineCommand({
  type: 'assets.scatter',
  mcpName: 'scatter_assets',
  title: 'Scatter objects',
  description:
    'Scatters objects (rocks, plants, rubble) in one undo step: along a brush stroke (points with size = brush diameter) or inside a shape (as in add_room). ' +
    'assets: one or more pack images, picked at random. density: objects per cell; spacing: minimum distance between them (cells). ' +
    'rotation, scale and opacity: random ranges (degrees, factor, 0–1; opacity 1 by default); mirror: randomly mirror half of them. Units as in add_room (cells by default). ' +
    'avoid keeps the objects off things, with their whole image: kinds (every path, wall, room, pattern, water, roof, opening, connection or asset on the visible layers of the floor; "wall" also means the walls of rooms), elements (IDs), ' +
    'shapes (as in add_room), lines ({points, distance}), and distance: how far to stay away from all of them. The density then counts for the free part. notes say when fewer objects fit. ' +
    `The same seed gives the same result. At most ${String(SCATTER_MAX)} objects per call.`,
  params: z
    .object({
      idPrefix: idSchema,
      layerId: idSchema,
      assets: z.array(z.object({ pack: assetFields.pack, path: assetFields.path }).strict()).min(1),
      points: z.array(pointSchema).min(1).optional(),
      size: z.number().positive().default(2),
      shape: shapeSchema.optional(),
      unit: unitSchema,
      density: z.number().positive().max(64).default(1),
      spacing: z.number().min(0).default(0.3),
      rotation: rangeSchema.default({ min: 0, max: 360 }),
      scale: rangeSchema.default({ min: 0.8, max: 1.2 }),
      opacity: z
        .object({ min: opacitySchema, max: opacitySchema })
        .strict()
        .default({ min: 1, max: 1 }),
      mirror: z.boolean().default(false),
      avoid: avoidSchema.optional(),
      /** Sizes of pack images, so `avoid` knows how much room they take; from the host. */
      imageSizes: imageSizesSchema.optional(),
      seed: z.number().int().min(0).optional(),
    })
    .strict(),
  generatedIds: ['idPrefix'],
  hostParams: ['imageSizes'],
  example: {
    idPrefix: 'rocks-1',
    layerId: 'id-4',
    assets: [{ pack: 'mini0001', path: 'textures/objects/crate_1x1.png' }],
    points: [
      { x: 14, y: 3 },
      { x: 18, y: 6 },
    ],
    size: 2,
    density: 0.8,
    avoid: { kinds: ['path', 'water', 'room'], distance: 0.25 },
  },
  apply(state, p) {
    const found = findLayer(state, p.layerId);
    if (!found)
      return fail(
        'not_found',
        `No layer with ID "${p.layerId}". Use get_map_state to list layers.`,
      );
    if ((p.points === undefined) === (p.shape === undefined))
      return fail('invalid_params', 'Give either points (a brush stroke) or shape, not both.');
    if (p.scale.min > p.scale.max || p.rotation.min > p.rotation.max)
      return fail('invalid_params', 'Each range needs min ≤ max.');
    if (p.scale.min < 0.05 || p.scale.max > 20)
      return fail('invalid_params', 'Scale must stay between 0.05 and 20.');
    const cell = state.cellSizePx;
    const k = p.unit === 'cells' ? cell : 1;
    const radius = (p.size * k) / 2;
    const stroke = p.points?.map((q) => ({ x: q.x * k, y: q.y * k }));
    const area: Area | null = p.shape ? shapeArea(p.shape, p.unit, cell) : null;
    // Bounding box and size of the region in cells².
    let box: { x0: number; y0: number; x1: number; y1: number };
    let regionCells: number;
    let inside: (q: Point) => boolean;
    if (stroke) {
      const xs = stroke.map((q) => q.x);
      const ys = stroke.map((q) => q.y);
      box = {
        x0: Math.min(...xs) - radius,
        y0: Math.min(...ys) - radius,
        x1: Math.max(...xs) + radius,
        y1: Math.max(...ys) + radius,
      };
      let length = 0;
      for (let i = 1; i < stroke.length; i++) {
        const a = stroke[i - 1];
        const b = stroke[i];
        if (a && b) length += Math.hypot(b.x - a.x, b.y - a.y);
      }
      regionCells = (2 * radius * length + Math.PI * radius * radius) / (cell * cell);
      inside = (q) => distanceToStroke(stroke, q) <= radius;
    } else if (area && area.length > 0) {
      const pts = area.flatMap((poly) => poly.outer);
      box = {
        x0: Math.min(...pts.map((q) => q.x)),
        y0: Math.min(...pts.map((q) => q.y)),
        x1: Math.max(...pts.map((q) => q.x)),
        y1: Math.max(...pts.map((q) => q.y)),
      };
      regionCells = areaOf(area) / (cell * cell);
      inside = (q) => pointInArea(area, q);
    } else {
      return fail('invalid_params', 'The shape has no area.');
    }
    const sizeOf = sizeLookup(p.imageSizes ?? []);
    let keepOff: ObstacleIndex | null = null;
    let tries = 1;
    if (p.avoid) {
      const obstacles = obstaclesOf(state, found.floor, p.avoid, p.unit, sizeOf);
      if ('ok' in obstacles) return obstacles;
      const index = new ObstacleIndex(obstacles, p.avoid.distance * k, cell);
      keepOff = index;
      const point = { width: 0, height: 0, rotation: 0 };
      const share = freeShare(box, inside, (q) => !index.touches({ ...q, ...point }));
      regionCells *= share.free;
      tries = 1 / Math.max(0.01, share.free * share.region);
    }
    const target = Math.round(regionCells * p.density);
    if (target > SCATTER_MAX)
      return fail(
        'invalid_params',
        `That would place ${String(target)} objects; at most ${String(SCATTER_MAX)} per call. Lower the density or scatter in parts.`,
      );
    const seed =
      p.seed ??
      seedFrom([
        ...(stroke ?? []).flatMap((q) => [q.x, q.y]),
        box.x0,
        box.y0,
        box.x1,
        box.y1,
        p.density,
      ]);
    const rnd = seededRandom(seed);
    const spacing = p.spacing * k;
    const placed: Point[] = [];
    const elements: AssetElement[] = [];
    const limit = keepOff ? Math.min(MAX_TRIES, target * 30 * tries) : target * 30;
    for (let attempt = 0; attempt < limit && placed.length < target; attempt++) {
      const q = { x: box.x0 + rnd() * (box.x1 - box.x0), y: box.y0 + rnd() * (box.y1 - box.y0) };
      if (!inside(q)) continue;
      if (placed.some((o) => Math.hypot(o.x - q.x, o.y - q.y) < spacing)) continue;
      if (!keepOff) placed.push(q);
      const asset = p.assets[Math.floor(rnd() * p.assets.length)] ?? p.assets[0];
      if (!asset) continue;
      const id = `${p.idPrefix}-${String(elements.length + 1)}`;
      const element: AssetElement = {
        id,
        kind: 'asset',
        pack: asset.pack,
        path: asset.path,
        x: q.x,
        y: q.y,
        rotation: p.rotation.min + rnd() * (p.rotation.max - p.rotation.min),
        scale: p.scale.min + rnd() * (p.scale.max - p.scale.min),
        mirror: p.mirror ? rnd() < 0.5 : false,
        tint: null,
        shadow: 'default',
        ...opacityOf(p.opacity, rnd),
      };
      if (keepOff) {
        if (keepOff.touches(imageBox(element, cell, sizeOf))) continue;
        placed.push(q);
      }
      if (isIdInUse(state, id)) return fail('conflict', `ID "${id}" is already used in this map.`);
      elements.push(element);
    }
    if (elements.length === 0)
      return fail(
        'no_change',
        keepOff
          ? 'No object fits: the region is too small for the density and spacing, or nothing of it is free.'
          : 'No object fits: the region is too small for the density and spacing.',
      );
    const at = found.layer.elements.length;
    const outcome = patchLayer(
      state,
      p.layerId,
      [],
      elements.map((element, i) => ({ index: at + i, element })),
    );
    if (!outcome.ok) return outcome;
    const notes: string[] = [];
    if (elements.length < target)
      notes.push(
        `Placed ${String(elements.length)} of ${String(target)} objects: no more fit with this density and spacing.`,
      );
    const unknown = p.avoid ? p.assets.filter((a) => !sizeOf(a)).map((a) => a.path) : [];
    if (unknown.length > 0)
      notes.push(
        `The image size of ${unknown.join(', ')} is not known; only the centres of these objects keep off.`,
      );
    return notes.length > 0 ? { ...outcome, notes } : outcome;
  },
});

/** The box an object's image covers; its centre alone when the image's size is not known. */
function imageBox(asset: AssetElement, cellSizePx: number, sizeOf: ImageSizeOf): TurnedBox {
  const size = sizeOf(asset) ?? { width: 0, height: 0 };
  const k = assetPixelScale(cellSizePx, asset.scale);
  return {
    x: asset.x,
    y: asset.y,
    width: size.width * k,
    height: size.height * k,
    rotation: asset.rotation,
  };
}
