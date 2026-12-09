import { z } from 'zod';
import { DEFAULT_PATH, type PathElement } from '../../elements/path';
import { pointSchema, textureRefSchema } from '../../elements/structure';
import { findLayer, isIdInUse } from '../../model/queries';
import { idSchema } from '../../model/schema';
import { defineCommand } from '../define';
import { fail } from '../types';
import { patchLayer } from './patch';

export const drawPath = defineCommand({
  type: 'path.draw',
  mcpName: 'draw_path',
  title: 'Draw path',
  description:
    'Draws a path (road, river, trail, cliff edge) along points, open or closed (loop). The path runs as a smooth curve: the points are control points ' +
    '(it passes through the middle of each segment and, when open, through its first and last point), like DungeonDraft paths. ' +
    'texture: a pack path texture (search_assets kind "paths") or built-in path-trail / path-cobble. width: band width (same unit); default the texture\'s own height. ' +
    'Units as in add_room (cells by default).',
  params: z
    .object({
      id: idSchema,
      layerId: idSchema,
      points: z.array(pointSchema).min(2),
      closed: z.boolean().default(false),
      unit: z.enum(['cells', 'px']).default('cells'),
      texture: textureRefSchema.default(DEFAULT_PATH),
      width: z.number().positive().optional(),
      index: z.number().int().min(0).optional(),
    })
    .strict(),
  generatedIds: ['id'],
  example: {
    id: 'path-1',
    layerId: 'id-3',
    points: [
      { x: 1, y: 15 },
      { x: 6, y: 12 },
      { x: 12, y: 16 },
      { x: 18, y: 13 },
    ],
  },
  apply(state, p) {
    const found = findLayer(state, p.layerId);
    if (!found)
      return fail(
        'not_found',
        `No layer with ID "${p.layerId}". Use get_map_state to list layers.`,
      );
    if (isIdInUse(state, p.id))
      return fail('conflict', `ID "${p.id}" is already used in this map.`);
    const k = p.unit === 'cells' ? state.cellSizePx : 1;
    const points = p.points.map((pt) => ({ x: pt.x * k, y: pt.y * k }));
    if (new Set(points.map((pt) => `${String(pt.x)},${String(pt.y)}`)).size < 2)
      return fail('invalid_params', 'A path needs at least two different points.');
    if (p.closed && points.length < 3)
      return fail('invalid_params', 'A closed path needs at least three points.');
    const path: PathElement = {
      id: p.id,
      kind: 'path',
      points,
      closed: p.closed,
      texture: p.texture,
      width: p.width === undefined ? null : p.width * k,
    };
    const index = Math.min(p.index ?? found.layer.elements.length, found.layer.elements.length);
    return patchLayer(state, p.layerId, [], [{ index, element: path }]);
  },
});
