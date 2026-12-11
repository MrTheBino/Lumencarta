import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  createBuiltinRegistry,
  sequentialIdGenerator,
  type ExtensionRegistry,
} from '@lumencarta/core';
import { build } from 'esbuild';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHeadlessCall } from '../src/headless';
import { nodeFiles } from '../src/node-files';
import {
  grantsFile,
  loadPlugins,
  pluginsDir,
  readDisabled,
  readGrants,
  type PluginStatus,
} from '../src/plugins';
import { createServer } from '../src/server';
import { listPluginsTool } from '../src/tools';

interface ToolText {
  isError?: boolean;
  content: { type: string; text: string }[];
}

let dir: string;
let lanternCode: string;

/** Bundles the fixture plugin like a real plugin build (esbuild, IIFE). */
async function bundle(entry: string): Promise<string> {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    format: 'iife',
    platform: 'neutral',
    mainFields: ['module', 'main'],
    write: false,
    logLevel: 'silent',
  });
  return result.outputFiles[0]?.text ?? '';
}

async function addPlugin(
  root: string,
  folder: string,
  manifest: Record<string, unknown>,
  code: string,
): Promise<void> {
  await mkdir(join(root, folder), { recursive: true });
  await writeFile(
    join(root, folder, 'plugin.json'),
    JSON.stringify({
      name: folder,
      version: '1.0.0',
      apiVersion: 1,
      main: 'plugin.js',
      ...manifest,
    }),
  );
  await writeFile(join(root, folder, 'plugin.js'), code);
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'lumencarta-plugins-'));
  lanternCode = await bundle(join(import.meta.dirname, 'fixtures/plugin-src/index.ts'));
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function setup(
  options: { granted?: string[]; extra?: (root: string) => Promise<void>; timeoutMs?: number } = {},
) {
  const root = await mkdtemp(join(dir, 'case-'));
  const plugins = join(root, 'plugins');
  await addPlugin(
    plugins,
    'lanterns',
    { id: 'lanterns', permissions: ['files.read'] },
    lanternCode,
  );
  await options.extra?.(plugins);
  const logs: string[] = [];
  const registry: ExtensionRegistry = createBuiltinRegistry();
  const statuses = await loadPlugins({
    dir: plugins,
    registry,
    readFile: (path) => nodeFiles.read(path),
    writeFile: (path, text) => nodeFiles.write(path, text),
    granted: () => Promise.resolve(options.granted ?? []),
    log: (m) => logs.push(m),
    timeoutMs: options.timeoutMs ?? 10_000,
  });
  const headless = createHeadlessCall(nodeFiles, sequentialIdGenerator(), undefined, registry);
  const server = createServer({
    registry,
    call: headless.call,
    mode: () => 'headless',
    resolvePath: (p) => resolve(root, p),
    extraTools: [listPluginsTool(() => Promise.resolve({ dir: plugins, plugins: statuses }))],
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = (await client.callTool({ name, arguments: args })) as ToolText;
    const text = result.content[0]?.text ?? '';
    let data: Record<string, unknown> = { text };
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // plain error text of the MCP layer
    }
    return { isError: result.isError === true, data };
  };
  return { root, plugins, client, call, statuses, logs, headless };
}

