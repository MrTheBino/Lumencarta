import { formatPath } from '../model/invariants';
import type { MapState } from '../model/types';
import type { ExtensionRegistry } from '../registry/registry';

/**
 * Validates every element of a registered kind against its schema. Elements of unknown kinds
 * (e.g. from a plugin that is not installed) are kept as they are.
 *
 * With `before` (the state a command started from, already valid), elements that are the very
 * same objects as in `before` are skipped: the model is immutable (ADR-0008), so they are
 * unchanged. Only what the command made is checked – the whole map, terrain and mood paint tiles
 * included, would be decoded after every command otherwise.
 */
export function checkElements(
  map: MapState,
  registry: ExtensionRegistry,
  before?: MapState,
): string[] {
  const known = new Set(before?.floors.flatMap((f) => f.layers.flatMap((l) => l.elements)) ?? []);
  const problems: string[] = [];
  map.floors.forEach((floor, f) => {
    floor.layers.forEach((layer, l) => {
      layer.elements.forEach((element, e) => {
        if (known.has(element)) return;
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
