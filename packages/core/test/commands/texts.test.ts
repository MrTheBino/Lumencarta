import { describe, expect, it } from 'vitest';
import { createExampleMap } from '../../src/commands/example-map';
import { alignBox } from '../../src/elements/align';
import {
  isTextElement,
  TEXT_BORDER,
  textExtent,
  textLayout,
  type TextElement,
} from '../../src/elements/text';
import type { MapState } from '../../src/model/types';
import { applyInvocation } from '../../src/commands/dispatch';
import { executeAndUndo, freshMap, registry, run, runFailing } from '../helpers';

const texts = (m: MapState) =>
  m.floors.flatMap((f) => f.layers.flatMap((l) => l.elements)).filter(isTextElement);
const only = (m: MapState): TextElement => {
  const [text] = texts(m);
  if (!text) throw new Error('no text');
  return text;
};
const base = { id: 't', layerId: 'id-3', text: '12', x: 2, y: 3 };
const withText = (more: object = {}) => run(freshMap(), 'text.add', { ...base, ...more }).state;

const notesOf = (state: MapState, type: string, params: unknown) => {
  const outcome = applyInvocation(registry, state, { type, params });
  return outcome.ok ? outcome.notes : outcome.error;
};

describe('text.add', () => {
  it('writes in cells with readable defaults; undo restores exactly', () => {
    const before = freshMap();
    const r = executeAndUndo(before, 'text.add', base);
    expect(only(r.after)).toEqual({
      id: 't',
      kind: 'text',
      text: '12',
      x: 512,
      y: 768,
      rotation: 0,
      font: 'alegreya-sans',
      size: 0.5,
      align: 'center',
      color: '2a211a',
      audience: 'all',
      outline: { color: 'f5eed9', width: 0.08 },
    });
    expect(r.undone).toEqual(before);
  });

  it('takes the whole look, pixels, and a box with defaults', () => {
    const text = only(
      withText({
        unit: 'px',
        font: 'cinzel',
        bold: true,
        italic: true,
        opacity: 0.5,
        width: 4,
        outline: null,
        box: {},
        audience: 'gm',
      }),
    );
    expect(text).toMatchObject({ x: 2, y: 3, bold: true, italic: true, opacity: 0.5, width: 4 });
    expect(text.box).toEqual({ fill: 'f5eed9', opacity: 0.9, border: '2a211a', padding: 0.5 });
    expect('outline' in text).toBe(false);
    expect(text.audience).toBe('gm');
  });

  it('brings line breaks, tabs and separate accents into one form', () => {
    const text = 'Ho\u0308hle\r\na\tb\rc\u200b\u2028d';
    expect(only(withText({ text })).text).toBe('Höhle\na b\nc\nd');
  });

  it('says which letters and styles the font does not have', () => {
    const notes = (more: object) => notesOf(freshMap(), 'text.add', { ...base, ...more });
    expect(notes({})).toBeUndefined();
    expect(notes({ text: 'Ω und 龍' })).toEqual([
      'Alegreya Sans does not have Ω 龍: a box is drawn instead.',
    ]);
    expect(notes({ font: 'im-fell-english', bold: true })).toEqual([
      'IM Fell English has no bold letters.',
    ]);
    expect(notes({ font: 'cinzel', bold: true, italic: true })).toEqual([
      'Cinzel has no italic letters in bold.',
    ]);
    expect(notes({ font: 'cinzel', italic: true })).toEqual(['Cinzel has no italic letters.']);
  });

  it('fails clearly: unknown layer or font, used ID, empty or too long text', () => {
    const map = freshMap();
    expect(runFailing(map, 'text.add', { ...base, layerId: 'nope' }).code).toBe('not_found');
    expect(runFailing(map, 'text.add', { ...base, id: 'id-3' }).code).toBe('conflict');
    expect(runFailing(map, 'text.add', { ...base, font: 'comic' })).toMatchObject({
      code: 'invalid_params',
      message: expect.stringMatching(/Unknown font.*alegreya-sans, signika/) as unknown,
    });
    for (const text of ['', ' \n ', 'x'.repeat(2001), 'a\u0007b'])
      expect(runFailing(map, 'text.add', { ...base, text }).code).toBe('invalid_params');
    for (const more of [{ size: 0 }, { color: 'red' }, { outline: { color: '000000', width: 2 } }])
      expect(runFailing(map, 'text.add', { ...base, ...more }).code).toBe('invalid_params');
  });
});

