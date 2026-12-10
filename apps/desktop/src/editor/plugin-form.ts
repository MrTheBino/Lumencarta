/**
 * Form fields for a plugin command, built from its JSON Schema (ADR-0019). Plain strings,
 * numbers, booleans and choices get their own input; anything else is entered as JSON.
 */

export type FieldKind = 'text' | 'number' | 'integer' | 'boolean' | 'choice' | 'layer' | 'json';

export interface Field {
  readonly key: string;
  readonly kind: FieldKind;
  readonly label: string;
  readonly description: string;
  readonly required: boolean;
  readonly choices: readonly string[];
  /** Initial value: the example's, else the default, else empty. */
  readonly initial: string | boolean;
}

type Schema = Record<string, unknown>;

const asRecord = (value: unknown): Schema =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Schema) : {};

function kindOf(key: string, schema: Schema): FieldKind {
  if (Array.isArray(schema['enum']) && schema['enum'].every((v) => typeof v === 'string'))
    return 'choice';
  switch (schema['type']) {
    case 'string':
      return key === 'layerId' ? 'layer' : 'text';
    case 'number':
      return 'number';
    case 'integer':
      return 'integer';
    case 'boolean':
      return 'boolean';
    default:
      return 'json';
  }
}

/** `layerId` → "Layer id", `maxCount` → "Max count". */
function labelOf(key: string): string {
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function initialOf(kind: FieldKind, value: unknown): string | boolean {
  if (kind === 'boolean') return value === true;
  if (value === undefined) return '';
  if (kind === 'json') return JSON.stringify(value);
  return typeof value === 'string' ? value : JSON.stringify(value);
}

export function formFields(schema: Schema, example: Record<string, unknown>): Field[] {
  const properties = asRecord(schema['properties']);
  const required = Array.isArray(schema['required']) ? (schema['required'] as unknown[]) : [];
  return Object.entries(properties).map(([key, raw]) => {
    const property = asRecord(raw);
    const kind = kindOf(key, property);
    return {
      key,
      kind,
      label: kind === 'layer' ? 'Layer' : labelOf(key),
      description: typeof property['description'] === 'string' ? property['description'] : '',
      required: required.includes(key),
      choices: Array.isArray(property['enum']) ? property['enum'].map(String) : [],
      initial: initialOf(kind, key in example ? example[key] : property['default']),
    };
  });
}

/**
 * The parameters from the form values. Empty optional fields are left out (the plugin's default
 * applies). Throws with a message naming the field when a value cannot be read.
 */
export function formParams(
  fields: readonly Field[],
  values: Readonly<Record<string, string | boolean>>,
): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  for (const field of fields) {
    const value = values[field.key] ?? field.initial;
    if (field.kind === 'boolean') {
      params[field.key] = value === true;
      continue;
    }
    const text = typeof value === 'string' ? value.trim() : '';
    if (text === '') {
      if (field.required) throw new Error(`${field.label} is required.`);
      continue;
    }
    if (field.kind === 'number' || field.kind === 'integer') {
      const number = Number(text);
      if (!Number.isFinite(number)) throw new Error(`${field.label} must be a number.`);
      params[field.key] = number;
    } else if (field.kind === 'json') {
      try {
        params[field.key] = JSON.parse(text) as unknown;
      } catch {
        throw new Error(`${field.label} must be JSON, e.g. {"pack": "…", "path": "…"}.`);
      }
    } else {
      params[field.key] = text;
    }
  }
  return params;
}
