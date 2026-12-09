/** Small deterministic random generator (mulberry32): equal seeds give equal sequences. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable seed from numbers (FNV-1a over values rounded to 1/16). */
export function seedFrom(values: readonly number[]): number {
  let h = 2166136261;
  for (const v of values) {
    h ^= Math.round(v * 16);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
