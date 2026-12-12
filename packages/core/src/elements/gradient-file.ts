import { z } from 'zod';
import { gradientSchema, sortedGradient } from './surface-color';

/** A gradient with a name: built in, saved by the user, or in a file. */
export const namedGradientSchema = z
  .object({ name: z.string().trim().min(1).max(60), stops: gradientSchema })
  .strict();
export type NamedGradient = z.infer<typeof namedGradientSchema>;

/** Lumencarta's own gradients. */
export const BUILTIN_GRADIENTS: readonly NamedGradient[] = [
  {
    name: 'Rust',
    stops: [
      { at: 0, color: '1c0f0a' },
      { at: 0.45, color: '7a3515' },
      { at: 0.75, color: 'b8682a' },
      { at: 1, color: 'e8b070' },
    ],
  },
  {
    name: 'Moss',
    stops: [
      { at: 0, color: '10160c' },
      { at: 0.5, color: '4a5f2a' },
      { at: 1, color: 'b9c47a' },
    ],
  },
  {
    name: 'Ice',
    stops: [
      { at: 0, color: '0d2436' },
      { at: 0.5, color: '5d9cc0' },
      { at: 1, color: 'f2fbff' },
    ],
  },
  {
    name: 'Gold',
    stops: [
      { at: 0, color: '2a1704' },
      { at: 0.4, color: '8a5a10' },
      { at: 0.75, color: 'dda93a' },
      { at: 1, color: 'fff3c0' },
    ],
  },
  {
    name: 'Night',
    stops: [
      { at: 0, color: '05060f' },
      { at: 0.6, color: '2c3763' },
      { at: 1, color: '9fb0dc' },
    ],
  },
];

/** File extension of gradients. */
export const GRADIENT_EXTENSION = '.lcgradients';
const FORMAT = 'lumencarta-gradients';
const VERSION = 1;

const fileSchema = z.object({
  format: z.literal(FORMAT),
  version: z.number().int().min(1),
  gradients: z.array(namedGradientSchema).min(1).max(500),
});

/** The text of a gradient file. */
export function serializeGradients(gradients: readonly NamedGradient[]): string {
  return `${JSON.stringify({ format: FORMAT, version: VERSION, gradients }, null, 2)}\n`;
}

/** Reads a gradient file. Never throws; says what is wrong with a damaged one. */
export function parseGradients(
  text: string,
):
  | { readonly ok: true; readonly gradients: NamedGradient[] }
  | { readonly ok: false; readonly message: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, message: 'This is not a gradient file of Lumencarta.' };
  }
  const head = z.object({ format: z.literal(FORMAT), version: z.number() }).safeParse(raw);
  if (!head.success) return { ok: false, message: 'This is not a gradient file of Lumencarta.' };
  if (head.data.version > VERSION)
    return { ok: false, message: 'A newer Lumencarta wrote this file. Please update Lumencarta.' };
  const parsed = fileSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      message: `The gradient file is damaged at ${issue?.path.join('.') ?? ''}: ${issue?.message ?? ''}`,
    };
  }
  return {
    ok: true,
    gradients: parsed.data.gradients.map((g) => ({ ...g, stops: sortedGradient(g.stops) })),
  };
}
