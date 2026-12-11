/** Frame statistics (pure; used by the performance scenes and the frame tracer, ADR-0025). */
export interface Stats {
  frames: number;
  avgFps: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  worstMs: number;
}

export function stats(times: number[]): Stats {
  const sorted = [...times].sort((a, b) => a - b);
  const at = (q: number): number =>
    sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
  const mean = sorted.reduce((sum, t) => sum + t, 0) / Math.max(1, sorted.length);
  const round = (n: number): number => Number(n.toFixed(2));
  return {
    frames: sorted.length,
    avgFps: round(1000 / mean),
    meanMs: round(mean),
    p50Ms: round(at(0.5)),
    p95Ms: round(at(0.95)),
    p99Ms: round(at(0.99)),
    worstMs: round(at(1)),
  };
}
