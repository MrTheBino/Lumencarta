import { describe, expect, it } from 'vitest';
import { LOOK_PRESETS } from '../../src/model/look';
import { isLightElement } from '../../src/elements/light';
import { executeAndUndo, freshMap, run, runFailing } from '../helpers';

describe('map.setLook', () => {
  it('a preset sets its values and name; undo removes the look exactly', () => {
    const before = freshMap();
    const r = executeAndUndo(before, 'map.setLook', { preset: 'gloom' });
    expect(r.after.look).toEqual({ preset: 'gloom', ...LOOK_PRESETS.gloom });
    expect(r.undone).toEqual(before);
    expect('look' in r.undone).toBe(false);
  });

  it('single values change the current look; it then has no preset name', () => {
    const gloom = run(freshMap(), 'map.setLook', { preset: 'gloom' }).state;
    const r = executeAndUndo(gloom, 'map.setLook', {
      vignette: { strength: 0.2 },
      shadows: { color: '304080' },
    });
    expect(r.after.look).toEqual({
      ...LOOK_PRESETS.gloom,
      vignette: { ...LOOK_PRESETS.gloom.vignette, strength: 0.2 },
      shadows: { ...LOOK_PRESETS.gloom.shadows, color: '304080' },
    });
    expect(r.undone).toEqual(gloom);
  });

  it('values given with a preset change that preset; without a look they start from neutral', () => {
    const night = run(freshMap(), 'map.setLook', { preset: 'night', exposure: 0 }).state;
    expect(night.look).toMatchObject({ exposure: 0, saturation: LOOK_PRESETS.night.saturation });
    expect(night.look?.preset).toBeUndefined();
    const own = run(freshMap(), 'map.setLook', { contrast: 1.3 }).state;
    expect(own.look).toMatchObject({ contrast: 1.3, exposure: 0, saturation: 1 });
  });

  it('"none" and neutral values remove the look; nothing changed is an error', () => {
    const gloom = run(freshMap(), 'map.setLook', { preset: 'gloom' }).state;
    const r = executeAndUndo(gloom, 'map.setLook', { preset: 'none' });
    expect('look' in r.after).toBe(false);
    expect(r.undone).toEqual(gloom);
    expect(runFailing(gloom, 'map.setLook', { preset: 'gloom' }).code).toBe('no_change');
    expect(runFailing(freshMap(), 'map.setLook', { preset: 'none' }).code).toBe('no_change');
  });

  it('rejects unknown presets and values out of range', () => {
    expect(runFailing(freshMap(), 'map.setLook', { preset: 'noir' }).code).toBe('invalid_params');
    expect(runFailing(freshMap(), 'map.setLook', { exposure: 3 }).code).toBe('invalid_params');
    expect(runFailing(freshMap(), 'map.setLook', { shadows: { color: 'blue' } }).code).toBe(
      'invalid_params',
    );
  });
});

describe('light glow', () => {
  it('add_light and update_lights take glow; absent means the map glow as is', () => {
    const added = run(freshMap(), 'light.add', { id: 'l', layerId: 'id-3', x: 1, y: 2 }).state;
    const light = (m: typeof added) => m.floors[0]?.layers[0]?.elements.find(isLightElement);
    expect(light(added)?.glow).toBeUndefined();
    const r = executeAndUndo(added, 'light.update', { lights: [{ id: 'l', glow: 2 }] });
    expect(light(r.after)?.glow).toBe(2);
    expect(r.undone).toEqual(added);
    const strong = run(freshMap(), 'light.add', {
      id: 'l',
      layerId: 'id-3',
      x: 1,
      y: 2,
      glow: 0,
    }).state;
    expect(light(strong)?.glow).toBe(0);
    expect(runFailing(added, 'light.update', { lights: [{ id: 'l', glow: 3 }] }).code).toBe(
      'invalid_params',
    );
  });
});
