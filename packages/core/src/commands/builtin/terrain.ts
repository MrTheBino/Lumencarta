import { z } from 'zod';
import {
  DEFAULT_TERRAIN_SLOTS,
  isTerrainElement,
  type SlotNumber,
  type TerrainElement,
} from '../../elements/terrain';
import { cleanSurfaceColor, COLOR_TEXT, surfaceColorSchema } from '../../elements/surface-color';
import { deepEqual } from '../../util/equal';
import { isRoomElement, pointSchema, textureRefSchema } from '../../elements/structure';
import { findLayer, isIdInUse } from '../../model/queries';
import { idSchema } from '../../model/schema';
import type { MapState } from '../../model/types';
import { fillArea, paintStroke } from '../../terrain/brush';
import { SplatRaster } from '../../terrain/raster';
import { defineCommand } from '../define';
import { fail, type CommandOutcome } from '../types';
import { patchLayer } from './patch';
import { shapeArea, shapeSchema } from './rooms';

const unitSchema = z.enum(['cells', 'px']).default('cells');
/** Slots are numbered 1–8 for people and Claude; slot 1 is the base texture. */
const slotSchema = z.number().int().min(1).max(8);
const fraction = z.number().min(0).max(1);

/** Deterministic seed from the stroke's points, so equal strokes give equal results. */
function seedOf(points: readonly { x: number; y: number }[]): number {
  let h = 2166136261;
  for (const p of points) {
    for (const v of [p.x, p.y]) {
      h ^= Math.round(v * 16);
      h = Math.imul(h, 16777619);
    }
  }
  return h >>> 0;
}

/**
 * Runs `change` on the terrain of a layer (creating it if needed) and returns the command outcome
 * whose inverse restores the previous element exactly.
 */
function changeTerrain(
  state: MapState,
  layerId: string,
  newId: string,
  slot: number | null,
  change: (raster: SplatRaster, terrain: TerrainElement) => number,
): CommandOutcome {
  const found = findLayer(state, layerId);
  if (!found)
    return fail('not_found', `No layer with ID "${layerId}". Use get_map_state to list layers.`);
  const index = found.layer.elements.findIndex(isTerrainElement);
  const existing = found.layer.elements[index];
  if (!existing && isIdInUse(state, newId))
    return fail('conflict', `ID "${newId}" is already used in this map.`);
  const terrain: TerrainElement =
    existing && isTerrainElement(existing)
      ? existing
      : { id: newId, kind: 'terrain', slots: [...DEFAULT_TERRAIN_SLOTS], tiles: {} };
  if (slot !== null && slot > terrain.slots.length)
    return fail(
      'invalid_params',
      `Slot ${String(slot)} does not exist: this terrain has ${String(terrain.slots.length)} slots. Use set_terrain_slot to give slot ${String(slot)} a texture first.`,
    );
  const raster = new SplatRaster(
    state.widthCells,
    state.heightCells,
    terrain.slots.length,
    terrain.tiles,
  );
  const changed = change(raster, terrain);
  if (changed === 0)
    return fail('no_change', 'Nothing changed: the area is outside the map or already painted so.');
  const next: TerrainElement = { ...terrain, tiles: raster.toTiles() };
  return existing
    ? patchLayer(state, layerId, [existing.id], [{ index, element: next }])
    : patchLayer(state, layerId, [], [{ index: 0, element: next }]);
}

export const paintTerrain = defineCommand({
  type: 'terrain.paint',
  mcpName: 'paint_terrain',
  title: 'Paint terrain',
  description:
    'Paints one brush stroke of terrain along points (one undo step). The terrain of a layer has 4 (or 8) texture slots; slot 1 is the base, painting slot 1 erases. ' +
    'size is the brush diameter, softness 0 (hard) to 1 (soft edge), opacity 0–1, fray 0–1 (irregular edge). Units as in add_room (cells by default). ' +
    'The first stroke on a layer creates its terrain with built-in dirt, grass, sand and rock (set_terrain_slot changes them).',
  params: z
    .object({
      id: idSchema,
      layerId: idSchema,
      points: z.array(pointSchema).min(1),
      unit: unitSchema,
      slot: slotSchema,
      size: z.number().positive().default(1),
      softness: fraction.default(0.5),
      opacity: fraction.default(1),
      fray: fraction.default(0),
      seed: z.number().int().min(0).optional(),
    })
    .strict(),
  generatedIds: ['id'],
  example: {
    id: 'terrain-1',
    layerId: 'id-3',
    slot: 2,
    points: [
      { x: 2, y: 8 },
      { x: 6, y: 9 },
      { x: 9, y: 12 },
    ],
    size: 2,
    softness: 0.6,
  },
  apply(state, p) {
    const k = p.unit === 'cells' ? state.cellSizePx : 1;
    const points = p.points.map((q) => ({ x: q.x * k, y: q.y * k }));
    return changeTerrain(state, p.layerId, p.id, p.slot, (raster) =>
      paintStroke(raster, state.cellSizePx, {
        points,
        radius: (p.size * k) / 2,
        softness: p.softness,
        opacity: p.opacity,
        fray: p.fray,
        seed: p.seed ?? seedOf(points),
        slot: p.slot - 1,
      }),
    );
  },
});

