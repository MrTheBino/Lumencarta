import { describe, expect, it } from 'vitest';
import { addFloor } from '../../src/commands/builtin/floors';
import { BUILTIN_COMMANDS } from '../../src/commands/builtin';
import { registerBuiltins } from '../../src/registry/builtins';
import { ExtensionRegistry } from '../../src/registry/registry';

describe('ExtensionRegistry', () => {
  it('registers built-in commands through the public API', () => {
    const registry = new ExtensionRegistry();
    registerBuiltins(registry);
    expect(registry.commands.list().map((c) => c.type)).toEqual(
      BUILTIN_COMMANDS.map((c) => c.type),
    );
    expect(registry.commands.has('floor.add')).toBe(true);
  });

  it('rejects duplicate command types and MCP names', () => {
    const registry = new ExtensionRegistry();
    registry.registerCommand(addFloor);
    expect(() => {
      registry.registerCommand(addFloor);
    }).toThrow(/MCP tool name "add_floor"/);
    expect(() => {
      registry.registerCommand({ ...addFloor, mcpName: 'other' });
    }).toThrow(/Command "floor.add" is already registered/);
  });

  it('has slots for element kinds, tools, generators, importers and exporters', () => {
    const registry = new ExtensionRegistry();
    registry.elementKinds.register({ id: 'asset', title: 'Asset' });
    registry.tools.register({ id: 'room', title: 'Room tool' });
    registry.generators.register({ id: 'cave', title: 'Cave' });
    registry.importers.register({
      id: 'dd',
      title: 'DungeonDraft',
      fileExtensions: ['.dungeondraft_map'],
    });
    registry.exporters.register({ id: 'png', title: 'PNG', fileExtensions: ['.png'] });
    expect(registry.exporters.get('png')?.title).toBe('PNG');
    expect(() => {
      registry.generators.register({ id: 'cave', title: 'Again' });
    }).toThrow(/Generator "cave" is already registered/);
  });
});
