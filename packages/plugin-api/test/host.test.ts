import {
  createBuiltinRegistry,
  EditorSession,
  sequentialIdGenerator,
  type FileAccess,
} from '@lumencarta/core';
import { describe, expect, it } from 'vitest';
import {
  addElements,
  definePlugin,
  pluginCommand,
  pluginExporter,
  z,
  type PluginDefinition,
} from '../src/index';
import {
  parseManifest,
  PluginConnection,
  registerPlugin,
  type PluginManifest,
  type PluginPort,
  type PluginServices,
} from '../src/host';
import type { HostChannel, HostMessage, PluginMessage } from '../src/protocol';
import { servePlugin } from '../src/runtime';

const LIGHT = {
  range: 5,
  intensity: 1,
  color: 'ffe6b4',
  texture: { builtin: 'light-soft' },
  rotation: 0,
  shadows: true,
  bake: true,
  export: true,
};

const plugin = definePlugin({
  commands: [
    pluginCommand({
      name: 'add-light',
      title: 'Add plugin light',
      description: 'Adds a light at x, y on a layer.',
      params: z.object({ layerId: z.string(), x: z.number(), y: z.number().default(0) }),
      example: { layerId: 'id-3', x: 1 },
      run: (map, p, ctx) =>
        addElements(map, p.layerId, [{ id: ctx.newId(), kind: 'light', x: p.x, y: p.y, ...LIGHT }]),
    }),
    pluginCommand({
      name: 'read-name',
      title: 'Read name',
      description: 'Reads a file and logs it.',
      params: z.object({ path: z.string() }),
      example: { path: 'a.txt' },
      run: async (map, p, ctx) => {
        const text = await ctx.files.read(p.path);
        ctx.log(`read ${text}`);
        await ctx.files.write(`${p.path}.copy`, text);
        return addElements(map, 'id-3', [{ id: text, kind: 'light', x: 0, y: 0, ...LIGHT }]);
      },
    }),
    pluginCommand({
      name: 'fail',
      title: 'Fail',
      description: 'Always fails.',
      params: z.object({}),
      example: {},
      run: () => {
        throw new Error('No room for traps.');
      },
    }),
    pluginCommand({
      name: 'hang',
      title: 'Hang',
      description: 'Never answers.',
      params: z.object({}),
      example: {},
      run: () => new Promise(() => undefined),
    }),
  ],
  exporters: [
    pluginExporter({
      name: 'names',
      title: 'Export names',
      description: 'Writes the layer names.',
      fileExtension: 'txt',
      params: z.object({ separator: z.string().default('\n') }),
      example: {},
      run: (map, p) => map.floors.flatMap((f) => f.layers.map((l) => l.name)).join(p.separator),
    }),
  ],
});

/** Element `index` of a list that must exist. */
function item<T>(list: readonly T[] | undefined, index: number): T {
  const value = list?.[index];
  if (value === undefined) throw new Error(`No item ${String(index)}`);
  return value;
}

/** A port that runs the plugin in this thread, with messages cloned like a worker's. */
function inProcessPort(definition: PluginDefinition, log: string[]): PluginPort {
  let toHost: (m: PluginMessage) => void = () => undefined;
  let toPlugin: (m: HostMessage) => void = () => undefined;
  let alive = true;
  const channel: HostChannel = {
    send: (m) => {
      const copy = structuredClone(m);
      queueMicrotask(() => {
        if (alive) toHost(copy);
      });
    },
    onMessage: (h) => {
      toPlugin = h;
    },
  };
  servePlugin(definition, channel);
  log.push('start');
  return {
    post: (m) => {
      const copy = structuredClone(m);
      queueMicrotask(() => {
        if (alive) toPlugin(copy);
      });
    },
    onMessage: (h) => {
      toHost = h;
    },
    onError: () => undefined,
    terminate: () => {
      alive = false;
      log.push('terminate');
    },
  };
}

