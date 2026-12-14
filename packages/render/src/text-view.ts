import {
  fontFace,
  isTextElement,
  rotatedBox,
  TEXT_BORDER,
  textExtent,
  textLayout,
  type MapState,
  type TextElement,
} from '@lumencarta/core';
import { CanvasSource, Container, Sprite, Texture } from 'pixi.js';
import type { ImageTile } from './image-plan';
import type { LetterOutlines } from './text-outlines';
import { textPieces, type Bounds } from './text-pieces';
import type { TextureCache } from './textures';

/** Letters may reach this far out of their line (swashes, slanted ones), in letter sizes. */
const OVERHANG = 0.4;
/** Round corners of a box, in letter sizes. */
const BOX_RADIUS = 0.15;

export interface TextViewOptions {
  /** Draw the texts for the game master too. */
  readonly gm: boolean;
  /** Drawing units per map pixel: 1 in the editor, the output scale in exports. */
  readonly unit: number;
  /** Pixels per map pixel the letters are drawn in. */
  readonly resolution: number;
  /** What is seen, in map pixels; null: everything. */
  readonly visible: Bounds | null;
}

interface Built {
  readonly element: TextElement;
  readonly key: string;
  readonly root: Container;
  readonly pieces: Map<string, Sprite>;
}

/**
 * The texts of a floor (ADR-0029), above light, look and roofs (Q-183). Their letters are drawn from
 * the outlines of the fonts at the resolution they are seen in, in pieces, and only where seen: any
 * text stays sharp at any zoom, and the pieces lie on whole pixels, so tiles of an export fit.
 */
export class TextView {
  readonly root = new Container({ label: 'texts' });
  readonly #built = new Map<string, Built>();
  #last: (() => void) | undefined;
  readonly #again = () => {
    this.#last?.();
  };

  constructor(private readonly textures: TextureCache) {}

  /** Loads the fonts a floor needs, before anything is drawn (exports wait for them). */
  load(map: MapState, floorId: string | null, gm: boolean): void {
    for (const text of textsOf(map, floorId, gm)) this.#outlines(text);
  }

  update(map: MapState, floorId: string | null, options: TextViewOptions): void {
    this.#last = () => {
      this.update(map, floorId, options);
    };
    const texts = textsOf(map, floorId, options.gm);
    const { unit, resolution } = options;
    const cell = map.cellSizePx;
    const seen = new Set<string>();
    const order: Container[] = [];
    for (const element of texts) {
      const outlines = this.#outlines(element);
      if (!outlines) continue; // drawn when they are loaded
      seen.add(element.id);
      const key = `${String(cell)} ${String(unit)} ${String(resolution)}`;
      let built = this.#built.get(element.id);
      if (built?.element !== element || built.key !== key) {
        built?.root.destroy(DESTROY);
        const root = new Container({ label: `text:${element.id}`, alpha: element.opacity ?? 1 });
        built = { element, key, root, pieces: new Map() };
        this.#built.set(element.id, built);
      }
      const wanted = textPieces(
        scaled(textBounds(element, cell), resolution),
        options.visible && scaled(options.visible, resolution),
      );
      this.#fill(built, wanted, outlines, cell, options);
      order.push(built.root);
    }
    for (const [id, built] of this.#built)
      if (!seen.has(id)) {
        built.root.destroy(DESTROY);
        this.#built.delete(id);
      }
    this.root.removeChildren();
    if (order.length > 0) this.root.addChild(...order);
  }

  /** Pieces held now (tests, measurements). */
  get pieces(): number {
    return [...this.#built.values()].reduce((sum, b) => sum + b.pieces.size, 0);
  }

  destroy(): void {
    this.#last = undefined;
    for (const built of this.#built.values()) built.root.destroy(DESTROY);
    this.#built.clear();
    this.root.destroy();
  }

  /** The outlines of a text's font, or undefined while they load. */
  #outlines(element: TextElement): LetterOutlines | undefined {
    return this.textures.outlines(
      fontFace(element.font, element.bold, element.italic),
      this.#again,
    );
  }

  #fill(
    built: Built,
    wanted: readonly ImageTile[],
    outlines: LetterOutlines,
    cell: number,
    { unit, resolution }: TextViewOptions,
  ): void {
    const keep = new Set<string>();
    for (const piece of wanted) {
      const at = `${String(piece.x)} ${String(piece.y)}`;
      keep.add(at);
      if (built.pieces.has(at)) continue;
      const canvas = document.createElement('canvas');
      canvas.width = piece.width;
      canvas.height = piece.height;
      drawText(canvas, built.element, outlines, piece, cell * resolution, resolution);
      const sprite = new Sprite(new Texture({ source: new CanvasSource({ resource: canvas }) }));
      sprite.scale.set(unit / resolution);
      sprite.position.set((piece.x * unit) / resolution, (piece.y * unit) / resolution);
      built.pieces.set(at, sprite);
      built.root.addChild(sprite);
    }
    for (const [at, sprite] of built.pieces)
      if (!keep.has(at)) {
        sprite.destroy(DESTROY);
        built.pieces.delete(at);
      }
  }
}

