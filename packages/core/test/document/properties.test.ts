import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MapDocument } from '../../src/document/document';
import { checkInvariants } from '../../src/model/invariants';
import { sequentialIdGenerator } from '../../src/model/ids';
import { scriptArb, toInvocation, type Intent } from '../arbitraries';
import { freshMap, registry } from '../helpers';

/** Runs a script; returns the document and the state after each recorded step. */
function play(script: readonly (readonly Intent[])[]) {
  const doc = new MapDocument(registry, freshMap());
  const nextId = sequentialIdGenerator('gen');
  const states = [doc.state];
  for (const step of script) {
    const before = doc.history.undoSteps.length;
    doc.transaction('Step', () => {
      for (const intent of step) {
        const result = doc.dispatch(toInvocation(intent, doc.state, nextId));
        expect(checkInvariants(doc.state)).toEqual([]);
        if (!result.ok) expect(result.error.message.length).toBeGreaterThan(0);
      }
    });
    if (doc.history.undoSteps.length > before) states.push(doc.state);
  }
  return { doc, states };
}

describe('undo/redo properties (random command sequences)', () => {
  it('undoing everything restores the exact initial state; redoing everything the exact final state', () => {
    fc.assert(
      fc.property(scriptArb, (script) => {
        const { doc, states } = play(script);
        const final = doc.state;
        doc.undo(states.length);
        expect(doc.state).toEqual(states[0]);
        doc.redo(states.length);
        expect(doc.state).toEqual(final);
      }),
      { numRuns: 300 },
    );
  });

  it('each single undo goes back exactly one recorded step', () => {
    fc.assert(
      fc.property(scriptArb, (script) => {
        const { doc, states } = play(script);
        for (let i = states.length - 1; i > 0; i--) {
          expect(doc.state).toEqual(states[i]);
          doc.undo();
          expect(checkInvariants(doc.state)).toEqual([]);
        }
        expect(doc.state).toEqual(states[0]);
      }),
      { numRuns: 200 },
    );
  });
});
