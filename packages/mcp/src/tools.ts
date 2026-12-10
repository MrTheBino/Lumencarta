import { createExampleMap, type ExtensionRegistry, type SessionRequest } from '@lumencarta/core';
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

/** A tool that is one session request. */
function sessionTool(
  spec: Omit<ToolSpec, 'run'> & {
    readonly toRequest: (args: Record<string, unknown>) => SessionRequest;
  },
): ToolSpec {
  const { toRequest, ...rest } = spec;
  return { ...rest, run: (args, call) => call(toRequest(args)) };
}

const EXAMPLE_NOTE =
  'IDs in the example refer to an example map; call get_map_state to get the real IDs of the open map.';

/** One MCP tool per public command (CLAUDE.md: every command is an MCP tool). */
export function commandTools(registry: ExtensionRegistry): ToolSpec[] {
  return registry.commands
    .list()
    .filter((c) => !c.internal)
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
      const inputSchema = schema.extend(optionalIds);
      const generatedNote =
        command.generatedIds.length > 0
          ? ` Leave out ${command.generatedIds.map((k) => `\`${k}\``).join(', ')} to get new IDs generated; they are returned in the map state.`
          : '';
      return sessionTool({
        name: command.mcpName,
        title: command.title,
        description: `${command.description}${generatedNote}\n\nExample: ${JSON.stringify(command.example)}\n${EXAMPLE_NOTE}\nThe change is one undo step, shared with the editor's history.`,
        inputSchema,
        toRequest: (args) => ({ op: 'dispatch', invocation: { type: command.type, params: args } }),
      });
    });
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
      description: `${command.description}\n\nExample: ${JSON.stringify(command.example)}\n(Plugin "${command.pluginId}"; runs in a sandbox.) The change is one undo step, shared with the editor's history.`,
      inputSchema: command.params,
      toRequest: (args) => ({ op: 'dispatch', invocation: { type: command.type, params: args } }),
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
    }),
    sessionTool({
      name: 'get_map_state',
      title: 'Get map state',
      description:
        'Returns the open map (floors, layers, elements with their IDs), its file path, and the undo history (canUndo, canRedo, step labels, unsaved changes). ' +
        `Call this before editing to learn the real IDs. (For orientation, command examples use: ${EXAMPLE_MAP_SUMMARY}.)\n\nExample: {}`,
      inputSchema: z.object({}),
      toRequest: () => ({ op: 'getState' }),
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
    }),
    sessionTool({
      name: 'import_dungeondraft_map',
      title: 'Import DungeonDraft map',
      description:
        'Opens a .dungeondraft_map as a new map: walls, doors and windows, terrain (slots and painted weights) and paths. ' +
        'Objects, lights and other content are not imported yet (the result lists warnings for everything skipped or replaced). ' +
        'Refuses if the open map has unsaved changes, unless force is true.\n\nExample: {"path":"maps/crypt.dungeondraft_map"}',
      inputSchema: z.object({
        path: z.string().min(1).describe('Path to a .dungeondraft_map file'),
        force: z.boolean().optional().describe('Discard unsaved changes of the open map'),
      }),
      toRequest: ({ path, force }) => ({
        op: 'importDungeondraft',
        path: resolvePath(String(path)),
        force: force === true,
      }),
    }),
    exportTool('png', resolvePath),
    exportTool('dd2vtt', resolvePath),
    previewTool('render_preview'),
    previewTool('bake_preview'),
  ];
}

/**
 * Export tools (ADR-0013): they render the map image in the running editor, or without it in the
 * hidden app (ADR-0017).
 */
function exportTool(format: 'png' | 'dd2vtt', resolvePath: (path: string) => string): ToolSpec {
  const dd2vtt = format === 'dd2vtt';
  return sessionTool({
    name: `export_${format}`,
    title: dd2vtt ? 'Export Universal VTT (.dd2vtt)' : 'Export PNG',
    description:
      (dd2vtt
        ? 'Exports the map as Universal VTT (.dd2vtt) for Foundry VTT: the map image plus walls, doors, windows and lights of the visible layers of one floor. Secret doors are written as walls; windows as doors (dd2vtt has no window type). ' +
          'Lights become Foundry lights (dim radius = range, bright = half); with set_lighting foundry "vision" (default) they are weak, so the baked light is not doubled. '
        : 'Exports the map as a PNG image (visible layers of one floor). ') +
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
    }),
    toRequest: ({ path, pixelsPerGrid, grid, floorId, light, ambient }) => ({
      op: 'export',
      path: resolvePath(String(path)),
      format,
      pixelsPerGrid: typeof pixelsPerGrid === 'number' ? pixelsPerGrid : null,
      grid: grid === true,
      floorId: typeof floorId === 'string' ? floorId : null,
      light: light !== false,
      ambient: typeof ambient === 'string' ? ambient : null,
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
    }),
    toRequest: ({ maxSize, region, floorId, light, ambient }) => ({
      op: 'preview',
      ...(typeof maxSize === 'number' && { maxSize }),
      ...(region !== undefined && {
        region: region as { x: number; y: number; width: number; height: number },
      }),
      floorId: typeof floorId === 'string' ? floorId : null,
      light: light !== false,
      ambient: typeof ambient === 'string' ? ambient : null,
    }),
  });
}
