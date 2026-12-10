import { z } from 'zod';
import { cellCountSchema, cellSizeSchema, nameSchema } from '../../model/schema';
import { defineCommand } from '../define';
import { fail, succeed } from '../types';

export const setMapPacks = defineCommand({
  type: 'map.setPacks',
  mcpName: 'set_map_packs',
  title: 'Choose packs',
  description:
    'Chooses the packs this map uses (pack IDs from list_packs); null: every pack in the pack folder. ' +
    'The editor offers and draws only the chosen packs, and search_assets searches only them. Elements from other packs stay in the map ' +
    'and come back when their pack is chosen again. A new map starts with the packs of the map open before.',
  params: z.object({ packs: z.array(z.string().min(1)).nullable() }).strict(),
  example: { packs: ['FA35OB01', 'mini0001'] },
  apply(state, p) {
    const { packs, ...rest } = state;
    const next = p.packs === null ? rest : { ...rest, packs: [...new Set(p.packs)].sort() };
    return succeed(next, { type: 'map.setPacks', params: { packs: packs ? [...packs] : null } });
  },
});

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