describe('plugins in the MCP server', () => {
  it('a plugin command becomes an MCP tool and changes the map as one undo step', async () => {
    const { client, call, logs, headless } = await setup();
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === 'lanterns_add_lantern');
    expect(tool?.title).toBe('Add lantern');
    expect(tool?.description).toContain('Example: {"layerId":"id-3","x":640,"y":896}');
    expect(tool?.inputSchema.required).toEqual(['layerId', 'x', 'y']);
    expect(tools.map((t) => t.name)).toEqual(
      expect.arrayContaining(['lanterns_lantern_from_file', 'lanterns_layer_list', 'list_plugins']),
    );

    const result = await call('lanterns_add_lantern', { layerId: 'id-3', x: 640, y: 896 });
    expect(result.isError).toBe(false);
    expect(result.data).toMatchObject({ ok: true, step: 'Add lantern' });
    const elements = headless.session.document.state.floors[0]?.layers[0]?.elements ?? [];
    expect(elements).toEqual([expect.objectContaining({ kind: 'light', x: 640, y: 896 })]);
    // Log lines and console output of the plugin go to the log, never to stdout.
    expect(logs).toContain('[plugin lanterns] lantern at 640, 896');
    expect(logs).toContain('[plugin lanterns] console output of the plugin');
    expect((await call('undo')).data['undone']).toEqual(['Add lantern']);
    expect(headless.session.document.state.floors[0]?.layers[0]?.elements).toEqual([]);
  });

  it('checks parameters before the plugin runs', async () => {
    const { call } = await setup();
    const result = await call('lanterns_add_lantern', { layerId: 'id-3', x: 'left', y: 1 });
    expect(result.isError).toBe(true);
    expect(String(result.data['text'])).toContain('x');
  });

  it('a plugin without the file permission cannot read files', async () => {
    const { root, call, headless } = await setup({ granted: [] });
    await writeFile(join(root, 'lantern.txt'), '256,512');
    const result = await call('lanterns_lantern_from_file', {
      layerId: 'id-3',
      path: join(root, 'lantern.txt'),
    });
    expect(result).toMatchObject({
      isError: true,
      data: {
        ok: false,
        error: {
          code: 'permission_denied',
          message:
            'Plugin "lanterns" may not read files: the permission "files.read" was not granted. Grant it in Lumencarta under Plugins.',
        },
      },
    });
    expect(headless.session.document.history.canUndo).toBe(false);
  });

  it('with the permission granted, the host reads the file for the plugin', async () => {
    const { root, call, headless } = await setup({ granted: ['files.read'] });
    await writeFile(join(root, 'lantern.txt'), '256,512');
    const result = await call('lanterns_lantern_from_file', {
      layerId: 'id-3',
      path: join(root, 'lantern.txt'),
    });
    expect(result.isError).toBe(false);
    expect(headless.session.document.state.floors[0]?.layers[0]?.elements).toEqual([
      expect.objectContaining({ x: 256, y: 512 }),
    ]);
  });

  it('a plugin exporter writes its file', async () => {
    const { root, call } = await setup();
    const result = await call('lanterns_layer_list', { path: 'out/layers.txt' });
    expect(result).toMatchObject({ isError: true });
    await mkdir(join(root, 'out'));
    const ok = await call('lanterns_layer_list', { path: 'out/layers.txt' });
    expect(ok).toMatchObject({ isError: false, data: { ok: true } });
    expect(await readFile(join(root, 'out/layers.txt'), 'utf8')).toBe('Main');
  });

  it('code that bypasses the API cannot reach files, network, processes or the environment', async () => {
    const secretDir = await mkdtemp(join(dir, 'secret-'));
    const secret = join(secretDir, 'secret.txt');
    await writeFile(secret, 'top secret');
    const escape = await readFile(join(import.meta.dirname, 'fixtures/escape-plugin.js'), 'utf8');
    const { call } = await setup({
      granted: ['files.read', 'files.write'],
      extra: (root) =>
        addPlugin(
          root,
          'escape',
          { id: 'escape' },
          `var SECRET = ${JSON.stringify(secret)};\n${escape}`,
        ),
    });
    const result = await call('escape_probe', {});
    expect(result.isError).toBe(true);
    const error = result.data['error'] as { message: string };
    expect(JSON.parse(error.message)).toEqual({
      readFile: 'ERR_ACCESS_DENIED',
      writeFile: 'ERR_ACCESS_DENIED',
      childProcess: 'ERR_ACCESS_DENIED',
      worker: 'ERR_ACCESS_DENIED',
      fetch: 'fetch is not defined',
      env: 'EMPTY_ENV',
      net: 'ERR_ACCESS_DENIED',
    });
    await expect(readFile(`${secret}.stolen`)).rejects.toThrow();
  });

  it('skips plugins the user switched off in the app (P11-05)', async () => {
    const root = await mkdtemp(join(dir, 'off-'));
    const plugins = join(root, 'plugins');
    await addPlugin(plugins, 'lanterns', { id: 'lanterns' }, lanternCode);
    const registry = createBuiltinRegistry();
    const statuses = await loadPlugins({
      dir: plugins,
      registry,
      readFile: (path) => nodeFiles.read(path),
      writeFile: (path, text) => nodeFiles.write(path, text),
      granted: () => Promise.resolve([]),
      disabled: () => Promise.resolve(['lanterns']),
      log: () => undefined,
    });
    expect(statuses).toEqual([
      expect.objectContaining({ folder: 'lanterns', enabled: false, error: null, tools: [] }),
    ]);
    expect(registry.pluginCommands.list()).toEqual([]);
    const file = join(root, 'plugins.json');
    expect(await readDisabled(file)).toEqual([]);
    await writeFile(file, JSON.stringify({ permissions: {}, disabled: ['lanterns', 3] }));
    expect(await readDisabled(file)).toEqual(['lanterns']);
  });

  it('reports broken plugins and still loads the others', async () => {
    const { statuses, call } = await setup({
      timeoutMs: 1500,
      extra: async (root) => {
        await addPlugin(root, 'old-api', { id: 'old-api', apiVersion: 2 }, '');
        await addPlugin(root, 'syntax', { id: 'syntax' }, 'this is not javascript (');
        await addPlugin(root, 'silent', { id: 'silent' }, '/* never calls definePlugin */');
        await addPlugin(root, 'twin', { id: 'lanterns' }, lanternCode);
        await mkdir(join(root, 'empty'));
      },
    });
    const byFolder = Object.fromEntries(statuses.map((s: PluginStatus) => [s.folder, s.error]));
    expect(byFolder).toEqual({
      empty: 'No plugin.json in this folder.',
      lanterns: null,
      'old-api': 'Plugin "old-api" needs plugin API 2; this Lumencarta offers API 1.',
      silent: expect.stringContaining('did not answer') as unknown,
      syntax: expect.stringContaining('failed') as unknown,
      twin: 'The ID "lanterns" is already used by folder "lanterns".',
    });
    const list = await call('list_plugins');
    expect(list.data['plugins']).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          folder: 'lanterns',
          id: 'lanterns',
          permissions: ['files.read'],
          tools: ['lanterns_add_lantern', 'lanterns_lantern_from_file', 'lanterns_layer_list'],
          error: null,
        }),
      ]),
    );
  }, 30_000);
});

