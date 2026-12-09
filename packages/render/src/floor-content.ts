import {
  assetPixelScale,
  cutHostLine,
  findBuiltin,
  isAssetElement,
  isPortalElement,
  isPathElement,
  isRoomElement,
  isTerrainElement,
  isWallElement,
  isWaterElement,
  packWallEndPath,
  type AssetElement,
  type Element,
  type Floor,
  type PathElement,
  type PortalElement,
  type MapState,
  type RoomElement,
  type TextureRef,
  type WallElement,
  type WaterElement,
} from '@lumencarta/core';
import {
  curveTolerancePx,
  offsetArea,
  pathCurve,
  ringsOf,
  wallBand,
  type Point,
} from '@lumencarta/geometry';
import {
  BufferImageSource,
  Container,
  Graphics,
  Matrix,
  Mesh,
  MeshGeometry,
  Sprite,
  Texture,
} from 'pixi.js';
import { dashes, waterField } from './water-field';
import { TerrainView } from './terrain-view';
import type { TextureCache } from './textures';

const PLACEHOLDER = 0xd94a8c;
/** Editor-only marker of secret doors (never in the map image or exports). */
const SECRET_MARKER = 0xb57bff;
/** Thickness of a wall drawn when its texture is missing, in DungeonDraft units. */
const PLACEHOLDER_WALL_DD = 16;

interface Built {
  /** The element object the display was built from (the model is immutable). */
  readonly element: Element;
  readonly cellSizePx: number;
  /** For rooms and walls: the portals on them when built (a change rebuilds the host). */
  readonly portals: readonly PortalElement[];
  /** For rooms: floor and walls are drawn in separate passes. */
  readonly floor?: Container;
  readonly main: Container;
}

/**
 * Draws one floor: for every visible layer, bottom to top, first the room floors, then the room
 * walls, then the other elements (assets, free walls) in their order (docs/behavior and
 * ADR-0011). Display objects are rebuilt only for changed elements.
 */
export interface FloorContentOptions {
  /**
   * Mark secret doors (the editor). The map image keeps the wall continuous (Q-024), so exports
   * leave this off and players see no hint.
   */
  readonly markSecretDoors?: boolean;
}

export class FloorContent {
  readonly root = new Container({ label: 'floor-content' });
  readonly #built = new Map<string, Built>();
  /** Terrain is updated in place: only changed tiles are uploaded again (ADR-0014). */
  readonly #terrain = new Map<string, TerrainView>();
  #floor: Floor | undefined;
  #cellSizePx = 0;

  constructor(
    private readonly textures: TextureCache,
    private readonly options: FloorContentOptions = {},
  ) {}

