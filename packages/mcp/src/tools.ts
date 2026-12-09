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
        `Call this before editing to learn the real IDs. (For orientation, command examples use: ${EXAMPLE_MAP_SUMMARY}.)`,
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
  ];
}
