import { mkdtemp, readFile, rm } from 'node:fs/promises';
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
        'export_png',
        'export_webp',
        'export_dd2vtt',
        'export_foundry_scene',
        'bake_preview',
        'render_preview',
        'replay_recording',
        'get_frame_trace',
        'measure_stroke',
        // Pack tools (phase 14): work on a pack draft, not on the map.
        'create_pack',
        'open_pack',
        'get_pack',
        'set_pack_info',
        'add_pack_assets',
        'add_pack_roof',
        'remove_pack_assets',
        'tag_pack_assets',
        'set_pack_set',
        'define_pack_wall',
        'define_pack_floor',
        'check_pack',
        'save_pack',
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
      expect(headless.session.document.state).toEqual(createExampleMap());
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

  it('fills generated IDs and returns them, without the map (report of 2026-12-10)', async () => {
    const result = await call('add_floor', { name: 'Upper floor' });
    expect(result.data).toEqual({
      mode: 'headless',
      ok: true,
      step: 'Add floor',
      generated: { id: 'id-4', layerId: 'id-5' },
      unsaved: true,
    });
    expect((await call('get_map_state')).data).toMatchObject({
      map: { floors: [{ id: 'id-2' }, { id: 'id-4', layers: [{ id: 'id-5' }] }] },
    });
  });

  it('passes notes of a command on (doors removed by a merge)', async () => {
    await call('add_room', {
      shape: { type: 'rectangle', x: 1, y: 1, width: 3, height: 3 },
      layerId: 'id-3',
    });
    await call('place_door', { id: 'd', layerId: 'id-3', near: { x: 4, y: 2 } });
    const merged = await call('add_room', {
      layerId: 'id-3',
      shape: { type: 'rectangle', x: 4, y: 1, width: 2, height: 2 },
    });
    expect(merged.data).toMatchObject({ ok: true, notes: [expect.stringMatching(/"d"/)] });
  });

  it('get_map_state shows one floor or layer, and terrain without its packed tiles', async () => {
    await call('add_floor', { id: 'up', layerId: 'up-main', name: 'Upper floor' });
    await call('fill_terrain', {
      layerId: 'id-3',
      slot: 3, // slot 1 erases
      shape: { type: 'rectangle', x: 0, y: 0, width: 4, height: 4 },
    });
    const one = (await call('get_map_state', { floorId: 'up' })).data as {
      map: { floors: { id: string }[] };
    };
    expect(one.map.floors.map((f) => f.id)).toEqual(['up']);
    const layer = (await call('get_map_state', { layerId: 'id-3' })).data as {
      map: { floors: { layers: { id: string; elements: Record<string, unknown>[] }[] }[] };
    };
    expect(layer.map.floors.map((f) => f.layers.map((l) => l.id))).toEqual([['id-3']]);
    const terrain = layer.map.floors[0]?.layers[0]?.elements[0];
    expect(terrain).toMatchObject({ kind: 'terrain', tileCount: expect.any(Number) as unknown });
    expect(terrain?.['tiles']).toBeUndefined();
    const raw = (await call('get_map_state', { layerId: 'id-3', terrainData: true })).data as {
      map: { floors: { layers: { elements: Record<string, unknown>[] }[] }[] };
    };
    expect(raw.map.floors[0]?.layers[0]?.elements[0]?.['tiles']).toBeDefined();
    const missing = await call('get_map_state', { floorId: 'nope' });
    expect(missing.isError).toBe(true);
    expect(missing.data).toMatchObject({ ok: false, error: { code: 'not_found' } });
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

  it('offers no import of DungeonDraft maps (Q-074: only dd2vtt export)', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).filter((n) => n.includes('dungeondraft'))).toEqual([]);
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
        roofs: true,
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
        roofs: false,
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
        roofs: true,
      },
    ]);
    await other.close();
  });

  it('WebP and scene exports take a quality; without one the app uses its default (Q-175)', async () => {
    const requests: Record<string, unknown>[] = [];
    const server = createServer({
      registry: createBuiltinRegistry(),
      call: (request) => {
        requests.push(request);
        return Promise.resolve({ ok: true });
      },
      mode: () => 'live',
      resolvePath: (p) => p,
    });
    const [c, s] = InMemoryTransport.createLinkedPair();
    const other = new Client({ name: 'test', version: '1.0.0' });
    await Promise.all([server.connect(s), other.connect(c)]);
    const send = (name: string, args: Record<string, unknown>) =>
      other.callTool({ name, arguments: args });
    await send('export_webp', { path: 'a.webp', quality: 75 });
    await send('export_webp', { path: 'b.webp', quality: 'lossless' });
    await send('export_foundry_scene', { path: 'c.lcscene', quality: 60 });
    await send('export_foundry_scene', { path: 'd.lcscene', floorId: 'id-5' });
    expect(requests.some((r) => 'gmTexts' in r)).toBe(false);
    expect(requests.map((r) => r['floorId'])).toEqual([null, null, undefined, 'id-5']);
    expect(requests.map((r) => [r['format'], r['quality']])).toEqual([
      ['webp', 75],
      ['webp', 'lossless'],
      ['lcscene', 60],
      ['lcscene', undefined],
    ]);
    for (const quality of [0, 101, 'best'])
      expect((await send('export_webp', { path: 'e.webp', quality })).isError).toBe(true);
    expect(requests).toHaveLength(4);
    // Texts for the game master only when asked for, in every kind of image.
    for (const name of ['export_png', 'export_dd2vtt', 'export_foundry_scene', 'render_preview'])
      await send(name, { ...(name !== 'render_preview' && { path: 'f' }), gmTexts: true });
    expect(requests.slice(4).map((r) => r['gmTexts'])).toEqual([true, true, true, true]);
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
