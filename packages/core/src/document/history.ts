import type { Invocation } from '../commands/types';

/** One undo step: what was done and how to revert it (ADR-0006). */
export interface HistoryStep {
  /** Unique within a history; never reused. */
  readonly id: number;
  readonly label: string;
  /** Invocations as applied, in order. Redo replays them. */
  readonly forward: readonly Invocation[];
  /** Invocations that revert the step, in the order they must be applied. */
  readonly inverse: readonly Invocation[];
  /** Estimated memory use in bytes. */
  readonly bytes: number;
}

export interface HistoryLimits {
  readonly maxSteps: number;
  readonly maxBytes: number;
}

/** ADR-0006 defaults: 500 steps or 512 MB, whichever is reached first. */
export const DEFAULT_HISTORY_LIMITS: HistoryLimits = { maxSteps: 500, maxBytes: 512 * 1024 * 1024 };

/** Origin position: no step applied, nothing dropped. */
const ORIGIN = 0;
/** A saved position no step ever has: the state differs from every saved file. */
const NEVER_SAVED = -1;

/** Rough size of a step in memory: JavaScript strings use two bytes per character. */
export function estimateBytes(
  forward: readonly Invocation[],
  inverse: readonly Invocation[],
): number {
  return JSON.stringify([forward, inverse]).length * 2;
}

/**
 * Linear undo/redo history. Pure bookkeeping: it does not apply commands itself.
 *
 * The current position is identified by the ID of the newest applied step (or of the newest
 * dropped step, or the origin). The saved position is remembered the same way, so `isDirty` is
 * exact after undo, redo, new steps and dropped steps.
 */
export class History {
  #undo: HistoryStep[] = [];
  #redo: HistoryStep[] = [];
  #nextId = 1;
  #lastDroppedId = ORIGIN;
  #savedPosition = ORIGIN;
  #bytes = 0;

  constructor(readonly limits: HistoryLimits = DEFAULT_HISTORY_LIMITS) {}

  /** Records a new step; clears the redo stack and enforces the limits. */
  push(label: string, forward: readonly Invocation[], inverse: readonly Invocation[]): HistoryStep {
    const step: HistoryStep = {
      id: this.#nextId++,
      label,
      forward,
      inverse,
      bytes: estimateBytes(forward, inverse),
    };
    for (const dropped of this.#redo) this.#bytes -= dropped.bytes;
    this.#redo = [];
    this.#undo.push(step);
    this.#bytes += step.bytes;
    this.#enforceLimits();
    return step;
  }

  /** The step to undo next, without removing it. */
  peekUndo(): HistoryStep | undefined {
    return this.#undo.at(-1);
  }

  /** The step to redo next, without removing it. */
  peekRedo(): HistoryStep | undefined {
    return this.#redo.at(-1);
  }

  /** Moves the newest step to the redo stack. Call after its inverse was applied. */
  markUndone(): HistoryStep {
    const step = this.#undo.pop();
    if (!step) throw new Error('Nothing to undo');
    this.#redo.push(step);
    return step;
  }

  /** Moves the next redo step back to the undo stack, with refreshed inverse data. */
  markRedone(inverse: readonly Invocation[]): HistoryStep {
    const step = this.#redo.pop();
    if (!step) throw new Error('Nothing to redo');
    const refreshed = { ...step, inverse, bytes: estimateBytes(step.forward, inverse) };
    this.#bytes += refreshed.bytes - step.bytes;
    this.#undo.push(refreshed);
    return refreshed;
  }

  /** Remembers the current position as saved. */
  markSaved(): void {
    this.#savedPosition = this.#position();
  }

  /** Marks the current state as not saved (restored unsaved work). Saving clears it again. */
  markUnsaved(): void {
    this.#savedPosition = NEVER_SAVED;
  }

  /** Forgets everything, e.g. after opening another map. The new state counts as saved. */
  clear(): void {
    this.#undo = [];
    this.#redo = [];
    this.#bytes = 0;
    this.#lastDroppedId = ORIGIN;
    this.#savedPosition = ORIGIN;
  }

  get canUndo(): boolean {
    return this.#undo.length > 0;
  }

  get canRedo(): boolean {
    return this.#redo.length > 0;
  }

  get isDirty(): boolean {
    return this.#position() !== this.#savedPosition;
  }

  get bytes(): number {
    return this.#bytes;
  }

  /** Labels of the undo stack, oldest first. */
  get undoLabels(): string[] {
    return this.#undo.map((s) => s.label);
  }

  /** Labels of the redo stack, next redo first. */
  get redoLabels(): string[] {
    return [...this.#redo].reverse().map((s) => s.label);
  }

  #position(): number {
    return this.#undo.at(-1)?.id ?? this.#lastDroppedId;
  }

  #enforceLimits(): void {
    while (
      this.#undo.length > 1 &&
      (this.#undo.length > this.limits.maxSteps || this.#bytes > this.limits.maxBytes)
    ) {
      const dropped = this.#undo.shift();
      if (!dropped) break;
      this.#bytes -= dropped.bytes;
      this.#lastDroppedId = dropped.id;
    }
  }
}
