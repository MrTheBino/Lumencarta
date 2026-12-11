import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MapDocument } from '../../src/document/document';
import { sequentialIdGenerator } from '../../src/model/ids';
import {
  parseRecording,
  Recorder,
  replayRecording,
  serializeRecording,
} from '../../src/session/recording';
import { scriptArb, toInvocation } from '../arbitraries';
import { freshMap, registry } from '../helpers';

const room = (id: string, x: number) => ({
  type: 'room.add',
  params: {
    id,
    layerId: 'id-3',
    shape: { type: 'rectangle', x, y: 1, width: 3, height: 2 },
  },
});

describe('recorded actions (ADR-0025)', () => {
  it('records commands, transactions, undo, redo and a new map; the replay gives the same map', () => {
    const doc = new MapDocument(registry, freshMap());
    const recorder = new Recorder(doc, '0.16.0', new Date('2026-12-11T10:00:00Z'));
    doc.dispatch(room('a', 1));
    doc.transaction('Two rooms', () => {
      doc.dispatch(room('b', 6));
      doc.dispatch(room('c', 11));
    });
    doc.undo(1);
    doc.redo(1);
    doc.undo(1);
    expect(doc.undo(5)).toHaveLength(1); // only one step left: the count recorded is 1
    doc.dispatch(room('d', 2));
    const recording = recorder.stop();
    const atStop = doc.state;
    doc.dispatch(room('e', 20)); // after stop: not recorded
    expect(recording.steps).toEqual([
      { do: room('a', 1) },
      { transaction: 'Two rooms', steps: [room('b', 6), room('c', 11)] },
      { undo: 1 },
      { redo: 1 },
      { undo: 1 },
      { undo: 1 },
      { do: room('d', 2) },
    ]);
    expect(recording.started).toBe('2026-12-11T10:00:00.000Z');
    const parsed = parseRecording(serializeRecording(recording));
    if (!parsed.ok) throw new Error(parsed.message);
    const replay = replayRecording(registry, parsed.recording);
    expect(replay).toMatchObject({ ok: true, matches: true, steps: 7 });
    if (replay.ok) expect(replay.map).toEqual(atStop);
  });

  it('a rolled-back transaction is not recorded; a replaced map is', () => {
    const doc = new MapDocument(registry, freshMap());
    const recorder = new Recorder(doc, 'test');
    expect(() =>
      doc.transaction('Broken', () => {
        doc.dispatch(room('a', 1));
        throw new Error('stop');
      }),
    ).toThrow('stop');
    const other = freshMap();
    doc.replace({ ...other, name: 'Other' });
    doc.dispatch(room('b', 4));
    const recording = recorder.stop();
    expect(recording.steps.map((s) => Object.keys(s)[0])).toEqual(['replace', 'do']);
    expect(replayRecording(registry, recording)).toMatchObject({ ok: true, matches: true });
  });

  it('reports the first step that fails, and whether the end differs', () => {
    const doc = new MapDocument(registry, freshMap());
    const recorder = new Recorder(doc, 'test');
    doc.dispatch(room('a', 1));
    const recording = recorder.stop();
    const broken = { ...recording, steps: [...recording.steps, { do: room('a', 5) }] };
    expect(replayRecording(registry, broken)).toMatchObject({
      ok: false,
      step: 2,
      message: expect.stringMatching(/^Step 2: room\.add failed: .*already used/) as unknown,
    });
    const shortUndo = { ...recording, steps: [{ undo: 3 }] };
    expect(replayRecording(registry, shortUndo)).toMatchObject({
      ok: false,
      step: 1,
      message: 'Step 1: undo 3 reverted only 0 steps',
    });
    const otherEnd = { ...recording, steps: [] };
    expect(replayRecording(registry, otherEnd)).toMatchObject({ ok: true, matches: false });
  });

  it('refuses other files, newer versions and damaged recordings with clear messages', () => {
    expect(parseRecording('{ nope')).toMatchObject({
      ok: false,
      message: expect.stringContaining('not valid JSON') as unknown,
    });
    expect(parseRecording('{"format":"lumencarta-map"}')).toEqual({
      ok: false,
      message: 'This is not a Lumencarta recording (.lcrec).',
    });
    expect(parseRecording('{"format":"lumencarta-recording","version":2}')).toMatchObject({
      ok: false,
      message: expect.stringContaining('newer Lumencarta (recording format 2') as unknown,
    });
    expect(
      parseRecording(
        '{"format":"lumencarta-recording","version":1,"app":"x","started":"y","map":{},"steps":[{"undo":0}],"end":{}}',
      ),
    ).toMatchObject({ ok: false, message: expect.stringContaining('damaged') as unknown });
    const bad = {
      format: 'lumencarta-recording',
      version: 1,
      app: 'x',
      started: 'y',
      map: {},
      steps: [],
      end: {},
    };
    const parsed = parseRecording(JSON.stringify(bad));
    if (!parsed.ok) throw new Error(parsed.message);
    expect(replayRecording(registry, parsed.recording)).toMatchObject({ ok: false, step: 0 });
  });

  it('property: random edits with undo, redo and transactions replay to exactly the same map', () => {
    fc.assert(
      fc.property(scriptArb, fc.array(fc.nat(3), { maxLength: 6 }), (script, undos) => {
        const doc = new MapDocument(registry, freshMap());
        const ids = sequentialIdGenerator('gen');
        const recorder = new Recorder(doc, 'test');
        script.forEach((step, i) => {
          doc.transaction(`step ${String(i)}`, () => {
            for (const intent of step) doc.dispatch(toInvocation(intent, doc.state, ids));
          });
          const u = undos[i] ?? 0;
          if (u > 0) {
            doc.undo(u);
            if (i % 2 === 0) doc.redo(1);
          }
        });
        const recording = recorder.stop();
        const replay = replayRecording(registry, recording);
        expect(replay).toMatchObject({ ok: true, matches: true });
        if (replay.ok) expect(replay.map).toEqual(doc.state);
      }),
      { numRuns: 150 },
    );
  });
});