const manifest = (over: Partial<PluginManifest> = {}): PluginManifest => ({
  id: 'test-plugin',
  name: 'Test plugin',
  version: '1.0.0',
  apiVersion: 1,
  description: '',
  author: '',
  license: '',
  main: 'plugin.js',
  permissions: ['files.read'],
  ...over,
});

class Files implements FileAccess {
  readonly files = new Map<string, string>([['a.txt', 'from-file']]);
  read(path: string): Promise<string> {
    const text = this.files.get(path);
    return text === undefined
      ? Promise.reject(new Error(`No such file: ${path}`))
      : Promise.resolve(text);
  }
  write(path: string, text: string): Promise<void> {
    this.files.set(path, text);
    return Promise.resolve();
  }
}

function setup(
  options: { granted?: string[]; manifest?: Partial<PluginManifest>; timeoutMs?: number } = {},
) {
  const files = new Files();
  const logs: string[] = [];
  const lifecycle: string[] = [];
  const services: PluginServices = {
    readFile: (p) => files.read(p),
    writeFile: (p, t) => files.write(p, t),
    granted: () => Promise.resolve(options.granted ?? []),
    log: (id, message) => logs.push(`${id}: ${message}`),
  };
  const connection = new PluginConnection(
    manifest(options.manifest),
    () => inProcessPort(plugin, lifecycle),
    services,
    { timeoutMs: options.timeoutMs ?? 2000 },
  );
  const registry = createBuiltinRegistry();
  const session = new EditorSession({ registry, ids: sequentialIdGenerator(), files });
  return { connection, registry, session, files, logs, lifecycle };
}

async function loaded(options: Parameters<typeof setup>[0] = {}) {
  const s = setup(options);
  const result = await registerPlugin(s.registry, s.connection);
  if (!result.ok) throw new Error(result.message);
  return s;
}

const run = (session: EditorSession, name: string, params: unknown) =>
  session.runPluginCommand({ type: `test-plugin.${name}`, params });

describe('registerPlugin', () => {
  it('registers commands and exporters under namespaced types and MCP names', async () => {
    const { registry } = await loaded();
    expect(registry.pluginCommands.list().map((c) => [c.type, c.mcpName, c.title])).toEqual([
      ['test-plugin.add-light', 'test_plugin_add_light', 'Add plugin light'],
      ['test-plugin.read-name', 'test_plugin_read_name', 'Read name'],
      ['test-plugin.fail', 'test_plugin_fail', 'Fail'],
      ['test-plugin.hang', 'test_plugin_hang', 'Hang'],
    ]);
    const command = registry.pluginCommands.get('test-plugin.add-light');
    expect(command?.example).toEqual({ layerId: 'id-3', x: 1 });
    // The parameter schema crossed the worker boundary as JSON Schema and works on the host.
    expect(command?.params.safeParse({ layerId: 'a', x: 1 }).data).toEqual({
      layerId: 'a',
      x: 1,
      y: 0,
    });
    expect(command?.params.safeParse({ layerId: 'a' }).success).toBe(false);
    expect(registry.pluginExporters.get('test-plugin.names')?.fileExtension).toBe('txt');
  });

  it('registers nothing and says why when the plugin does not describe itself properly', async () => {
    const cases: [PluginDefinition, RegExp][] = [
      [
        { commands: [{ ...item(plugin.commands, 0), name: 'Bad Name' }] },
        /Invalid command name "Bad Name"/,
      ],
      [
        { commands: [item(plugin.commands, 0), item(plugin.commands, 0)] },
        /"add-light" is used twice/,
      ],
      [
        { exporters: [{ ...item(plugin.exporters, 0), fileExtension: '.txt' }] },
        /fileExtension must be like "json"/,
      ],
    ];
    for (const [definition, message] of cases) {
      const registry = createBuiltinRegistry();
      const connection = new PluginConnection(manifest(), () => inProcessPort(definition, []), {
        readFile: () => Promise.reject(new Error('x')),
        writeFile: () => Promise.resolve(),
        granted: () => Promise.resolve([]),
        log: () => undefined,
      });
      const result = await registerPlugin(registry, connection);
      expect(result).toMatchObject({
        ok: false,
        message: expect.stringMatching(message) as unknown,
      });
      expect(registry.pluginCommands.list()).toEqual([]);
      expect(registry.pluginExporters.list()).toEqual([]);
    }
  });

  it('refuses a plugin whose MCP names clash with existing tools', async () => {
    const s = setup();
    s.registry.registerPluginCommand({
      ...item((await loaded()).registry.pluginCommands.list(), 2),
      type: 'other.fail',
    });
    const result = await registerPlugin(s.registry, s.connection);
    expect(result).toMatchObject({
      ok: false,
      message: expect.stringContaining('test_plugin_fail') as unknown,
    });
    expect(s.registry.pluginCommands.list().map((c) => c.type)).toEqual(['other.fail']);
  });
});

