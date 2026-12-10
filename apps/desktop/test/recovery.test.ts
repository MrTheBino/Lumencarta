import { createBuiltinRegistry, createExampleMap } from '@lumencarta/core';
import { describe, expect, it } from 'vitest';
import {
  Autosaver,
  localRecoveryStore,
  parseRecovery,
  recoveredMap,
  recoveryText,
} from '../src/editor/recovery';

/** A minimal in-memory Storage (Node has no localStorage). */
function memoryStorage(): Storage {
  const items = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return items.size;
    },
    key: (i) => [...items.keys()][i] ?? null,
    getItem: (k) => items.get(k) ?? null,
    setItem: (k, v) => items.set(k, v),
    removeItem: (k) => items.delete(k),
    clear: () => {
      items.clear();
    },
  };
  return storage;
}

const at = new Date('2026-12-10T14:32:00Z');

describe('recovery files', () => {
  it('hold the map, its file and the time, and read back to the same map', () => {
    const map = createExampleMap();
    const text = recoveryText(map, '/maps/crypt.lumencarta', at);
    const recovery = parseRecovery(map.id, text);
    expect(recovery).toMatchObject({
      mapId: map.id,
      name: map.name,
      path: '/maps/crypt.lumencarta',
      savedAt: '2026-12-10T14:32:00.000Z',
    });
    if (!recovery) throw new Error('no recovery');
    expect(recoveredMap(recovery, createBuiltinRegistry())).toEqual({ ok: true, map });
  });

  it('ignore what is not a recovery file and report broken maps', () => {
    expect(parseRecovery('x', '{')).toBeNull();
    expect(parseRecovery('x', '{"format":"other"}')).toBeNull();
    const broken = parseRecovery('x', JSON.stringify({ format: 'lumencarta-recovery', map: '{}' }));
    expect(broken).toMatchObject({ name: 'Untitled map', path: null });
    if (!broken) throw new Error('no recovery');
    expect(recoveredMap(broken, createBuiltinRegistry())).toMatchObject({ ok: false });
  });
});

describe('Autosaver', () => {
  it('writes only unsaved maps, once per change, and forgets saved ones', async () => {
    const storage = memoryStorage();
    const store = localRecoveryStore(storage);
    const saver = new Autosaver(store, () => at);
    const map = createExampleMap();
    expect(await saver.tick({ map, path: null, dirty: false })).toBe(false);
    expect(await saver.tick({ map, path: null, dirty: true })).toBe(true);
    expect(await saver.tick({ map, path: null, dirty: true })).toBe(false); // unchanged since
    const changed = { ...map, name: 'Changed' };
    expect(await saver.tick({ map: changed, path: null, dirty: true })).toBe(true);
    const listed = await store.list();
    expect(listed.map((f) => f.id)).toEqual([map.id]);
    expect(parseRecovery(map.id, listed[0]?.text ?? '')?.name).toBe('Changed');
    await saver.forget(map.id);
    expect(await store.list()).toEqual([]);
    storage.setItem('other', 'not ours');
    expect(await store.list()).toEqual([]);
  });
});
