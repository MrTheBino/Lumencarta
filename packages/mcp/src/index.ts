/**
 * @lumencarta/mcp
 *
 * MCP server exposing Lumencarta commands as tools and resources. Runs in Node (no DOM, no PixiJS).
 */
export const PACKAGE_NAME = '@lumencarta/mcp';

export { createServer, SERVER_NAME, SERVER_VERSION, type ServerOptions } from './server';
export { commandTools, sessionTools, type SessionCall, type ToolSpec } from './tools';
export { createHeadlessCall } from './headless';
export {
  createRouter,
  discoveryDir,
  discoveryDirs,
  LiveConnection,
  readDiscovery,
  PROTOCOL_VERSION,
  type Discovery,
  type Router,
} from './live';
export {
  CatalogService,
  NoPacksDirError,
  type AssetResult,
  type PackReport,
  type SearchInput,
} from './catalog-service';
export { catalogTools } from './catalog-tools';
export { cacheDir, configDir, resolvePacksDir } from './settings';
export { packTools } from './pack-tools';
export { PackSession } from './pack-session';
