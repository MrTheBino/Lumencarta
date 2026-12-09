import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createBuiltinRegistry, createExampleMap, sequentialIdGenerator } from '@lumencarta/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHeadlessCall } from '../src/headless';
import { nodeFiles } from '../src/node-files';
import { createServer } from '../src/server';

interface ToolText {
  isError?: boolean;
  content: { type: string; text: string }[];
}

let client: Client;
let headless: ReturnType<typeof createHeadlessCall>;
let dir: string;

async function call(
  name: string,
  args: Record<string, unknown> = {},
): Promise<{ isError: boolean; data: Record<string, unknown> | string }> {
  const result = (await client.callTool({ name, arguments: args })) as ToolText;
  const text = result.content[0]?.text ?? '';
  let data: Record<string, unknown> | string = text;
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // plain error text
  }
  return { isError: result.isError === true, data };
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'lumencarta-mcp-'));
  headless = createHeadlessCall(nodeFiles, sequentialIdGenerator());
  const server = createServer({
    registry: createBuiltinRegistry(),
    call: headless.call,
    mode: () => 'headless',
    resolvePath: (p) => resolve(dir, p),
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
});

afterEach(async () => {
  await client.close();
  await rm(dir, { recursive: true, force: true });
});

describe('MCP tools', () => {
  it('offers the session tools and one tool per public command, none for internal commands', async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    const commands = createBuiltinRegistry()
      .commands.list()
      .filter((c) => !c.internal)
      .map((c) => c.mcpName);
    expect(names).toEqual(
      [
        'create_map',
        'get_map_state',
        'undo',
        'redo',
        'open_map',
        'save_map',
        'import_dungeondraft_map',
        'export_png',
        'export_dd2vtt',
        'bake_preview',
        'render_preview',
        ...commands,
      ].sort(),
    );
    expect(names).not.toContain('restore_floor');
    for (const tool of tools) {
      expect(tool.description, tool.name).toMatch(/Example|example/);
      expect(tool.inputSchema.type).toBe('object');
    }
  });

  it('makes generated ID parameters optional', async () => {
    const { tools } = await client.listTools();
    const addFloor = tools.find((t) => t.name === 'add_floor');
    expect(addFloor?.inputSchema.required).toEqual(['name']);
  });

  it('creates a map and reads its state (roadmap phase 1: Done when)', async () => {
    const created = await call('create_map', { name: 'Crypt', widthCells: 24, heightCells: 18 });
    expect(created.isError).toBe(false);
    const state = await call('get_map_state');
    expect(state.data).toMatchObject({
      mode: 'headless',
      ok: true,
      map: { name: 'Crypt', widthCells: 24, heightCells: 18, cellSizePx: 256 },
      history: { canUndo: false, isDirty: false },
    });
  });

  it('runs every command tool with its documented example and undoes it', async () => {
    const registry = createBuiltinRegistry();
    for (const command of registry.commands.list().filter((c) => !c.internal)) {
      headless.session.document.replace(createExampleMap());
      const result = await call(command.mcpName, command.example as Record<string, unknown>);
      expect(result.isError, `${command.mcpName}: ${JSON.stringify(result.data)}`).toBe(false);
      const undone = await call('undo');
      expect(undone.data).toMatchObject({ ok: true, undone: [command.title] });
      expect((undone.data as { map: unknown }).map).toEqual(createExampleMap());
    }
  });

  it('undoes and redoes several steps with their labels', async () => {
    await call('add_floor', { name: 'Upper floor' });
    await call('rename_floor', { id: 'id-2', name: 'Cellar' });
    expect((await call('undo', { steps: 2 })).data).toMatchObject({
      undone: ['Rename floor', 'Add floor'],
    });
    expect((await call('redo')).data).toMatchObject({
      redone: ['Add floor'],
      history: { redoLabel: 'Rename floor' },
    });
  });

  it('fills generated IDs and returns them in the state', async () => {
    const result = await call('add_floor', { name: 'Upper floor' });
    expect(result.data).toMatchObject({
      map: { floors: [{ id: 'id-2' }, { id: 'id-4', layers: [{ id: 'id-5' }] }] },
    });
  });

  it('reports command errors as tool errors with an actionable message', async () => {
    const result = await call('remove_floor', { id: 'id-2' });
    expect(result.isError).toBe(true);
    expect(result.data).toMatchObject({ ok: false, error: { code: 'conflict' } });
  });

  it('rejects invalid arguments before they reach the map', async () => {
    const result = await call('set_layer_visibility', { id: 'id-3', visible: 'yes' });
    expect(result.isError).toBe(true);
  });

  it('saves and opens .lumencarta files relative to the working directory', async () => {
    await call('create_map', { name: 'Vault' });
    const saved = await call('save_map', { path: 'vault.lumencarta' });
    expect(saved.data).toMatchObject({
      ok: true,
      path: join(dir, 'vault.lumencarta'),
      history: { isDirty: false },
    });
    expect(await readFile(join(dir, 'vault.lumencarta'), 'utf8')).toContain('"name": "Vault"');
    expect(await readFile(join(dir, 'vault.lumencarta'), 'utf8')).not.toContain('.tmp');

    await call('rename_floor', { id: 'id-5', name: 'Changed' });
    expect((await call('open_map', { path: 'vault.lumencarta' })).data).toMatchObject({
      error: { code: 'unsaved_changes' },
    });
    expect((await call('open_map', { path: 'vault.lumencarta', force: true })).data).toMatchObject({
      ok: true,
      map: { name: 'Vault' },
      history: { canUndo: false },
    });
    expect((await call('save_map')).isError).toBe(false);
    expect(
      (await call('open_map', { path: 'missing.lumencarta', force: true })).data,
    ).toMatchObject({ error: { code: 'file_error' } });
  });

  it('imports a DungeonDraft map headless, with warnings, and guards unsaved changes', async () => {
    const dd = {
      world: {
        format: 3,
        width: 4,
        height: 3,
        levels: {
          '0': {
            label: 'Cellar',
            walls: [
              {
                points: 'PoolVector2Array( 0, 0, 512, 0 )',
                loop: false,
                texture: 'res://textures/walls/battlements.png',
                portals: [],
              },
            ],
            portals: [],
            paths: [
              {
                position: 'Vector2( 0, 0 )',
                edit_points: 'PoolVector2Array( 0, 256, 512, 512, 1024, 256 )',
                texture: 'res://textures/paths/stone_12.png',
                width: 51,
                loop: false,
              },
            ],
          },
        },
      },
    };
    await writeFile(join(dir, 'cellar.dungeondraft_map'), JSON.stringify(dd));
    await call('rename_floor', { id: 'id-2', name: 'Changed' });
    expect(
      (await call('import_dungeondraft_map', { path: 'cellar.dungeondraft_map' })).data,
    ).toMatchObject({
      ok: false,
      error: { code: 'unsaved_changes' },
    });
    const imported = (
      await call('import_dungeondraft_map', { path: 'cellar.dungeondraft_map', force: true })
    ).data;
    expect(imported).toMatchObject({
      mode: 'headless',
      ok: true,
      path: null,
      map: { name: 'cellar', widthCells: 4, heightCells: 3 },
      warnings: [expect.stringContaining('battlements.png') as unknown],
    });
    const layers = (imported as { map: { floors: { name: string; layers: { name: string }[] }[] } })
      .map.floors[0];
    expect(layers?.name).toBe('Cellar');
    expect(layers?.layers.map((l) => l.name)).toEqual(['Ground', 'Walls']);
    expect(
      (await call('import_dungeondraft_map', { path: 'missing.dungeondraft_map', force: true }))
        .data,
    ).toMatchObject({
      error: { code: 'file_error' },
    });
    await writeFile(join(dir, 'bad.dungeondraft_map'), '{');
    expect(
      (await call('import_dungeondraft_map', { path: 'bad.dungeondraft_map', force: true })).data,
    ).toMatchObject({
      error: { code: 'invalid_map', message: expect.stringContaining('not valid JSON') as unknown },
    });
  });

  it('export tools explain that they need the app when it is not running (Q-027)', async () => {
    const result = await call('export_dd2vtt', { path: 'crypt.dd2vtt', pixelsPerGrid: 140 });
    expect(result.data).toMatchObject({
      mode: 'headless',
      ok: false,
      error: { code: 'needs_app', message: expect.stringContaining('Lumencarta app') as unknown },
    });
    expect((await call('export_png', { path: 'crypt.png' })).data).toMatchObject({
      error: { code: 'needs_app' },
    });
    expect((await call('export_png', { path: 'crypt.png', pixelsPerGrid: 2 })).isError).toBe(true);
  });

  it('export tools send the export request with resolved path and defaults', async () => {
    const requests: unknown[] = [];
    const server = createServer({
      registry: createBuiltinRegistry(),
      call: (request) => {
        requests.push(request);
        return Promise.resolve({ ok: true });
      },
      mode: () => 'live',
      resolvePath: (p) => `/work/${p}`,
    });
    const [c, s] = InMemoryTransport.createLinkedPair();
    const other = new Client({ name: 'test', version: '1.0.0' });
    await Promise.all([server.connect(s), other.connect(c)]);
    await other.callTool({ name: 'export_dd2vtt', arguments: { path: 'a.dd2vtt' } });
    await other.callTool({
      name: 'export_png',
      arguments: {
        path: 'b.png',
        pixelsPerGrid: 100,
        grid: true,
        floorId: 'id-5',
        light: false,
        ambient: '4d4d4d',
      },
    });
    expect(requests).toEqual([
      {
        op: 'export',
        path: '/work/a.dd2vtt',
        format: 'dd2vtt',
        pixelsPerGrid: null,
        grid: false,
        floorId: null,
        light: true,
        ambient: null,
      },
      {
        op: 'export',
        path: '/work/b.png',
        format: 'png',
        pixelsPerGrid: 100,
        grid: true,
        floorId: 'id-5',
        light: false,
        ambient: '4d4d4d',
      },
    ]);
    await other.close();
  });

  it('bake_preview sends a preview request and returns the image as image content', async () => {
    const requests: unknown[] = [];
    const server = createServer({
      registry: createBuiltinRegistry(),
      call: (request) => {
        requests.push(request);
        return Promise.resolve({
          ok: true,
          width: 2,
          height: 1,
          image: { mimeType: 'image/png', data: 'iVBORw0KGgo=' },
        });
      },
      mode: () => 'live',
      resolvePath: (p) => p,
    });
    const [c, s] = InMemoryTransport.createLinkedPair();
    const other = new Client({ name: 'test', version: '1.0.0' });
    await Promise.all([server.connect(s), other.connect(c)]);
    const result = await other.callTool({
      name: 'bake_preview',
      arguments: { maxSize: 512, ambient: '4d4d4d' },
    });
    expect(requests).toEqual([
      { op: 'preview', maxSize: 512, floorId: null, light: true, ambient: '4d4d4d' },
    ]);
    const content = result.content as { type: string; text?: string; data?: string }[];
    expect(content.map((x) => x.type)).toEqual(['text', 'image']);
    expect(content[1]).toMatchObject({ data: 'iVBORw0KGgo=', mimeType: 'image/png' });
    // The JSON part has the size but not the image data.
    expect(JSON.parse(content[0]?.text ?? '{}')).toEqual({
      mode: 'live',
      ok: true,
      width: 2,
      height: 1,
    });
    await other.close();
  });

  it('reports unexpected failures of the session as tool errors', async () => {
    const server = createServer({
      registry: createBuiltinRegistry(),
      call: () => Promise.reject(new Error('app disconnected')),
      mode: () => 'live',
      resolvePath: (p) => p,
    });
    const [c, s] = InMemoryTransport.createLinkedPair();
    const other = new Client({ name: 'test', version: '1.0.0' });
    await Promise.all([server.connect(s), other.connect(c)]);
    const result = (await other.callTool({ name: 'get_map_state', arguments: {} })) as ToolText;
    expect(result.isError).toBe(true);
    expect(result.content[0]?.text).toBe('Lumencarta error: app disconnected');
    await other.close();
  });
});
