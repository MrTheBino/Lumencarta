import { defineConfig } from 'vitest/config';
import base from './vitest.config';

/**
 * Only for the mutation run (Q-168). Stryker's changed code is slower, so every test may take longer
 * than in `pnpm check`, and tests that measure the time of changed code check `MUTATION_RUN`.
 */
const slow = { testTimeout: 60_000, env: { MUTATION_RUN: '1' } };

export default defineConfig({
  test: {
    ...base.test,
    projects: (base.test?.projects ?? []).map((project) => {
      if (typeof project !== 'object' || !('test' in project))
        throw new Error('vitest.config.ts has a kind of project the mutation run does not know.');
      return { ...project, test: { ...project.test, ...slow } };
    }),
  },
});
