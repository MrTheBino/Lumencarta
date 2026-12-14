import {
  createExampleMap,
  DEFAULT_WEBP_QUALITY,
  webpQualitySchema,
  type ExtensionRegistry,
  type SessionRequest,
} from '@lumencarta/core';
import { z } from 'zod';

/** Sends one session request to wherever the map lives (headless session or the running app). */
export type SessionCall = (request: SessionRequest) => Promise<unknown>;

export interface ToolSpec {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: z.ZodObject;
  /** Runs the tool. Map tools go through `call` (live app or headless session). */
  run(args: Record<string, unknown>, call: SessionCall): Promise<unknown>;
}

/** A tool that is one session request; `shape` trims the answer for Claude. */
function sessionTool(
  spec: Omit<ToolSpec, 'run'> & {
    readonly toRequest: (args: Record<string, unknown>) => SessionRequest;
    readonly shape?: (result: unknown, args: Record<string, unknown>) => unknown;
  },
): ToolSpec {
  const { toRequest, shape, ...rest } = spec;
  return {
    ...rest,
    run: async (args, call) => {
      const result = await call(toRequest(args));
      return shape ? shape(result, args) : result;
    },
  };
}

type Json = Record<string, unknown>;
const isJson = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The history without the full lists of steps. */
function shortHistory(history: unknown): unknown {
  if (!isJson(history)) return history;
  return Object.fromEntries(
    Object.entries(history).filter(([k]) => k !== 'undoSteps' && k !== 'redoSteps'),
  );
}

/** The map's frame: size, floors and layers with how many elements they hold. */
export function mapOutline(map: unknown): unknown {
  if (!isJson(map) || !Array.isArray(map['floors'])) return map;
  return {
    id: map['id'],
    name: map['name'],
    widthCells: map['widthCells'],
    heightCells: map['heightCells'],
    cellSizePx: map['cellSizePx'],
    floors: (map['floors'] as Json[]).map((f) => ({
      id: f['id'],
      name: f['name'],
      layers: ((f['layers'] ?? []) as Json[]).map((l) => ({
        id: l['id'],
        name: l['name'],
        elements: Array.isArray(l['elements']) ? l['elements'].length : 0,
      })),
    })),
  };
}

/**
 * After a command (report of 2026-12-10: answers with the whole map made many edits expensive):
 * the result, the undo step, the IDs generated for it and notes – no map.
 */
export function shortDispatchResult(result: unknown): unknown {
  if (!isJson(result) || result['ok'] !== true) return result;
  const history = isJson(result['history']) ? result['history'] : {};
  return {
    ok: true,
    step: history['undoLabel'],
    ...(result['generated'] !== undefined && { generated: result['generated'] }),
    ...(result['notes'] !== undefined && { notes: result['notes'] }),
    unsaved: history['isDirty'],
  };
}

/** Session answers (create, open, undo, …): the map's outline instead of the whole map. */
export function shortSessionResult(result: unknown): unknown {
  if (!isJson(result) || result['ok'] !== true) return result;
  return {
    ...result,
    ...('map' in result && { map: mapOutline(result['map']) }),
    ...('history' in result && { history: shortHistory(result['history']) }),
  };
}

/**
 * The map for get_map_state, optionally one floor or one layer; terrain tiles (packed image data,
 * of no use to read) are replaced by their number unless asked for.
 */
export function mapForState(
  result: unknown,
  args: { floorId?: unknown; layerId?: unknown; terrainData?: unknown },
): unknown {
  const name = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));
  if (!isJson(result) || result['ok'] !== true || !isJson(result['map'])) return result;
  const map = result['map'];
  const floors = ((map['floors'] ?? []) as Json[])
    .filter((f) => args.floorId === undefined || f['id'] === args.floorId)
    .map((f) => ({
      ...f,
      layers: ((f['layers'] ?? []) as Json[])
        .filter((l) => args.layerId === undefined || l['id'] === args.layerId)
        .map((l) => ({
          ...l,
          elements: ((l['elements'] ?? []) as Json[]).map((e) => {
            if (e['kind'] !== 'terrain' || args.terrainData === true || !isJson(e['tiles']))
              return e;
            const { tiles, ...rest } = e;
            return { ...rest, tileCount: Object.keys(tiles).length };
          }),
        })),
    }))
    .filter((f) => args.layerId === undefined || f.layers.length > 0);
  if (floors.length === 0 && (args.floorId !== undefined || args.layerId !== undefined))
    return {
      ok: false,
      error: {
        code: 'not_found',
        message: `No ${args.layerId !== undefined ? `layer "${name(args.layerId)}"` : `floor "${name(args.floorId)}"`}. Call get_map_state without floorId and layerId to list them.`,
      },
    };
  return { ...result, map: { ...map, floors } };
}

