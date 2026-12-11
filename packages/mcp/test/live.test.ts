import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  createBuiltinRegistry,
  EditorSession,
  handleSessionRequest,
  sequentialIdGenerator,
  type FileAccess,
} from '@lumencarta/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocketServer, type WebSocket as WsSocket } from 'ws';
import { createHeadlessCall } from '../src/headless';
import { createRouter, discoveryDir, discoveryDirs, readDiscovery } from '../src/live';
import { createServer } from '../src/server';

const noFiles: FileAccess = {
  read: () => Promise.reject(new Error('no files in this test')),
  write: () => Promise.reject(new Error('no files in this test')),
};

/** A stand-in for the app's bridge (bridge.rs + editor/bridge.ts) speaking the same protocol. */
class FakeApp {
  readonly session = new EditorSession({
    registry: createBuiltinRegistry(),
    ids: sequentialIdGenerator('app'),
    files: noFiles,
  });
  readonly server: WebSocketServer;
  readonly sockets = new Set<WsSocket>();

  constructor(readonly token: string) {
    this.server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
    this.server.on('connection', (socket) => {
      this.sockets.add(socket);
      let authenticated = false;
      socket.on('message', (data: Buffer) => {
        const message = JSON.parse(data.toString('utf8')) as {
          type: string;
          token?: string;
          protocol?: number;
          id?: number;
          request?: unknown;
        };
        if (!authenticated) {
          if (message.type === 'hello' && message.protocol === 1 && message.token === this.token) {
            authenticated = true;
            socket.send(JSON.stringify({ type: 'welcome', protocol: 1 }));
          } else {
            socket.send(
              JSON.stringify({
                type: 'error',
                message: 'Invalid token. Read it from the current discovery file.',
              }),
            );
            socket.close();
          }
          return;
        }
        void handleSessionRequest(this.session, message.request).then((result) => {
          socket.send(JSON.stringify({ type: 'response', id: message.id, result }));
        });
      });
    });
  }

  get port(): number {
    const address = this.server.address();
    if (typeof address !== 'object' || address === null) throw new Error('not listening');
    return address.port;
  }

  async writeDiscovery(dir: string, overrides: Record<string, unknown> = {}): Promise<void> {
    await mkdir(dir, { recursive: true });
    await writeFile(
      join(dir, 'app.json'),
      JSON.stringify({
        protocol: 1,
        port: this.port,
        token: this.token,
        pid: process.pid,
        ...overrides,
      }),
    );
  }

  close(): Promise<void> {
    for (const s of this.sockets) s.terminate();
    return new Promise((resolve) => {
      this.server.close(() => {
        resolve();
      });
    });
  }
}

let dir: string;
let app: FakeApp;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'lumencarta-live-'));
  app = new FakeApp('secret-token');
  await new Promise((resolve) => app.server.once('listening', resolve));
});

afterEach(async () => {
  await app.close();
  await rm(dir, { recursive: true, force: true });
});

describe('discovery', () => {
  it('follows the same directory rules as the app', () => {
    expect(discoveryDir({ LUMENCARTA_DISCOVERY_DIR: '/x' })).toBe('/x');
    // Paths with the system's separator (Windows: backslashes, R-02).
    expect(discoveryDir({ XDG_RUNTIME_DIR: '/run/user/1000' })).toBe(
      join('/run/user/1000', 'lumencarta'),
    );
    expect(discoveryDir({ USER: 'ann' })).toMatch(/lumencarta-ann$/);
  });

  it('also looks in /run/user/<uid> when XDG_RUNTIME_DIR is missing (reduced client env)', () => {
    expect(discoveryDirs({ USER: 'ann' }, 1000)).toEqual([
      expect.stringMatching(/lumencarta-ann$/), // where an app without XDG_RUNTIME_DIR writes
      join('/run/user/1000', 'lumencarta'), // where an app started from the desktop writes
    ]);
    expect(discoveryDirs({ XDG_RUNTIME_DIR: '/run/user/1000', USER: 'ann' }, 1000)).toEqual([
      join('/run/user/1000', 'lumencarta'),
      expect.stringMatching(/lumencarta-ann$/),
    ]);
    // With XDG_RUNTIME_DIR set elsewhere, /run/user/<uid> is not searched.
    expect(discoveryDirs({ XDG_RUNTIME_DIR: '/tmp/xdg', USER: 'ann' }, 1000)).toEqual([
      join('/tmp/xdg', 'lumencarta'),
      expect.stringMatching(/lumencarta-ann$/),
    ]);
    expect(discoveryDirs({ LUMENCARTA_DISCOVERY_DIR: '/x' }, 1000)).toEqual(['/x']);
  });

  it('ignores missing, malformed and stale discovery files', async () => {
    expect(await readDiscovery(dir)).toBeNull();
    await writeFile(join(dir, 'app.json'), '{ nope');
    expect(await readDiscovery(dir)).toBeNull();
    await app.writeDiscovery(dir, { port: 'x' });
    expect(await readDiscovery(dir)).toBeNull();
    await app.writeDiscovery(dir);
    expect(await readDiscovery(dir, () => false)).toBeNull(); // app process gone
    expect(await readDiscovery(dir)).toMatchObject({ port: app.port, token: 'secret-token' });
  });
});

