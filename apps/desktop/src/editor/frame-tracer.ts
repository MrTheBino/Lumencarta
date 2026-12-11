/**
 * Frame traces per gesture (ADR-0025): from pointer down to pointer up on the map, or one scripted
 * stroke. Each frame of a gesture records the interval since the previous frame and the work
 * time (from the first ticker callback of the frame to the end of the render). The last
 * `KEEP` gestures are kept with their statistics.
 */
import { stats, type Stats } from './stats';

export const KEEP = 20;

export interface GestureTrace {
  readonly tool: string;
  /** Map size in cells, e.g. "100x100". */
  readonly map: string;
  readonly frames: number;
  readonly interval: Stats;
  readonly work: Stats;
  /** Milliseconds from the first to the last frame. */
  readonly durationMs: number;
}

interface Open {
  readonly tool: string;
  readonly map: string;
  readonly intervals: number[];
  readonly work: number[];
  first: number | null;
  last: number | null;
}

/** Clock-free: the caller passes `performance.now()` values, so the statistics can be tested. */
export class FrameTracer {
  #open: Open | null = null;
  #frameStart: number | null = null;
  readonly #done: GestureTrace[] = [];

  get active(): boolean {
    return this.#open !== null;
  }

  begin(tool: string, map: string): void {
    this.#open = { tool, map, intervals: [], work: [], first: null, last: null };
  }

  /** Start of a frame (the first ticker callback). */
  frameStart(now: number): void {
    this.#frameStart = now;
    const open = this.#open;
    if (!open) return;
    if (open.last !== null) open.intervals.push(now - open.last);
    open.first ??= now;
    open.last = now;
  }

  /** End of a frame's render (the last ticker callback). */
  frameEnd(now: number): void {
    if (this.#open && this.#frameStart !== null) this.#open.work.push(now - this.#frameStart);
  }

  /** Ends the gesture; returns its trace (null when nothing was open or no frame ran). */
  end(): GestureTrace | null {
    const open = this.#open;
    this.#open = null;
    if (!open || open.work.length === 0) return null;
    const trace: GestureTrace = {
      tool: open.tool,
      map: open.map,
      frames: open.work.length,
      interval: stats(open.intervals),
      work: stats(open.work),
      durationMs: Number(((open.last ?? 0) - (open.first ?? 0)).toFixed(1)),
    };
    this.#done.push(trace);
    if (this.#done.length > KEEP) this.#done.splice(0, this.#done.length - KEEP);
    return trace;
  }

  /** The kept gestures, oldest first. */
  gestures(): readonly GestureTrace[] {
    return [...this.#done];
  }

  clear(): void {
    this.#done.length = 0;
  }
}
