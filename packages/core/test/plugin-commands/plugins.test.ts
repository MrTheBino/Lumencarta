import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { patchLayers } from '../../src/commands/builtin/patch';
import { DEFAULT_LIGHT } from '../../src/elements/light';
import { sequentialIdGenerator } from '../../src/model/ids';
import type { Element, MapState } from '../../src/model/types';
import type {
  PluginCommandDefinition,
  PluginExporterDefinition,
  PluginRunResult,
} from '../../src/plugin-commands/definitions';
import { pluginResultPatch } from '../../src/plugin-commands/result-patch';
import { deepEqual } from '../../src/util/equal';
import { createBuiltinRegistry } from '../../src/registry/builtins';
import { handleSessionRequest } from '../../src/session/protocol';
import { EditorSession, type FileAccess } from '../../src/session/session';
import { freshMap, registry, run } from '../helpers';

const light = (id: string, x: number, y: number): Element => ({
  id,
  kind: 'light',
  x,
  y,
  ...DEFAULT_LIGHT,
});

/** `id-1` map, `id-2` floor, `id-3` layer "Main", `id-4` second layer with two lights. */
function mapWithLights(): MapState {
  let state = freshMap();
  state = run(state, 'layer.add', { floorId: 'id-2', id: 'id-4', name: 'Lights' }).state;
  state = run(state, 'light.add', { layerId: 'id-4', id: 'l1', x: 2, y: 2 }).state;
  state = run(state, 'light.add', { layerId: 'id-4', id: 'l2', x: 5, y: 3 }).state;
  return state;
}

function withElements(state: MapState, layerIndex: number, elements: Element[]): MapState {
  const floor = state.floors[0];
  if (!floor) throw new Error('no floor');
  return {
    ...state,
    floors: [
      {
        ...floor,
        layers: floor.layers.map((l, i) => (i === layerIndex ? { ...l, elements } : l)),
      },
      ...state.floors.slice(1),
    ],
  };
}

const elementsOf = (state: MapState, layerIndex: number): readonly Element[] =>
  state.floors[0]?.layers[layerIndex]?.elements ?? [];

