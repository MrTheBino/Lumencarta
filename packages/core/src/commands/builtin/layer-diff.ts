import type { Element, MapState } from '../../model/types';
import { findLayer } from '../../model/queries';
import { fail, type CommandOutcome } from '../types';
import { patchLayer } from './patch';

/**
 * Replaces a layer's element list with `next` as one exact, undoable patch: elements that are the
 * same object in both lists are kept; all others are removed and inserted at their final index.
 * Kept elements must keep their relative order.
 */
export function setLayerElements(
  state: MapState,
  layerId: string,
  next: readonly Element[],
): CommandOutcome {
  const found = findLayer(state, layerId);
  if (!found) return fail('not_found', `No layer with ID "${layerId}".`);
  const before = new Set(found.layer.elements);
  const after = new Set(next);
  const remove = found.layer.elements.filter((e) => !after.has(e)).map((e) => e.id);
  const insert = next.flatMap((element, index) =>
    before.has(element) ? [] : [{ index, element }],
  );
  return patchLayer(state, layerId, remove, insert);
}
