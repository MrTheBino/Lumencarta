import { connectionElementSchema, openingElementSchema } from '../elements/floors';
import { paintElementSchema } from '../elements/paint';
import { BUILTIN_COMMANDS } from '../commands/builtin';
import { assetElementSchema } from '../elements/asset';
import { portalElementSchema } from '../elements/portal';
import { roomElementSchema, wallElementSchema } from '../elements/structure';
import { terrainElementSchema } from '../elements/terrain';
import { pathElementSchema } from '../elements/path';
import { waterElementSchema } from '../elements/water';
import { patternElementSchema } from '../elements/pattern';
import { lightElementSchema } from '../elements/light';
import { roofElementSchema } from '../elements/roof';
import { textElementSchema } from '../elements/text';
import { ExtensionRegistry } from './registry';

/** Registers all built-in extensions into `registry`. */
export function registerBuiltins(registry: ExtensionRegistry): void {
  registry.elementKinds.register({ id: 'asset', title: 'Asset', schema: assetElementSchema });
  registry.elementKinds.register({ id: 'room', title: 'Room', schema: roomElementSchema });
  registry.elementKinds.register({ id: 'wall', title: 'Wall', schema: wallElementSchema });
  registry.elementKinds.register({
    id: 'portal',
    title: 'Door or window',
    schema: portalElementSchema,
  });
  registry.elementKinds.register({
    id: 'terrain',
    title: 'Terrain',
    schema: terrainElementSchema,
  });
  registry.elementKinds.register({ id: 'path', title: 'Path', schema: pathElementSchema });
  registry.elementKinds.register({ id: 'water', title: 'Water', schema: waterElementSchema });
  registry.elementKinds.register({ id: 'pattern', title: 'Floor', schema: patternElementSchema });
  registry.elementKinds.register({ id: 'light', title: 'Light', schema: lightElementSchema });
  registry.elementKinds.register({
    id: 'connection',
    title: 'Stairs, ladder or trapdoor',
    schema: connectionElementSchema,
  });
  registry.elementKinds.register({
    id: 'opening',
    title: 'Floor opening',
    schema: openingElementSchema,
  });
  registry.elementKinds.register({ id: 'paint', title: 'Mood paint', schema: paintElementSchema });
  registry.elementKinds.register({ id: 'roof', title: 'Roof', schema: roofElementSchema });
  registry.elementKinds.register({ id: 'text', title: 'Text', schema: textElementSchema });
  for (const command of BUILTIN_COMMANDS) registry.registerCommand(command);
}

/** A registry with all built-ins registered. */
export function createBuiltinRegistry(): ExtensionRegistry {
  const registry = new ExtensionRegistry();
  registerBuiltins(registry);
  return registry;
}
