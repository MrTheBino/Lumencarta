import { z } from 'zod';
import { findLayer, isIdInUse, replaceAt } from '../../model/queries';
import { elementSchema, idSchema } from '../../model/schema';
import type { Element, MapState } from '../../model/types';
import { defineCommand } from '../define';
import { fail, succeed, type CommandOutcome } from '../types';

const insertionSchema = z
  .object({ index: z.number().int().min(0), element: elementSchema })
  .strict();

/**
 * Removes elements by ID from a layer, then inserts elements at indices (ascending, counted after
 * the removals). The exact inverse of itself with roles swapped, so operations that replace
 * several elements (merging rooms) undo precisely.
 */
export function patchLayer(
  state: MapState,
  layerId: string,
  remove: readonly string[],
  insert: readonly { index: number; element: Element }[],
): CommandOutcome {
  const found = findLayer(state, layerId);
  if (!found) return fail('not_found', `No layer with ID "${layerId}".`);
  const removed: { index: number; element: Element }[] = [];
  const elements = [...found.layer.elements];
  for (const id of remove) {
    if (!elements.some((e) => e.id === id))
      return fail('not_found', `No element "${id}" on layer "${found.layer.name}".`);
  }
  // Record original indices (ascending) before removing.
  found.layer.elements.forEach((element, index) => {
    if (remove.includes(element.id)) removed.push({ index, element });
  });
  const kept = elements.filter((e) => !remove.includes(e.id));
  // Inserted IDs must be free once the removed elements are gone, and unique among themselves.
  const remaining = dropIds(state, remove);
  const insertedIds = insert.map((i) => i.element.id);
  const taken = insertedIds.find(
    (id, k) => isIdInUse(remaining, id) || insertedIds.indexOf(id) !== k,
  );
  if (taken !== undefined) return fail('conflict', `ID "${taken}" is already used in this map.`);
  const sorted = [...insert].sort((a, b) => a.index - b.index);
  for (const { index, element } of sorted) kept.splice(Math.min(index, kept.length), 0, element);
  const layer = { ...found.layer, elements: kept };
  const floor = { ...found.floor, layers: replaceAt(found.floor.layers, found.layerIndex, layer) };
  return succeed(
    { ...state, floors: replaceAt(state.floors, found.floorIndex, floor) },
    {
      type: 'layer.patchElements',
      params: { layerId, remove: insert.map((i) => i.element.id), insert: removed },
    },
  );
}

function dropIds(state: MapState, ids: readonly string[]): MapState {
  return {
    ...state,
    floors: state.floors.map((f) => ({
      ...f,
      layers: f.layers.map((l) => ({
        ...l,
        elements: l.elements.filter((e) => !ids.includes(e.id)),
      })),
    })),
  };
}

/** Internal: inverse step of operations that replace several elements at once. */
export const patchLayerElements = defineCommand({
  type: 'layer.patchElements',
  mcpName: 'patch_layer_elements',
  title: 'Change elements',
  description: 'Internal: removes elements by ID and inserts elements at positions on one layer.',
  internal: true,
  params: z
    .object({ layerId: idSchema, remove: z.array(idSchema), insert: z.array(insertionSchema) })
    .strict(),
  example: {
    layerId: 'id-4',
    remove: ['id-7'],
    insert: [{ index: 0, element: { id: 'n1', kind: 'note' } }],
  },
  apply: (state, p) => patchLayer(state, p.layerId, p.remove, p.insert),
});

const layerPatchSchema = z
  .object({ layerId: idSchema, remove: z.array(idSchema), insert: z.array(insertionSchema) })
  .strict();
type LayerPatch = z.infer<typeof layerPatchSchema>;

/**
 * Applies several layer patches in order; the inverse undoes them in reverse order. Lets commands
 * that change elements on several layers (moving objects between layers) stay one exact step.
 */
export function patchLayers(state: MapState, patches: readonly LayerPatch[]): CommandOutcome {
  let current = state;
  const inverses: LayerPatch[] = [];
  for (const patch of patches) {
    const outcome = patchLayer(current, patch.layerId, patch.remove, patch.insert);
    if (!outcome.ok) return outcome;
    current = outcome.state;
    inverses.unshift(outcome.inverse.params as LayerPatch);
  }
  return succeed(current, { type: 'layers.patchMany', params: { patches: inverses } });
}

/** Internal: inverse step of commands that change several layers at once. */
export const patchManyLayers = defineCommand({
  type: 'layers.patchMany',
  mcpName: 'patch_many_layers',
  title: 'Change elements',
  description: 'Internal: applies several layer patches in order.',
  internal: true,
  params: z.object({ patches: z.array(layerPatchSchema) }).strict(),
  example: { patches: [{ layerId: 'id-4', remove: ['id-7'], insert: [] }] },
  apply: (state, p) => patchLayers(state, p.patches),
});

/** The patch that turns a layer's element list into `next` (same rules as setLayerElements). */
export function layerPatch(
  before: readonly Element[],
  layerId: string,
  next: readonly Element[],
): LayerPatch {
  const had = new Set(before);
  const keeps = new Set(next);
  return {
    layerId,
    remove: before.filter((e) => !keeps.has(e)).map((e) => e.id),
    insert: next.flatMap((element, index) => (had.has(element) ? [] : [{ index, element }])),
  };
}
