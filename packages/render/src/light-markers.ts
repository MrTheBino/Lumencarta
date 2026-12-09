import { isLightElement, type LightElement, type MapState } from '@lumencarta/core';
import { Container, Graphics } from 'pixi.js';

/**
 * Editor-only markers of lights (a sun in the light's colour), above the lit map so they are
 * neither lit nor covered by the grid. Never in the map image.
 */
export class LightMarkers {
  readonly root = new Container({ label: 'light-markers' });
  #key: readonly LightElement[] = [];
  #cellSizePx = 0;

  update(map: MapState, floorId: string | null, visible: boolean): void {
    this.root.visible = visible;
    if (!visible) return;
    const floor = map.floors.find((f) => f.id === floorId) ?? map.floors[0];
    const lights = (floor?.layers ?? [])
      .filter((l) => l.visible)
      .flatMap((l) => l.elements.filter(isLightElement));
    if (
      map.cellSizePx === this.#cellSizePx &&
      lights.length === this.#key.length &&
      lights.every((l, i) => l === this.#key[i])
    )
      return;
    this.#key = lights;
    this.#cellSizePx = map.cellSizePx;
    for (const child of this.root.removeChildren()) child.destroy();
    for (const light of lights) this.root.addChild(lightMarker(light, map.cellSizePx));
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}

function lightMarker(light: LightElement, cellSizePx: number): Graphics {
  const s = cellSizePx / 256;
  const color = parseInt(light.color, 16);
  const g = new Graphics({ label: light.id });
  const rays = (stroke: { color: number; width: number }) => {
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      g.moveTo(light.x + Math.cos(a) * 26 * s, light.y + Math.sin(a) * 26 * s).lineTo(
        light.x + Math.cos(a) * 40 * s,
        light.y + Math.sin(a) * 40 * s,
      );
    }
    g.stroke({ ...stroke, cap: 'round' });
  };
  rays({ color: 0x12151b, width: 9 * s }); // dark edge, readable on light and dark ground
  rays({ color, width: 5 * s });
  g.circle(light.x, light.y, 18 * s)
    .fill({ color })
    .stroke({ color: 0x12151b, width: 4 * s });
  return g;
}
