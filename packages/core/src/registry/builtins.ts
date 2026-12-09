import { BUILTIN_COMMANDS } from '../commands/builtin';
import { assetElementSchema } from '../elements/asset';
import { ExtensionRegistry } from './registry';

/** Registers all built-in extensions into `registry`. */
export function registerBuiltins(registry: ExtensionRegistry): void {
  registry.elementKinds.register({ id: 'asset', title: 'Asset', schema: assetElementSchema });
  for (const command of BUILTIN_COMMANDS) registry.registerCommand(command);
}

/** A registry with all built-ins registered. */
export function createBuiltinRegistry(): ExtensionRegistry {
  const registry = new ExtensionRegistry();
  registerBuiltins(registry);
  return registry;
}