describe('deepEqual', () => {
  it('ignores key order and undefined fields, not values', () => {
    expect(deepEqual({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true);
    expect(deepEqual({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(deepEqual({ a: 1 }, { a: 2 })).toBe(false);
    expect(deepEqual([1, 2], [2, 1])).toBe(false);
    expect(deepEqual([1], { 0: 1 })).toBe(false);
    expect(deepEqual(null, {})).toBe(false);
  });
});

describe('pluginResultPatch', () => {
  it('turns any change of elements into patches that give exactly the plugin result', () => {
    const before = mapWithLights();
    const op = fc.record({
      keep: fc.array(fc.boolean(), { minLength: 2, maxLength: 2 }),
      moved: fc.array(fc.tuple(fc.integer({ min: 0, max: 9 }), fc.integer({ min: 0, max: 9 })), {
        minLength: 2,
        maxLength: 2,
      }),
      added: fc.array(fc.tuple(fc.integer({ min: 0, max: 9 }), fc.integer({ min: 0, max: 9 })), {
        maxLength: 4,
      }),
      reverse: fc.boolean(),
      toMain: fc.boolean(),
    });
    fc.assert(
      fc.property(op, ({ keep, moved, added, reverse, toMain }) => {
        const old = elementsOf(before, 1);
        let next: Element[] = old.flatMap((e, i) => {
          if (keep[i] !== true) return [];
          const [x, y] = moved[i] ?? [0, 0];
          return [x === 0 ? e : { ...e, x, y }];
        });
        next.push(...added.map(([x, y], i) => light(`new-${String(i)}`, x, y)));
        if (reverse) next = next.reverse();
        let after = withElements(before, 1, toMain ? [] : next);
        if (toMain) after = withElements(after, 0, next);
        const patch = pluginResultPatch(before, structuredClone(after), registry);
        if (deepEqual(before, after)) {
          expect(patch).toMatchObject({ ok: false, code: 'no_change' });
          return;
        }
        if (!patch.ok) throw new Error(patch.message);
        const applied = patchLayers(before, patch.patches);
        expect(applied.ok).toBe(true);
        if (applied.ok) expect(deepEqual(applied.state, after)).toBe(true);
      }),
      { numRuns: 300 },
    );
  });

  it('touches only the changed elements', () => {
    const before = mapWithLights();
    const [l1, l2] = elementsOf(before, 1);
    if (!l1 || !l2) throw new Error('lights missing');
    const after = withElements(before, 1, [l1, { ...l2, x: 9 }]);
    const patch = pluginResultPatch(before, structuredClone(after), registry);
    expect(patch).toEqual({
      ok: true,
      patches: [
        { layerId: 'id-4', remove: ['l2'], insert: [] },
        { layerId: 'id-4', remove: [], insert: [{ index: 1, element: { ...l2, x: 9 } }] },
      ],
    });
  });

  it('refuses changes to floors, layers or map settings', () => {
    const before = mapWithLights();
    for (const after of [
      { ...before, name: 'Renamed' },
      { ...before, lighting: { ...before.lighting, ambient: '000000' } },
      { ...before, floors: [...before.floors, ...before.floors] },
    ]) {
      expect(pluginResultPatch(before, after, registry)).toMatchObject({
        ok: false,
        code: 'invalid_result',
        message: expect.stringContaining('elements on existing layers only') as unknown,
      });
    }
  });

  it('refuses invalid elements, duplicate IDs and non-maps', () => {
    const before = mapWithLights();
    const [l1] = elementsOf(before, 1);
    if (!l1) throw new Error('light missing');
    const bad = withElements(before, 1, [{ ...l1, range: -3 }]);
    expect(pluginResultPatch(before, bad, registry)).toMatchObject({
      ok: false,
      code: 'invalid_result',
    });
    const duplicate = withElements(before, 0, [l1]);
    expect(pluginResultPatch(before, duplicate, registry)).toMatchObject({
      ok: false,
      code: 'invalid_result',
    });
    expect(pluginResultPatch(before, 'map', registry)).toMatchObject({ code: 'invalid_result' });
    expect(pluginResultPatch(before, { floors: 3 }, registry)).toMatchObject({
      code: 'invalid_result',
    });
  });
});

const paramsSchema = z.object({ x: z.number().int().min(0), y: z.number().int().min(0) });

/** A fake plugin command that adds a light; `result` overrides what it returns. */
function addLightCommand(
  options: {
    result?: (map: MapState) => PluginRunResult<MapState> | Promise<PluginRunResult<MapState>>;
  } = {},
): PluginCommandDefinition {
  return {
    type: 'test-plugin.add-light',
    mcpName: 'test_plugin_add_light',
    title: 'Add test light',
    description: 'Adds a light.',
    params: paramsSchema,
    example: { x: 1, y: 1 },
    pluginId: 'test-plugin',
    run: (map, params) => {
      if (options.result) return Promise.resolve(options.result(map));
      const p = paramsSchema.parse(params);
      const layer = map.floors[0]?.layers[0];
      if (!layer) throw new Error('no layer');
      const next = withElements(map, 0, [...layer.elements, light('plugin-light', p.x, p.y)]);
      return Promise.resolve({ ok: true, value: structuredClone(next) });
    },
  };
}

const jsonExporter: PluginExporterDefinition = {
  type: 'test-plugin.json',
  mcpName: 'test_plugin_json',
  title: 'Export JSON',
  description: 'Writes the map as JSON.',
  params: z.object({ indent: z.number().int().min(0).max(8).default(0) }),
  example: {},
  pluginId: 'test-plugin',
  fileExtension: 'json',
  run: (map, params) =>
    Promise.resolve({ ok: true, value: JSON.stringify(map.name, null, Number(params['indent'])) }),
};

class MemoryFiles implements FileAccess {
  readonly files = new Map<string, string>();
  read(path: string): Promise<string> {
    const text = this.files.get(path);
    return text === undefined ? Promise.reject(new Error('No such file')) : Promise.resolve(text);
  }
  write(path: string, text: string): Promise<void> {
    this.files.set(path, text);
    return Promise.resolve();
  }
}

function sessionWith(command: PluginCommandDefinition = addLightCommand()) {
  const reg = createBuiltinRegistry();
  reg.registerPluginCommand(command);
  reg.registerPluginExporter(jsonExporter);
  return new EditorSession({
    registry: reg,
    ids: sequentialIdGenerator(),
    files: new MemoryFiles(),
  });
}

describe('plugin commands in a session', () => {
  it('apply as one undo step with the command title; undo and redo are exact', async () => {
    const session = sessionWith();
    const before = session.document.state;
    const result = await session.runPluginCommand({
      type: 'test-plugin.add-light',
      params: { x: 3, y: 4 },
    });
    expect(result.ok).toBe(true);
    const after = session.document.state;
    expect(elementsOf(after, 0)).toEqual([light('plugin-light', 3, 4)]);
    expect(session.document.history.undoSteps).toEqual(['Add test light']);
    session.undo();
    expect(session.document.state).toEqual(before);
    session.redo();
    expect(session.document.state).toEqual(after);
  });

  it('go through the dispatch request like built-in commands', async () => {
    const session = sessionWith();
    const result = await handleSessionRequest(session, {
      op: 'dispatch',
      invocation: { type: 'test-plugin.add-light', params: { x: 1, y: 1 } },
    });
    expect(result).toMatchObject({ ok: true, history: { undoLabel: 'Add test light' } });
  });

  it('check parameters before the plugin runs', async () => {
    let ran = false;
    const session = sessionWith(
      addLightCommand({
        result: (map) => {
          ran = true;
          return { ok: true, value: map };
        },
      }),
    );
    const result = await session.runPluginCommand({
      type: 'test-plugin.add-light',
      params: { x: -1 },
    });
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid_params' } });
    expect(ran).toBe(false);
  });

  it('pass plugin errors on and leave the map unchanged', async () => {
    const session = sessionWith(
      addLightCommand({
        result: () => ({ ok: false, error: { code: 'permission_denied', message: 'No files.' } }),
      }),
    );
    const before = session.document.state;
    const result = await session.runPluginCommand({
      type: 'test-plugin.add-light',
      params: { x: 1, y: 1 },
    });
    expect(result).toEqual({
      ok: false,
      error: { code: 'permission_denied', message: 'No files.' },
    });
    expect(session.document.state).toBe(before);
    expect(session.document.history.canUndo).toBe(false);
  });

  it('refuse results that change more than elements, with the reason', async () => {
    const session = sessionWith(
      addLightCommand({ result: (map) => ({ ok: true, value: { ...map, name: 'Changed' } }) }),
    );
    const result = await session.runPluginCommand({
      type: 'test-plugin.add-light',
      params: { x: 1, y: 1 },
    });
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'invalid_result',
        message: expect.stringContaining('Add test light') as unknown,
      },
    });
    expect(session.document.history.canUndo).toBe(false);
  });

  it('refuse a result when the map changed while the plugin ran', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const session = sessionWith(
      addLightCommand({
        result: async (map) => {
          await gate;
          return { ok: true, value: withElements(map, 0, [light('late', 1, 1)]) };
        },
      }),
    );
    const pending = session.runPluginCommand({
      type: 'test-plugin.add-light',
      params: { x: 1, y: 1 },
    });
    session.dispatch({ type: 'map.setProperties', params: { name: 'Edited meanwhile' } });
    release();
    expect(await pending).toMatchObject({ ok: false, error: { code: 'conflict' } });
    expect(session.document.history.undoSteps).toHaveLength(1);
  });

  it('answer unknown plugin commands clearly', async () => {
    const result = await sessionWith().runPluginCommand({ type: 'nope.x', params: {} });
    expect(result).toMatchObject({ ok: false, error: { code: 'unknown_command' } });
  });
});

describe('plugin exporters', () => {
  it('write the text through the host', async () => {
    const session = sessionWith();
    const written = new Map<string, string>();
    const result = await handleSessionRequest(
      session,
      {
        op: 'pluginExport',
        type: 'test-plugin.json',
        params: { indent: 2 },
        path: '/out/map.json',
      },
      {
        writeExport: (path, text) => {
          written.set(path, text);
          return Promise.resolve();
        },
      },
    );
    expect(result).toEqual({ ok: true, path: '/out/map.json', characters: 14 });
    expect(written.get('/out/map.json')).toBe('"Untitled map"');
  });

  it('refuse a wrong extension, a host without file writing and failed writes', async () => {
    const session = sessionWith();
    const request = { op: 'pluginExport', type: 'test-plugin.json', params: {} } as const;
    expect(await handleSessionRequest(session, { ...request, path: 'map.txt' })).toMatchObject({
      error: { code: 'wrong_extension' },
    });
    expect(await handleSessionRequest(session, { ...request, path: 'map.json' })).toMatchObject({
      error: { code: 'file_error', message: 'This host cannot write export files.' },
    });
    expect(
      await handleSessionRequest(
        session,
        { ...request, path: 'map.json' },
        { writeExport: () => Promise.reject(new Error('Disk full')) },
      ),
    ).toMatchObject({
      error: { code: 'file_error', message: expect.stringContaining('Disk full') as unknown },
    });
  });

  it('refuse unknown exporters, invalid parameters and results that are not text', async () => {
    const session = sessionWith();
    expect(await session.runPluginExport('nope.x', {})).toMatchObject({
      error: { code: 'unknown_command' },
    });
    expect(await session.runPluginExport('test-plugin.json', { indent: 99 })).toMatchObject({
      error: { code: 'invalid_params' },
    });
    const reg = createBuiltinRegistry();
    reg.registerPluginExporter({
      ...jsonExporter,
      run: () => Promise.resolve({ ok: true, value: 42 as unknown as string }),
    });
    const s2 = new EditorSession({
      registry: reg,
      ids: sequentialIdGenerator(),
      files: new MemoryFiles(),
    });
    expect(await s2.runPluginExport('test-plugin.json', {})).toMatchObject({
      error: { code: 'invalid_result' },
    });
  });
});

describe('registry', () => {
  it('keeps types and MCP names unique across built-in and plugin commands', () => {
    const reg = createBuiltinRegistry();
    reg.registerPluginCommand(addLightCommand());
    expect(() => {
      reg.registerPluginCommand({ ...addLightCommand(), mcpName: 'other' });
    }).toThrow(/Command "test-plugin.add-light" is already registered/);
    expect(() => {
      reg.registerPluginExporter({ ...jsonExporter, mcpName: 'add_floor' });
    }).toThrow(/MCP tool name "add_floor"/);
    reg.unregisterPlugin('test-plugin');
    expect(reg.pluginCommands.list()).toEqual([]);
    reg.registerPluginCommand(addLightCommand());
    expect(reg.pluginCommands.has('test-plugin.add-light')).toBe(true);
  });
});
