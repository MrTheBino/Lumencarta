import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createExampleMap } from '../../src/commands/example-map';
import { MapDocument } from '../../src/document/document';
import { CURRENT_FORMAT, parseMap, serializeMap, type FormatSpec } from '../../src/file/format';
import { sequentialIdGenerator } from '../../src/model/ids';
import { scriptArb, toInvocation } from '../arbitraries';
import { freshMap, registry } from '../helpers';

const reference = (name: string) =>
  readFileSync(new URL(`__reference__/${name}`, import.meta.url), 'utf8');

describe('serializeMap / parseMap', () => {
  it('writes the stable reference format (version 7)', () => {
    expect(serializeMap(createExampleMap())).toBe(reference('v7-example.lumencarta'));
  });

  it.each([
    'v1-example.lumencarta',
    'v2-example.lumencarta',
    'v3-example.lumencarta',
    'v4-example.lumencarta',
    'v5-example.lumencarta',
    'v6-example.lumencarta',
  ])('migrates the older reference %s without changing its data', (file) => {
    const old = JSON.parse(reference(file)) as { map: unknown; version: number };
    expect(parseMap(reference(file), CURRENT_FORMAT, registry)).toEqual({
      ok: true,
      map: old.map,
      migratedFrom: old.version,
    });
  });

  it('migrates the phase 1 reference file (version 1) without changing its data', () => {
    const v1 = JSON.parse(reference('v1-example.lumencarta')) as { map: unknown };
    expect(parseMap(reference('v1-example.lumencarta'), CURRENT_FORMAT, registry)).toEqual({
      ok: true,
      map: v1.map,
      migratedFrom: 1,
    });
  });

  it('validates elements of registered kinds when a registry is given', () => {
    const text = serializeMap(createExampleMap()).replace('"scale": 1', '"scale": -3');
    expect(parseMap(text).ok).toBe(true); // without registry: structure only
    const result = parseMap(text, CURRENT_FORMAT, registry);
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid_map' } });
    if (!result.ok) expect(result.error.message).toMatch(/\(asset\) scale: /);
  });

  it('reads the reference file back to the same map', () => {
    expect(parseMap(reference('v7-example.lumencarta'), CURRENT_FORMAT, registry)).toEqual({
      ok: true,
      map: createExampleMap(),
      migratedFrom: null,
    });
  });

  it('property: save then load gives back the exact map, for maps built by random edits', () => {
    fc.assert(
      fc.property(scriptArb, (script) => {
        const doc = new MapDocument(registry, freshMap());
        const ids = sequentialIdGenerator('gen');
        for (const step of script)
          for (const intent of step) doc.dispatch(toInvocation(intent, doc.state, ids));
        const result = parseMap(serializeMap(doc.state));
        expect(result).toEqual({ ok: true, map: doc.state, migratedFrom: null });
      }),
      { numRuns: 200 },
    );
  });

  it('keeps unknown element fields (kinds from later phases or plugins)', () => {
    const map = freshMap();
    const floor = map.floors[0];
    const layer = floor?.layers[0];
    if (!floor || !layer) throw new Error('fixture');
    const element = { id: 'e1', kind: 'asset', pack: 'p', path: 'a/b.png', x: 3 };
    const withElement = {
      ...map,
      floors: [{ ...floor, layers: [{ ...layer, elements: [element] }] }],
    };
    const result = parseMap(serializeMap(withElement));
    expect(result.ok && result.map.floors[0]?.layers[0]?.elements[0]).toEqual(element);
  });
});

describe('parseMap errors', () => {
  const envelope = (map: unknown, version: unknown = 1) =>
    JSON.stringify({ format: 'lumencarta-map', version, map });

  it.each([
    ['invalid_json', '{ nope', /not valid JSON/],
    ['not_a_map_file', '{"format":"other"}', /not a Lumencarta map file/],
    ['not_a_map_file', '[1,2]', /not a Lumencarta map file/],
    ['unsupported_version', envelope({}, '1'), /no valid format version/],
    ['unsupported_version', envelope({}, 0), /no valid format version/],
    [
      'newer_version',
      envelope({}, 8),
      /saved by a newer Lumencarta \(format 8; this version reads up to 7\)/,
    ],
    ['invalid_map', envelope({ ...freshMap(), widthCells: -1 }), /map\.widthCells: /],
  ] as const)('%s: %s', (code, text, message) => {
    const result = parseMap(text);
    expect(result).toMatchObject({ ok: false, error: { code } });
    if (!result.ok) expect(result.error.message).toMatch(message);
  });

  it('reports inconsistent maps such as duplicate IDs', () => {
    const map = freshMap();
    const result = parseMap(envelope({ ...map, id: 'id-2' }));
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid_map' } });
    if (!result.ok) expect(result.error.message).toMatch(/Duplicate ID "id-2"/);
  });
});

describe('migrations', () => {
  // Test-only format history: v1 called the cell size "gridSize", v2 renamed it, v3 is current.
  const spec: FormatSpec = {
    currentVersion: 3,
    migrations: [
      {
        from: 2,
        migrate: (map) => map, // v2 → v3: no data change
      },
      {
        from: 1,
        migrate: (map) => {
          const { gridSize, ...rest } = map as Record<string, unknown>;
          return { ...rest, cellSizePx: gridSize };
        },
      },
    ],
  };

  it('upgrades an old file step by step and reports the original version', () => {
    const { cellSizePx, ...v1 } = freshMap();
    const text = JSON.stringify({
      format: 'lumencarta-map',
      version: 1,
      map: { ...v1, gridSize: cellSizePx },
    });
    expect(parseMap(text, spec)).toEqual({ ok: true, map: freshMap(), migratedFrom: 1 });
  });

  it('fails clearly when a migration is missing', () => {
    const gap: FormatSpec = { currentVersion: 3, migrations: [{ from: 1, migrate: (m) => m }] };
    const result = parseMap(serializeMap(freshMap(), { currentVersion: 1, migrations: [] }), gap);
    expect(result).toMatchObject({ ok: false, error: { code: 'missing_migration' } });
    if (!result.ok)
      expect(result.error.message).toBe('Cannot upgrade format 2 to 3: no migration available.');
  });

  it('the current format is version 7 with migrations from versions 1 to 6', () => {
    expect(CURRENT_FORMAT.currentVersion).toBe(7);
    expect(CURRENT_FORMAT.migrations.map((m) => m.from)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
