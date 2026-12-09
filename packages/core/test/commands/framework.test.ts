import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { defineCommand } from '../../src/commands/define';
import { applyInvocation, fillGeneratedIds } from '../../src/commands/dispatch';
import { succeed } from '../../src/commands/types';
import { sequentialIdGenerator } from '../../src/model/ids';
import { ExtensionRegistry } from '../../src/registry/registry';
import { createExampleMap } from '../../src/commands/example-map';
import { checkInvariants } from '../../src/model/invariants';
import { freshMap, registry, run } from '../helpers';

describe('every registered command', () => {
  const commands = registry.commands.list();

  it('the example map is valid', () => {
    expect(checkInvariants(createExampleMap())).toEqual([]);
  });

  it.each(commands.map((c) => [c.type, c] as const))(
    '%s: its example applies to the example map and undoes exactly',
    (_type, command) => {
      const before = createExampleMap();
      const done = run(before, command.type, command.example);
      expect(run(done.state, done.inverse.type, done.inverse.params).state).toEqual(before);
    },
  );

  it.each(commands.map((c) => [c.type, c] as const))(
    '%s: has an MCP name, title and description',
    (_type, command) => {
      expect(command.mcpName).toMatch(/^[a-z][a-z_]*$/);
      expect(command.title.length).toBeGreaterThan(0);
      expect(command.description.length).toBeGreaterThan(10);
    },
  );
});

describe('applyInvocation', () => {
  it('reports unknown commands with the list of known ones', () => {
    const outcome = applyInvocation(registry, freshMap(), { type: 'nope', params: {} });
    expect(outcome).toMatchObject({ ok: false, error: { code: 'unknown_command' } });
    if (!outcome.ok) expect(outcome.error.message).toContain('floor.add');
  });

  it('reports invalid parameters with their path', () => {
    const outcome = applyInvocation(registry, freshMap(), {
      type: 'floor.rename',
      params: { id: 'id-2', name: 5 },
    });
    expect(outcome).toMatchObject({ ok: false, error: { code: 'invalid_params' } });
    if (!outcome.ok)
      expect(outcome.error.message).toMatch(/^Invalid parameters for "floor.rename": name: /);
  });

  it('rejects a command that would break the model invariants', () => {
    const local = new ExtensionRegistry();
    local.registerCommand(
      defineCommand({
        type: 'test.break',
        mcpName: 'test_break',
        title: 'Break',
        description: 'Produces an invalid map on purpose.',
        params: z.object({}),
        example: {},
        apply: (state) => succeed({ ...state, floors: [] }, { type: 'test.break', params: {} }),
      }),
    );
    const outcome = applyInvocation(local, freshMap(), { type: 'test.break', params: {} });
    expect(outcome).toMatchObject({ ok: false, error: { code: 'invariant_violation' } });
  });
});

describe('fillGeneratedIds', () => {
  const addFloor = registry.commands.get('floor.add');
  if (!addFloor) throw new Error('floor.add missing');

  it('fills missing ID parameters and keeps given ones', () => {
    const ids = sequentialIdGenerator('new');
    expect(fillGeneratedIds(addFloor, { name: 'X', id: 'mine' }, ids)).toEqual({
      name: 'X',
      id: 'mine',
      layerId: 'new-1',
    });
  });

  it('leaves non-object params and commands without generated IDs alone', () => {
    const ids = sequentialIdGenerator();
    expect(fillGeneratedIds(addFloor, 'oops', ids)).toBe('oops');
    const rename = registry.commands.get('floor.rename');
    if (!rename) throw new Error('floor.rename missing');
    const params = { id: 'id-2', name: 'X' };
    expect(fillGeneratedIds(rename, params, ids)).toBe(params);
  });
});
