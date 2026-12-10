import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { formFields, formParams } from '../src/editor/plugin-form';

const schema = z.toJSONSchema(
  z.object({
    layerId: z.string().describe('Layer for the traps'),
    count: z.number().int().min(1).default(5),
    spread: z.number().optional(),
    kind: z.enum(['pit', 'darts']).default('pit'),
    hidden: z.boolean().default(false),
    asset: z.object({ pack: z.string(), path: z.string() }).optional(),
    label: z.string().optional(),
  }),
  { io: 'input' },
);

describe('plugin forms', () => {
  const fields = formFields(schema, {
    layerId: 'id-3',
    asset: { pack: 'p', path: 'textures/a.png' },
  });

  it('turn each parameter into a fitting field with its initial value', () => {
    expect(fields.map((f) => [f.key, f.kind, f.label, f.required, f.initial])).toEqual([
      ['layerId', 'layer', 'Layer', true, 'id-3'],
      ['count', 'integer', 'Count', false, '5'],
      ['spread', 'number', 'Spread', false, ''],
      ['kind', 'choice', 'Kind', false, 'pit'],
      ['hidden', 'boolean', 'Hidden', false, false],
      ['asset', 'json', 'Asset', false, '{"pack":"p","path":"textures/a.png"}'],
      ['label', 'text', 'Label', false, ''],
    ]);
    expect(fields[0]?.description).toBe('Layer for the traps');
    expect(fields[3]?.choices).toEqual(['pit', 'darts']);
  });

  it('read the values back as parameters, leaving out empty optional fields', () => {
    expect(formParams(fields, { count: '7', hidden: true, spread: ' ' })).toEqual({
      layerId: 'id-3',
      count: 7,
      kind: 'pit',
      hidden: true,
      asset: { pack: 'p', path: 'textures/a.png' },
    });
  });

  it('say which field is wrong', () => {
    expect(() => formParams(fields, { layerId: '' })).toThrow('Layer is required.');
    expect(() => formParams(fields, { count: 'many' })).toThrow('Count must be a number.');
    expect(() => formParams(fields, { asset: '{pack' })).toThrow('Asset must be JSON');
  });

  it('handle schemas without properties', () => {
    expect(formFields({ type: 'object' }, {})).toEqual([]);
    expect(formParams([], {})).toEqual({});
  });
});
