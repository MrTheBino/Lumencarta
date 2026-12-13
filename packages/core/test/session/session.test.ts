import { describe, expect, it } from 'vitest';
import { parseMap, serializeMap } from '../../src/file/format';
import { sequentialIdGenerator } from '../../src/model/ids';
import { handleSessionRequest } from '../../src/session/protocol';
import { Recorder, serializeRecording } from '../../src/session/recording';
import { EditorSession, type FileAccess } from '../../src/session/session';
import { freshMap, registry } from '../helpers';

class MemoryFiles implements FileAccess {
  readonly files = new Map<string, string>();
  failWrites = false;
  read(path: string): Promise<string> {
    const text = this.files.get(path);
    return text === undefined ? Promise.reject(new Error('No such file')) : Promise.resolve(text);
  }
  write(path: string, text: string): Promise<void> {
    if (this.failWrites) return Promise.reject(new Error('Disk full'));
    this.files.set(path, text);
    return Promise.resolve();
  }
}

const newSession = (files = new MemoryFiles()) =>
  new EditorSession({ registry, ids: sequentialIdGenerator(), files });

describe('EditorSession', () => {
  it('starts with a default map, no path and a clean history', () => {
    const s = newSession().snapshot();
    expect(s.map).toEqual(freshMap());
    expect(s.path).toBeNull();
    expect(s.history.isDirty).toBe(false);
  });

  it('dispatches commands and fills in generated IDs', () => {
    const session = newSession();
    const result = session.dispatch({ type: 'floor.add', params: { name: 'Upper' } });
    expect(result.ok && result.map.floors[1]).toMatchObject({
      id: 'id-4',
      name: 'Upper',
      layers: [{ id: 'id-5' }],
    });
    // The generated IDs are reported, so a caller needs no map to learn them.
    expect(result.ok && result.generated).toEqual({ id: 'id-4', layerId: 'id-5' });
    // Given IDs are not reported as generated.
    const named = session.dispatch({
      type: 'floor.add',
      params: { id: 'top', layerId: 'top-main', name: 'Top' },
    });
    expect(named.ok && named.generated).toBeUndefined();
  });

  it('passes the notes of a command on', () => {
    const session = newSession();
    session.dispatch({
      type: 'room.add',
      params: { layerId: 'id-3', shape: { type: 'rectangle', x: 1, y: 1, width: 3, height: 3 } },
    });
    session.dispatch({
      type: 'door.place',
      params: { id: 'd', layerId: 'id-3', near: { x: 4, y: 2 } },
    });
    const merged = session.dispatch({
      type: 'room.add',
      params: { layerId: 'id-3', shape: { type: 'rectangle', x: 4, y: 1, width: 2, height: 2 } },
    });
    expect(merged.ok && merged.notes).toEqual([expect.stringMatching(/"d"/)]);
  });

  it('passes command errors through and handles unknown commands', () => {
    const session = newSession();
    expect(session.dispatch({ type: 'floor.remove', params: { id: 'id-2' } })).toMatchObject({
      ok: false,
      error: { code: 'conflict' },
    });
    expect(session.dispatch({ type: 'nope', params: {} })).toMatchObject({
      ok: false,
      error: { code: 'unknown_command' },
    });
  });

  it('undoes and redoes with labels', () => {
    const session = newSession();
    session.dispatch({ type: 'floor.rename', params: { id: 'id-2', name: 'Cellar' } });
    expect(session.undo()).toMatchObject({ ok: true, undone: ['Rename floor'] });
    expect(session.redo()).toMatchObject({ ok: true, redone: ['Rename floor'] });
  });

  it('creates a new map, but not over unsaved changes unless forced', () => {
    const session = newSession();
    session.dispatch({ type: 'floor.rename', params: { id: 'id-2', name: 'Cellar' } });
    expect(session.createMap({ name: 'Crypt' })).toMatchObject({
      ok: false,
      error: { code: 'unsaved_changes' },
    });
    const created = session.createMap({ name: 'Crypt', widthCells: 12 }, true);
    expect(created).toMatchObject({
      ok: true,
      map: { name: 'Crypt', widthCells: 12, heightCells: 20 },
      path: null,
    });
    expect(session.snapshot().history.canUndo).toBe(false);
  });

  it('adopts an imported map without a path, but not over unsaved changes unless forced', () => {
    const session = newSession();
    const imported = { ...freshMap(), name: 'Imported' };
    session.dispatch({ type: 'floor.rename', params: { id: 'id-2', name: 'Cellar' } });
    expect(session.adoptMap(imported)).toMatchObject({
      ok: false,
      error: { code: 'unsaved_changes' },
    });
    expect(session.adoptMap(imported, true)).toMatchObject({
      ok: true,
      map: { name: 'Imported' },
      path: null,
    });
    expect(session.snapshot().history.canUndo).toBe(false);
    expect(session.adoptMap({ ...imported, widthCells: 0 })).toMatchObject({
      ok: false,
      error: { code: 'invalid_map' },
    });
    expect(session.snapshot().map.name).toBe('Imported');
  });

  it('rejects invalid map options with a clear message', () => {
    const result = newSession().createMap({ widthCells: 0 });
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid_options' } });
    if (!result.ok) expect(result.error.message).toMatch(/widthCells/);
  });

  it('saves, marks clean, and saves again to the same path', async () => {
    const files = new MemoryFiles();
    const session = newSession(files);
    expect(await session.save()).toMatchObject({ ok: false, error: { code: 'no_path' } });
    expect(await session.save('/maps/crypt.json')).toMatchObject({
      ok: false,
      error: { code: 'wrong_extension' },
    });
    session.dispatch({ type: 'floor.rename', params: { id: 'id-2', name: 'Cellar' } });
    expect(await session.save('/maps/crypt.lumencarta')).toMatchObject({
      ok: true,
      path: '/maps/crypt.lumencarta',
      history: { isDirty: false },
    });
    expect(files.files.get('/maps/crypt.lumencarta')).toBe(serializeMap(session.document.state));
    session.dispatch({ type: 'floor.rename', params: { id: 'id-2', name: 'Vault' } });
    expect(await session.save()).toMatchObject({ ok: true, path: '/maps/crypt.lumencarta' });
  });

  it('reports write failures', async () => {
    const files = new MemoryFiles();
    files.failWrites = true;
    const result = await newSession(files).save('/maps/a.lumencarta');
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'file_error', message: 'Cannot write "/maps/a.lumencarta": Disk full' },
    });
  });

  it('opens a map file with a clean history, and refuses to discard unsaved changes', async () => {
    const files = new MemoryFiles();
    const map = { ...freshMap(), name: 'Saved crypt' };
    files.files.set('/maps/crypt.lumencarta', serializeMap(map));
    const session = newSession(files);
    session.dispatch({ type: 'floor.rename', params: { id: 'id-2', name: 'Cellar' } });
    expect(await session.open('/maps/crypt.lumencarta')).toMatchObject({
      ok: false,
      error: { code: 'unsaved_changes' },
    });
    const opened = await session.open('/maps/crypt.lumencarta', true);
    expect(opened).toMatchObject({
      ok: true,
      path: '/maps/crypt.lumencarta',
      migratedFrom: null,
      history: { canUndo: false, isDirty: false },
    });
    expect(session.snapshot().map).toEqual(map);
  });

  it('reports unreadable and invalid files with the path', async () => {
    const files = new MemoryFiles();
    files.files.set('/maps/bad.lumencarta', '{ nope');
    const session = newSession(files);
    expect(await session.open('/maps/none.lumencarta')).toMatchObject({
      ok: false,
      error: { code: 'file_error' },
    });
    const bad = await session.open('/maps/bad.lumencarta');
    expect(bad).toMatchObject({ ok: false, error: { code: 'invalid_json' } });
    if (!bad.ok) expect(bad.error.message).toMatch(/^\/maps\/bad\.lumencarta: /);
    expect(parseMap(serializeMap(session.snapshot().map)).ok).toBe(true);
  });
});

