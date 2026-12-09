/** Parsers for the Godot value strings in `.dungeondraft_map` files. */

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

const NUMBER = String.raw`-?\d+(?:\.\d+)?(?:e[-+]?\d+)?`;
const VECTOR2 = new RegExp(String.raw`^\s*Vector2\(\s*(${NUMBER})\s*,\s*(${NUMBER})\s*\)\s*$`, 'i');
const POOL = /^\s*PoolVector2Array\((.*)\)\s*$/s;

/** `Vector2( x, y )`, or undefined when the text is not one. */
export function parseVector2(text: unknown): Vec2 | undefined {
  if (typeof text !== 'string') return undefined;
  const m = VECTOR2.exec(text);
  return m ? { x: Number(m[1]), y: Number(m[2]) } : undefined;
}

/** `PoolVector2Array( x1, y1, x2, y2, … )`, or undefined when the text is not one. */
export function parsePoolVector2Array(text: unknown): Vec2[] | undefined {
  if (typeof text !== 'string') return undefined;
  const m = POOL.exec(text);
  if (!m) return undefined;
  const body = (m[1] ?? '').trim();
  if (body === '') return [];
  const numbers = body.split(',').map((s) => s.trim());
  if (numbers.length % 2 !== 0 || numbers.some((s) => !new RegExp(`^${NUMBER}$`, 'i').test(s)))
    return undefined;
  const out: Vec2[] = [];
  for (let i = 0; i < numbers.length; i += 2)
    out.push({ x: Number(numbers[i]), y: Number(numbers[i + 1]) });
  return out;
}

/** `PoolByteArray( b1, b2, … )`, or undefined when the text is not one (or a value is not 0–255). */
export function parsePoolByteArray(text: unknown): Uint8Array | undefined {
  if (typeof text !== 'string') return undefined;
  const m = /^\s*PoolByteArray\((.*)\)\s*$/s.exec(text);
  if (!m) return undefined;
  const body = (m[1] ?? '').trim();
  if (body === '') return new Uint8Array(0);
  const parts = body.split(',');
  const out = new Uint8Array(parts.length);
  for (let i = 0; i < parts.length; i++) {
    const v = Number((parts[i] ?? '').trim());
    if (!Number.isInteger(v) || v < 0 || v > 255) return undefined;
    out[i] = v;
  }
  return out;
}
