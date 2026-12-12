import type { z } from 'zod';
import type { MapState } from '../model/types';

/** A command call as plain JSON: what UI, MCP, the live bridge and the history store (ADR-0008). */
export interface Invocation {
  readonly type: string;
  readonly params: unknown;
}

export type CommandErrorCode =
  | 'unknown_command'
  | 'invalid_params'
  | 'not_found'
  | 'conflict'
  | 'invariant_violation'
  /** The command would not change the map (e.g. painting over terrain already painted). */
  | 'no_change';

/** A failed command. The message tells the caller what is wrong and how to fix it. */
export interface CommandError {
  readonly code: CommandErrorCode;
  readonly message: string;
}

export type CommandOutcome =
  | {
      readonly ok: true;
      readonly state: MapState;
      readonly inverse: Invocation;
      /** What the caller should know about the change (e.g. doors that went), in plain words. */
      readonly notes?: readonly string[];
    }
  | { readonly ok: false; readonly error: CommandError };

/** Definition of one command. `apply` must be pure and must not mutate `state`. */
export interface CommandDefinition<S extends z.ZodType = z.ZodType> {
  /** Namespaced type, e.g. `floor.add`. */
  readonly type: string;
  /** MCP tool name, e.g. `add_floor`. */
  readonly mcpName: string;
  /** Label of the undo step, e.g. "Add floor". */
  readonly title: string;
  /** What the command does, for MCP tool descriptions and docs. */
  readonly description: string;
  readonly params: S;
  /** Parameter names whose value is a new ID; callers may omit them and get one generated. */
  readonly generatedIds: readonly string[];
  /** Parameter names the app or the MCP server fills in by itself; not offered to callers. */
  readonly hostParams?: readonly string[];
  /** Parameter names that hold the path of a file; the MCP server makes them absolute. */
  readonly filePaths?: readonly string[];
  /** A valid call on the map from `createExampleMap()`. */
  readonly example: z.input<S>;
  /** Internal commands (e.g. restore steps used as inverses) are not offered as MCP tools. */
  readonly internal: boolean;
  apply(state: MapState, params: z.output<S>): CommandOutcome;
}

export const fail = (code: CommandErrorCode, message: string): CommandOutcome => ({
  ok: false,
  error: { code, message },
});

export const succeed = (state: MapState, inverse: Invocation): CommandOutcome => ({
  ok: true,
  state,
  inverse,
});
