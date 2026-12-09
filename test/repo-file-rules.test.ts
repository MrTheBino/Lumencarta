import { describe, expect, it } from 'vitest';
import { findViolations, MAX_FILE_BYTES } from '../scripts/repo-file-rules.mjs';

describe('repository file rules', () => {
  it('rejects a DungeonDraft pack outside the fixtures folder', () => {
    expect(findViolations([{ path: 'assets/x.dungeondraft_pack', size: 10 }])).toHaveLength(1);
  });

  it('allows a self-made pack in the ddpack fixtures folder', () => {
    expect(
      findViolations([{ path: 'packages/ddpack/test/fixtures/mini.dungeondraft_pack', size: 10 }]),
    ).toEqual([]);
  });

  it('rejects files above the size limit', () => {
    expect(findViolations([{ path: 'big.png', size: MAX_FILE_BYTES + 1 }])).toHaveLength(1);
  });
});
