import { layerPatch, patchLayers } from '../commands/builtin/patch';
import type { Element, MapState } from '../model/types';
import { checkElements } from '../elements/validate';
import { checkInvariants } from '../model/invariants';
import type { ExtensionRegistry } from '../registry/registry';

type LayerPatch = ReturnType<typeof layerPatch>;

export type ResultPatch =
  | { readonly ok: true; readonly patches: readonly LayerPatch[] }
  | { readonly ok: false; readonly code: 'invalid_result' | 'no_change'; readonly message: string };

/** Structural equality of JSON values; key order does not matter. */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((value, i) => deepEqual(value, b[i]));
  }
  const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  return (
    ka.length === kb.length &&
    ka.every((k) => deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
  );
}

/** The map without the element lists: what a plugin of API 1 must leave unchanged. */
function frame(map: MapState): unknown {
  return {
    ...map,
    floors: map.floors.map((f) => ({
      ...f,
      layers: f.layers.map((l) => ({ ...l, elements: [] })),
    })),
  };
}

/**
 * Turns the map a plugin returned into layer patches against the map it got (ADR-0019). Plugins
 * of API 1 may change elements on existing layers only; anything else, an invalid element or a
 * broken invariant is refused. Applying the patches to `before` gives exactly `after`.
 */
export function pluginResultPatch(
  before: MapState,
  after: unknown,
  registry: ExtensionRegistry,
): ResultPatch {
  if (typeof after !== 'object' || after === null || !Array.isArray((after as MapState).floors)) {
    return { ok: false, code: 'invalid_result', message: 'The plugin did not return a map.' };
  }
  const next = after as MapState;
  if (!deepEqual(frame(before), frame(next))) {
    return {
      ok: false,
      code: 'invalid_result',
      message:
        'The plugin changed more than elements: plugins of API 1 may add, change and remove elements on existing layers only (not floors, layers or map settings).',
    };
  }
  const problems = [...checkInvariants(next), ...checkElements(next, registry)];
  if (problems.length > 0) {
    return {
      ok: false,
      code: 'invalid_result',
      message: `The plugin returned an invalid map: ${problems.slice(0, 3).join('; ')}`,
    };
  }
  const changed: { layerId: string; old: readonly Element[]; next: readonly Element[] }[] = [];
  before.floors.forEach((floor, f) => {
    floor.layers.forEach((layer, l) => {
      const nextElements = next.floors[f]?.layers[l]?.elements ?? [];
      if (!deepEqual(layer.elements, nextElements))
        changed.push({ layerId: layer.id, old: layer.elements, next: nextElements });
    });
  });
  if (changed.length === 0)
    return { ok: false, code: 'no_change', message: 'The plugin did not change the map.' };
  // Unchanged elements keep their identity, so the patch touches only what changed.
  const precise = changed.map(({ layerId, old, next: elements }) => {
    const byId = new Map(old.map((e) => [e.id, e]));
    const matched = elements.map((e) => {
      const kept = byId.get(e.id);
      return kept !== undefined && deepEqual(kept, e) ? kept : e;
    });
    return layerPatch(old, layerId, matched);
  });
  // Pure reordering is not expressed by layerPatch: then the changed layers are replaced whole.
  const whole = changed.map(({ layerId, old, next: elements }) => ({
    layerId,
    remove: old.map((e) => e.id),
    insert: elements.map((element, index) => ({ index, element })),
  }));
  for (const candidate of [precise, whole]) {
    const patches = ordered(candidate);
    const applied = patchLayers(before, patches);
    if (applied.ok && deepEqual(applied.state, next)) return { ok: true, patches };
  }
  return {
    ok: false,
    code: 'invalid_result',
    message: 'The plugin result cannot be expressed as element changes.',
  };
}

/** All removals first, then all insertions, so elements can move between layers. */
function ordered(patches: readonly LayerPatch[]): LayerPatch[] {
  return [
    ...patches.map((p) => ({ layerId: p.layerId, remove: p.remove, insert: [] })),
    ...patches.map((p) => ({ layerId: p.layerId, remove: [], insert: p.insert })),
  ].filter((p) => p.remove.length > 0 || p.insert.length > 0);
}
