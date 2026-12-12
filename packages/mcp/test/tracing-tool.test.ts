import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createBuiltinRegistry, sequentialIdGenerator } from '@lumencarta/core';
import { testImage } from '@lumencarta/ddpack/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHeadlessCall } from '../src/headless';
import { nodeFiles } from '../src/node-files';
import { commandTools, type ToolSpec } from '../src/tools';
import { checkingPicture, nodePictureSize } from '../src/tracing-tool';

let dir: string;
let headless: ReturnType<typeof createHeadlessCall>;
let tool: ToolSpec;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'lumencarta-tracing-'));
  headless = createHeadlessCall(nodeFiles, sequentialIdGenerator());
  const found = commandTools(createBuiltinRegistry(), (p) => resolve(dir, p)).find(
    (t) => t.name === 'set_tracing_image',
  );
  if (!found) throw new Error('no set_tracing_image');
  tool = checkingPicture(found, (path) => nodePictureSize(resolve(dir, path)));
  await writeFile(join(dir, 'scan.png'), testImage(300, 200, [90, 80, 70]));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe('set_tracing_image', () => {
  it('makes the path absolute and answers with the size of the picture', async () => {
    const result = await tool.run({ floorId: 'id-2', path: 'scan.png', width: 15 }, headless.call);
    expect(result).toMatchObject({
      ok: true,
      step: 'Change tracing image',
      picture: { width: 300, height: 200, pixelsPerCell: 20 },
    });
    expect(headless.session.document.state.floors[0]?.tracing?.path).toBe(join(dir, 'scan.png'));
    const removed = await tool.run({ floorId: 'id-2', path: null }, headless.call);
    expect(removed).toMatchObject({ ok: true });
    expect(removed).not.toHaveProperty('picture');
  });

  it('refuses a missing or unreadable file before it changes the map', async () => {
    await writeFile(join(dir, 'text.png'), 'not a picture');
    for (const [path, message] of [
      ['gone.png', /Cannot read/],
      ['text.png', /not a PNG, WebP or JPEG/],
    ] as const) {
      const result = await tool.run({ floorId: 'id-2', path }, headless.call);
      expect(result).toMatchObject({
        ok: false,
        error: { code: 'file_error', message: expect.stringMatching(message) as unknown },
      });
    }
    expect(headless.session.document.history.canUndo).toBe(false);
  });
});
