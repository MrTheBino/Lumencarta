import { applyInvocation } from '../src/commands/dispatch';
import type { CommandError, Invocation } from '../src/commands/types';
import { createMap, NEW_MAP_DEFAULTS } from '../src/model/factory';
import { sequentialIdGenerator } from '../src/model/ids';
import type { MapState } from '../src/model/types';
import { createBuiltinRegistry } from '../src/registry/builtins';

export const registry = createBuiltinRegistry();

/** Fresh map: `id-1` map, `id-2` floor "Ground floor", `id-3` layer "Main". */
export function freshMap(): MapState {
  return createMap(NEW_MAP_DEFAULTS, sequentialIdGenerator());
}

/** Applies an invocation that must succeed; returns the new state and its inverse. */
export function run(
  state: MapState,
  type: string,
  params: unknown,
): { state: MapState; inverse: Invocation } {
  const outcome = applyInvocation(registry, state, { type, params });
  if (!outcome.ok) throw new Error(`${type} failed: ${outcome.error.message}`);
  return { state: outcome.state, inverse: outcome.inverse };
}

/** Applies an invocation that must fail; returns the error. */
export function runFailing(state: MapState, type: string, params: unknown): CommandError {
  const outcome = applyInvocation(registry, state, { type, params });
  if (outcome.ok) throw new Error(`${type} unexpectedly succeeded`);
  return outcome.error;
}

/** Applies `type` with `params`, then its inverse; returns both states for comparison. */
export function executeAndUndo(
  state: MapState,
  type: string,
  params: unknown,
): { after: MapState; undone: MapState } {
  const done = run(state, type, params);
  const undone = run(done.state, done.inverse.type, done.inverse.params).state;
  return { after: done.state, undone };
}
