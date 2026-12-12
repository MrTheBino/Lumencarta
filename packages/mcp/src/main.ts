import { join, resolve } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createBuiltinRegistry } from '@lumencarta/core';
import { createHeadlessCall } from './headless';
import { createRouter, discoveryDirs } from './live';
import { findApp, launchApp, RenderService } from './render-service';
import { nodeFiles } from './node-files';
import { grantsFile, loadPlugins, pluginsDir, readDisabled, readGrants } from './plugins';
import { listPluginsTool } from './tools';
import { CatalogService } from './catalog-service';
import { createServer } from './server';
import { nodePictureSize } from './tracing-tool';
import { cacheDir, resolvePacksDir } from './settings';

/** Entry point: `node packages/mcp/dist/server.js`, started by Claude Code / Claude Desktop over stdio. */
async function main(): Promise<void> {
  const log = (message: string): void => {
    console.error(message);
  };
  const render = new RenderService({ launch: launchApp(findApp(), log) });
  process.on('exit', () => {
    render.stop();
  });
  // Signals do not run 'exit' handlers by themselves.
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const)
    process.on(signal, () => {
      process.exit(0);
    });
  // Claude closes stdin when it ends the server.
  process.stdin.on('end', () => {
    process.exit(0);
  });
  const registry = createBuiltinRegistry();
  const plugins = await loadPlugins({
    dir: pluginsDir(),
    registry,
    readFile: (path) => nodeFiles.read(path),
    writeFile: (path, text) => nodeFiles.write(path, text),
    granted: (id) => readGrants(grantsFile(), id),
    disabled: () => readDisabled(grantsFile()),
    log,
  });
  for (const p of plugins) {
    log(
      p.error === null
        ? `Plugin "${p.id ?? p.folder}" loaded: ${p.tools.join(', ')}`
        : `Plugin in "${p.folder}" not loaded: ${p.error}`,
    );
  }
  const headless = createHeadlessCall(nodeFiles, undefined, render, registry);
  const router = createRouter({
    headless: headless.call,
    dir: discoveryDirs(),
    log: (message) => {
      console.error(message);
    },
  });
  const server = createServer({
    registry,
    call: router.call,
    mode: router.mode,
    resolvePath: (path) => resolve(process.cwd(), path),
    pictureSize: nodePictureSize,
    catalog: new CatalogService({
      packsDir: () => resolvePacksDir(),
      indexCacheDir: join(cacheDir(), 'index'),
    }),
    extraTools: [
      listPluginsTool(async () => ({
        dir: pluginsDir(),
        plugins: await Promise.all(
          plugins.map(async (p) => ({
            ...p,
            granted: p.id === null ? [] : await readGrants(grantsFile(), p.id),
          })),
        ),
      })),
    ],
  });
  await server.connect(new StdioServerTransport());
  // stdout belongs to the MCP protocol; diagnostics go to stderr.
  console.error(`Lumencarta MCP server running; app discovery in ${discoveryDirs().join(', ')}.`);
}

main().catch((error: unknown) => {
  console.error('Lumencarta MCP server failed to start:', error);
  process.exit(1);
});