describe('running plugin commands', () => {
  it('applies the result as one undo step; undo restores the map exactly', async () => {
    const { session } = await loaded();
    const before = session.document.state;
    const result = await run(session, 'add-light', { layerId: 'id-3', x: 640 });
    expect(result.ok).toBe(true);
    const elements = session.document.state.floors[0]?.layers[0]?.elements ?? [];
    expect(elements).toHaveLength(1);
    expect(elements[0]).toMatchObject({ kind: 'light', x: 640, y: 0 });
    expect(elements[0]?.id).toMatch(/^p-[0-9a-f-]{36}$/);
    expect(session.document.history.undoLabel).toBe('Add plugin light');
    session.undo();
    expect(session.document.state).toEqual(before);
  });

  it('passes the plugin error message on', async () => {
    const { session } = await loaded();
    expect(await run(session, 'fail', {})).toEqual({
      ok: false,
      error: { code: 'plugin_failed', message: 'No room for traps.' },
    });
  });

  it('checks parameters on the host before the plugin runs', async () => {
    const { session } = await loaded();
    expect(await run(session, 'add-light', { x: 'left' })).toMatchObject({
      ok: false,
      error: { code: 'invalid_params' },
    });
  });

  it('stops a plugin that does not answer, and starts it again for the next call', async () => {
    const { session, lifecycle } = await loaded({ timeoutMs: 50 });
    expect(await run(session, 'hang', {})).toMatchObject({
      ok: false,
      error: {
        code: 'plugin_timeout',
        message: expect.stringContaining('did not answer') as unknown,
      },
    });
    expect(lifecycle).toEqual(['start', 'terminate']);
    expect((await run(session, 'add-light', { layerId: 'id-3', x: 1 })).ok).toBe(true);
    expect(lifecycle).toEqual(['start', 'terminate', 'start']);
  });

  it('reports a crashed worker and restarts it', async () => {
    let fail: (message: string) => void = () => undefined;
    const lifecycle: string[] = [];
    const connection = new PluginConnection(
      manifest(),
      () => {
        const port = inProcessPort({ commands: [item(plugin.commands, 3)] }, lifecycle);
        return {
          ...port,
          onError: (h) => {
            fail = h;
          },
        };
      },
      {
        readFile: () => Promise.reject(new Error('x')),
        writeFile: () => Promise.resolve(),
        granted: () => Promise.resolve([]),
        log: () => undefined,
      },
    );
    const pending = connection.run('hang', { floors: [] } as never, {});
    await Promise.resolve();
    fail('SyntaxError: Unexpected token');
    expect(await pending).toEqual({
      ok: false,
      error: {
        code: 'plugin_failed',
        message: 'Plugin "test-plugin" failed: SyntaxError: Unexpected token',
      },
    });
    expect((await connection.describe()).ok).toBe(true);
    expect(lifecycle).toEqual(['start', 'terminate', 'start']);
    connection.close();
    expect(lifecycle.at(-1)).toBe('terminate');
  });
});