describe('handleSessionRequest', () => {
  it('runs every operation', async () => {
    const files = new MemoryFiles();
    const session = newSession(files);
    expect(await handleSessionRequest(session, { op: 'getState' })).toMatchObject({
      ok: true,
      path: null,
    });
    expect(
      await handleSessionRequest(session, {
        op: 'createMap',
        options: { name: 'A', widthCells: 5, heightCells: 6, cellSizePx: 64 },
      }),
    ).toMatchObject({
      ok: true,
      map: { name: 'A', widthCells: 5, heightCells: 6, cellSizePx: 64 },
    });
    expect(await handleSessionRequest(session, { op: 'createMap' })).toMatchObject({
      ok: true,
      map: { name: 'Untitled map' },
    });
    expect(
      await handleSessionRequest(session, {
        op: 'dispatch',
        invocation: { type: 'layer.setVisible', params: { id: 'id-9', visible: false } },
      }),
    ).toMatchObject({ ok: true });
    expect(await handleSessionRequest(session, { op: 'undo' })).toMatchObject({
      ok: true,
      undone: ['Show or hide layer'],
    });
    expect(await handleSessionRequest(session, { op: 'redo', steps: 3 })).toMatchObject({
      ok: true,
      redone: ['Show or hide layer'],
    });
    expect(
      await handleSessionRequest(session, { op: 'save', path: '/m.lumencarta' }),
    ).toMatchObject({ ok: true });
    expect(
      await handleSessionRequest(session, { op: 'open', path: '/m.lumencarta' }),
    ).toMatchObject({ ok: true });
  });

  it('passes exports to the host, and explains that headless hosts cannot export', async () => {
    const session = newSession();
    const request = { op: 'export', path: '/x/map.dd2vtt', format: 'dd2vtt', pixelsPerGrid: 100 };
    expect(await handleSessionRequest(session, request)).toMatchObject({
      ok: false,
      error: { code: 'needs_app', message: expect.stringContaining('Lumencarta app') as unknown },
    });
    const seen: unknown[] = [];
    const result = await handleSessionRequest(session, request, {
      export: (r) => {
        seen.push(r);
        return Promise.resolve({ ok: true, path: r.path });
      },
    });
    expect(result).toEqual({ ok: true, path: '/x/map.dd2vtt' });
    expect(seen).toEqual([
      {
        ...request,
        grid: false,
        floorId: null,
        light: true,
        ambient: null,
        gridDistance: 5,
        roofs: false,
        quality: 90,
      },
    ]);
    expect(await handleSessionRequest(session, { ...request, pixelsPerGrid: 5000 })).toMatchObject({
      ok: false,
      error: { code: 'invalid_request' },
    });
  });

  it('passes previews to the host with defaults; headless hosts say the app is needed', async () => {
    const session = newSession();
    expect(await handleSessionRequest(session, { op: 'preview' })).toMatchObject({
      ok: false,
      error: { code: 'needs_app' },
    });
    const seen: unknown[] = [];
    await handleSessionRequest(
      session,
      { op: 'preview', ambient: '4d4d4d' },
      {
        preview: (r) => {
          seen.push(r);
          return Promise.resolve({ ok: true });
        },
      },
    );
    expect(seen).toEqual([
      {
        op: 'preview',
        floorId: null,
        region: null,
        maxSize: 1024,
        light: true,
        ambient: '4d4d4d',
      },
    ]);
    expect(await handleSessionRequest(session, { op: 'preview', maxSize: 10 })).toMatchObject({
      ok: false,
      error: { code: 'invalid_request' },
    });
  });

  it('has no import of DungeonDraft maps (Q-074: only dd2vtt export)', async () => {
    const request = { op: 'importDungeondraft', path: '/x/a.dungeondraft_map' };
    expect(await handleSessionRequest(newSession(), request)).toMatchObject({
      ok: false,
      error: { code: 'invalid_request' },
    });
  });

  it('rejects malformed requests without throwing', async () => {
    expect(await handleSessionRequest(newSession(), { op: 'explode' })).toMatchObject({
      ok: false,
      error: { code: 'invalid_request' },
    });
    expect(await handleSessionRequest(newSession(), { op: 'undo', steps: 0 })).toMatchObject({
      ok: false,
      error: { code: 'invalid_request' },
    });
  });
});