export const fillTerrain = defineCommand({
  type: 'terrain.fill',
  mcpName: 'fill_terrain',
  title: 'Fill terrain',
  description:
    'Fills an area with a terrain slot (one undo step): a shape (as in add_room) or the floor area of a room (roomId). ' +
    'softEdge fades the fill in over that distance inside the edge (same unit). Slot 1 erases.',
  params: z
    .object({
      id: idSchema,
      layerId: idSchema,
      slot: slotSchema,
      shape: shapeSchema.optional(),
      roomId: idSchema.optional(),
      unit: unitSchema,
      softEdge: z.number().min(0).default(0),
      opacity: fraction.default(1),
    })
    .strict(),
  generatedIds: ['id'],
  example: { id: 'terrain-1', layerId: 'id-3', slot: 3, roomId: 'id-8', softEdge: 0.25 },
  apply(state, p) {
    const k = p.unit === 'cells' ? state.cellSizePx : 1;
    if ((p.shape === undefined) === (p.roomId === undefined))
      return fail('invalid_params', 'Give either shape or roomId, not both.');
    let area;
    if (p.roomId !== undefined) {
      const room = state.floors
        .flatMap((f) => f.layers)
        .flatMap((l) => l.elements)
        .find((e) => e.id === p.roomId);
      if (!room || !isRoomElement(room))
        return fail('not_found', `No room with ID "${p.roomId}". Use get_map_state to find rooms.`);
      area = room.polygons;
    } else {
      area = shapeArea(
        p.shape ?? { type: 'rectangle', x: 0, y: 0, width: 1, height: 1 },
        p.unit,
        state.cellSizePx,
      );
    }
    return changeTerrain(state, p.layerId, p.id, p.slot, (raster) =>
      fillArea(raster, state.cellSizePx, area, p.slot - 1, p.opacity, p.softEdge * k),
    );
  },
});

export const setTerrainSlot = defineCommand({
  type: 'terrain.setSlot',
  mcpName: 'set_terrain_slot',
  title: 'Set terrain texture',
  description:
    'Gives a terrain slot (1–8) a texture: a pack terrain texture (see search_assets with kind "terrain") or a built-in (terrain-dirt, terrain-grass, terrain-sand, terrain-rock). ' +
    'Setting slot 5–8 expands the terrain to 8 slots. Creates the terrain of the layer if it has none. ' +
    `color: ${COLOR_TEXT} Texture and color can be set together or alone; a new texture keeps the slot's color.`,
  params: z
    .object({
      id: idSchema,
      layerId: idSchema,
      slot: slotSchema,
      texture: textureRefSchema.optional(),
      color: surfaceColorSchema.nullable().optional(),
    })
    .strict(),
  generatedIds: ['id'],
  example: {
    id: 'terrain-1',
    layerId: 'id-3',
    slot: 2,
    texture: { pack: 'mini0001', path: 'textures/terrain/moss.png' },
    color: { adjust: { hue: -40, saturation: -0.2 } },
  },
  apply(state, p) {
    const found = findLayer(state, p.layerId);
    if (!found)
      return fail(
        'not_found',
        `No layer with ID "${p.layerId}". Use get_map_state to list layers.`,
      );
    if (p.texture === undefined && p.color === undefined)
      return fail('invalid_params', 'Give a texture, a color or both.');
    const index = found.layer.elements.findIndex(isTerrainElement);
    const existing = found.layer.elements[index];
    if (!existing && isIdInUse(state, p.id))
      return fail('conflict', `ID "${p.id}" is already used in this map.`);
    const terrain: TerrainElement =
      existing && isTerrainElement(existing)
        ? existing
        : { id: p.id, kind: 'terrain', slots: [...DEFAULT_TERRAIN_SLOTS], tiles: {} };
    let slots = [...terrain.slots];
    let tiles = terrain.tiles;
    if (p.slot > 4 && slots.length === 4) {
      // Expanding re-encodes the stored tiles with 8 weights per pixel (new slots start at 0).
      const four = new SplatRaster(state.widthCells, state.heightCells, 4, tiles);
      const eight = new SplatRaster(state.widthCells, state.heightCells, 8, {});
      for (const key of Object.keys(tiles)) {
        const [tx, ty] = key.split(',').map(Number);
        if (tx === undefined || ty === undefined) continue;
        const from = four.tile(tx, ty);
        const to = eight.tile(tx, ty);
        for (let i = 0; i < from.length / 4; i++) {
          to.set(from.subarray(i * 4, i * 4 + 4), i * 8);
          to.fill(0, i * 8 + 4, i * 8 + 8);
        }
        eight.set(tx * 64, ty * 64, eight.get(tx * 64, ty * 64)); // marks the tile changed
      }
      tiles = eight.toTiles();
      slots = [...slots, ...DEFAULT_TERRAIN_SLOTS];
    }
    const current = slots[p.slot - 1];
    const texture = p.texture ?? current ?? { builtin: 'terrain-dirt' };
    const number = String(p.slot) as SlotNumber;
    const { colors: oldColors = {}, ...rest } = terrain;
    const { [number]: oldColor, ...others } = oldColors;
    const color = p.color === undefined ? oldColor : cleanSurfaceColor(p.color);
    if (
      existing &&
      deepEqual(current, texture) &&
      deepEqual(oldColor, color) &&
      tiles === terrain.tiles
    )
      return fail('no_change', `Slot ${number} already looks like this.`);
    slots[p.slot - 1] = texture;
    const colors = color ? { ...others, [number]: color } : others;
    const next: TerrainElement = {
      ...rest,
      slots,
      tiles,
      ...(Object.keys(colors).length > 0 && { colors }),
    };
    return existing
      ? patchLayer(state, p.layerId, [existing.id], [{ index, element: next }])
      : patchLayer(state, p.layerId, [], [{ index: 0, element: next }]);
  },
});
