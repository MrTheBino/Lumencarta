import { applyInvocation } from '../commands/dispatch';
import type { CommandError, Invocation } from '../commands/types';
import type { MapState } from '../model/types';
import type { ExtensionRegistry } from '../registry/registry';
import { DEFAULT_HISTORY_LIMITS, History, type HistoryLimits } from './history';

export type ChangeReason = 'dispatch' | 'undo' | 'redo' | 'replace' | 'saved';

export type DocumentListener = (state: MapState, reason: ChangeReason) => void;

/**
 * A change as it was applied (ADR-0025, recorded actions): a command with the parameters it ran
 * with, one completed transaction, undo or redo with the number of steps really reverted or
 * repeated, or a whole new map.
 */
export type DocumentStep =
  | { readonly do: Invocation }
  | { readonly transaction: string; readonly steps: readonly Invocation[] }
  | { readonly undo: number }
  | { readonly redo: number }
  | { readonly replace: MapState };

export type StepObserver = (step: DocumentStep) => void;

export type DispatchResult =
  | { readonly ok: true; readonly state: MapState; readonly notes?: readonly string[] }
  | { readonly ok: false; readonly error: CommandError };

export interface HistorySummary {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** Label of the step `undo` would revert. */
  readonly undoLabel: string | null;
  /** Label of the step `redo` would repeat. */
  readonly redoLabel: string | null;
  /** All undo steps, oldest first. */
  readonly undoSteps: readonly string[];
  /** All redo steps, next first. */
  readonly redoSteps: readonly string[];
  readonly isDirty: boolean;
}

interface OpenTransaction {
  readonly label: string;
  readonly forward: Invocation[];
  readonly inverse: Invocation[];
}

/** Thrown when an inverse cannot be applied: always a bug in a command, never user error. */
export class HistoryCorruptionError extends Error {
  override readonly name = 'HistoryCorruptionError';
}

/**
 * An open map with its history. The only way to change a map (ADR-0008): UI, MCP, the live
 * bridge and plugins all call `dispatch`, `transaction`, `undo` and `redo`.
 */
export class MapDocument {
  #state: MapState;
  readonly #history: History;
  readonly #listeners = new Set<DocumentListener>();
  readonly #observers = new Set<StepObserver>();
  #transaction: OpenTransaction | undefined;

  constructor(
    readonly registry: ExtensionRegistry,
    initial: MapState,
    limits: HistoryLimits = DEFAULT_HISTORY_LIMITS,
  ) {
    this.#state = initial;
    this.#history = new History(limits);
  }

  get state(): MapState {
    return this.#state;
  }

