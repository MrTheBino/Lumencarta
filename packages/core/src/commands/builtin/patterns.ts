import {
  areaOf,
  areasConnect,
  intersectAreas,
  subtractArea,
  unionAreas,
  type Area,
} from '@lumencarta/geometry';
import { z } from 'zod';
import {
  cleanSurfaceColor,
  COLOR_TEXT,
  surfaceColorSchema,
  type SurfaceColor,
} from '../../elements/surface-color';
import {
  floorEdgeSchema,
  isPatternElement,
  type FloorEdge,
  type PatternElement,
} from '../../elements/pattern';
import { DEFAULT_FLOOR, textureRefSchema } from '../../elements/structure';
import { findLayer, isIdInUse } from '../../model/queries';
import { idSchema } from '../../model/schema';
import type { Element } from '../../model/types';
import { defineCommand } from '../define';
import { fail } from '../types';
import { setLayerElements } from './layer-diff';
import { shapeArea, shapeSchema, unitSchema } from './rooms';

const polygonsOf = (area: Area): PatternElement['polygons'] =>
  area.map((p) => ({ outer: [...p.outer], holes: p.holes.map((h) => [...h]) }));
const EDGE_TEXT =
  'edge: a soft edge {"width": cells (0.05–5), "smoothness": 0–1 (rounder where edges meet), "invert": true (solid at the edge, see-through inside)}; null: hard. ' +
  'It fades inwards, so the floor never covers more than its shape.';

const lookParams = {
  color: surfaceColorSchema.nullable().optional(),
  edge: floorEdgeSchema.extend({ invert: z.boolean().optional() }).nullable().optional(),
};

