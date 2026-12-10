import { defineConfig } from 'vitest/config';

/** Packages whose unit tests run in Node. */
const nodePackages = ['core', 'geometry', 'ddpack', 'export', 'mcp', 'plugin-api', 'render'];

/** CLAUDE.md: coverage of at least 90 % in these packages. */
const covered = ['core', 'geometry', 'ddpack', 'export'];
const threshold = { lines: 90, branches: 90, functions: 90, statements: 90 };

export default defineConfig({
  test: {
    projects: [
      ...nodePackages.map((name) => ({
        test: {
          name,
          root: `packages/${name}`,
          include: ['test/**/*.test.ts'],
          environment: 'node' as const,
        },
      })),
      {
        test: {
          name: 'desktop',
          root: 'apps/desktop',
          include: ['test/**/*.test.ts'],
          environment: 'node' as const,
        },
      },
      {
        test: {
          name: 'foundry',
          root: 'foundry',
          include: ['*/test/**/*.test.ts'],
          environment: 'node' as const,
        },
      },
      {
        test: {
          name: 'plugins',
          root: 'plugins',
          include: ['*/test/**/*.test.ts'],
          environment: 'node' as const,
        },
      },
      {
        test: {
          name: 'repo',
          include: ['test/**/*.test.ts'],
          environment: 'node' as const,
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts'],
      reporter: ['text-summary', 'html', 'json-summary'],
      thresholds: Object.fromEntries(
        covered.map((name) => [`packages/${name}/src/**/*.ts`, threshold]),
      ),
    },
  },
});
