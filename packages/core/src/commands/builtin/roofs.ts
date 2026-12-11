/** Phase 15 (ADR-0024): roofs – hip roofs for any outline, gable roofs for rectangles. */
import { growRing, isRectangle, roofGeometry, type Ring } from '@lumencarta/geometry';
import { z } from 'zod';
import { DEFAULT_ROOF, isRoofElement, roofFields, type RoofElement } from '../../elements/roof';
import { findLayer, isIdInUse } from '../../model/queries';
import { idSchema } from '../../model/schema';
import { defineCommand } from '../define';
import { fail } from '../types';
import { setLayerElements } from './layer-diff';
import { shapeArea, shapeSchema, unitSchema } from './rooms';
import { changeElement } from './styles';

/** Why a roof cannot be built over this outline, or null when it can. */
export function roofProblem(
  outline: Ring,
  form: RoofElement['form'],
  overhangPx: number,
): string | null {
  if (form === 'gable' && !isRectangle(outline))
    return 'A gable roof needs a rectangular outline; use form "hip" for other shapes.';
  try {
    roofGeometry(growRing(outline, overhangPx), form);
    return null;
  } catch (error) {
    return `No roof fits this outline: ${error instanceof Error ? error.message : String(error)}`;
  }
}

const STYLE_HELP =
  'style: {"builtin": "roof-red-tiles"} (default), "roof-slate" or "roof-thatch", or a pack style exactly as list_roof_styles gives it ' +
  '({"pack", "folder", "parts": {tiles, edge, ridge, hip}}).';

export const addRoof = defineCommand({
  type: 'roof.add',
  mcpName: 'add_roof',
  title: 'Add roof',
  description:
    "Puts a roof over a building: a shape like add_room (cells by default; one outline without holes, usually the building's outline). " +
    'It is drawn above everything else of its floor. form "hip" (default) slopes up from every side and fits any outline; ' +
    '"gable" has two slopes and a ridge along the longer side and needs a rectangle. ' +
    `${STYLE_HELP} pitch: slope in degrees (15 … 60, default 35); overhang: cells the eaves reach past the outline (0 … 1, default 0.2); ` +
    'shade: how strongly the slopes are lit and darkened by their direction (0 … 1, default 0.5; with set_sun the light comes from the moon or sun). ' +
    'A roof shades its building inside when moon or sun light is on. In the Foundry scene it hides the inside until a token enters.',
  params: z
    .object({
      id: idSchema,
      layerId: idSchema,
      shape: shapeSchema,
      unit: unitSchema,
      form: roofFields.form.default(DEFAULT_ROOF.form),
      style: roofFields.style.default(DEFAULT_ROOF.style),
      pitch: roofFields.pitch.default(DEFAULT_ROOF.pitch),
      overhang: roofFields.overhang.default(DEFAULT_ROOF.overhang),
      shade: roofFields.shade.default(DEFAULT_ROOF.shade),
    })
    .strict(),
  generatedIds: ['id'],
  example: {
    id: 'roof-1',
    layerId: 'id-3',
    shape: { type: 'rectangle', x: 2, y: 2, width: 6, height: 4 },
    form: 'gable',
  },
  apply(state, p) {
    if (!findLayer(state, p.layerId))
      return fail(
        'not_found',
        `No layer with ID "${p.layerId}". Use get_map_state to list layers.`,
      );
    if (isIdInUse(state, p.id))
      return fail('conflict', `ID "${p.id}" is already used in this map.`);
    const area = shapeArea(p.shape, p.unit, state.cellSizePx);
    const outline = area[0]?.outer;
    if (!outline || area.length !== 1 || (area[0]?.holes.length ?? 0) > 0)
      return fail(
        'invalid_params',
        'A roof needs one outline without holes (draw one roof per building).',
      );
    const problem = roofProblem(outline, p.form, p.overhang * state.cellSizePx);
    if (problem) return fail('invalid_params', problem);
    const roof: RoofElement = {
      id: p.id,
      kind: 'roof',
      outline: [...outline],
      form: p.form,
      style: p.style,
      pitch: p.pitch,
      overhang: p.overhang,
      shade: p.shade,
    };
    const layer = findLayer(state, p.layerId)?.layer;
    return setLayerElements(state, p.layerId, [...(layer?.elements ?? []), roof]);
  },
});

export const updateRoof = defineCommand({
  type: 'roof.update',
  mcpName: 'update_roof',
  title: 'Change roof',
  description: `Changes a roof (one undo step): form "hip" or "gable" (gable needs a rectangle), ${STYLE_HELP} pitch, overhang, shade. Leave out what stays the same.`,
  params: z
    .object({
      id: idSchema,
      form: roofFields.form.optional(),
      style: roofFields.style.optional(),
      pitch: roofFields.pitch.optional(),
      overhang: roofFields.overhang.optional(),
      shade: roofFields.shade.optional(),
    })
    .strict(),
  example: { id: 'id-19', pitch: 45, style: { builtin: 'roof-slate' } },
  apply(state, p) {
    return changeElement(state, p.id, 'roof', isRoofElement, (e) => {
      const roof = e as RoofElement;
      const next: RoofElement = {
        ...roof,
        ...(p.form !== undefined && { form: p.form }),
        ...(p.style !== undefined && { style: p.style }),
        ...(p.pitch !== undefined && { pitch: p.pitch }),
        ...(p.overhang !== undefined && { overhang: p.overhang }),
        ...(p.shade !== undefined && { shade: p.shade }),
      };
      return roofProblem(next.outline, next.form, next.overhang * state.cellSizePx) ?? next;
    });
  },
});

export const moveRoof = defineCommand({
  type: 'roof.move',
  mcpName: 'move_roof',
  title: 'Move roof',
  description: 'Moves a roof by dx, dy (cells by default, or pixels with unit "px").',
  params: z
    .object({
      id: idSchema,
      dx: z.number(),
      dy: z.number(),
      unit: z.enum(['cells', 'px']).default('cells'),
    })
    .strict(),
  example: { id: 'id-19', dx: 1, dy: 0 },
  apply(state, p) {
    const k = p.unit === 'cells' ? state.cellSizePx : 1;
    return changeElement(state, p.id, 'roof', isRoofElement, (e) => {
      const roof = e as RoofElement;
      return {
        ...roof,
        outline: roof.outline.map((q) => ({ x: q.x + p.dx * k, y: q.y + p.dy * k })),
      };
    });
  },
});
