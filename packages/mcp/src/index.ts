/**
 * @lumencarta/mcp
 *
 * MCP server exposing Lumencarta commands as tools and resources. Runs in Node (no DOM, no PixiJS).
 */
export const PACKAGE_NAME = '@lumencarta/mcp';

export { createServer, SERVER_NAME, SERVER_VERSION, type ServerOptions } from './server';
export { commandTools, sessionTools, type SessionCall, type ToolSpec } from './tools';
export { createHeadlessCall } from './headless';