const RESULT_NOTE =
  'Returns ok, the undo step, generated IDs and notes, not the map: call get_map_state to see it.';

const EXAMPLE_NOTE =
  'IDs in the example refer to an example map; call get_map_state to get the real IDs of the open map.';

/** One MCP tool per public command (CLAUDE.md: every command is an MCP tool). */
export function commandTools(
  registry: ExtensionRegistry,
  resolvePath: (path: string) => string = (path) => path,
): ToolSpec[] {
  const commands = registry.commands.list().filter((c) => !c.internal);
  return commands
    .map((command) => {
      const schema = command.params;
      if (!(schema instanceof z.ZodObject)) {
        throw new Error(
          `Command "${command.type}" must use an object schema to become an MCP tool.`,
        );
      }
      // Generated-ID parameters become optional for MCP callers; the session fills them in.
      const optionalIds = Object.fromEntries(
        command.generatedIds.map((key) => {
          const shape: Record<string, unknown> = schema.shape;
          const field = shape[key];
          if (!(field instanceof z.ZodType)) {
            throw new Error(
              `Command "${command.type}" declares generated ID "${key}" but has no such parameter.`,
            );
          }
          return [key, field.optional()];
        }),
      );
      const hidden = (command.hostParams ?? []).map((key) => [key, true] as const);
      const inputSchema = schema.extend(optionalIds).omit(Object.fromEntries(hidden));
      const generatedNote =
        command.generatedIds.length > 0
          ? ` Leave out ${command.generatedIds.map((k) => `\`${k}\``).join(', ')} to get new IDs generated; they are returned in \`generated\`.`
          : '';
      return sessionTool({
        name: command.mcpName,
        title: command.title,
        description: `${command.description}${generatedNote}\n\nExample: ${JSON.stringify(command.example)}\n${EXAMPLE_NOTE}\nThe change is one undo step, shared with the editor's history. ${RESULT_NOTE}`,
        inputSchema,
        toRequest: (args) => ({ op: 'dispatch', invocation: { type: command.type, params: args } }),
        shape: shortDispatchResult,
      });
    })
    .map((tool, i) => absolutePaths(tool, commands[i]?.filePaths ?? [], resolvePath));
}

/** The tool with the given file path arguments made absolute (the app has another folder). */
function absolutePaths(
  tool: ToolSpec,
  names: readonly string[],
  resolvePath: (path: string) => string,
): ToolSpec {
  if (names.length === 0) return tool;
  return {
    ...tool,
    run: (args, call) =>
      tool.run(
        Object.fromEntries(
          Object.entries(args).map(([k, v]) => [
            k,
            names.includes(k) && typeof v === 'string' ? resolvePath(v) : v,
          ]),
        ),
        call,
      ),
  };
}

/**
 * One MCP tool per plugin command and exporter (ADR-0019). Commands are dispatched like built-in
 * ones (in live mode the app runs the same plugin); exporters write a file.
 */
export function pluginTools(
  registry: ExtensionRegistry,
  resolvePath: (path: string) => string,
): ToolSpec[] {
  const commands = registry.pluginCommands.list().map((command) =>
    sessionTool({
      name: command.mcpName,
      title: command.title,
      description: `${command.description}\n\nExample: ${JSON.stringify(command.example)}\n(Plugin "${command.pluginId}"; runs in a sandbox.) The change is one undo step, shared with the editor's history. ${RESULT_NOTE}`,
      inputSchema: command.params,
      toRequest: (args) => ({ op: 'dispatch', invocation: { type: command.type, params: args } }),
      shape: shortDispatchResult,
    }),
  );
  const exporters = registry.pluginExporters.list().map((exporter) => {
    const example = { path: `exports/map.${exporter.fileExtension}`, ...exporter.example };
    return sessionTool({
      name: exporter.mcpName,
      title: exporter.title,
      description: `${exporter.description} Writes a .${exporter.fileExtension} file to path.\n\nExample: ${JSON.stringify(example)}\n(Plugin "${exporter.pluginId}"; runs in a sandbox.)`,
      inputSchema: exporter.params.extend({
        path: z.string().min(1).describe(`Output file, ending in .${exporter.fileExtension}`),
      }),
      toRequest: ({ path, ...params }) => ({
        op: 'pluginExport',
        type: exporter.type,
        params,
        path: resolvePath(String(path)),
      }),
    });
  });
  return [...commands, ...exporters];
}