/** Colour and edge as stored: only what differs from a plain floor. */
function storedLook(
  color: SurfaceColor | null | undefined,
  edge: (Omit<FloorEdge, 'invert'> & { readonly invert?: boolean | undefined }) | null | undefined,
): Pick<PatternElement, 'color' | 'edge'> {
  const clean = cleanSurfaceColor(color);
  return {
    ...(clean && { color: clean }),
    ...(edge && {
      edge: {
        width: edge.width,
        ...((edge.smoothness ?? 0) > 0 && { smoothness: edge.smoothness }),
        ...(edge.invert === true && { invert: true as const }),
      },
    }),
  };
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export const addPattern = defineCommand({
  type: 'pattern.add',
  mcpName: 'paint_floor',
  title: 'Paint floor',
  description:
    'Paints floor without walls in a shape (as in add_room; cells by default): a floor texture (list_wall_styles "floors") filling the area, ' +
    'repeated from the map origin. Floor of the same texture, colours and edge that touches it on the layer merges with it. Use it for floors of hand-drawn walls, ' +
    'courtyards, roads, rugs. erase_floor cuts floor away. ' +
    `${EDGE_TEXT} color: ${COLOR_TEXT}`,
  params: z
    .object({
      id: idSchema,
      layerId: idSchema,
      shape: shapeSchema,
      unit: unitSchema,
      texture: textureRefSchema.default(DEFAULT_FLOOR),
      ...lookParams,
    })
    .strict(),
  generatedIds: ['id'],
  example: {
    id: 'floor-1',
    layerId: 'id-3',
    shape: { type: 'rectangle', x: 12, y: 10, width: 5, height: 3 },
    texture: { builtin: 'floor-wood' },
  },
  apply(state, p) {
    const found = findLayer(state, p.layerId);
    if (!found)
      return fail(
        'not_found',
        `No layer with ID "${p.layerId}". Use get_map_state to list layers.`,
      );
    const added = shapeArea(p.shape, p.unit, state.cellSizePx);
    if (added.length === 0)
      return fail('invalid_params', 'The shape has no area (are its points all on one line?).');
    const look = storedLook(p.color, p.edge);
    const touching = found.layer.elements
      .filter(isPatternElement)
      .filter(
        (e) =>
          same(e.texture, p.texture) &&
          same(storedLook(e.color, e.edge), look) &&
          areasConnect(e.polygons, added),
      );
    const keep = touching[0];
    if (!keep && isIdInUse(state, p.id))
      return fail('conflict', `ID "${p.id}" is already used in this map.`);
    const merged = touching.reduce<Area>((area, e) => unionAreas(area, e.polygons), added);
    const pattern: PatternElement = keep
      ? { ...keep, polygons: polygonsOf(merged) }
      : { id: p.id, kind: 'pattern', polygons: polygonsOf(merged), texture: p.texture, ...look };
    const removed = new Set<Element>(touching);
    const next: Element[] = [];
    for (const e of found.layer.elements) {
      if (e === keep) next.push(pattern);
      else if (!removed.has(e)) next.push(e);
    }
    if (!keep) next.push(pattern);
    return setLayerElements(state, p.layerId, next);
  },
});

export const erasePattern = defineCommand({
  type: 'pattern.subtract',
  mcpName: 'erase_floor',
  title: 'Erase floor',
  description:
    'Cuts a shape out of the painted floor on a layer (any texture; shapes and units as in add_room). Floor that disappears completely is removed. ' +
    'Room floors are not affected (use subtract_room).',
  params: z.object({ layerId: idSchema, shape: shapeSchema, unit: unitSchema }).strict(),
  example: { layerId: 'id-3', shape: { type: 'rectangle', x: 13, y: 10, width: 1, height: 1 } },
  apply(state, p) {
    const found = findLayer(state, p.layerId);
    if (!found)
      return fail(
        'not_found',
        `No layer with ID "${p.layerId}". Use get_map_state to list layers.`,
      );
    const cut = shapeArea(p.shape, p.unit, state.cellSizePx);
    const hit = new Set(
      found.layer.elements
        .filter(isPatternElement)
        .filter((e) => areaOf(intersectAreas(e.polygons, cut)) > 0)
        .map((e) => e.id),
    );
    if (hit.size === 0)
      return fail(
        'not_found',
        'The shape does not overlap any painted floor on this layer; nothing was erased.',
      );
    const next: Element[] = [];
    for (const e of found.layer.elements) {
      if (!hit.has(e.id) || !isPatternElement(e)) {
        next.push(e);
        continue;
      }
      const rest = subtractArea(e.polygons, cut);
      if (rest.length > 0) next.push({ ...e, polygons: polygonsOf(rest) });
    }
    return setLayerElements(state, p.layerId, next);
  },
});

export const setPatternStyle = defineCommand({
  type: 'pattern.setStyle',
  mcpName: 'set_floor_style',
  title: 'Change floor',
  description:
    'Changes painted floor (one undo step): its texture, colours and edge. Leave out what stays the same. ' +
    `${EDGE_TEXT} color: ${COLOR_TEXT}`,
  params: z.object({ id: idSchema, texture: textureRefSchema.optional(), ...lookParams }).strict(),
  example: { id: 'id-14', texture: { builtin: 'floor-flagstone' } },
  apply(state, p) {
    for (const floor of state.floors)
      for (const layer of floor.layers) {
        const e = layer.elements.find((x) => x.id === p.id);
        if (!e) continue;
        if (!isPatternElement(e))
          return fail('invalid_params', `Element "${p.id}" is a ${e.kind}, not painted floor.`);
        const next: PatternElement = {
          id: e.id,
          kind: 'pattern',
          polygons: e.polygons,
          texture: p.texture ?? e.texture,
          ...storedLook(
            p.color === undefined ? e.color : p.color,
            p.edge === undefined ? e.edge : p.edge,
          ),
        };
        if (same(e, next))
          return fail('no_change', 'Nothing changed: the floor already looks like this.');
        return setLayerElements(
          state,
          layer.id,
          layer.elements.map((x) => (x === e ? next : x)),
        );
      }
    return fail(
      'not_found',
      `No painted floor with ID "${p.id}". Use get_map_state to list elements.`,
    );
  },
});
