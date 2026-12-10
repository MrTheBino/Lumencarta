import { checkElements } from '../elements/validate';
import { checkInvariants, formatPath } from '../model/invariants';
import type { IdGenerator } from '../model/ids';
import type { MapState } from '../model/types';
import type { ExtensionRegistry } from '../registry/registry';
import { fail, type CommandDefinition, type CommandOutcome, type Invocation } from './types';

/**
 * Validates and applies one invocation. Never throws for bad input: unknown commands, invalid
 * parameters and failed preconditions come back as errors with an actionable message.
 */
export function applyInvocation(
  registry: ExtensionRegistry,
  state: MapState,
  invocation: Invocation,
): CommandOutcome {
  const command = registry.commands.get(invocation.type);
  if (!command) {
    return fail(
      'unknown_command',
      `Unknown command "${invocation.type}". Known commands: ${registry.commands
        .list()
        .map((c) => c.type)
        .join(', ')}`,
    );
  }
  const parsed = command.params.safeParse(invocation.params);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${formatPath(issue.path)}: ${issue.message}`)
      .join('; ');
    return fail('invalid_params', `Invalid parameters for "${command.type}": ${details}`);
  }
  const outcome = command.apply(state, parsed.data);
  if (outcome.ok) {
    const problems = [
      ...checkInvariants(outcome.state),
      ...checkElements(outcome.state, registry, state),
    ];
    if (problems.length > 0) {
      // A command produced an inconsistent map: a bug in the command, never the caller's fault.
      return fail(
        'invariant_violation',
        `Command "${command.type}" produced an invalid map: ${problems.join('; ')}`,
      );
    }
  }
  return outcome;
}

/**
 * Returns `params` with every missing generated-ID parameter filled from `ids`.
 * Non-object params are returned unchanged (validation reports them).
 */
export function fillGeneratedIds(
  command: CommandDefinition,
  params: unknown,
  ids: IdGenerator,
): unknown {
  if (command.generatedIds.length === 0 || typeof params !== 'object' || params === null) {
    return params;
  }
  const filled: Record<string, unknown> = { ...(params as Record<string, unknown>) };
  for (const key of command.generatedIds) {
    if (filled[key] === undefined) filled[key] = ids();
  }
  return filled;
}