describe('plugin settings', () => {
  it('finds the plugin folder and reads granted permissions from plugins.json', async () => {
    expect(pluginsDir({ LUMENCARTA_PLUGINS_DIR: '/p' })).toBe('/p');
    // Paths with the system's separator (Windows: backslashes, R-02).
    expect(pluginsDir({ XDG_CONFIG_HOME: '/c' })).toBe(join('/c', 'lumencarta', 'plugins'));
    expect(grantsFile({ XDG_CONFIG_HOME: '/c' })).toBe(join('/c', 'lumencarta', 'plugins.json'));
    const file = join(dir, 'plugins.json');
    expect(await readGrants(file, 'x')).toEqual([]);
    await writeFile(
      file,
      JSON.stringify({
        permissions: { x: { 'files.read': 'granted', 'files.write': 'denied' }, y: 'odd' },
      }),
    );
    expect(await readGrants(file, 'x')).toEqual(['files.read']);
    expect(await readGrants(file, 'y')).toEqual([]);
    expect(await readGrants(file, 'z')).toEqual([]);
    expect(
      await loadPlugins({
        dir: join(dir, 'missing'),
        registry: createBuiltinRegistry(),
        readFile: (path) => nodeFiles.read(path),
        writeFile: (path, text) => nodeFiles.write(path, text),
        granted: () => Promise.resolve([]),
        log: () => undefined,
      }),
    ).toEqual([]);
  });
});
