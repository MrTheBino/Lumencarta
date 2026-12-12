import {
  isConnectionElement,
  isLightElement,
  isOpeningElement,
  wallLines,
  type Floor,
  type MapState,
  type PortalElement,
} from '@lumencarta/core';
import { ringsOf, type Point, type Ring } from '@lumencarta/geometry';
import { Container, Graphics } from 'pixi.js';

/** The colours of the outline view (UI-28), also for its legend. */
export const OUTLINE_COLORS = {
  wall: 0xf4efe0,
  door: 0xff9f43,
  openDoor: 0x5ee08a,
  lockedDoor: 0xff5c5c,
  secretDoor: 0xc77dff,
  window: 0x4fc3ff,
  connection: 0x2fd6c3,
  opening: 0x9fb0c8,
  blocksLight: 0xff7ab8,
} as const;

/** How strongly the map is covered by its background colour while its outlines show. */
export const OUTLINE_DIM = 0.6;

const portalColor = (p: PortalElement): number => {
  if (p.portal === 'window') return OUTLINE_COLORS.window;
  if (p.portal === 'secret-door') return OUTLINE_COLORS.secretDoor;
  return p.state === 'open'
    ? OUTLINE_COLORS.openDoor
    : p.state === 'locked'
      ? OUTLINE_COLORS.lockedDoor
      : OUTLINE_COLORS.door;
};

/**
 * The zoom the lines are drawn for, in steps of a quarter octave: lines stay about as wide on
 * screen at every zoom (within 10 %) without drawing them again for every turn of the wheel.
 */
export const outlineZoom = (zoom: number): number => 2 ** (Math.round(Math.log2(zoom) * 4) / 4);

/**
 * The outline view of a floor (UI-28), editor only: the wall lines as the exports write them
 * (`wallLines`), with doors and windows by kind and state, the reach of lights, stairs, openings
 * and the outlines of objects that block light. Roofs show their own outlines.
 */
export class OutlineView {
  readonly root = new Container({ label: 'outlines' });
  readonly #lines = new Graphics({ label: 'outline-lines' });
  #key: readonly unknown[] = [];

  constructor() {
    this.root.addChild(this.#lines);
    this.root.visible = false;
  }

  /** `blockers`: the outlines of the objects that block light, map pixels. */
  update(
    map: MapState,
    floor: Floor | undefined,
    visible: boolean,
    zoom: number,
    blockers: () => readonly Ring[],
  ): void {
    this.root.visible = visible;
    if (!visible || !floor) return;
    const rings = blockers();
    const px = 1 / outlineZoom(zoom);
    const key = [floor, map.cellSizePx, px, ...rings];
    if (key.length === this.#key.length && key.every((v, i) => v === this.#key[i])) return;
    this.#key = key;
    this.#draw(floor, map.cellSizePx, px, rings);
  }

  /** `px`: one screen pixel in map pixels. */
  #draw(floor: Floor, cell: number, px: number, blockers: readonly Ring[]): void {
    const g = this.#lines.clear();
    const ring = (points: readonly Point[], color: number, width: number) =>
      g.poly(points.flatMap((p) => [p.x, p.y])).stroke({ color, width: width * px });

    for (const layer of floor.layers) {
      if (!layer.visible) continue;
      for (const e of layer.elements) {
        if (isOpeningElement(e))
          for (const r of ringsOf(e.polygons)) ring(r, OUTLINE_COLORS.opening, 2);
        else if (isConnectionElement(e))
          g.rect(e.x, e.y, e.width, e.height).stroke({
            color: OUTLINE_COLORS.connection,
            width: 2 * px,
          });
        else if (isLightElement(e))
          g.circle(e.x, e.y, e.range * cell).stroke({
            color: parseInt(e.color, 16),
            width: 1.5 * px,
            alpha: 0.7,
          });
      }
    }
    for (const r of blockers) ring(r, OUTLINE_COLORS.blocksLight, 2);

    const { pieces, chords } = wallLines(floor, { cutSecretDoors: true });
    for (const { points, closed } of pieces) {
      const [first, ...rest] = points;
      if (!first) continue;
      g.moveTo(first.x, first.y);
      for (const p of rest) g.lineTo(p.x, p.y);
      if (closed) g.closePath();
      g.stroke({ color: OUTLINE_COLORS.wall, width: 3 * px, join: 'round', cap: 'round' });
      // The corners; on curves, where they lie close together, only some of them.
      let last: Point | undefined;
      for (const p of points) {
        if (last && Math.hypot(p.x - last.x, p.y - last.y) < 14 * px) continue;
        g.circle(p.x, p.y, 3.5 * px).fill({ color: OUTLINE_COLORS.wall });
        last = p;
      }
    }
    for (const { portal, a, b } of chords) {
      const color = portalColor(portal);
      const open = portal.portal !== 'window' && portal.state === 'open';
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      // Across the wall at both ends, so a door also stands out without its colour.
      const nx = (-(b.y - a.y) / length) * 7 * px;
      const ny = ((b.x - a.x) / length) * 7 * px;
      for (const p of [a, b]) g.moveTo(p.x - nx, p.y - ny).lineTo(p.x + nx, p.y + ny);
      g.stroke({ color, width: 3 * px, cap: 'round' });
      // An open door is a thin line: one can walk and see through.
      g.moveTo(a.x, a.y)
        .lineTo(b.x, b.y)
        .stroke({ color, width: (open ? 1.5 : 5) * px });
    }
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