describe('text.update', () => {
  it('changes only what is given; undo restores exactly', () => {
    const before = createExampleMap();
    const r = executeAndUndo(before, 'text.update', { id: 'id-20', text: 'Die Gruft', x: 3 });
    expect(only(r.after)).toEqual({ ...only(before), text: 'Die Gruft', x: 768 });
    expect(r.undone).toEqual(before);
  });

  it('every value can be set and taken away again, back to the same text', () => {
    const before = withText();
    const set = run(before, 'text.update', {
      id: 't',
      y: 100,
      unit: 'px',
      rotation: 45,
      font: 'kalam',
      size: 2,
      bold: true,
      italic: true,
      align: 'right',
      color: '112233',
      opacity: 0.3,
      width: 3,
      outline: null,
      box: { border: null },
      audience: 'gm',
    }).state;
    expect(only(set)).toMatchObject({ y: 100, bold: true, box: { border: null }, width: 3 });
    expect(only(set).outline).toBeUndefined();
    const back = run(set, 'text.update', {
      id: 't',
      y: 3,
      rotation: 0,
      font: 'alegreya-sans',
      size: 0.5,
      bold: false,
      italic: false,
      align: 'center',
      color: '2a211a',
      opacity: 1,
      width: null,
      outline: { color: 'f5eed9' },
      box: null,
      audience: 'all',
    }).state;
    expect(back).toEqual(before);
  });

  it('fails clearly: unknown text, another kind, no change; notes as for a new text', () => {
    const map = withText();
    expect(runFailing(map, 'text.update', { id: 'nope', size: 1 }).code).toBe('not_found');
    expect(runFailing(createExampleMap(), 'text.update', { id: 'id-16', size: 1 })).toMatchObject({
      code: 'invalid_params',
      message: 'Element "id-16" is a connection, not a text.',
    });
    expect(runFailing(map, 'text.update', { id: 't', text: '12' }).code).toBe('no_change');
    expect(notesOf(map, 'text.update', { id: 't', text: 'Ω' })).toHaveLength(1);
  });
});

describe('texts among the other elements', () => {
  it('can be moved and removed; undo is exact', () => {
    const before = withText();
    const moved = executeAndUndo(before, 'elements.move', { moves: [{ id: 't', dx: 1, dy: -1 }] });
    expect(only(moved.after)).toMatchObject({ x: 768, y: 512 });
    expect(moved.undone).toEqual(before);
    const removed = executeAndUndo(before, 'element.remove', { id: 't' });
    expect(texts(removed.after)).toEqual([]);
    expect(removed.undone).toEqual(before);
  });

  it('their size counts the outline and the box, in cells', () => {
    const bare = only(withText({ outline: null, size: 2 }));
    const { width, height } = textLayout(bare);
    expect(textExtent(bare)).toEqual({ width: width * 2, height: height * 2 });
    const grown = (more: object) => textExtent(only(withText({ size: 2, ...more }))).width;
    expect(grown({ outline: { color: '000000', width: 0.1 } })).toBeCloseTo((width + 0.2) * 2, 9);
    expect(grown({ box: { padding: 1 } })).toBeCloseTo((width + 2 + 2 * TEXT_BORDER) * 2, 9);
    expect(grown({ box: { padding: 1, border: null } })).toBeCloseTo((width + 2) * 2, 9);
  });

  it('a wider limit in cells gives fewer lines, whatever the letter size', () => {
    const count = (size: number, width: number) =>
      textLayout(only(withText({ text: 'a chest with gold', size, width }))).lines.length;
    expect(count(1, 3)).toBeGreaterThan(count(1, 20));
    expect(count(1, 3)).toBe(count(2, 6));
  });

  it('are aligned by the box they are drawn in, turned', () => {
    const text = only(withText({ rotation: 90 }));
    const { width, height } = textExtent(text);
    const box = alignBox(text, 256, () => undefined);
    expect((box?.x1 ?? 0) - (box?.x0 ?? 0)).toBeCloseTo(height * 256, 6);
    expect((box?.y1 ?? 0) - (box?.y0 ?? 0)).toBeCloseTo(width * 256, 6);
  });
});