/** Reports the installed plugins, their tools, permissions and load errors. */
export function listPluginsTool(
  report: () => Promise<{ readonly dir: string; readonly plugins: readonly unknown[] }>,
): ToolSpec {
  return {
    name: 'list_plugins',
    title: 'List plugins',
    description:
      'Lists the installed plugins (folder, id, version, the MCP tools they add, the permissions they ask for and which the user granted) and why a plugin could not be loaded. ' +
      'Plugins are loaded when the server starts; after installing one, restart the MCP server. Permissions are granted by the user in the app under Plugins.\n\nExample: {}',
    inputSchema: z.object({}),
    run: async () => ({ ok: true, ...(await report()) }),
  };
}

const EXAMPLE_MAP_SUMMARY = (() => {
  const map = createExampleMap();
  return map.floors
    .map(
      (f) =>
        `${f.id} "${f.name}" (layers ${f.layers.map((l) => `${l.id} "${l.name}"`).join(', ')})`,
    )
    .join('; ');
})();

/** Tools that act on the session rather than on the map: create, state, undo/redo, files. */
export function sessionTools(resolvePath: (path: string) => string): ToolSpec[] {
  return [
    sessionTool({
      name: 'create_map',
      title: 'Create map',
      description:
        'Starts a new, empty map with one floor and one layer, replacing the open map. Refuses if the open map has unsaved changes, unless force is true. ' +
        'Defaults: name "Untitled map", 30×20 cells, 256 pixels per cell.\n\nExample: {"name":"Crypt of the Lantern King","widthCells":24,"heightCells":18}',
      inputSchema: z.object({
        name: z.string().optional().describe('Map name'),
        widthCells: z.number().int().optional().describe('Width in grid cells (1–500)'),
        heightCells: z.number().int().optional().describe('Height in grid cells (1–500)'),
        cellSizePx: z.number().int().optional().describe('Pixels per grid cell (16–1024)'),
        force: z.boolean().optional().describe('Discard unsaved changes of the open map'),
      }),
      toRequest: ({ force, ...options }) => ({ op: 'createMap', options, force: force === true }),
      shape: shortSessionResult,
    }),
    sessionTool({
      name: 'get_map_state',
      title: 'Get map state',
      description:
        'Returns the open map (floors, layers, elements with their IDs), its file path, and the undo history (canUndo, canRedo, step labels, unsaved changes). ' +
        'floorId or layerId return only that floor or layer (large maps). Terrain tiles are packed image data and come as tileCount unless terrainData is true. ' +
        `Call this before editing to learn the real IDs. (For orientation, command examples use: ${EXAMPLE_MAP_SUMMARY}.)\n\nExample: {"floorId":"id-2"}`,
      inputSchema: z.object({
        floorId: z.string().optional().describe('Only this floor'),
        layerId: z.string().optional().describe('Only this layer'),
        terrainData: z.boolean().optional().describe('Include the packed terrain tiles'),
      }),
      toRequest: () => ({ op: 'getState' }),
      shape: mapForState,
    }),
    sessionTool({
      name: 'undo',
      title: 'Undo',
      description:
        'Undoes the last step(s) in the shared history (the same history the editor shows). Returns the labels of the undone steps.\n\nExample: {"steps":2}',
      inputSchema: z.object({
        steps: z.number().int().min(1).optional().describe('Number of steps, default 1'),
      }),
      toRequest: ({ steps }) => ({ op: 'undo', steps: typeof steps === 'number' ? steps : 1 }),
      shape: shortSessionResult,
    }),
    sessionTool({
      name: 'redo',
      title: 'Redo',
      description:
        'Redoes undone step(s). Returns the labels of the redone steps.\n\nExample: {"steps":1}',
      inputSchema: z.object({
        steps: z.number().int().min(1).optional().describe('Number of steps, default 1'),
      }),
      toRequest: ({ steps }) => ({ op: 'redo', steps: typeof steps === 'number' ? steps : 1 }),
      shape: shortSessionResult,
    }),
    sessionTool({
      name: 'open_map',
      title: 'Open map',
      description:
        'Opens a .lumencarta file. Refuses if the open map has unsaved changes, unless force is true.\n\nExample: {"path":"maps/crypt.lumencarta"}',
      inputSchema: z.object({
        path: z.string().min(1).describe('Path to a .lumencarta file'),
        force: z.boolean().optional().describe('Discard unsaved changes of the open map'),
      }),
      toRequest: ({ path, force }) => ({
        op: 'open',
        path: resolvePath(String(path)),
        force: force === true,
      }),
      shape: shortSessionResult,
    }),
    sessionTool({
      name: 'replay_recording',
      title: 'Replay recording',
      description:
        'Replays a recorded session (.lcrec, made in the app with Help → Record actions): its start map and every command, undo and redo, in order. ' +
        'The result becomes the open map (without history). Answers matches: whether the result equals the map when the recording stopped – false points to a bug. ' +
        'A failing step is named with its number and message. Refuses if the open map has unsaved changes, unless force is true.\n\nExample: {"path":"bugs/door-vanishes.lcrec"}',
      inputSchema: z.object({
        path: z.string().min(1).describe('Path to a .lcrec file'),
        force: z.boolean().optional().describe('Discard unsaved changes of the open map'),
      }),
      toRequest: ({ path, force }) => ({
        op: 'replay',
        path: resolvePath(String(path)),
        force: force === true,
      }),
      shape: shortSessionResult,
    }),
    sessionTool({
      name: 'get_frame_trace',
      title: 'Get frame traces',
      description:
        'Frame traces of the last gestures in the running editor (brush strokes, drags; up to 20): tool, map size, frames, and the frame interval and work time per frame ' +
        '(mean, p50, p95, p99, worst in ms; 60 fps is 16.7 ms per frame). Needs the Lumencarta app. clear empties the list after reading.\n\nExample: {"clear":true}',
      inputSchema: z.object({
        clear: z.boolean().optional().describe('Empty the list after reading'),
      }),
      toRequest: ({ clear }) => ({ op: 'frameTrace', clear: clear === true }),
    }),
    sessionTool({
      name: 'measure_stroke',
      title: 'Measure a brush stroke',
      description:
        'Paints a brush stroke in the running editor along points (cells), one new point every quarter cell per frame, through the same code as the mouse, ' +
        'and returns its frame trace (see get_frame_trace). tool "terrain" (with size in cells and slot 1–8) or "mood" (size in cells; the mood brush settings of the editor). ' +
        'The stroke changes the map (one undo step; undo it after measuring). Needs the Lumencarta app.\n\nExample: {"tool":"terrain","points":[{"x":2,"y":2},{"x":90,"y":60}],"size":3,"slot":2}',
      inputSchema: z.object({
        tool: z.enum(['terrain', 'mood']),
        points: z
          .array(z.object({ x: z.number(), y: z.number() }))
          .min(2)
          .describe('The stroke in cells'),
        size: z.number().positive().max(50).optional().describe('Brush size in cells'),
        slot: z.number().int().min(1).max(8).optional().describe('Terrain slot'),
      }),
      toRequest: ({ tool, points, size, slot }) => ({
        op: 'stroke',
        tool: tool === 'mood' ? 'mood' : 'terrain',
        points: Array.isArray(points) ? (points as { x: number; y: number }[]) : [],
        ...(typeof size === 'number' && { size }),
        ...(typeof slot === 'number' && { slot }),
      }),
    }),
    sessionTool({
      name: 'save_map',
      title: 'Save map',
      description:
        'Saves the open map. Without path it saves to the file it was opened from or last saved to.\n\nExample: {"path":"maps/crypt.lumencarta"}',
      inputSchema: z.object({
        path: z.string().min(1).optional().describe('Path ending in .lumencarta'),
      }),
      toRequest: ({ path }) =>
        typeof path === 'string' ? { op: 'save', path: resolvePath(path) } : { op: 'save' },
      shape: shortSessionResult,
    }),
    exportTool('png', resolvePath),
    exportTool('webp', resolvePath),
    sessionTool({
      name: 'export_foundry_scene',
      title: 'Export a Foundry scene with levels',
      description:
        'Exports every floor of the map as one Foundry VTT V14 scene with levels (.lcscene), for the Lumencarta importer module in Foundry: ' +
        'one image per floor (light baked per floor; the floors above are transparent where they have no floor and in openings), ' +
        'walls, doors, windows and lights per level, a Change Level region for each stairs, ladder or trapdoor, and floor surfaces so tokens do not see through floors. ' +
        "Story height: set_story_height; gridDistance is Foundry's grid distance (default 5 ft). Works with or without the editor running. " +
        'floorId exports that floor alone, as a scene of its own without stairs to the others. ' +
        'Texts are part of the images, over the roofs too; those for the game master are left out unless gmTexts is true. ' +
        'Returns the path, the number of levels and warnings (e.g. stairs to a removed floor).\n\nExample: {"path":"exports/tower.lcscene","pixelsPerGrid":140}',
      inputSchema: z.object({
        path: z.string().min(1).describe('Output file, ending in .lcscene'),
        floorId: z
          .string()
          .optional()
          .describe('Only this floor; default: every floor as a level of one scene'),
        pixelsPerGrid: z.number().min(16).max(1024).optional(),
        gridDistance: z.number().positive().optional(),
        light: z.boolean().optional().describe("Bake each floor's light (default true)"),
        quality: QUALITY,
        gmTexts: GM_TEXTS,
      }),
      toRequest: ({ path, floorId, pixelsPerGrid, gridDistance, light, quality, gmTexts }) => ({
        op: 'export',
        path: resolvePath(String(path)),
        format: 'lcscene',
        ...(typeof floorId === 'string' && { floorId }),
        pixelsPerGrid: typeof pixelsPerGrid === 'number' ? pixelsPerGrid : null,
        gridDistance: typeof gridDistance === 'number' ? gridDistance : 5,
        light: light !== false,
        ...(gmTexts === true && { gmTexts }),
        ...(quality !== undefined && { quality: webpQualitySchema.parse(quality) }),
      }),
    }),
    exportTool('dd2vtt', resolvePath),
    previewTool('render_preview'),
    previewTool('bake_preview'),
  ];
}

