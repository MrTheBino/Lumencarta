// Rules for files that may be committed. Used by scripts/check-repo-files.mjs and its tests.

/** Largest file allowed in the repository, in bytes. Reference images must stay below this. */
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

const FIXTURES = 'packages/ddpack/test/fixtures/';

/**
 * @param {{ path: string, size: number }[]} files tracked files with their size in bytes
 * @returns {string[]} one actionable message per violation
 */
export function findViolations(files) {
  /** @type {string[]} */
  const problems = [];
  for (const { path, size } of files) {
    const inFixtures = path.startsWith(FIXTURES);
    if (path.toLowerCase().endsWith('.dungeondraft_pack') && !inFixtures) {
      problems.push(
        `${path}: DungeonDraft packs must not be committed (only self-made packs in ${FIXTURES}).`,
      );
    }
    if (size > MAX_FILE_BYTES) {
      problems.push(
        `${path}: ${size} bytes exceeds the ${MAX_FILE_BYTES}-byte limit. ` +
          'Large binaries do not belong in the repository.',
      );
    }
  }
  return problems;
}
