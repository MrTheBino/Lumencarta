import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { LUMENCARTA_VERSION, type ExtensionRegistry } from '@lumencarta/core';
import type { CatalogService } from './catalog-service';
import { catalogTools } from './catalog-tools';
import { packTools } from './pack-tools';
import { checkingPicture, type PictureSize } from './tracing-tool';
import { commandTools, pluginTools, sessionTools, type SessionCall, type ToolSpec } from './tools';

export const SERVER_NAME = 'lumencarta';
/** The MCP server's version is Lumencarta's (R-01). */
export const SERVER_VERSION = LUMENCARTA_VERSION;

export interface ServerOptions {
  readonly registry: ExtensionRegistry;
  /** Where session requests go; decided per call (live app or headless session). */
  readonly call: SessionCall;
  /** Where the map lives, reported in every result: "live" (the app) or "headless". */
  readonly mode: () => string;
  readonly resolvePath: (path: string) => string;
  /** Pack catalog; without it the catalog tools and resource are not offered. */
  readonly catalog?: CatalogService;
  /** Reads the size of picture files; without it tracing images are taken unseen. */
  readonly pictureSize?: PictureSize;
  /** More tools, e.g. `list_plugins`. */
  readonly extraTools?: readonly ToolSpec[];
}

/** The packs the open map uses (UI-3); null: all, also when the map cannot be read. */
async function mapPacksOf(call: SessionCall): Promise<readonly string[] | null> {
  const state = (await call({ op: 'getState' })) as { map?: { packs?: readonly string[] } };
  return state.map?.packs ?? null;
}

type Json = Record<string, unknown>;

/** Every asset reference `{pack, path}` in a tool's arguments, at any depth (Q-134). */
export function assetReferences(value: unknown): { pack: string; path: string }[] {
  if (Array.isArray(value)) return value.flatMap(assetReferences);
  if (typeof value !== 'object' || value === null) return [];
  const v = value as Json;
  const own =
    typeof v['pack'] === 'string' && typeof v['path'] === 'string'
      ? [{ pack: v['pack'], path: v['path'] }]
      : [];
  return [...own, ...Object.values(v).flatMap(assetReferences)];
}

/**
 * A command tool that refuses asset references the catalog does not know (Q-134), before the
 * command runs: a wrong path no longer adds an element that shows only as a placeholder.
 */
function checkingReferences(tool: ToolSpec, catalog: CatalogService): ToolSpec {
  return {
    ...tool,
    run: async (args, call) => {
      const problems = await catalog.checkReferences(assetReferences(args));
      if (problems.length > 0)
        return { ok: false, error: { code: 'unknown_asset', message: problems.join('\n') } };
      return tool.run(args, call);
    },
  };
}

/**
 * `scatter_assets` with the sizes of all pack images on the layer's floor and of the objects
 * themselves, so `avoid` keeps their whole images apart (Q-162).
 */
function knowingSizes(tool: ToolSpec, catalog: CatalogService): ToolSpec {
  return {
    ...tool,
    run: async (args, call) => {
      if (args['avoid'] === undefined) return tool.run(args, call);
      const state = (await call({ op: 'getState' })) as {
        map?: { floors?: readonly { layers: readonly { id: string }[] }[] };
      };
      const floor = state.map?.floors?.find((f) => f.layers.some((l) => l.id === args['layerId']));
      const refs = new Map(
        [...assetReferences(args['assets']), ...assetReferences(floor)].map((r) => [
          `${r.pack}\0${r.path}`,
          { pack: r.pack, path: r.path },
        ]),
      );
      const sizes = await catalog
        .imageSizes([...refs.values()])
        .catch(() => new Map<string, never>());
      const imageSizes = [...refs].flatMap(([key, ref]) => {
        const size = sizes.get(key);
        return size ? [{ ...ref, ...size }] : [];
      });
      return tool.run({ ...args, imageSizes }, call);
    },
  };
}

/** Builds the MCP server with one tool per public command plus the session tools. */
export function createServer(options: ServerOptions): McpServer {
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    {
      instructions:
        'Lumencarta is a battle map editor. Call get_map_state first to learn IDs. Every change is one undo step in a history shared with the editor UI. ' +
        'When the Lumencarta app is running, changes appear live in the open map; otherwise the server edits its own map, which you can save with save_map.',
    },
  );

  const { pictureSize } = options;
  const tools = [
    ...sessionTools(options.resolvePath),
    ...commandTools(options.registry, options.resolvePath)
      .map((tool) =>
        pictureSize && tool.name === 'set_tracing_image'
          ? checkingPicture(tool, pictureSize)
          : tool,
      )
      .map((tool) =>
        options.catalog && tool.name === 'scatter_assets'
          ? knowingSizes(tool, options.catalog)
          : tool,
      )
      .map((tool) => (options.catalog ? checkingReferences(tool, options.catalog) : tool)),
    ...pluginTools(options.registry, options.resolvePath),
    ...(options.catalog ? catalogTools(options.catalog, () => mapPacksOf(options.call)) : []),
    ...packTools(options.resolvePath),
    ...(options.extraTools ?? []),
  ];
  for (const tool of tools) {
    server.registerTool(
      tool.name,
      { title: tool.title, description: tool.description, inputSchema: tool.inputSchema },
      async (args: Record<string, unknown>) => {
        try {
          const result = (await tool.run(args, options.call)) as {
            ok?: boolean;
            image?: { mimeType: string; data: string };
          };
          // Every result says where the map lives, so a switch between app and headless is visible.
          // An image (bake_preview) goes out as image content, not inside the JSON.
          const { image, ...rest } = result;
          const payload = { mode: options.mode(), ...rest };
          return {
            content: [
              { type: 'text' as const, text: JSON.stringify(payload, null, 2) },
              ...(image
                ? [{ type: 'image' as const, data: image.data, mimeType: image.mimeType }]
                : []),
            ],
            isError: result.ok !== true,
          };
        } catch (error) {
          return {
            content: [
              {
                type: 'text' as const,
                text: `Lumencarta error: ${error instanceof Error ? error.message : String(error)}`,
              },
            ],
            isError: true,
          };
        }
      },
    );
  }
  const catalog = options.catalog;
  if (catalog) {
    server.registerResource(
      'catalog',
      'lumencarta://catalog',
      {
        title: 'Asset catalog',
        description:
          'Loaded DungeonDraft packs with asset counts, and all kinds, tags and sets with counts.',
        mimeType: 'application/json',
      },
      async (uri) => ({
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(await catalog.summary(), null, 2),
          },
        ],
      }),
    );
  }
  return server;
}