/**
 * Export tools (ADR-0013): they render the map image in the running editor, or without it in the
 * hidden app (ADR-0017).
 */
/** How WebP images are written (Q-175). */
const QUALITY = webpQualitySchema
  .optional()
  .describe(
    `Quality of the WebP images: 1 (smallest file) to 100 (best picture), default ${String(DEFAULT_WEBP_QUALITY)}; "lossless" keeps every pixel and makes the file many times larger`,
  );

/** Texts for the game master (ADR-0029). */
const GM_TEXTS = z
  .boolean()
  .optional()
  .describe(
    'Draw the texts for the game master too (add_text audience "gm"; default false: players must not read them)',
  );

function exportTool(
  format: 'png' | 'webp' | 'dd2vtt',
  resolvePath: (path: string) => string,
): ToolSpec {
  const dd2vtt = format === 'dd2vtt';
  return sessionTool({
    name: `export_${format}`,
    title: dd2vtt
      ? 'Export Universal VTT (.dd2vtt)'
      : `Export ${format === 'webp' ? 'WebP' : 'PNG'}`,
    description:
      (dd2vtt
        ? 'Exports the map as Universal VTT (.dd2vtt) for Foundry VTT: the map image plus walls, doors, windows and lights of the visible layers of one floor. Secret doors are written as walls; windows as doors (dd2vtt has no window type). ' +
          'Lights become Foundry lights (dim radius = range, bright = half); with set_lighting foundry "vision" (default) they are weak, so the baked light is not doubled. '
        : format === 'webp'
          ? 'Exports the map as a WebP image (visible layers of one floor), much smaller than a PNG; at most 16383 px per side. '
          : 'Exports the map as a PNG image (visible layers of one floor), every pixel exact. ') +
      'Works with or without the editor running (without it, the app renders hidden). Large maps take a while. ' +
      `Returns the file path, image size and file size.\n\nExample: {"path":"exports/crypt.${format}","pixelsPerGrid":${dd2vtt ? '140' : '256'}}`,
    inputSchema: z.object({
      path: z.string().min(1).describe(`Output file, ending in .${format}`),
      pixelsPerGrid: z
        .number()
        .min(16)
        .max(1024)
        .optional()
        .describe("Pixels per grid cell in the image; default: the map's cell size"),
      grid: z.boolean().optional().describe('Draw the grid into the image (default false)'),
      floorId: z.string().optional().describe('Floor to export; default: the first floor'),
      light: z
        .boolean()
        .optional()
        .describe("Bake the map's light into the image (default true; false: without light)"),
      ambient: z
        .string()
        .regex(/^[0-9a-f]{6}$/)
        .optional()
        .describe(
          'Ambient light "rrggbb" for this image instead of the map\'s, e.g. "ffffff" day, "4d4d4d" night',
        ),
      roofs: z
        .boolean()
        .optional()
        .describe('Draw the roofs on top (default false: players need to see inside)'),
      tracing: z
        .boolean()
        .optional()
        .describe("Draw the floor's tracing image under the map (default false)"),
      gmTexts: GM_TEXTS,
      ...(format === 'webp' && { quality: QUALITY }),
    }),
    toRequest: ({
      path,
      pixelsPerGrid,
      grid,
      floorId,
      light,
      ambient,
      roofs,
      tracing,
      gmTexts,
      quality,
    }) => ({
      op: 'export',
      path: resolvePath(String(path)),
      format,
      pixelsPerGrid: typeof pixelsPerGrid === 'number' ? pixelsPerGrid : null,
      grid: grid === true,
      floorId: typeof floorId === 'string' ? floorId : null,
      light: light !== false,
      ambient: typeof ambient === 'string' ? ambient : null,
      roofs: roofs === true,
      ...(tracing === true && { tracing }),
      ...(gmTexts === true && { gmTexts }),
      ...(quality !== undefined && { quality: webpQualitySchema.parse(quality) }),
    }),
  });
}

