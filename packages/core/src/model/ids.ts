import type { Id } from './types';

/** Produces new IDs. Injected, so tests and replays are deterministic (ADR-0008). */
export type IdGenerator = () => Id;

/** Default generator: random UUIDs (available in Node and in the webview). */
export const randomIdGenerator: IdGenerator = () => crypto.randomUUID();

/** Deterministic generator for tests: `prefix-1`, `prefix-2`, … */
export function sequentialIdGenerator(prefix = 'id'): IdGenerator {
  let next = 1;
  return () => `${prefix}-${String(next++)}`;
}
