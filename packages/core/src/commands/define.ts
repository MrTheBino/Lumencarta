import type { z } from 'zod';
import type { CommandDefinition } from './types';

type Options<S extends z.ZodType> = Omit<CommandDefinition<S>, 'internal' | 'generatedIds'> & {
  readonly internal?: boolean;
  readonly generatedIds?: readonly string[];
};

/** Declares a command with defaults (`internal: false`, no generated IDs). */
export function defineCommand<S extends z.ZodType>(options: Options<S>): CommandDefinition<S> {
  return { internal: false, generatedIds: [], ...options };
}
