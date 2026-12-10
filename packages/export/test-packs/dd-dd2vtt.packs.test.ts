// Local only (pnpm test:packs): imports the maintainer's DungeonDraft test maps and compares our
// dd2vtt walls and portals with DungeonDraft's own export of the same map (P5-05; CLAUDE.md:
// compare per layer, group differences). Needs LUMENCARTA_DD_SAMPLES: a folder with pairs
// <name>.dungeondraft_map + <name>.dd2vtt. Nothing is copied into the repository.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compareDd2vtt, toDd2vtt, type Dd2vttFile } from '../src/index';
import { importDungeondraftMap } from '../src/import/dungeondraft-map';

const samples = process.env['LUMENCARTA_DD_SAMPLES'] ?? '';
const pairs =
  samples !== '' && existsSync(samples)
    ? readdirSync(samples)
        .filter((f) => f.endsWith('.dd2vtt'))
        .map((f) => f.replace(/\.dd2vtt$/, ''))
        .filter((name) => existsSync(join(samples, `${name}.dungeondraft_map`)))
    : [];

describe.skipIf(pairs.length === 0)('dd2vtt against DungeonDraft', () => {
  it.each(pairs)('%s: same walls and portals', (name) => {
    const { map, warnings } = importDungeondraftMap(
      readFileSync(join(samples, `${name}.dungeondraft_map`), 'utf8'),
    );
    const reference = JSON.parse(
      readFileSync(join(samples, `${name}.dd2vtt`), 'utf8'),
    ) as Dd2vttFile;
    const result = compareDd2vtt(
      toDd2vtt(map, { pixelsPerGrid: reference.resolution.pixels_per_grid }),
      reference,
    );
    console.log(
      `${name}: ${result.matchedWallSegments} wall segments and ${result.matchedPortals} portals match` +
        (warnings.length > 0 ? `\n  import: ${warnings.join('\n  import: ')}` : '') +
        result.groups
          .map((g) => `\n  ${g.layer} ${g.kind}: ${g.count} (${g.examples.join('; ')})`)
          .join(''),
    );
    expect(result.groups).toEqual([]);
  });
});