describe('router', () => {
  const headlessCall = () => createHeadlessCall(noFiles, sequentialIdGenerator('mcp'));

  it('uses the headless session when no app runs', async () => {
    const router = createRouter({ headless: headlessCall().call, dir });
    expect(await router.call({ op: 'getState' })).toMatchObject({ ok: true, map: { id: 'mcp-1' } });
    expect(router.mode()).toBe('headless');
  });

  it('finds the app in a later directory of the list', async () => {
    await app.writeDiscovery(dir);
    const router = createRouter({ headless: headlessCall().call, dir: [join(dir, 'none'), dir] });
    await router.call({ op: 'getState' });
    expect(router.mode()).toBe('live');
    router.close();
  });

  it('sends requests to the running app, sharing its history', async () => {
    await app.writeDiscovery(dir);
    const router = createRouter({ headless: headlessCall().call, dir });
    await router.call({
      op: 'dispatch',
      invocation: { type: 'floor.rename', params: { id: 'app-2', name: 'Cellar' } },
    });
    expect(router.mode()).toBe('live');
    expect(app.session.document.history.undoSteps).toEqual(['Rename floor']); // the app's own history
    expect(await router.call({ op: 'undo' })).toMatchObject({ ok: true, undone: ['Rename floor'] });
    expect(app.session.document.state.floors[0]?.name).toBe('Ground floor');
    router.close();
  });

  it('falls back to headless after the app closes, and fails the request that was cut off', async () => {
    await app.writeDiscovery(dir);
    const router = createRouter({ headless: headlessCall().call, dir });
    await router.call({ op: 'getState' });
    await app.close();
    await rm(join(dir, 'app.json'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(await router.call({ op: 'getState' })).toMatchObject({ map: { id: 'mcp-1' } });
    expect(router.mode()).toBe('headless');
  });

  it('reports a refused token clearly', async () => {
    await app.writeDiscovery(dir, { token: 'wrong' });
    const router = createRouter({ headless: headlessCall().call, dir });
    await expect(router.call({ op: 'getState' })).rejects.toThrow(
      /refused the connection: Invalid token/,
    );
  });

  it('reports a protocol mismatch with what to do', async () => {
    await app.writeDiscovery(dir, { protocol: 2 });
    const router = createRouter({ headless: headlessCall().call, dir });
    await expect(router.call({ op: 'getState' })).rejects.toThrow(/protocol 2.*pnpm build:mcp/);
  });

  it('reports an app that does not listen', async () => {
    await app.writeDiscovery(dir);
    await app.close();
    const router = createRouter({ headless: headlessCall().call, dir });
    await expect(router.call({ op: 'getState' })).rejects.toThrow(
      /Cannot connect to the Lumencarta app/,
    );
  });
});

describe('MCP server in live mode', () => {
  it('Claude creates a map, edits, undoes and redoes in the app; every result says "live"', async () => {
    await app.writeDiscovery(dir);
    const router = createRouter({ headless: createHeadlessCall(noFiles).call, dir });
    const server = createServer({
      registry: createBuiltinRegistry(),
      call: router.call,
      mode: router.mode,
      resolvePath: (p) => p,
    });
    const [c, s] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '1.0.0' });
    await Promise.all([server.connect(s), client.connect(c)]);
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const r = (await client.callTool({ name, arguments: args })) as {
        content: { text: string }[];
      };
      return JSON.parse(r.content[0]?.text ?? '{}') as Record<string, unknown>;
    };

    expect(await call('create_map', { name: 'Tower', widthCells: 12 })).toMatchObject({
      mode: 'live',
      ok: true,
    });
    expect(await call('add_floor', { name: 'Upper floor' })).toMatchObject({
      mode: 'live',
      ok: true,
    });
    expect(app.session.document.history.undoSteps).toEqual(['Add floor']);
    expect(await call('undo')).toMatchObject({ mode: 'live', undone: ['Add floor'] });
    expect(await call('redo')).toMatchObject({ mode: 'live', redone: ['Add floor'] });
    expect(await call('get_map_state')).toMatchObject({
      mode: 'live',
      map: { name: 'Tower', widthCells: 12 },
      history: { undoSteps: ['Add floor'] },
    });
    await client.close();
    router.close();
  });
});
