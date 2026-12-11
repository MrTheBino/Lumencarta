import { expect, test } from '@playwright/test';
import { openEditor } from './scenes';

// Phase 16 (ADR-0025): frame traces per gesture. Times depend on the machine; the test checks the
// structure and that a stroke is one undo step, not the times.

test('a scripted terrain stroke is traced frame by frame and is one undo step', async ({
  page,
}) => {
  await openEditor(page);
  const result = await page.evaluate(async () => {
    const c = window.__lumencarta?.controller;
    if (!c) throw new Error('editor not started');
    c.session.dispatch({ type: 'map.setProperties', params: { widthCells: 60, heightCells: 40 } });
    const before = c.session.document.history.undoSteps.length;
    const done = await c.scriptedStroke({
      tool: 'terrain',
      points: [
        { x: 2, y: 2 },
        { x: 12, y: 2 },
      ],
      size: 2,
      slot: 3,
    });
    return {
      done,
      steps: c.session.document.history.undoSteps.length - before,
      label: c.session.document.history.undoLabel,
      kept: c.frameTraces(true).gestures.length,
      afterClear: c.frameTraces().gestures.length,
    };
  });
  expect(result.done).toMatchObject({
    ok: true,
    trace: { tool: 'terrain', map: '60x40', interval: { frames: expect.any(Number) as unknown } },
  });
  // 10 cells at one point per quarter cell: 41 points, a frame each, plus the closing frame.
  const trace = (result.done as { trace: { frames: number; work: { meanMs: number } } }).trace;
  expect(trace.frames).toBeGreaterThanOrEqual(41);
  expect(trace.work.meanMs).toBeGreaterThan(0);
  expect(result.steps).toBe(1);
  expect(result.label).toBe('Paint terrain');
  expect(result.kept).toBe(1);
  expect(result.afterClear).toBe(0);
});

test('a mouse drag on the map is traced as a gesture of its tool', async ({ page }) => {
  await openEditor(page);
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.6, { steps: 10 });
  await page.mouse.up();
  const gestures = await page.evaluate(
    () => window.__lumencarta?.controller?.frameTraces().gestures,
  );
  expect(gestures?.at(-1)).toMatchObject({
    tool: 'navigate',
    frames: expect.any(Number),
  });
});
