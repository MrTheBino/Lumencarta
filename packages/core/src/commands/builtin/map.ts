import { z } from 'zod';
import { cellCountSchema, cellSizeSchema, nameSchema } from '../../model/schema';
import { defineCommand } from '../define';
import { fail, succeed } from '../types';

export const setMapProperties = defineCommand({
  type: 'map.setProperties',
  mcpName: 'set_map_properties',
  title: 'Change map properties',
  description:
    'Changes the map name, its size in grid cells and/or the pixels per grid cell. ' +
    'Give only the properties to change.',
  params: z
    .object({
      name: nameSchema.optional(),
      widthCells: cellCountSchema.optional(),
      heightCells: cellCountSchema.optional(),
      cellSizePx: cellSizeSchema.optional(),
    })
    .strict(),
  example: { name: 'Crypt of the Lantern King', widthCells: 40 },
  apply(state, params) {
    if (Object.values(params).every((v) => v === undefined)) {
      return fail(
        'invalid_params',
        'Give at least one of name, widthCells, heightCells or cellSizePx.',
      );
    }
    const next = {
      ...state,
      name: params.name ?? state.name,
      widthCells: params.widthCells ?? state.widthCells,
      heightCells: params.heightCells ?? state.heightCells,
      cellSizePx: params.cellSizePx ?? state.cellSizePx,
    };
    return succeed(next, {
      type: 'map.setProperties',
      params: {
        name: state.name,
        widthCells: state.widthCells,
        heightCells: state.heightCells,
        cellSizePx: state.cellSizePx,
      },
    });
  },
});
