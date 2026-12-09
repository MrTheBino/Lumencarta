import { mapSchema } from './schema';
import type { MapState } from './types';

/**
 * Returns every violated model invariant as a readable message; empty when the map is valid.
 * Commands must never produce a map with violations; property tests check this after each step.
 */
export function checkInvariants(map: MapState): string[] {
  const problems: string[] = [];

  const parsed = mapSchema.safeParse(map);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      problems.push(`${formatPath(issue.path)}: ${issue.message}`);
    }
  }

  const seen = new Map<string, string>();
  const claim = (id: string, where: string): void => {
    const previous = seen.get(id);
    if (previous !== undefined) {
      problems.push(`Duplicate ID "${id}" at ${where} (already used at ${previous})`);
    } else {
      seen.set(id, where);
    }
  };
  claim(map.id, 'map');
  map.floors.forEach((floor, f) => {
    claim(floor.id, `floors[${f}]`);
    floor.layers.forEach((layer, l) => {
      claim(layer.id, `floors[${f}].layers[${l}]`);
      layer.elements.forEach((element, e) => {
        claim(element.id, `floors[${f}].layers[${l}].elements[${e}]`);
      });
    });
  });

  return problems;
}

export function formatPath(path: readonly PropertyKey[]): string {
  if (path.length === 0) return '(root)';
  return path
    .map((part, i) =>
      typeof part === 'number' ? `[${part}]` : `${i === 0 ? '' : '.'}${String(part)}`,
    )
    .join('');
}
