import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createHeadlessCall } from '../src/headless';
import { findApp, RenderService, type RenderApp } from '../src/render-service';
import { nodeFiles } from '../src/node-files';

function fakeApp() {
  const requests: unknown[] = [];
  let stopped = 0;
  const app: RenderApp = {
    request: (r) => {
      requests.push(r);
      return Promise.resolve({ ok: true, rendered: requests.length });
    },
    stop: () => {
      stopped++;
    },
  };
  return { app, requests, stopped: () => stopped };
}

describe('RenderService', () => {
  it('starts the app once, sends map and request, and stops it after the idle time', async () => {
    vi.useFakeTimers();
    const fake = fakeApp();
    const launch = vi.fn(() => Promise.resolve(fake.app));
    const service = new RenderService({ launch, idleMs: 1000 });
    expect(await service.render({ id: 'm' }, { op: 'preview' })).toEqual({ ok: true, rendered: 1 });
    expect(await service.render({ id: 'm' }, { op: 'export' })).toEqual({ ok: true, rendered: 2 });
    expect(launch).toHaveBeenCalledTimes(1);
    expect(fake.requests[0]).toEqual({
      op: 'render',
      map: { id: 'm' },
      request: { op: 'preview' },
    });
    vi.advanceTimersByTime(999);
    expect(fake.stopped()).toBe(0);
    vi.advanceTimersByTime(1);
    expect(fake.stopped()).toBe(1);
    // The next request starts it again.
    await service.render({}, { op: 'preview' });
    expect(launch).toHaveBeenCalledTimes(2);
    service.stop();
    expect(fake.stopped()).toBe(2);
    vi.useRealTimers();
  });

  it('answers needs_app when the app cannot start, and tries again next time', async () => {
    const fake = fakeApp();
    const launch = vi
      .fn<() => Promise<RenderApp>>()
      .mockRejectedValueOnce(new Error('Cannot start the Lumencarta app for rendering (x)'))
      .mockResolvedValue(fake.app);
    const service = new RenderService({ launch });
    expect(await service.render({}, { op: 'preview' })).toEqual({
      ok: false,
      error: { code: 'needs_app', message: 'Cannot start the Lumencarta app for rendering (x)' },
    });
    expect(await service.render({}, { op: 'preview' })).toMatchObject({ ok: true });
    service.stop();
  });

  it('starts a new app after the old one failed a request', async () => {
    let calls = 0;
    const broken: RenderApp = {
      request: () => Promise.reject(new Error('The Lumencarta app closed the connection.')),
      stop: () => undefined,
    };
    const fake = fakeApp();
    const service = new RenderService({
      launch: () => Promise.resolve(calls++ === 0 ? broken : fake.app),
    });
    await expect(service.render({}, {})).rejects.toThrow(/closed the connection/);
    expect(await service.render({}, {})).toMatchObject({ ok: true });
    service.stop();
  });
});

describe('findApp', () => {
  it('prefers LUMENCARTA_APP, then the repository build, then the installed app', () => {
    expect(findApp({ LUMENCARTA_APP: '/opt/lc/app' }, '/x')).toBe('/opt/lc/app');
    const exe = process.platform === 'win32' ? 'lumencarta-desktop.exe' : 'lumencarta-desktop';
    expect(findApp({}, '/nowhere/packages/mcp/dist')).toBe(exe);
    const repoBuild = join(
      import.meta.dirname,
      '../../../apps/desktop/src-tauri/target/release',
      exe,
    );
    // Only where the app is built (local); in CI it falls back to the installed name.
    const found = findApp({}, join(import.meta.dirname, '../dist'));
    expect([repoBuild, exe]).toContain(found);
  });

  it('finds the app that installed this server from app.json next to it (R-04)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lc-find-app-'));
    try {
      const app = join(dir, 'Lumencarta.AppImage');
      await writeFile(app, '');
      await writeFile(join(dir, 'app.json'), JSON.stringify({ app }));
      expect(findApp({}, dir)).toBe(app);
      // An app that is gone (moved or removed): the name on the PATH instead.
      await rm(app);
      const exe = process.platform === 'win32' ? 'lumencarta-desktop.exe' : 'lumencarta-desktop';
      expect(findApp({}, dir)).toBe(exe);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('headless session with a render service', () => {
  it('renders previews and exports of the session map in the render app', async () => {
    const fake = fakeApp();
    const service = new RenderService({ launch: () => Promise.resolve(fake.app) });
    const { call, session } = createHeadlessCall(nodeFiles, undefined, service);
    await call({ op: 'preview', maxSize: 300 });
    await call({ op: 'export', path: '/x/a.png', format: 'png' });
    expect(fake.requests).toEqual([
      expect.objectContaining({
        op: 'render',
        map: session.document.state,
        request: expect.objectContaining({ op: 'preview', maxSize: 300 }) as unknown,
      }),
      expect.objectContaining({
        request: expect.objectContaining({ op: 'export', path: '/x/a.png' }) as unknown,
      }),
    ]);
    service.stop();
  });
});
