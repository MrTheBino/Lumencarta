import { describe, expect, it } from 'vitest';
import { checkElements } from '../../src/elements/validate';
import type { Element, MapState } from '../../src/model/types';
import { freshMap, registry } from '../helpers';

const withElements = (m: MapState, elements: Element[]): MapState => {
  const floor = m.floors[0];
  const layer = floor?.layers[0];
  if (!floor || !layer) throw new Error('fixture');
  return { ...m, floors: [{ ...floor, layers: [{ ...layer, elements }] }] };
};
const bad = { id: 'a', kind: 'asset', pack: 'p', path: 'x.png', x: 0, y: 0, scale: -1 } as Element;

describe('checkElements after a command', () => {
  it('skips elements that are the same objects as before, checks every new one', () => {
    const before = withElements(freshMap(), [bad]);
    // Unchanged (the same object): not checked again.
    expect(checkElements(withElements(before, [bad]), registry, before)).toEqual([]);
    // Without the state before, or as a new object, it is checked.
    expect(checkElements(withElements(before, [bad]), registry)).not.toEqual([]);
    expect(checkElements(withElements(before, [{ ...bad }]), registry, before)).not.toEqual([]);
  });
});