describe('packs of a new map (UI-3)', () => {
  it('a new map starts with the packs of the map open before', () => {
    const session = newSession();
    expect(session.createMap({}).ok).toBe(true);
    expect(session.document.state).not.toHaveProperty('packs');
    session.dispatch({ type: 'map.setPacks', params: { packs: ['fa01', 'mini0001'] } });
    expect(session.createMap({}, true).ok).toBe(true);
    expect(session.document.state.packs).toEqual(['fa01', 'mini0001']);
  });
});

describe('restoring unsaved work (P11-03)', () => {
  it('keeps the file path, counts as unsaved until saved, and refuses broken maps', async () => {
    const files = new MemoryFiles();
    const session = newSession(files);
    const before = session.document.state;
    const map = { ...before, name: 'Recovered' };
    const result = session.restoreUnsaved(map, '/maps/crypt.lumencarta');
    expect(result).toMatchObject({
      ok: true,
      path: '/maps/crypt.lumencarta',
      history: { isDirty: true, canUndo: false },
    });
    expect(session.document.state.name).toBe('Recovered');
    expect((await session.save()).ok).toBe(true);
    expect(session.document.history.isDirty).toBe(false);
    expect(files.files.has('/maps/crypt.lumencarta')).toBe(true);
    const broken = { ...map, floors: [] };
    expect(session.restoreUnsaved(broken, null)).toMatchObject({
      ok: false,
      error: { code: 'invalid_map' },
    });
  });

  it('an undo step after restoring and its undo keep the map unsaved', () => {
    const session = newSession();
    session.restoreUnsaved(session.document.state, null);
    session.dispatch({ type: 'floor.add', params: { name: 'Upper' } });
    session.undo();
    expect(session.document.history.isDirty).toBe(true);
  });
});

