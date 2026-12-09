import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { defineCommand } from '../../src/commands/define';
import { succeed } from '../../src/commands/types';
import {
  HistoryCorruptionError,
  MapDocument,
  type DocumentListener,
} from '../../src/document/document';
import { History } from '../../src/document/history';
import { createBuiltinRegistry } from '../../src/registry/builtins';
import { freshMap, registry } from '../helpers';

const rename = (name: string) => ({ type: 'floor.rename', params: { id: 'id-2', name } });
const floorName = (doc: MapDocument) => doc.state.floors[0]?.name;

describe('MapDocument dispatch, undo, redo', () => {
  it('records one step per command with the command title as label', () => {
    const doc = new MapDocument(registry, freshMap());
    expect(doc.dispatch(rename('A')).ok).toBe(true);
    expect(
      doc.dispatch({ type: 'layer.setVisible', params: { id: 'id-3', visible: false } }).ok,
    ).toBe(true);
    expect(doc.history).toMatchObject({
      canUndo: true,
      canRedo: false,
      undoLabel: 'Show or hide layer',
      undoSteps: ['Rename floor', 'Show or hide layer'],
    });
  });

  it('undoes and redoes back to exactly the same states', () => {
    const start = freshMap();
    const doc = new MapDocument(registry, start);
    doc.dispatch(rename('A'));
    const afterA = doc.state;
    doc.dispatch(rename('B'));
    const afterB = doc.state;
    expect(doc.undo(2)).toEqual(['Rename floor', 'Rename floor']);
    expect(doc.state).toEqual(start);
    expect(doc.redo()).toEqual(['Rename floor']);
    expect(doc.state).toEqual(afterA);
    expect(doc.redo()).toEqual(['Rename floor']);
    expect(doc.state).toEqual(afterB);
    expect(doc.history.redoSteps).toEqual([]);
  });

  it('stops at the ends of the history', () => {
    const doc = new MapDocument(registry, freshMap());
    expect(doc.undo()).toEqual([]);
    expect(doc.redo()).toEqual([]);
    doc.dispatch(rename('A'));
    expect(doc.undo(5)).toEqual(['Rename floor']);
    expect(doc.redo(5)).toEqual(['Rename floor']);
  });

  it('clears the redo stack on a new command', () => {
    const doc = new MapDocument(registry, freshMap());
    doc.dispatch(rename('A'));
    doc.undo();
    expect(doc.history.canRedo).toBe(true);
    doc.dispatch(rename('B'));
    expect(doc.history.canRedo).toBe(false);
  });

  it('leaves state and history unchanged when a command fails', () => {
    const start = freshMap();
    const doc = new MapDocument(registry, start);
    const result = doc.dispatch({ type: 'floor.remove', params: { id: 'id-2' } });
    expect(result).toMatchObject({ ok: false, error: { code: 'conflict' } });
    expect(doc.state).toBe(start);
    expect(doc.history.canUndo).toBe(false);
  });

  it('redo recreates the same IDs', () => {
    const doc = new MapDocument(registry, freshMap());
    doc.dispatch({ type: 'floor.add', params: { id: 'f2', layerId: 'l2', name: 'Upper' } });
    const added = doc.state;
    doc.undo();
    doc.redo();
    expect(doc.state).toEqual(added);
  });

  it('notifies listeners with the reason and can unsubscribe', () => {
    const doc = new MapDocument(registry, freshMap());
    const listener = vi.fn<DocumentListener>();
    const unsubscribe = doc.subscribe(listener);
    doc.dispatch(rename('A'));
    doc.undo();
    doc.redo();
    doc.markSaved();
    doc.replace(freshMap());
    expect(listener.mock.calls.map((c) => c[1])).toEqual([
      'dispatch',
      'undo',
      'redo',
      'saved',
      'replace',
    ]);
    unsubscribe();
    doc.dispatch(rename('B'));
    expect(listener).toHaveBeenCalledTimes(5);
  });
});

