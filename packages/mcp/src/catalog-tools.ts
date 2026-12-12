import {
  ALIGN_MODES,
  alignBox,
  alignMoves,
  BUILTIN_TEXTURES,
  DISTRIBUTE_MODES,
  distributeMoves,
  isAssetElement,
  outerBox,
  STYLE_PRESETS,
  type AlignMode,
  type BoxedElement,
  type DistributeMode,
  type MapState,
} from '@lumencarta/core';
import { ASSET_KINDS } from '@lumencarta/ddpack';
import { z } from 'zod';
import type { CatalogService } from './catalog-service';
import { shortDispatchResult, type SessionCall, type ToolSpec } from './tools';

/** The packs the open map uses; null: all (UI-3). */
export type MapPacks = () => Promise<readonly string[] | null>;

/**
 * MCP tools for the DungeonDraft pack catalog (phase 2). They do not change the map. With
 * `mapPacks` they search only the packs the open map uses (UI-3).
 */
export function catalogTools(
  service: CatalogService,
  mapPacks: MapPacks = () => Promise.resolve(null),
): ToolSpec[] {
  return [
    {
      name: 'list_packs',
      title: 'List packs',
      description:
        'Lists the DungeonDraft packs in the pack folder with ID, name, author, version, asset count and status ' +
        '(loaded, refused because the creator disallows other software, duplicate, error with message), and usedByMap: whether the open map uses the pack ' +
        '(choose the packs with set_map_packs; search_assets searches only those). Use reload after packs were added or removed.\n\nExample: {}',
      inputSchema: z.object({ reload: z.boolean().optional().describe('Re-read the pack folder') }),
      run: async (args) => ({
        ok: true,
        ...(await service.listPacks(args['reload'] === true, await mapPacks())),
      }),
    },
    {
      name: 'search_assets',
      title: 'Search assets',
      description:
        'Searches the assets of the packs the open map uses (all loaded packs unless set_map_packs chose some). Each word of query must start a word of the name or path ("table" finds Table and Tables, not Vegetables; words split at _ / - and camel case); whole-word matches come first. ' +
        'Filter by kind (objects, terrain, walls, portals, paths, lights, …), pack ID, tag or set. ' +
        'Each result has pack and path (use them with place_asset), the image size in pixels and the size on the map in cells at scale 1.\n\n' +
        'Example: {"query":"treasure chest","kind":"objects","limit":5}',
      inputSchema: z.object({
        query: z.string().optional().describe('Words to search for, e.g. "wooden table"'),
        kind: z.enum(ASSET_KINDS).optional().describe('Asset kind (folder in the pack)'),
        pack: z.string().optional().describe('Pack ID from list_packs'),
        tag: z.string().optional().describe('Tag defined by the pack'),
        set: z.string().optional().describe('Set (group of tags) defined by the pack'),
        offset: z.number().int().min(0).optional(),
        limit: z.number().int().min(1).max(100).optional().describe('Default 20'),
      }),
      run: async (args) => ({ ok: true, ...(await service.search(args, await mapPacks())) }),
    },
    {
      name: 'list_wall_styles',
      title: 'List wall and floor styles',
      description:
        'Lists the wall textures and floor textures (tilesets) that add_room, subtract_room and draw_wall accept: ' +
        'built-in defaults ({"builtin": id}) and those from the loaded packs ({"pack": id, "path": path}). ' +
        'Pass a ref as "wall" or "floor"; a room floor may also be a pack pattern (search_assets kind "patterns"). Also lists the built-in door and window textures (pass as "texture" to place_door/place_window); ' +
        'pack doors and windows are found with search_assets kind "portals" (use their sizeInCells.width as width). ' +
        'Also lists the built-in terrain textures (for set_terrain_slot) and path textures (for draw_path); pack ones are found with search_assets kind "terrain" or "paths". ' +
        'Also lists the built-in light textures (texture of add_light). ' +
        'Without packs only the built-ins are listed.\n\nExample: {}',
      inputSchema: z.object({}),
      run: async () => {
        const builtin = (kind: 'wall' | 'floor' | 'portal' | 'terrain' | 'path' | 'light') =>
          BUILTIN_TEXTURES.filter((t) => t.kind === kind).map((t) => ({
            ref: { builtin: t.id },
            title: t.title,
          }));
        let packs: { walls: unknown[]; floors: unknown[] } = { walls: [], floors: [] };
        let note: string | undefined;
        try {
          packs = await service.packStyles(await mapPacks());
        } catch (error) {
          note = error instanceof Error ? error.message : String(error);
        }
        return {
          ok: true,
          walls: [...builtin('wall'), ...packs.walls],
          floors: [...builtin('floor'), ...packs.floors],
          portals: builtin('portal'),
          terrain: builtin('terrain'),
          paths: builtin('path'),
          lights: builtin('light'),
          ...(note !== undefined && { note: `Only built-in styles: ${note}` }),
        };
      },
    },
    {
      name: 'list_roof_styles',
      title: 'List roof styles',
      description:
        'Lists the roof styles for add_roof and update_roof: the built-in ones, then the roof style folders (textures/roofs/<name>/) of the packs the open map uses. ' +
        'Each has style – pass it unchanged as "style" – and for pack styles the parts found (tiles, edge, ridge, hip); a style with missing parts cannot be used.\n\nExample: {}',
      inputSchema: z.object({}),
      run: async () => {
        const builtin = BUILTIN_TEXTURES.filter((t) => t.kind === 'roof').map((t) => ({
          title: t.title,
          style: { builtin: t.id },
        }));
        try {
          const packs = (await service.roofStyles(await mapPacks())).map((r) => {
            const { tiles, edge, ridge, hip } = r.parts;
            const complete = tiles && edge && ridge && hip;
            return {
              ...r,
              ...(complete && {
                style: { pack: r.pack, folder: r.folder, parts: { tiles, edge, ridge, hip } },
              }),
            };
          });
          return { ok: true, roofs: [...builtin, ...packs] };
        } catch (error) {
          return {
            ok: true,
            roofs: builtin,
            note: `Only built-in roof styles: ${error instanceof Error ? error.message : String(error)}`,
          };
        }
      },
    },
    {
      name: 'list_styles',
      title: 'List style presets',
      description:
        'Lists the style presets for apply_style (crypt, tavern, cave, castle): their textures, ambient light and light colour and range (for add_light), ' +
        'and for each search term objects from the loaded packs that fit (pack and path for place_asset; up to perStyle per term). ' +
        'Without packs the object lists are empty and a note says so.\n\nExample: {"style":"crypt","perTerm":3}',
      inputSchema: z.object({
        style: z
          .enum(STYLE_PRESETS.map((p) => p.id) as [string, ...string[]])
          .optional()
          .describe('Only this preset'),
        perTerm: z
          .number()
          .int()
          .min(0)
          .max(10)
          .optional()
          .describe('Objects per search term (default 3)'),
      }),
      run: async (args) => {
        const perTerm = typeof args['perTerm'] === 'number' ? args['perTerm'] : 3;
        let note: string | undefined;
        const presets = STYLE_PRESETS.filter(
          (p) => args['style'] === undefined || p.id === args['style'],
        );
        const styles = [];
        for (const preset of presets) {
          const objects: Record<string, { pack: string; path: string; name: string }[]> = {};
          for (const term of preset.objects) {
            if (perTerm === 0 || note !== undefined) {
              objects[term] = [];
              continue;
            }
            try {
              const found = await service.search(
                { query: term, kind: 'objects', limit: perTerm },
                await mapPacks(),
              );
              objects[term] = found.items.map((i) => ({
                pack: i.pack,
                path: i.path,
                name: i.name,
              }));
            } catch (error) {
              note = `No objects: ${error instanceof Error ? error.message : String(error)}`;
              objects[term] = [];
            }
          }
          styles.push({ ...preset, objects });
        }
        return { ok: true, styles, ...(note !== undefined && { note }) };
      },
    },
    {
      name: 'align_elements',
      title: 'Align objects and lights',
      description:
        'Aligns or evenly spreads objects and lights in one undo step. ids: the elements (get_map_state). ' +
        'align: "left", "center", "right" (they share a vertical line), "top", "middle" or "bottom" (they share a horizontal line). ' +
        'to: "first" (default: the first ID stays and the others go to its edge or centre) or "selection" (the outer edges of all of them). ' +
        'Or distribute: "horizontal" or "vertical" makes the gaps equal; the outermost stay; at least three elements. ' +
        'Objects count with their drawn size, also when turned; lights with their centre. Use move_elements to move by a distance.\n\n' +
        'Example: {"ids":["id-7","id-15"],"align":"middle"}',
      inputSchema: z.object({
        ids: z.array(z.string()).min(2).describe('Objects and lights; the first is the reference'),
        align: z.enum(ALIGN_MODES).optional(),
        distribute: z.enum(DISTRIBUTE_MODES).optional(),
        to: z.enum(['first', 'selection']).optional().describe('Default "first"'),
      }),
      run: (args, call) => alignElements(service, args, call),
    },
  ];
}

