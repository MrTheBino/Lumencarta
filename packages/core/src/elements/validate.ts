import { formatPath } from '../model/invariants';
import type { MapState } from '../model/types';
import type { ExtensionRegistry } from '../registry/registry';

/**
 * Validates every element of a registered kind against its schema. Elements of unknown kinds
 * (e.g. from a plugin that is not installed) are kept as they are.
 */
export function checkElements(map: MapState, registry: ExtensionRegistry): string[] {
  const problems: string[] = [];
  map.floors.forEach((floor, f) => {
    floor.layers.forEach((layer, l) => {
      layer.elements.forEach((element, e) => {
        const kind = registry.elementKinds.get(element.kind);
        if (!kind?.schema) return;
        const parsed = kind.schema.safeParse(element);
        if (!parsed.success) {
          for (const issue of parsed.error.issues) {
            problems.push(
              `floors[${f}].layers[${l}].elements[${e}] (${element.kind}) ${formatPath(issue.path)}: ${issue.message}`,
            );
          }
        }
      });
    });
  });
  return problems;
}
