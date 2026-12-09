import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { serializeDd2vtt, toDd2vtt } from '../src/index';
import { exportTestMap } from './helpers';

const REFERENCE = new URL('__reference__/export-test-map.dd2vtt', import.meta.url);

describe('dd2vtt reference file', () => {
  it('the export of the test map equals the approved reference (phase 5 "Done when")', () => {
    const text = serializeDd2vtt(toDd2vtt(exportTestMap()));
    // Writing a new reference needs the maintainer's approval (CLAUDE.md).
    if (process.env['LUMENCARTA_WRITE_REFERENCE'] === 'export-test-map.dd2vtt') {
      writeFileSync(REFERENCE, `${JSON.stringify(JSON.parse(text), null, 1)}\n`);
    }
    const reference = readFileSync(REFERENCE, 'utf8');
    expect(text).toBe(JSON.stringify(JSON.parse(reference)));
  });
});