const refuse = (code: string, message: string) => ({ ok: false, error: { code, message } });

async function alignElements(
  service: CatalogService,
  args: Record<string, unknown>,
  call: SessionCall,
): Promise<unknown> {
  const ids = args['ids'] as string[];
  const align = args['align'] as AlignMode | undefined;
  const distribute = args['distribute'] as DistributeMode | undefined;
  if ((align === undefined) === (distribute === undefined))
    return refuse('invalid_params', 'Give either align or distribute.');
  if (distribute !== undefined && ids.length < 3)
    return refuse('invalid_params', 'Spreading evenly needs at least three elements.');
  const answer = (await call({ op: 'getState' })) as { ok: boolean; map: MapState };
  if (!answer.ok) return answer;
  const all = new Map(
    answer.map.floors.flatMap((f) => f.layers.flatMap((l) => l.elements)).map((e) => [e.id, e]),
  );
  const missing = ids.find((id) => !all.has(id));
  if (missing !== undefined)
    return refuse('not_found', `No element with ID "${missing}". Use get_map_state to list them.`);
  const elements = ids.flatMap((id) => {
    const e = all.get(id);
    return e ? [e] : [];
  });
  const assets = elements.filter(isAssetElement);
  const sizes = assets.length > 0 ? await service.imageSizes(assets) : new Map();
  const unknown = assets.find((a) => !sizes.has(`${a.pack}\0${a.path}`));
  if (unknown)
    return refuse(
      'not_found',
      `The size of "${unknown.path}" (pack ${unknown.pack}) is not known: the pack is not loaded. Use list_packs.`,
    );
  const boxes: BoxedElement[] = [];
  for (const e of elements) {
    const box = alignBox(
      e,
      answer.map.cellSizePx,
      (a) => sizes.get(`${a.pack}\0${a.path}`) as { width: number; height: number } | undefined,
    );
    if (!box)
      return refuse('invalid_params', `"${e.id}" is a ${e.kind}: only objects and lights align.`);
    boxes.push(box);
  }
  const [first] = boxes;
  if (!first) return refuse('invalid_params', 'No elements given.');
  const moves =
    align !== undefined
      ? alignMoves(boxes, align, args['to'] === 'selection' ? outerBox(boxes) : first)
      : distributeMoves(boxes, distribute ?? 'horizontal');
  if (moves.length === 0) return refuse('no_change', 'Nothing changed: they are already in place.');
  return shortDispatchResult(
    await call({
      op: 'dispatch',
      invocation: { type: 'elements.move', params: { unit: 'px', moves } },
    }),
  );
}