/**
 * The map image as it will be exported (light included), small, as an MCP image. `bake_preview`
 * is the phase 8 name of the same tool. Without the app running it renders in the hidden app
 * (ADR-0017).
 */
function previewTool(name: 'render_preview' | 'bake_preview'): ToolSpec {
  return sessionTool({
    name,
    title: name === 'render_preview' ? 'Preview the map' : 'Preview the map with light',
    description:
      (name === 'bake_preview' ? 'Same as render_preview (its phase 8 name). ' : '') +
      'Returns an image of the map as it will be exported: one floor, visible layers, with the baked light (lights, ambient light, shadows of walls, closed doors and light-blocking objects). ' +
      'Use it to check layout, textures and lighting after changes. region (cells) shows only a part, e.g. one room, larger. ' +
      'light false shows it without light; ambient "rrggbb" tries another ambient light (e.g. "4d4d4d" night) without changing the map. ' +
      'tracing "over" lays the floor\'s tracing image (set_tracing_image) over the map at its opacity, "only" shows the picture alone: the same region once with "only" and once without compares both. ' +
      'Texts for the game master are left out as in an export; gmTexts true shows them. ' +
      'Works with or without the editor running (without it, the app renders hidden; the first call takes a few seconds).' +
      '\n\nExample: {"maxSize":768,"region":{"x":4,"y":2,"width":8,"height":6}}',
    inputSchema: z.object({
      maxSize: z
        .number()
        .int()
        .min(64)
        .max(2048)
        .optional()
        .describe('Longest side of the image in pixels (default 1024)'),
      region: z
        .object({
          x: z.number(),
          y: z.number(),
          width: z.number().positive(),
          height: z.number().positive(),
        })
        .optional()
        .describe(
          'Part of the map in cells (x, y of the upper left corner); default the whole map',
        ),
      floorId: z.string().optional().describe('Floor to show; default: the first floor'),
      light: z.boolean().optional().describe('With the baked light (default true)'),
      ambient: z
        .string()
        .regex(/^[0-9a-f]{6}$/)
        .optional()
        .describe('Ambient light "rrggbb" instead of the map\'s'),
      tracing: z
        .enum(['none', 'over', 'only'])
        .optional()
        .describe("The floor's tracing image over the map, or it alone (default none)"),
      gmTexts: GM_TEXTS,
    }),
    toRequest: ({ maxSize, region, floorId, light, ambient, tracing, gmTexts }) => ({
      op: 'preview',
      ...(typeof maxSize === 'number' && { maxSize }),
      ...(region !== undefined && {
        region: region as { x: number; y: number; width: number; height: number },
      }),
      floorId: typeof floorId === 'string' ? floorId : null,
      light: light !== false,
      ambient: typeof ambient === 'string' ? ambient : null,
      ...((tracing === 'over' || tracing === 'only') && { tracing }),
      ...(gmTexts === true && { gmTexts }),
    }),
  });
}