  /** Validates and applies one command. On error nothing changes. */
  dispatch(invocation: Invocation): DispatchResult {
    const outcome = applyInvocation(this.registry, this.#state, invocation);
    if (!outcome.ok) return outcome;
    this.#state = outcome.state;
    const applied = { type: invocation.type, params: invocation.params };
    if (this.#transaction) {
      this.#transaction.forward.push(applied);
      this.#transaction.inverse.unshift(outcome.inverse);
    } else {
      const label = this.registry.commands.get(invocation.type)?.title ?? invocation.type;
      this.#history.push(label, [applied], [outcome.inverse]);
      this.#observe({ do: applied });
    }
    this.#emit('dispatch');
    return { ok: true, state: this.#state, ...(outcome.notes && { notes: outcome.notes }) };
  }

  /**
   * Runs `body` as one undo step labelled `label` (e.g. one brush stroke). Nested transactions
   * join the outermost one. If `body` throws, every change it made is reverted and the error is
   * rethrown.
   */
  transaction<T>(label: string, body: () => T): T {
    if (this.#transaction) return body(); // nested: joins the outer transaction
    const open: OpenTransaction = { label, forward: [], inverse: [] };
    this.#transaction = open;
    let result: T;
    try {
      result = body();
    } catch (error) {
      this.#transaction = undefined;
      if (open.inverse.length > 0) {
        this.#state = this.#applyAll(open.inverse, 'rollback');
        this.#emit('undo');
      }
      throw error;
    }
    this.#transaction = undefined;
    if (open.forward.length > 0) {
      this.#history.push(label, open.forward, open.inverse);
      this.#observe({ transaction: label, steps: [...open.forward] });
    }
    return result;
  }

  /** Reverts up to `steps` steps. Returns the labels of the reverted steps, newest first. */
  undo(steps = 1): string[] {
    this.#assertNoTransaction('undo');
    const labels: string[] = [];
    for (let i = 0; i < steps; i++) {
      const step = this.#history.peekUndo();
      if (!step) break;
      this.#state = this.#applyAll(step.inverse, `undo "${step.label}"`);
      this.#history.markUndone();
      labels.push(step.label);
    }
    if (labels.length > 0) {
      this.#observe({ undo: labels.length });
      this.#emit('undo');
    }
    return labels;
  }

  /** Repeats up to `steps` undone steps. Returns their labels in the order they were redone. */
  redo(steps = 1): string[] {
    this.#assertNoTransaction('redo');
    const labels: string[] = [];
    for (let i = 0; i < steps; i++) {
      const step = this.#history.peekRedo();
      if (!step) break;
      const inverse: Invocation[] = [];
      let state = this.#state;
      for (const invocation of step.forward) {
        const outcome = applyInvocation(this.registry, state, invocation);
        if (!outcome.ok) {
          throw new HistoryCorruptionError(`Cannot redo "${step.label}": ${outcome.error.message}`);
        }
        state = outcome.state;
        inverse.unshift(outcome.inverse);
      }
      this.#state = state;
      this.#history.markRedone(inverse);
      labels.push(step.label);
    }
    if (labels.length > 0) {
      this.#observe({ redo: labels.length });
      this.#emit('redo');
    }
    return labels;
  }

  /**
   * Replaces the whole map (new or opened file) and clears the history. With `unsaved` the map
   * counts as changed (restored unsaved work) until it is saved.
   */
  replace(state: MapState, options: { readonly unsaved?: boolean } = {}): void {
    this.#assertNoTransaction('replace the map');
    this.#state = state;
    this.#history.clear();
    if (options.unsaved) this.#history.markUnsaved();
    this.#observe({ replace: state });
    this.#emit('replace');
  }

  /** Marks the current state as saved. */
  markSaved(): void {
    this.#history.markSaved();
    this.#emit('saved');
  }

  get history(): HistorySummary {
    const h = this.#history;
    return {
      canUndo: h.canUndo,
      canRedo: h.canRedo,
      undoLabel: h.peekUndo()?.label ?? null,
      redoLabel: h.peekRedo()?.label ?? null,
      undoSteps: h.undoLabels,
      redoSteps: h.redoLabels,
      isDirty: h.isDirty,
    };
  }

  /** Calls `listener` after every change. Returns a function that unsubscribes. */
  /**
   * Observes every change as it is applied (recorded actions, ADR-0025). A rolled-back
   * transaction is not reported. Returns the function that stops observing.
   */
  observeSteps(observer: StepObserver): () => void {
    this.#observers.add(observer);
    return () => {
      this.#observers.delete(observer);
    };
  }

  #observe(step: DocumentStep): void {
    for (const observer of this.#observers) observer(step);
  }

  subscribe(listener: DocumentListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #applyAll(invocations: readonly Invocation[], what: string): MapState {
    let state = this.#state;
    for (const invocation of invocations) {
      const outcome = applyInvocation(this.registry, state, invocation);
      if (!outcome.ok) {
        throw new HistoryCorruptionError(`Cannot ${what}: ${outcome.error.message}`);
      }
      state = outcome.state;
    }
    return state;
  }

  #assertNoTransaction(action: string): void {
    if (this.#transaction) throw new Error(`Cannot ${action} while a transaction is open.`);
  }

  #emit(reason: ChangeReason): void {
    for (const listener of this.#listeners) listener(this.#state, reason);
  }
}