  update(map: MapState, floorId: string | null): void {
    const floor = map.floors.find((f) => f.id === floorId) ?? map.floors[0];
    if (floor === this.#floor && map.cellSizePx === this.#cellSizePx) return;
    this.#floor = floor;
    this.#cellSizePx = map.cellSizePx;
    const seen = new Set<string>();
    const layers: Container[] = [];
    for (const layer of floor?.layers ?? []) {
      if (!layer.visible) continue;
      const floors = new Container({ label: `${layer.id}:floors` });
      const roomWalls = new Container({ label: `${layer.id}:room-walls` });
      const others = new Container({ label: `${layer.id}:elements` });
      const portalsByHost = new Map<string, PortalElement[]>();
      for (const e of layer.elements) {
        if (isPortalElement(e))
          portalsByHost.set(e.host.element, [...(portalsByHost.get(e.host.element) ?? []), e]);
      }
      for (const element of layer.elements) {
        if (isTerrainElement(element)) {
          let view = this.#terrain.get(element.id);
          if (!view) {
            view = new TerrainView(this.textures);
            this.#terrain.set(element.id, view);
          }
          view.update(element, map);
          floors.addChild(view.mesh); // below the room floors of this layer
          seen.add(element.id);
          continue;
        }
        if (isPortalElement(element)) {
          seen.add(element.id); // drawn by its host
          continue;
        }
        const built = this.#get(element, map.cellSizePx, portalsByHost.get(element.id) ?? []);
        if (!built) continue;
        seen.add(element.id);
        if (built.floor) {
          floors.addChild(built.floor);
          roomWalls.addChild(built.main);
        } else if (isPathElement(element) || isWaterElement(element)) {
          floors.addChild(built.main); // over terrain and earlier room floors, under walls
        } else {
          others.addChild(built.main);
        }
      }
      const group = new Container({ label: layer.id });
      group.addChild(floors, roomWalls, others);
      layers.push(group);
    }
    for (const [id, view] of this.#terrain) {
      if (!seen.has(id)) {
        view.destroy();
        this.#terrain.delete(id);
      }
    }
    for (const [id, built] of this.#built) {
      if (!seen.has(id)) {
        built.floor?.destroy({ children: true });
        built.main.destroy({ children: true });
        this.#built.delete(id);
      }
    }
    for (const child of this.root.removeChildren()) {
      // Layer groups are rebuilt each time; their element children are kept in #built.
      child.removeChildren();
      child.destroy();
    }
    if (layers.length > 0) this.root.addChild(...layers);
  }

  destroy(): void {
    for (const view of this.#terrain.values()) view.destroy();
    this.#terrain.clear();
    for (const built of this.#built.values()) {
      built.floor?.destroy({ children: true });
      built.main.destroy({ children: true });
    }
    this.#built.clear();
    this.root.destroy({ children: true });
  }

  #get(element: Element, cellSizePx: number, portals: readonly PortalElement[]): Built | undefined {
    const existing = this.#built.get(element.id);
    if (
      existing?.element === element &&
      existing.cellSizePx === cellSizePx &&
      existing.portals.length === portals.length &&
      existing.portals.every((p, i) => p === portals[i])
    ) {
      return existing;
    }
    if (existing) {
      existing.floor?.destroy({ children: true });
      existing.main.destroy({ children: true });
    }
    let built: Built | undefined;
    if (isAssetElement(element)) built = this.#asset(element, cellSizePx);
    else if (isRoomElement(element)) built = this.#room(element, cellSizePx, portals);
    else if (isWallElement(element)) built = this.#wall(element, cellSizePx, portals);
    else if (isPathElement(element)) built = this.#path(element, cellSizePx);
    else if (isWaterElement(element)) built = this.#water(element, cellSizePx);
    if (built) this.#built.set(element.id, built);
    else this.#built.delete(element.id);
    return built;
  }

  #asset(element: AssetElement, cellSizePx: number): Built {
    const main = new Container({ label: element.id });
    const factor = assetPixelScale(cellSizePx, element.scale);
    main.position.set(element.x, element.y);
    main.rotation = (element.rotation * Math.PI) / 180;
    main.scale.set(factor);
    void this.textures.get({ pack: element.pack, path: element.path }).then((texture) => {
      if (main.destroyed) return;
      if (texture) {
        const sprite = new Sprite(texture);
        sprite.anchor.set(0.5);
        main.addChild(sprite);
      } else {
        main.addChild(cellPlaceholder()); // one cell in DungeonDraft units, scaled with the asset
      }
    });
    return { element, cellSizePx, portals: [], main };
  }

