import { isTextElement, textCorners, type MapState, type TextElement } from '@lumencarta/core';
import { Container, Graphics } from 'pixi.js';

/** Violet, like the marks of secret doors: only the game master sees it. */
const MARK = 0xb57bff;

/** Editor-only frames around texts for the game master, never in an image (ADR-0029). */
export class TextMarks {
  readonly root = new Container({ label: 'text-marks' });
  readonly #g = new Graphics();
  #drawn: readonly TextElement[] = [];
  #cellSizePx = 0;

  constructor() {
    this.root.addChild(this.#g);
  }

  update(map: MapState, floorId: string | null, visible: boolean): void {
    this.root.visible = visible;
    if (!visible) return;
    const floor = map.floors.find((f) => f.id === floorId) ?? map.floors[0];
    const texts = (floor?.layers ?? [])
      .filter((l) => l.visible)
      .flatMap((l) => l.elements.filter(isTextElement))
      .filter((t) => t.audience === 'gm');
    const cell = map.cellSizePx;
    if (
      cell === this.#cellSizePx &&
      texts.length === this.#drawn.length &&
      texts.every((t, i) => t === this.#drawn[i])
    )
      return;
    this.#drawn = texts;
    this.#cellSizePx = cell;
    this.#g.clear();
    for (const text of texts) {
      const [a, b, c, d] = textCorners(text, cell);
      this.#g
        .poly([a, b, c, d].flatMap((p) => [p.x, p.y]))
        .stroke({ color: MARK, width: 1, pixelLine: true });
      // A filled corner, so the frame is seen on a busy map.
      const k = 0.25 * cell;
      const along = (to: { x: number; y: number }) => {
        const length = Math.hypot(to.x - a.x, to.y - a.y) || 1;
        const part = Math.min(k, length) / length;
        return { x: a.x + (to.x - a.x) * part, y: a.y + (to.y - a.y) * part };
      };
      this.#g.poly([a, along(b), along(d)].flatMap((p) => [p.x, p.y])).fill({ color: MARK });
    }
  }
}