const DESTROY = { children: true, texture: true, textureSource: true } as const;

function textsOf(map: MapState, floorId: string | null, gm: boolean): TextElement[] {
  const floor = map.floors.find((f) => f.id === floorId) ?? map.floors[0];
  return (floor?.layers ?? [])
    .filter((layer) => layer.visible)
    .flatMap((layer) => layer.elements.filter(isTextElement))
    .filter((text) => gm || text.audience === 'all');
}

/** The map pixels a text may touch. */
function textBounds(element: TextElement, cell: number): Bounds {
  const { width, height } = textExtent(element);
  const around = 2 * OVERHANG * element.size;
  const { x, y, rotation } = element;
  return rotatedBox(x, y, (width + around) * cell, (height + around) * cell, rotation);
}

const scaled = (b: Bounds, k: number): Bounds => ({
  x0: b.x0 * k,
  y0: b.y0 * k,
  x1: b.x1 * k,
  y1: b.y1 * k,
});

/** Draws the part of a text that lies in `piece` (pixels); `cellPx` pixels per cell. */
function drawText(
  canvas: HTMLCanvasElement,
  element: TextElement,
  outlines: LetterOutlines,
  piece: ImageTile,
  cellPx: number,
  resolution: number,
): void {
  const c = canvas.getContext('2d');
  if (!c) throw new Error('This system gives no canvas to draw text.');
  const layout = textLayout(element);
  const size = element.size * cellPx;
  const angle = (element.rotation * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle) * size, Math.sin(angle) * size];
  // From letter sizes, with the middle of the text at 0, 0, to pixels of the piece.
  const px = element.x * resolution - piece.x;
  const py = element.y * resolution - piece.y;
  const place = (x: number, y: number, k = 1, flip = 1) => {
    c.setTransform(
      cos * k,
      sin * k,
      -sin * k * flip,
      cos * k * flip,
      px + x * cos - y * sin,
      py + x * sin + y * cos,
    );
  };
  const left = -layout.width / 2;
  const top = -layout.height / 2;
  c.lineJoin = 'round';

  const { box } = element;
  if (box) {
    place(0, 0);
    c.beginPath();
    const p = box.padding;
    c.roundRect(left - p, top - p, layout.width + 2 * p, layout.height + 2 * p, BOX_RADIUS);
    c.globalAlpha = box.opacity;
    c.fillStyle = `#${box.fill}`;
    c.fill();
    c.globalAlpha = 1;
    if (box.border !== null) {
      c.strokeStyle = `#${box.border}`;
      c.lineWidth = TEXT_BORDER;
      c.stroke();
    }
  }

  const unit = 1 / outlines.em;
  // Letters farther from the piece than this cannot reach into it.
  const reach = 2 * size;
  const draw = (pass: (path: Path2D) => void, missing: () => void) => {
    for (const line of layout.lines)
      for (const { letter, x, missing: none } of line.letters) {
        const [ox, oy] = [left + x, top + line.y];
        const at = { x: px + ox * cos - oy * sin, y: py + ox * sin + oy * cos };
        if (at.x < -reach || at.y < -reach) continue;
        if (at.x > piece.width + reach || at.y > piece.height + reach) continue;
        if (none) {
          place(ox, oy);
          missing();
          continue;
        }
        const path = outlines.path(letter);
        if (!path) continue;
        place(ox, oy, unit, -1);
        pass(path);
      }
  };
  const { outline } = element;
  if (outline) {
    c.strokeStyle = `#${outline.color}`;
    draw(
      (path) => {
        c.lineWidth = 2 * outline.width * outlines.em;
        c.stroke(path);
      },
      () => {
        c.lineWidth = MISSING_LINE + 2 * outline.width;
        c.strokeRect(...MISSING_BOX);
      },
    );
  }
  c.fillStyle = `#${element.color}`;
  c.strokeStyle = `#${element.color}`;
  draw(
    (path) => {
      c.fill(path);
    },
    () => {
      c.lineWidth = MISSING_LINE;
      c.strokeRect(...MISSING_BOX);
    },
  );
}

/** The box for a letter the font does not have, on the base line. */
const MISSING_BOX = [0.08, -0.66, 0.44, 0.66] as const;
const MISSING_LINE = 0.05;
