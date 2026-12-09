import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ExtensionRegistry } from '@lumencarta/core';
import { commandTools, sessionTools, type SessionCall } from './tools';

export const SERVER_NAME = 'lumencarta';
export const SERVER_VERSION = '0.1.0';

export interface ServerOptions {
  readonly registry: ExtensionRegistry;
  /** Where session requests go; decided per call (live app or headless session). */
  readonly call: SessionCall;
  /** Where the map lives, reported in every result: "live" (the app) or "headless". */
  readonly mode: () => string;
  readonly resolvePath: (path: string) => string;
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

  for (const tool of [...sessionTools(options.resolvePath), ...commandTools(options.registry)]) {
    server.registerTool(
      tool.name,
      { title: tool.title, description: tool.description, inputSchema: tool.inputSchema },
      async (args: Record<string, unknown>) => {
        try {
          const result = (await options.call(tool.toRequest(args))) as { ok?: boolean };
          // Every result says where the map lives, so a switch between app and headless is visible.
          const payload = { mode: options.mode(), ...result };
          return {
            content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 2) }],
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
  return server;
}
