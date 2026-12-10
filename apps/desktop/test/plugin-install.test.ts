import { buildLumencartaPack } from '@lumencarta/ddpack';
import { describe, expect, it } from 'vitest';
import { installQuestion, previewInstall, readLcplugin } from '../src/editor/plugin-install';

const encode = (text: string) => new TextEncoder().encode(text);
const manifest = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    id: 'random-traps',
    name: 'Random traps',
    version: '1.1.0',
    apiVersion: 1,
    main: 'plugin.js',
    author: 'Lumencarta',
    description: 'Scatters traps.',
    permissions: ['files.read'],
    ...over,
  });

describe('reading .lcplugin files', () => {
  it('gives the files at the top of the archive as text', async () => {
    const bytes = buildLumencartaPack([
      { path: 'plugin.json', bytes: encode(manifest()) },
      { path: 'plugin.js', bytes: encode('definePlugin({})') },
    ]);
    expect(await readLcplugin(bytes, 'traps.lcplugin')).toEqual([
      { name: 'plugin.json', text: manifest() },
      { name: 'plugin.js', text: 'definePlugin({})' },
    ]);
  });

  it('refuses files in folders, binary files and what is no zip', async () => {
    const nested = buildLumencartaPack([{ path: 'dist/plugin.js', bytes: encode('x') }]);
    await expect(readLcplugin(nested, 'n.lcplugin')).rejects.toThrow(
      'must be at the top of the archive',
    );
    const binary = buildLumencartaPack([
      { path: 'plugin.js', bytes: new Uint8Array([0xff, 0xfe, 0x00]) },
    ]);
    await expect(readLcplugin(binary, 'b.lcplugin')).rejects.toThrow('is not a text file');
    await expect(readLcplugin(encode('hello'), 'x.lcplugin')).rejects.toThrow();
  });
});

describe('before installing', () => {
  const files = [
    { name: 'plugin.json', text: manifest() },
    { name: 'plugin.js', text: 'x' },
  ];

  it('a new plugin: asks with its permissions', () => {
    const check = previewInstall(files, new Map(), () => []);
    expect(check).toMatchObject({
      ok: true,
      preview: { replaces: null, newPermissions: ['files.read'] },
    });
    if (!check.ok) throw new Error(check.message);
    expect(installQuestion(check.preview)).toBe(
      'Install the plugin "Random traps" 1.1.0 by Lumencarta?\n\nScatters traps.\n\nIt asks to read files. Installing allows this; you can take it back under Plugins.',
    );
  });

  it('an update: names both versions and only permissions not granted yet', () => {
    const check = previewInstall(files, new Map([['random-traps', '1.0.0']]), () => ['files.read']);
    if (!check.ok) throw new Error(check.message);
    expect(check.preview.newPermissions).toEqual([]);
    expect(installQuestion(check.preview)).toContain(
      'Update the plugin "Random traps" from 1.0.0 to 1.1.0?',
    );
    expect(installQuestion(check.preview)).toContain('It asks for no permissions');
  });

  it('refuses what is not an installable plugin, with the reason', () => {
    expect(previewInstall([{ name: 'plugin.js', text: 'x' }], new Map(), () => [])).toEqual({
      ok: false,
      message: 'This is not a plugin: it has no plugin.json.',
    });
    expect(
      previewInstall([{ name: 'plugin.json', text: manifest() }], new Map(), () => []),
    ).toEqual({ ok: false, message: 'The plugin\'s script "plugin.js" is missing.' });
    expect(
      previewInstall(
        [{ name: 'plugin.json', text: manifest({ apiVersion: 9 }) }],
        new Map(),
        () => [],
      ),
    ).toMatchObject({
      ok: false,
      message: expect.stringContaining('needs plugin API 9') as unknown,
    });
  });
});
