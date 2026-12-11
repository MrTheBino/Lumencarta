import { areaOf, pointInArea, type Area, type Point } from '@lumencarta/geometry';
import { z } from 'zod';
import { assetFields, opacitySchema, type AssetElement } from '../../elements/asset';
import { pointSchema } from '../../elements/structure';
import { findLayer, isIdInUse } from '../../model/queries';
import { idSchema } from '../../model/schema';
import { seededRandom, seedFrom } from '../../util/random';
import { defineCommand } from '../define';
import { fail } from '../types';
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

export const scatterAssets = defineCommand({
  type: 'assets.scatter',
  mcpName: 'scatter_assets',
  title: 'Scatter objects',
  description:
    'Scatters objects (rocks, plants, rubble) in one undo step: along a brush stroke (points with size = brush diameter) or inside a shape (as in add_room). ' +
    'assets: one or more pack images, picked at random. density: objects per cell; spacing: minimum distance between them (cells). ' +
    'rotation, scale and opacity: random ranges (degrees, factor, 0–1; opacity 1 by default); mirror: randomly mirror half of them. Units as in add_room (cells by default). ' +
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
      seed: z.number().int().min(0).optional(),
    })
    .strict(),
  generatedIds: ['idPrefix'],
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
    for (let attempt = 0; attempt < target * 30 && placed.length < target; attempt++) {
      const q = { x: box.x0 + rnd() * (box.x1 - box.x0), y: box.y0 + rnd() * (box.y1 - box.y0) };
      if (!inside(q)) continue;
      if (placed.some((o) => Math.hypot(o.x - q.x, o.y - q.y) < spacing)) continue;
      placed.push(q);
      const asset = p.assets[Math.floor(rnd() * p.assets.length)] ?? p.assets[0];
      if (!asset) continue;
      const id = `${p.idPrefix}-${String(elements.length + 1)}`;
      if (isIdInUse(state, id)) return fail('conflict', `ID "${id}" is already used in this map.`);
      elements.push({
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
      });
    }
    if (elements.length === 0)
      return fail(
        'no_change',
        'No object fits: the region is too small for the density and spacing.',
      );
    const at = found.layer.elements.length;
    return patchLayer(
      state,
      p.layerId,
      [],
      elements.map((element, i) => ({ index: at + i, element })),
    );
  },
});
