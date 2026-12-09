import { defineConfig } from 'vitest/config';

/**
 * Tests against the maintainer's local DungeonDraft pack collection.
 * Never run in public CI. Start through `pnpm test:packs`, which checks LUMENCARTA_PACKS_DIR.
 */
export default defineConfig({
  test: {
    include: ['packages/*/test-packs/**/*.packs.test.ts'],
    environment: 'node',
    passWithNoTests: true,
  },
});
