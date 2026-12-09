import { resolve } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createBuiltinRegistry } from '@lumencarta/core';
import { createHeadlessCall } from './headless';
import { createRouter, discoveryDir } from './live';
import { nodeFiles } from './node-files';
import { createServer } from './server';

/** Entry point: `node packages/mcp/dist/server.js`, started by Claude Code / Claude Desktop over stdio. */
async function main(): Promise<void> {
  const headless = createHeadlessCall(nodeFiles);
  const router = createRouter({
    headless: headless.call,
    dir: discoveryDir(),
    log: (message) => {
      console.error(message);
    },
  });
  const server = createServer({
    registry: createBuiltinRegistry(),
    call: router.call,
    mode: router.mode,
    resolvePath: (path) => resolve(process.cwd(), path),
  });
  await server.connect(new StdioServerTransport());
  // stdout belongs to the MCP protocol; diagnostics go to stderr.
  console.error(`Lumencarta MCP server running; app discovery in ${discoveryDir()}.`);
}

main().catch((error: unknown) => {
  console.error('Lumencarta MCP server failed to start:', error);
  process.exit(1);
});
