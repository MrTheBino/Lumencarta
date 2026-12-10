import { createRequire } from 'node:module';
import { cruise, type ICruiseResult, type IConfiguration } from 'dependency-cruiser';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const config = require('../.dependency-cruiser.cjs') as IConfiguration;

/** Cruises the deliberate-violation fixtures with the real rules (fixtures are excluded in lint). */
async function violatedRules(): Promise<Map<string, string[]>> {
  const options = config.options ?? {};
  const result = await cruise(['test/boundaries/fixtures'], {
    ...options,
    exclude: { path: '(^|/)node_modules/' },
    validate: true,
    ruleSet: { forbidden: config.forbidden ?? [] },
  });
  const output = result.output as ICruiseResult;
  const byRule = new Map<string, string[]>();
  for (const v of output.summary.violations) {
    byRule.set(v.rule.name, [...(byRule.get(v.rule.name) ?? []), v.from]);
  }
  return byRule;
}

describe('package boundaries (dependency-cruiser)', () => {
  it('flags each deliberate violation with the right rule', async () => {
    const rules = await violatedRules();
    expect(rules.get('headless-no-pixi')).toEqual([
      'test/boundaries/fixtures/packages/core/src/uses-pixi.ts',
    ]);
    expect(rules.get('headless-no-render')).toEqual([
      'test/boundaries/fixtures/packages/core/src/uses-render.ts',
    ]);
    expect(rules.get('no-import-from-apps')).toEqual([
      'test/boundaries/fixtures/packages/core/src/uses-app.ts',
    ]);
    expect(rules.get('no-dungeondraft-map-import')).toEqual([
      'test/boundaries/fixtures/apps/desktop/src/uses-dd-import.ts',
    ]);
    expect(rules.get('plugins-only-plugin-api')).toEqual([
      'test/boundaries/fixtures/plugins/demo/uses-internals.ts',
    ]);
  });
});