  #room(element: RoomElement, cellSizePx: number, portals: readonly PortalElement[]): Built {
    const floor = new Container({ label: `${element.id}:floor` });
    const main = new Container({ label: `${element.id}:walls` });
    const s = cellSizePx / 256;
    if (element.floor) {
      void this.textures.get(element.floor, true).then((texture) => {
        if (floor.destroyed) return;
        floor.addChild(floorFill(element, texture, s));
      });
    }
    const rings = ringsOf(element.polygons);
    void this.#wallTextures(element.wall).then(([texture, end]) => {
      if (main.destroyed) return;
      rings.forEach((ring, index) => {
        this.#drawWallWithPortals(
          main,
          ring,
          true,
          element.join,
          texture,
          end,
          s,
          portals.filter((p) => p.host.ring === index),
        );
      });
    });
    return { element, cellSizePx, portals, floor, main };
  }

  #wall(element: WallElement, cellSizePx: number, portals: readonly PortalElement[]): Built {
    const main = new Container({ label: element.id });
    const s = cellSizePx / 256;
    void this.#wallTextures(element.wall).then(([texture, end]) => {
      if (main.destroyed) return;
      this.#drawWallWithPortals(
        main,
        element.points,
        element.closed,
        element.join,
        texture,
        end,
        s,
        portals,
      );
    });
    return { element, cellSizePx, portals, main };
  }

  /**
   * Water (dungeondraft-water.md): the colour field filled into the polygons (islands cut out),
   * then the shoreline: a dark outline about 12 px wide on the shore and broken ripple lines
   * 40–150 px inside (at 256 px per cell).
   */
  #water(element: WaterElement, cellSizePx: number): Built {
    const main = new Container({ label: element.id });
    const s = cellSizePx / 256;
    const field = waterField(
      element.polygons,
      element.deep,
      element.shallow,
      element.blend * cellSizePx,
      32 * s,
    );
    const texture = new Texture({
      source: new BufferImageSource({
        resource: field.rgba,
        width: field.width,
        height: field.height,
        alphaMode: 'no-premultiply-alpha',
        scaleMode: 'linear',
      }),
    });
    const fill = new Graphics();
    // Texture pixel i covers map x from field.x + i × step (PixiJS inverts this matrix).
    const matrix = new Matrix().scale(field.step, field.step).translate(field.x, field.y);
    for (const polygon of element.polygons) {
      fill.poly(polygon.outer.flatMap((p) => [p.x, p.y]));
      fill.fill({ texture, textureSpace: 'global', matrix });
      for (const hole of polygon.holes) fill.poly(hole.flatMap((p) => [p.x, p.y])).cut();
    }
    main.addChild(fill);
    if (element.shoreline) {
      const shore = new Graphics();
      let seed = 1;
      for (const inset of [56, 96, 136]) {
        for (const ring of ringsOf(offsetArea(element.polygons, -inset * s))) {
          for (const line of dashes(ring, 220 * s, 90 * s, seed++)) {
            const [first, ...rest] = line;
            if (!first) continue;
            shore.moveTo(first.x, first.y);
            for (const p of rest) shore.lineTo(p.x, p.y);
          }
        }
      }
      shore.stroke({ color: 0x14181b, width: 3.5 * s, alpha: 0.85, cap: 'round', join: 'round' });
      for (const ring of ringsOf(element.polygons)) {
        shore.poly(ring.flatMap((p) => [p.x, p.y]));
      }
      shore.stroke({ color: 0x14181b, width: 12 * s, join: 'round' });
      main.addChild(shore);
    }
    main.on('destroyed', () => {
      texture.destroy(true);
    });
    return { element, cellSizePx, portals: [], main };
  }

  /** A path: a band along its smoothed curve, texture 1:1 along the length (ADR-0014). */
  #path(element: PathElement, cellSizePx: number): Built {
    const main = new Container({ label: element.id });
    const s = cellSizePx / 256;
    const line = pathCurve(element.points, element.closed, curveTolerancePx(cellSizePx));
    void this.textures.get(element.texture, true).then((texture) => {
      if (main.destroyed) return;
      // Mitre joins: the flattened curve bends by tiny angles; bevels would add seams at every vertex.
      main.addChild(wallMesh(line, element.closed, 'mitre', texture, null, s, element.width));
    });
    return { element, cellSizePx, portals: [], main };
  }

  /**
   * Draws a wall line cut open where portals sit (secret doors keep the wall closed, Q-024), then
   * each portal on the chord between its two cut points (flush on curved walls, ADR-0012).
   */
  #drawWallWithPortals(
    container: Container,
    points: readonly Point[],
    closed: boolean,
    join: 'bevel' | 'mitre',
    texture: Texture | null,
    end: Texture | null,
    s: number,
    portals: readonly PortalElement[],
  ): void {
    const { pieces, chords, secrets } = cutHostLine({ points, closed }, portals);
    for (const piece of pieces)
      container.addChild(wallMesh(piece.points, piece.closed, join, texture, end, s));
    for (const { portal, a, b } of chords) {
      const holder = new Container({ label: portal.id });
      holder.position.set((a.x + b.x) / 2, (a.y + b.y) / 2);
      holder.rotation = Math.atan2(b.y - a.y, b.x - a.x);
      container.addChild(holder);
      const chord = Math.hypot(b.x - a.x, b.y - a.y);
      void this.textures.get(portal.texture).then((tex) => {
        if (holder.destroyed) return;
        if (!tex) {
          holder.addChild(
            new Graphics()
              .rect(-chord / 2, -8 * s, chord, 16 * s)
              .fill({ color: PLACEHOLDER, alpha: 0.6 }),
          );
          return;
        }
        const sprite = new Sprite(tex);
        sprite.anchor.set(0.5);
        // Native size across the wall; along the wall exactly the chord, so it meets both wall ends.
        sprite.scale.set(chord / tex.width, (portal.flip ? -1 : 1) * s);
        holder.addChild(sprite);
      });
    }
    if (this.options.markSecretDoors) {
      for (const { portal, a, b } of secrets) container.addChild(secretMarker(portal.id, a, b, s));
    }
  }

  async #wallTextures(ref: TextureRef): Promise<[Texture | null, Texture | null]> {
    const endRef: TextureRef | null =
      'builtin' in ref
        ? (() => {
            const end = findBuiltin(ref.builtin)?.end;
            return end ? { builtin: end } : null;
          })()
        : { pack: ref.pack, path: packWallEndPath(ref.path) };
    return Promise.all([
      this.textures.get(ref, true),
      endRef ? this.textures.get(endRef) : Promise.resolve(null),
    ]);
  }
}