describe('permissions', () => {
  it('a plugin without a granted file permission cannot read files', async () => {
    const { session, files } = await loaded({ granted: [] });
    const result = await run(session, 'read-name', { path: 'a.txt' });
    expect(result).toEqual({
      ok: false,
      error: {
        code: 'permission_denied',
        message:
          'Plugin "Test plugin" may not read files: the permission "files.read" was not granted. Grant it in Lumencarta under Plugins.',
      },
    });
    expect(files.files.has('a.txt.copy')).toBe(false);
  });

  it('a plugin that does not ask for a permission never gets it, even when granted', async () => {
    const { session } = await loaded({
      granted: ['files.read', 'files.write'],
      manifest: { permissions: [] },
    });
    expect(await run(session, 'read-name', { path: 'a.txt' })).toMatchObject({
      error: {
        code: 'permission_denied',
        message: expect.stringContaining(
          'does not ask for "files.read" in its plugin.json',
        ) as unknown,
      },
    });
  });

  it('granted permissions give file access through the host; logs reach the host', async () => {
    const { session, files, logs } = await loaded({
      granted: ['files.read', 'files.write'],
      manifest: { permissions: ['files.read', 'files.write'] },
    });
    const result = await run(session, 'read-name', { path: 'a.txt' });
    expect(result.ok).toBe(true);
    expect(files.files.get('a.txt.copy')).toBe('from-file');
    expect(logs).toEqual(['test-plugin: read from-file']);
  });

  it('read but not write: the write is refused and nothing changes', async () => {
    const { session, files } = await loaded({ granted: ['files.read'] });
    const before = session.document.state;
    expect(await run(session, 'read-name', { path: 'a.txt' })).toMatchObject({
      error: {
        code: 'permission_denied',
        message: expect.stringContaining('may not write files') as unknown,
      },
    });
    expect(files.files.has('a.txt.copy')).toBe(false);
    expect(session.document.state).toBe(before);
  });

  it('a file error of the host reaches the plugin as an error', async () => {
    const { session } = await loaded({ granted: ['files.read'] });
    expect(await run(session, 'read-name', { path: 'missing.txt' })).toMatchObject({
      error: { code: 'plugin_failed', message: 'No such file: missing.txt' },
    });
  });
});

describe('exporters', () => {
  it('return the text the host writes', async () => {
    const { session } = await loaded();
    expect(await session.runPluginExport('test-plugin.names', { separator: ',' })).toEqual({
      ok: true,
      text: 'Main',
      fileExtension: 'txt',
    });
  });
});

describe('parseManifest', () => {
  const valid = {
    id: 'random-traps',
    name: 'Random traps',
    version: '1.0.0',
    apiVersion: 1,
    main: 'plugin.js',
  };

  it('accepts a minimal manifest and fills in defaults', () => {
    expect(parseManifest(JSON.stringify(valid))).toEqual({
      ok: true,
      manifest: { ...valid, description: '', author: '', license: '', permissions: [] },
    });
  });

  it('explains what is wrong', () => {
    const cases: [unknown, string][] = [
      ['{', 'plugin.json is not valid JSON'],
      [{ ...valid, id: 'Random Traps' }, 'id: 2–40 lower case letters'],
      [{ ...valid, apiVersion: 2 }, 'needs plugin API 2; this Lumencarta offers API 1'],
      [{ ...valid, permissions: ['network'] }, 'permissions.0'],
      [{ ...valid, main: '../escape.js' }, 'main: the file name of the bundled script'],
      [{ ...valid, extra: true }, 'Unrecognized key'],
    ];
    for (const [input, message] of cases) {
      const result = parseManifest(typeof input === 'string' ? input : JSON.stringify(input));
      expect(result).toMatchObject({
        ok: false,
        message: expect.stringContaining(message) as unknown,
      });
    }
  });
});
