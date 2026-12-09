import { resolve } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createBuiltinRegistry } from '@lumencarta/core';
import { createHeadlessCall } from './headless';
import { nodeFiles } from './node-files';
import { createServer } from './server';

/** Entry point: `node packages/mcp/dist/server.js`, started by Claude Code / Claude Desktop over stdio. */
async function main(): Promise<void> {
  const headless = createHeadlessCall(nodeFiles);
  const server = createServer({
    registry: createBuiltinRegistry(),
    call: headless.call,
    mode: () => 'headless',
    resolvePath: (path) => resolve(process.cwd(), path),
  });
  await server.connect(new StdioServerTransport());
  // stdout belongs to the MCP protocol; diagnostics go to stderr.
  console.error('Lumencarta MCP server running (headless mode).');
}

main().catch((error: unknown) => {
  console.error('Lumencarta MCP server failed to start:', error);
  process.exit(1);
});