describe('MapDocument transactions', () => {
  it('groups several commands into one undo step', () => {
    const start = freshMap();
    const doc = new MapDocument(registry, start);
    doc.transaction('Build upper floor', () => {
      doc.dispatch({ type: 'floor.add', params: { id: 'f2', layerId: 'l2', name: 'Upper' } });
      doc.dispatch({ type: 'layer.add', params: { floorId: 'f2', id: 'l3', name: 'Props' } });
      doc.transaction('nested joins the outer step', () => doc.dispatch(rename('Ground')));
    });
    const built = doc.state;
    expect(doc.history.undoSteps).toEqual(['Build upper floor']);
    doc.undo();
    expect(doc.state).toEqual(start);
    doc.redo();
    expect(doc.state).toEqual(built);
  });

  it('reverts everything and rethrows when the body throws', () => {
    const start = freshMap();
    const doc = new MapDocument(registry, start);
    expect(() =>
      doc.transaction('Broken', () => {
        doc.dispatch(rename('A'));
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(doc.state).toEqual(start);
    expect(doc.history.canUndo).toBe(false);
  });

  it('records nothing for an empty transaction and returns the body result', () => {
    const doc = new MapDocument(registry, freshMap());
    expect(doc.transaction('Nothing', () => 42)).toBe(42);
    expect(doc.history.canUndo).toBe(false);
  });

  it('refuses undo, redo and replace inside a transaction', () => {
    const doc = new MapDocument(registry, freshMap());
    doc.transaction('T', () => {
      expect(() => doc.undo()).toThrow(/transaction is open/);
      expect(() => doc.redo()).toThrow(/transaction is open/);
      expect(() => {
        doc.replace(freshMap());
      }).toThrow(/transaction is open/);
    });
  });
});

describe('MapDocument dirty tracking', () => {
  it('is dirty after changes and clean again at the saved position', () => {
    const doc = new MapDocument(registry, freshMap());
    expect(doc.history.isDirty).toBe(false);
    doc.dispatch(rename('A'));
    expect(doc.history.isDirty).toBe(true);
    doc.markSaved();
    expect(doc.history.isDirty).toBe(false);
    doc.undo();
    expect(doc.history.isDirty).toBe(true); // undo past the save point
    doc.redo();
    expect(doc.history.isDirty).toBe(false);
    doc.undo();
    doc.dispatch(rename('B')); // the saved step is gone from the redo stack
    expect(doc.history.isDirty).toBe(true);
  });

  it('replace starts clean with an empty history', () => {
    const doc = new MapDocument(registry, freshMap());
    doc.dispatch(rename('A'));
    doc.replace(freshMap());
    expect(doc.history).toMatchObject({ canUndo: false, canRedo: false, isDirty: false });
  });
});

describe('MapDocument history limits', () => {
  it('drops the oldest steps beyond the step limit and stays exact about dirtiness', () => {
    const doc = new MapDocument(registry, freshMap(), {
      maxSteps: 2,
      maxBytes: Number.MAX_SAFE_INTEGER,
    });
    doc.dispatch(rename('A'));
    doc.dispatch(rename('B'));
    doc.markSaved();
    doc.dispatch(rename('C'));
    expect(doc.history.undoSteps).toHaveLength(2);
    doc.undo();
    expect(floorName(doc)).toBe('B');
    expect(doc.history.isDirty).toBe(false);
    doc.undo();
    expect(floorName(doc)).toBe('A'); // "A" itself was dropped and can no longer be undone
    expect(doc.history.canUndo).toBe(false);
    expect(doc.history.isDirty).toBe(true);
  });

  it('drops the oldest steps beyond the byte limit but always keeps the newest step', () => {
    const history = new History({ maxSteps: 100, maxBytes: 1 });
    history.push('A', [rename('A')], [rename('x')]);
    history.push('B', [rename('B')], [rename('A')]);
    expect(history.undoLabels).toEqual(['B']);
    expect(history.bytes).toBeGreaterThan(1);
  });

  it('tracks memory use through undo, redo and new steps', () => {
    const history = new History();
    history.push('A', [rename('A')], [rename('x')]);
    const one = history.bytes;
    history.markUndone();
    history.markRedone([rename('x')]);
    expect(history.bytes).toBe(one);
    history.markUndone();
    history.push('B', [rename('B')], [rename('x')]);
    expect(history.bytes).toBe(one);
    expect(() => history.markRedone([])).toThrow(/Nothing to redo/);
    history.markUndone();
    expect(() => history.markUndone()).toThrow(/Nothing to undo/);
  });
});

describe('MapDocument broken inverses', () => {
  it('reports a command whose inverse cannot be applied as history corruption', () => {
    const local = createBuiltinRegistry();
    local.registerCommand(
      defineCommand({
        type: 'test.badInverse',
        mcpName: 'test_bad_inverse',
        title: 'Bad inverse',
        description: 'Returns an inverse that cannot be applied.',
        params: z.object({}),
        example: {},
        apply: (state) => succeed(state, { type: 'floor.remove', params: { id: 'nope' } }),
      }),
    );
    const doc = new MapDocument(local, freshMap());
    doc.dispatch({ type: 'test.badInverse', params: {} });
    expect(() => doc.undo()).toThrow(HistoryCorruptionError);
  });

  it('reports a step that cannot be redone as history corruption', () => {
    const local = createBuiltinRegistry();
    let calls = 0;
    local.registerCommand(
      defineCommand({
        type: 'test.once',
        mcpName: 'test_once',
        title: 'Works once',
        description: 'Succeeds the first time only.',
        params: z.object({}),
        example: {},
        apply: (state) =>
          calls++ === 0
            ? succeed(state, { type: 'map.setProperties', params: { name: state.name } })
            : { ok: false, error: { code: 'conflict', message: 'not again' } },
      }),
    );
    const doc = new MapDocument(local, freshMap());
    doc.dispatch({ type: 'test.once', params: {} });
    doc.undo();
    expect(() => doc.redo()).toThrow(/Cannot redo "Works once": not again/);
  });
});