describe('replay and the live-only operations (ADR-0025)', () => {
  it('replay opens a recording as the map; refuses unsaved work, bad files and failing steps', async () => {
    const files = new MemoryFiles();
    const recorded = newSession(files);
    const recorder = new Recorder(recorded.document, 'test');
    recorded.dispatch({
      type: 'room.add',
      params: { layerId: 'id-3', shape: { type: 'rectangle', x: 1, y: 1, width: 3, height: 2 } },
    });
    files.files.set('/bug.lcrec', serializeRecording(recorder.stop()));

    const s = newSession(files);
    s.dispatch({ type: 'map.setProperties', params: { name: 'Unsaved' } });
    expect(await handleSessionRequest(s, { op: 'replay', path: '/bug.lcrec' })).toMatchObject({
      ok: false,
      error: { code: 'unsaved_changes' },
    });
    const done = await handleSessionRequest(s, { op: 'replay', path: '/bug.lcrec', force: true });
    expect(done).toMatchObject({ ok: true, steps: 1, matches: true, path: null });
    expect(s.document.state).toEqual(recorded.document.state);
    expect(s.document.history.canUndo).toBe(false);

    files.files.set('/map.lcrec', serializeMap(freshMap()));
    expect(await handleSessionRequest(s, { op: 'replay', path: '/map.lcrec' })).toMatchObject({
      ok: false,
      error: {
        code: 'invalid_recording',
        message: expect.stringContaining('not a Lumencarta recording') as unknown,
      },
    });
    expect(await handleSessionRequest(s, { op: 'replay', path: '/none.lcrec' })).toMatchObject({
      ok: false,
      error: { code: 'file_error' },
    });
    const broken = JSON.parse(files.files.get('/bug.lcrec') ?? '{}') as { steps: unknown[] };
    broken.steps.push({ undo: 5 });
    files.files.set('/broken.lcrec', JSON.stringify(broken));
    expect(await handleSessionRequest(s, { op: 'replay', path: '/broken.lcrec' })).toMatchObject({
      ok: false,
      error: { code: 'replay_failed', message: expect.stringContaining('Step 2') as unknown },
    });
  });

  it('frame traces and scripted strokes need the app; with handlers they reach them', async () => {
    const s = newSession();
    for (const request of [
      { op: 'frameTrace' },
      {
        op: 'stroke',
        tool: 'terrain',
        points: [
          { x: 1, y: 1 },
          { x: 5, y: 5 },
        ],
      },
    ])
      expect(await handleSessionRequest(s, request)).toMatchObject({
        ok: false,
        error: { code: 'needs_app' },
      });
    const seen: unknown[] = [];
    const handlers = {
      frameTrace: (r: unknown) => {
        seen.push(r);
        return Promise.resolve({ ok: true, gestures: [] });
      },
      stroke: (r: unknown) => {
        seen.push(r);
        return Promise.resolve({ ok: true });
      },
    };
    await handleSessionRequest(s, { op: 'frameTrace', clear: true }, handlers);
    await handleSessionRequest(
      s,
      {
        op: 'stroke',
        tool: 'mood',
        points: [
          { x: 1, y: 1 },
          { x: 2, y: 2 },
        ],
        size: 3,
      },
      handlers,
    );
    expect(seen).toEqual([
      { op: 'frameTrace', clear: true },
      {
        op: 'stroke',
        tool: 'mood',
        points: [
          { x: 1, y: 1 },
          { x: 2, y: 2 },
        ],
        size: 3,
      },
    ]);
  });
});