/** Wall band mesh: texture height (× s) is the thickness, texture repeats 1:1 along the line. */
function wallMesh(
  points: readonly Point[],
  closed: boolean,
  join: 'bevel' | 'mitre',
  texture: Texture | null,
  end: Texture | null,
  s: number,
  /** Band width in map pixels; default the texture height (walls, paths without a width). */
  width: number | null = null,
): Container {
  const container = new Container();
  const thickness = width ?? (texture ? texture.height : PLACEHOLDER_WALL_DD) * s;
  const band = wallBand(points, closed, { thickness, join });
  if (band.indices.length === 0) return container;
  const tileLength = (texture ? texture.width : 256) * s;
  const uvs = band.uvs.map((value, i) => (i % 2 === 0 ? value / tileLength : value));
  const geometry = new MeshGeometry({
    positions: new Float32Array(band.positions),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(band.indices),
  });
  const mesh = new Mesh({ geometry, texture: texture ?? Texture.WHITE });
  if (!texture) mesh.tint = PLACEHOLDER;
  container.addChild(mesh);
  if (end) {
    for (const cap of band.caps) {
      const sprite = new Sprite(end);
      sprite.anchor.set(0, 0.5);
      sprite.position.set(cap.at.x, cap.at.y);
      sprite.rotation = Math.atan2(cap.outward.y, cap.outward.x);
      sprite.scale.set(s);
      container.addChild(sprite);
    }
  }
  return container;
}

/** Floor fill: the tileset repeats 1:1 in DungeonDraft units from the map origin. */
function floorFill(room: RoomElement, texture: Texture | null, s: number): Graphics {
  const g = new Graphics();
  for (const polygon of room.polygons) {
    g.poly(polygon.outer.flatMap((p) => [p.x, p.y]));
    if (texture) {
      // PixiJS inverts this matrix: it maps texture pixels to map pixels (1:1 at 256 per cell).
      g.fill({ texture, textureSpace: 'global', matrix: new Matrix().scale(s, s) });
    } else {
      g.fill({ color: PLACEHOLDER, alpha: 0.25 });
    }
    for (const hole of polygon.holes) g.poly(hole.flatMap((p) => [p.x, p.y])).cut();
  }
  return g;
}

function cellPlaceholder(): Graphics {
  return new Graphics()
    .rect(-128, -128, 256, 256)
    .fill({ color: PLACEHOLDER, alpha: 0.35 })
    .stroke({ color: PLACEHOLDER, width: 8 })
    .moveTo(-128, -128)
    .lineTo(128, 128)
    .moveTo(128, -128)
    .lineTo(-128, 128)
    .stroke({ color: PLACEHOLDER, width: 8 });
}

/**
 * A violet, half-transparent band with end ticks over the wall where a secret door is, and a
 * diamond in its middle so it stays visible when zoomed out: visible to the map maker, absent
 * from the map image.
 */
function secretMarker(id: string, a: Point, b: Point, s: number): Graphics {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const half = 36 * s;
  const d = 64 * s; // diamond radius: a quarter cell
  const marker = new Graphics({ label: `${id}:secret-marker` })
    .rect(-length / 2, -half, length, 2 * half)
    .fill({ color: SECRET_MARKER, alpha: 0.35 })
    .stroke({ color: SECRET_MARKER, width: 4 * s, alpha: 0.9 })
    .moveTo(-length / 2, -half * 1.8)
    .lineTo(-length / 2, half * 1.8)
    .moveTo(length / 2, -half * 1.8)
    .lineTo(length / 2, half * 1.8)
    .stroke({ color: SECRET_MARKER, width: 6 * s, alpha: 0.9 })
    .poly([0, -d, d, 0, 0, d, -d, 0])
    .fill({ color: SECRET_MARKER, alpha: 0.95 })
    .stroke({ color: 0x1b1f27, width: 6 * s });
  marker.position.set((a.x + b.x) / 2, (a.y + b.y) / 2);
  marker.rotation = Math.atan2(b.y - a.y, b.x - a.x);
  return marker;
}
