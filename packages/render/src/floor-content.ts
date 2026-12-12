import {
  assetColor,
  assetOpacity,
  assetPixelScale,
  cutHostLine,
  findBuiltin,
  isAssetElement,
  isConnectionElement,
  isOpeningElement,
  isPaintElement,
  isPortalElement,
  isPathElement,
  isPatternElement,
  isRoomElement,
  isTerrainElement,
  isWallElement,
  isWaterElement,
  packWallEndPath,
  type AssetElement,
  type ConnectionElement,
  type Element,
  type OpeningElement,
  type Floor,
  type FloorEdge,
  type PathElement,
  type PatternElement,
  type PortalElement,
  type MapState,
  type Posts,
  type ShadowStyle,
  type RoomElement,
  type SurfaceColor,
  type TextureRef,
  type TintMode,
  type WallElement,
  type WaterElement,
} from '@lumencarta/core';
import {
  curveTolerancePx,
  extendEnds,
  normalizeArea,
  offsetArea,
  pathCurve,
  ringsOf,
  wallBand,
  wallDrawOrder,
  wallJunctions,
  type Area,
  type Point,
  wallCorners,
  type WallEnd,
  type WallEnds,
  type WallLine,
} from '@lumencarta/geometry';
import {
  BlurFilter,
  BufferImageSource,
  Container,
  Graphics,
  Matrix,
  Mesh,
  MeshGeometry,
  Shader,
  Sprite,
  Texture,
  UniformGroup,
} from 'pixi.js';
import { edgeField } from './edge-field';
import { dashes, shadeField, waterField, type WaterField } from './water-field';
import { PaintView } from './paint-view';
import { drawnShadows, type DrawnShadows } from './sun-shadows';
import { recolorOf } from './recolor';
import { TerrainView } from './terrain-view';
import type { TextureCache } from './textures';

const PLACEHOLDER = 0xd94a8c;
/** Editor-only marker of secret doors (never in the map image or exports). */
const SECRET_MARKER = 0xb57bff;
/** Thickness of a wall drawn when its texture is missing, in DungeonDraft units. */
const PLACEHOLDER_WALL_DD = 16;
/** A wall end this close to another wall (in cells) counts as joined to it (UI-7). */
const JUNCTION_TOLERANCE_CELLS = 0.125;

interface Built {
  /** The element object the display was built from (the model is immutable). */
  readonly element: Element;
  readonly cellSizePx: number;
  /** For rooms and walls: the portals on them when built (a change rebuilds the host). */
  readonly portals: readonly PortalElement[];
  /** For rooms: floor and walls are drawn in separate passes. */
  readonly floor?: Container;
  readonly main: Container;
  /** The map's shadow style when built (a change rebuilds). */
  readonly shadows: ShadowStyle;
  /** Free walls: how their ends were drawn (a change of a junction rebuilds them, UI-7). */
  readonly ends?: string;
  /** Assets: the drop shadow silhouette and its group (same softness, strength, colour). */
  readonly shadow?: { readonly display: Container; readonly group: string };
}

interface ShadowGroup {
  readonly softness: number;
  readonly strength: number;
  readonly filter: BlurFilter;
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
  /** Mood paint, updated in place like the terrain (ADR-0021). */
  readonly #paint = new Map<string, PaintView>();
  #floor: Floor | undefined;
  #cellSizePx = 0;
  #shadows: DrawnShadows | undefined;
  #zoom = 1;
  /** One blur filter per shadow group, shared by all layers (ADR-0015). */
  readonly #groups = new Map<string, ShadowGroup>();
  /** The masks that cut openings out of layer groups; rebuilt with the groups. */
  #masks: Graphics[] = [];
  #openings: OpeningElement['polygons'] = [];

  /** The areas of the openings on visible layers of the floor drawn (phase 12), map pixels. */
  get openings(): OpeningElement['polygons'] {
    return this.#openings;
  }

  constructor(
    private readonly textures: TextureCache,
    private readonly options: FloorContentOptions = {},
  ) {}

  update(map: MapState, floorId: string | null): void {
    const floor = map.floors.find((f) => f.id === floorId) ?? map.floors[0];
    if (
      floor === this.#floor &&
      map.cellSizePx === this.#cellSizePx &&
      drawnShadows(map) === this.#shadows
    )
      return;
    const shadows = drawnShadows(map);
    this.#floor = floor;
    this.#cellSizePx = map.cellSizePx;
    this.#shadows = shadows;
    const seen = new Set<string>();
    const layers: Container[] = [];
    const layerOpenings: OpeningElement['polygons'][] = [];
    for (const layer of floor?.layers ?? []) {
      if (!layer.visible) continue;
      layerOpenings.push(layer.elements.filter(isOpeningElement).flatMap((e) => e.polygons));
      const floors = new Container({ label: `${layer.id}:floors` });
      const freeWalls = new Container({ label: `${layer.id}:free-walls` });
      const roomWalls = new Container({ label: `${layer.id}:room-walls` });
      // Junctions of the layer's walls (UI-7): free walls are drawn under the walls they end on.
      const lines: WallLine[] = [];
      for (const e of layer.elements) {
        if (isRoomElement(e))
          ringsOf(e.polygons).forEach((points, k) =>
            lines.push({ id: `${e.id}#${String(k)}`, points, closed: true }),
          );
        else if (isWallElement(e)) lines.push({ id: e.id, points: e.points, closed: e.closed });
      }
      const junctions = wallJunctions(lines, map.cellSizePx * JUNCTION_TOLERANCE_CELLS);
      const freeWallViews = new Map<string, Container>();
      const others = new Container({ label: `${layer.id}:elements` });
      const paints = new Container({ label: `${layer.id}:paint` });
      const shadowGroups = new Map<string, Container>();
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
        if (isPaintElement(element)) {
          let view = this.#paint.get(element.id);
          if (!view) {
            view = new PaintView();
            this.#paint.set(element.id, view);
          }
          view.update(element, map);
          paints.addChild(view.mesh); // over floors and walls, under shadows and objects
          seen.add(element.id);
          continue;
        }
        if (isPortalElement(element) || isOpeningElement(element)) {
          seen.add(element.id); // drawn by its host; openings cut the layers (below)
          continue;
        }
        const built = this.#get(
          element,
          map.cellSizePx,
          portalsByHost.get(element.id) ?? [],
          shadows,
          junctions.get(element.id),
        );
        if (!built) continue;
        seen.add(element.id);
        if (built.floor) {
          floors.addChild(built.floor);
          roomWalls.addChild(built.main);
        } else if (isWallElement(element)) {
          freeWallViews.set(element.id, built.main);
        } else if (
          isPathElement(element) ||
          isWaterElement(element) ||
          isPatternElement(element) ||
          isConnectionElement(element)
        ) {
          floors.addChild(built.main); // over terrain and earlier room floors, under walls
        } else {
          others.addChild(built.main);
        }
        if (built.shadow) {
          let groupContainer = shadowGroups.get(built.shadow.group);
          const info = this.#groups.get(built.shadow.group);
          if (!groupContainer && info) {
            groupContainer = new Container({ label: `${layer.id}:shadows` });
            groupContainer.alpha = info.strength;
            groupContainer.filters = [info.filter];
            shadowGroups.set(built.shadow.group, groupContainer);
          }
          groupContainer?.addChild(built.shadow.display);
        }
      }
      for (const id of wallDrawOrder([...freeWallViews.keys()], junctions)) {
        const view = freeWallViews.get(id);
        if (view) freeWalls.addChild(view);
      }
      const group = new Container({ label: layer.id });
      // Free walls under room walls (they end on them); shadows fall on everything below this
      // layer's objects, under the objects themselves.
      group.addChild(floors, freeWalls, roomWalls, paints, ...shadowGroups.values(), others);
      layers.push(group);
    }
    for (const [id, view] of this.#terrain) {
      if (!seen.has(id)) {
        view.destroy();
        this.#terrain.delete(id);
      }
    }
    for (const [id, view] of this.#paint) {
      if (!seen.has(id)) {
        view.destroy();
        this.#paint.delete(id);
      }
    }
    for (const [id, built] of this.#built) {
      if (!seen.has(id)) {
        built.floor?.destroy({ children: true });
        built.shadow?.display.destroy({ children: true });
        built.main.destroy({ children: true });
        this.#built.delete(id);
      }
    }
    for (const child of this.root.removeChildren()) {
      // Layer groups are rebuilt each time; their element children are kept in #built.
      child.mask = null;
      child.removeChildren();
      child.destroy();
    }
    for (const mask of this.#masks) mask.destroy();
    this.#masks = [];
    // An opening cuts its own layer and the layers below it on this floor; layers above it stay
    // (a bridge over a hole). docs/plan/phase-12-floors.md
    let cut: OpeningElement['polygons'] = [];
    for (let i = layers.length - 1; i >= 0; i--) {
      cut = [...cut, ...(layerOpenings[i] ?? [])];
      const group = layers[i];
      if (!group || cut.length === 0) continue;
      const mask = exceptOpenings(cut);
      this.#masks.push(mask);
      group.addChild(mask);
      group.mask = mask;
    }
    this.#openings = cut;
    if (layers.length > 0) this.root.addChild(...layers);
  }

  /**
   * Blur is applied on screen, so its strength follows the zoom (the editor's camera, or the export
   * scale) to keep shadows equally soft in map terms.
   */
  setZoom(zoom: number): void {
    this.#zoom = zoom;
    for (const g of this.#groups.values()) g.filter.strength = g.softness * this.#cellSizePx * zoom;
  }

  destroy(): void {
    for (const view of this.#terrain.values()) view.destroy();
    this.#terrain.clear();
    for (const view of this.#paint.values()) view.destroy();
    this.#paint.clear();
    for (const built of this.#built.values()) {
      built.floor?.destroy({ children: true });
      built.main.destroy({ children: true });
    }
    this.#built.clear();
    for (const child of this.root.children) child.mask = null;
    this.#masks = [];
    this.root.destroy({ children: true });
  }

  #get(
    element: Element,
    cellSizePx: number,
    portals: readonly PortalElement[],
    shadows: DrawnShadows,
    ends?: WallEnds,
  ): Built | undefined {
    const existing = this.#built.get(element.id);
    const endsKey = ends ? JSON.stringify(ends) : undefined;
    if (
      existing?.element === element &&
      existing.ends === endsKey &&
      existing.cellSizePx === cellSizePx &&
      existing.shadows === shadows &&
      existing.portals.length === portals.length &&
      existing.portals.every((p, i) => p === portals[i])
    ) {
      return existing;
    }
    if (existing) {
      existing.floor?.destroy({ children: true });
      existing.shadow?.display.destroy({ children: true });
      existing.main.destroy({ children: true });
    }
    let built: Built | undefined;
    if (isAssetElement(element)) built = this.#asset(element, cellSizePx, shadows);
    else if (isRoomElement(element)) built = this.#room(element, cellSizePx, portals, shadows);
    else if (isWallElement(element))
      built = {
        ...this.#wall(element, cellSizePx, portals, shadows, ends),
        ...(endsKey !== undefined && { ends: endsKey }),
      };
    else if (isPathElement(element)) built = { ...this.#path(element, cellSizePx), shadows };
    else if (isWaterElement(element)) built = { ...this.#water(element, cellSizePx), shadows };
    else if (isPatternElement(element)) built = { ...this.#pattern(element, cellSizePx), shadows };
    else if (isConnectionElement(element))
      built = { ...this.#connection(element, cellSizePx), shadows };
    if (built) this.#built.set(element.id, built);
    else this.#built.delete(element.id);
    return built;
  }

  #asset(element: AssetElement, cellSizePx: number, shadows: DrawnShadows): Built {
    const main = new Container({ label: element.id });
    const factor = assetPixelScale(cellSizePx, element.scale);
    const place = (c: Container, dx: number, dy: number) => {
      c.position.set(element.x + dx, element.y + dy);
      c.rotation = (element.rotation * Math.PI) / 180;
      // Mirror is horizontal, applied before rotation (ADR-0015).
      c.scale.set(element.mirror ? -factor : factor, factor);
    };
    place(main, 0, 0);
    // See-through objects (UI-25); their drop shadow fades with them (Q-140).
    const opacity = assetOpacity(element);
    main.alpha = opacity;
    // Drop shadow: the map's style, overridden per object, or none.
    const own = typeof element.shadow === 'object' ? element.shadow : {};
    const base = shadows.objects;
    const style = {
      enabled: base.enabled,
      // While the moon or sun is on, drop shadows follow it (ADR-0023).
      direction: shadows.sun?.direction ?? own.direction ?? base.direction,
      distance: (own.distance ?? base.distance) * (shadows.sun?.factor ?? 1),
      softness: own.softness ?? base.softness,
      strength: own.strength ?? base.strength,
    };
    const casts = element.shadow !== 'none' && style.enabled && style.strength > 0 && opacity > 0;
    let shadow: Built['shadow'];
    if (casts) {
      const display = new Container({ label: `${element.id}:shadow` });
      const angle = (style.direction * Math.PI) / 180;
      const d = style.distance * cellSizePx;
      place(display, Math.cos(angle) * d, Math.sin(angle) * d);
      const group = `${String(style.softness)}|${String(style.strength)}|${shadows.objects.color}`;
      if (!this.#groups.has(group)) {
        const filter = new BlurFilter({
          strength: style.softness * cellSizePx * this.#zoom,
          quality: 4,
        });
        this.#groups.set(group, { softness: style.softness, strength: style.strength, filter });
      }
      shadow = { display, group };
    }
    const ref = { pack: element.pack, path: element.path };
    void this.#texture(main, ref, false, assetColor(element), 'recolor').then((texture) => {
      if (main.destroyed) return;
      if (texture) {
        const sprite = new Sprite(texture);
        sprite.anchor.set(0.5);
        main.addChild(sprite);
        if (shadow && !shadow.display.destroyed) {
          const silhouette = new Sprite(texture);
          silhouette.anchor.set(0.5);
          silhouette.tint = parseInt(shadows.objects.color, 16);
          // Within its group (one strength for all, ADR-0015): this object's share.
          silhouette.alpha = opacity;
          shadow.display.addChild(silhouette);
        }
      } else {
        main.addChild(cellPlaceholder()); // one cell in DungeonDraft units, scaled with the asset
      }
    });
    return { element, cellSizePx, portals: [], main, shadows, ...(shadow && { shadow }) };
  }

  /**
   * A texture in the colours it is drawn with. Recoloured copies are shared (ADR-0027) and released
   * when `owner`, the display that uses them, is destroyed.
   */
  #texture(
    owner: Container,
    ref: TextureRef,
    repeat: boolean,
    color: SurfaceColor | undefined,
    mode: TintMode = 'multiply',
  ): Promise<Texture | null> {
    const recolor = recolorOf(color, mode);
    if (!recolor) return this.textures.get(ref, repeat);
    const copy = this.textures.colored(ref, repeat, recolor);
    owner.once('destroyed', copy.release);
    return copy.texture;
  }

  #room(
    element: RoomElement,
    cellSizePx: number,
    portals: readonly PortalElement[],
    shadows: ShadowStyle,
  ): Built {
    const floor = new Container({ label: `${element.id}:floor` });
    const main = new Container({ label: `${element.id}:walls` });
    const s = cellSizePx / 256;
    if (element.floor) {
      void this.#texture(floor, element.floor, true, element.floorColor).then((texture) => {
        if (floor.destroyed) return;
        floor.addChildAt(floorFill(element, texture, s), 0); // under the wall shadow
      });
    }
    // Wall shadow inside the room: under the walls, over the floor (ADR-0015).
    const shade =
      element.wallShadow === 'none'
        ? null
        : wallShade(
            ringsOf(element.polygons).map((points) => ({ points, closed: true })),
            shadows,
            cellSizePx,
          );
    if (shade) floor.addChild(fieldFill(shade, element.polygons));
    const rings = ringsOf(element.polygons);
    void Promise.all([
      this.#wallTextures(main, element.wall, element.wallColor),
      this.#postTexture(element.posts),
    ]).then(([[texture, end], post]) => {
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
      // Posts over the walls (UI-12).
      if (element.posts)
        for (const ring of rings)
          drawPosts(main, ring, true, element.posts.size * cellSizePx, post);
    });
    return { element, cellSizePx, portals, floor, main, shadows };
  }

  #wall(
    element: WallElement,
    cellSizePx: number,
    portals: readonly PortalElement[],
    shadows: ShadowStyle,
    ends?: WallEnds,
  ): Built {
    const main = new Container({ label: element.id });
    const s = cellSizePx / 256;
    // Free walls cast their shadow on both sides, under the wall.
    const shade =
      element.wallShadow === 'none'
        ? null
        : wallShade([{ points: element.points, closed: element.closed }], shadows, cellSizePx);
    if (shade) main.addChild(fieldFill(shade, null));
    void Promise.all([
      this.#wallTextures(main, element.wall, element.color),
      this.#postTexture(element.posts),
    ]).then(([[texture, end], post]) => {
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
        ends,
      );
      if (element.posts)
        drawPosts(main, element.points, element.closed, element.posts.size * cellSizePx, post);
    });
    return { element, cellSizePx, portals, main, shadows };
  }

  /** The image of a wall's posts (UI-12), or null when it has none or it cannot be loaded. */
  async #postTexture(posts: Posts | undefined): Promise<Texture | null> {
    if (!posts) return null;
    const texture = await this.textures.get(posts.texture);
    if (!texture) console.warn(`Post image ${JSON.stringify(posts.texture)} is not available.`);
    return texture;
  }

  /**
   * Water (dungeondraft-water.md): the colour field filled into the polygons (islands cut out),
   * then the shoreline: a dark outline about 12 px wide on the shore and broken ripple lines
   * 40–150 px inside (at 256 px per cell).
   */
  #water(element: WaterElement, cellSizePx: number): Omit<Built, 'shadows'> {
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
      // Frees the GPU memory. PixiJS warns "[BindGroup] a 'textureSource' was destroyed while still
      // bound": its batcher caches a bind group per set of textures it ever drew
      // (getTextureBatchBindGroup, never evicted) and that group notices the destroy. Harmless –
      // the group drops the texture – and not destroying would leak (phase 16, Q-127).
      texture.destroy(true);
    });
    return { element, cellSizePx, portals: [], main };
  }

  /** Painted floor: the texture repeats 1:1 from the map origin, like room floors. */
  #pattern(element: PatternElement, cellSizePx: number): Omit<Built, 'shadows'> {
    const main = new Container({ label: element.id });
    void this.#texture(main, element.texture, true, element.color).then((texture) => {
      if (main.destroyed) return;
      const s = cellSizePx / 256;
      main.addChild(
        texture && element.edge
          ? softFloor(element.polygons, element.edge, texture, s, cellSizePx)
          : areaFill(element.polygons, texture, s),
      );
    });
    return { element, cellSizePx, portals: [], main };
  }

  /**
   * Stairs, a ladder or a trapdoor (phase 12): its pack image stretched over its rectangle, or
   * Lumencarta's own look.
   */
  #connection(element: ConnectionElement, cellSizePx: number): Omit<Built, 'shadows'> {
    const main = new Container({ label: element.id });
    main.position.set(element.x, element.y);
    const texture = element.texture;
    if (texture) {
      void this.textures.get(texture).then((t) => {
        if (main.destroyed) return;
        if (!t) {
          main.addChild(
            new Graphics()
              .rect(0, 0, element.width, element.height)
              .fill({ color: PLACEHOLDER, alpha: 0.35 })
              .stroke({ color: PLACEHOLDER, width: 8 * (cellSizePx / 256) }),
          );
          return;
        }
        const sprite = new Sprite(t);
        sprite.width = element.width;
        sprite.height = element.height;
        main.addChild(sprite);
      });
    } else {
      main.addChild(connectionLook(element, cellSizePx / 256));
    }
    return { element, cellSizePx, portals: [], main };
  }

  /** A path: a band along its smoothed curve, texture 1:1 along the length (ADR-0014). */
  #path(element: PathElement, cellSizePx: number): Omit<Built, 'shadows'> {
    const main = new Container({ label: element.id });
    const s = cellSizePx / 256;
    const line = pathCurve(
      element.points,
      element.closed,
      curveTolerancePx(cellSizePx),
      element.smoothness,
    );
    const soft = [
      element.fadeStart,
      element.fadeEnd,
      element.softEdge,
      element.offset,
      element.taperStart,
      element.taperEnd,
      element.flip,
    ].some((v) => v !== undefined);
    void this.#texture(main, element.texture, true, element.color).then((texture) => {
      if (main.destroyed) return;
      // Mitre joins: the flattened curve bends by tiny angles; bevels would add seams at every vertex.
      main.addChild(
        soft && texture
          ? softPathMesh(line, element, texture, s)
          : wallMesh(line, element.closed, pathJoin(element), texture, null, s, element.width),
      );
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
    ends?: WallEnds,
  ): void {
    const { pieces, chords, secrets } = cutHostLine({ points, closed }, portals);
    const first = points[0];
    const last = points.at(-1);
    const same = (a: Point | undefined, b: Point | undefined) =>
      a !== undefined && b !== undefined && Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;
    for (const piece of pieces) {
      // Junctions apply at the wall's own ends, not where a door cuts it (UI-7).
      const style =
        ends && !closed && !piece.closed
          ? {
              ...(same(piece.points[0], first) && { start: ends.start }),
              ...(same(piece.points.at(-1), last) && { end: ends.end }),
            }
          : undefined;
      container.addChild(wallMesh(piece.points, piece.closed, join, texture, end, s, null, style));
    }
    for (const { portal, a, b } of chords) {
      const holder = new Container({ label: portal.id });
      holder.position.set((a.x + b.x) / 2, (a.y + b.y) / 2);
      holder.rotation = Math.atan2(b.y - a.y, b.x - a.x);
      container.addChild(holder);
      const chord = Math.hypot(b.x - a.x, b.y - a.y);
      void this.#texture(holder, portal.texture, false, portal.color).then((tex) => {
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

  async #wallTextures(
    owner: Container,
    ref: TextureRef,
    color: SurfaceColor | undefined,
  ): Promise<[Texture | null, Texture | null]> {
    const endRef: TextureRef | null =
      'builtin' in ref
        ? (() => {
            const end = findBuiltin(ref.builtin)?.end;
            return end ? { builtin: end } : null;
          })()
        : { pack: ref.pack, path: packWallEndPath(ref.path) };
    return Promise.all([
      this.#texture(owner, ref, true, color),
      endRef ? this.#texture(owner, endRef, false, color) : Promise.resolve(null),
    ]);
  }
}

/** Wall band mesh: texture height (× s) is the thickness, texture repeats 1:1 along the line. */
function wallMesh(
  points: readonly Point[],
  closed: boolean,
  join: 'bevel' | 'mitre' | 'frame',
  texture: Texture | null,
  end: Texture | null,
  s: number,
  /** Band width in map pixels; default the texture height (walls, paths without a width). */
  width: number | null = null,
  /** How the line's ends join other walls (UI-7); absent ends are free (with caps). */
  ends?: { readonly start?: WallEnd; readonly end?: WallEnd },
): Container {
  const container = new Container();
  const thickness = width ?? (texture ? texture.height : PLACEHOLDER_WALL_DD) * s;
  // The wall drawn over at a corner reaches half its thickness past the corner point.
  const over = (e: WallEnd | undefined) => e?.kind === 'corner' && e.over;
  const line = extendEnds(points, over(ends?.start), over(ends?.end), thickness / 2);
  const band = wallBand(line, closed, { thickness, join });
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
    // Caps only at free ends: band.caps is [start, end] for an open line.
    const free = (e: WallEnd | undefined) => e === undefined || e.kind === 'cap';
    const caps = band.caps.filter((_, i) => (i === 0 ? free(ends?.start) : free(ends?.end)));
    for (const cap of caps) {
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

/** Straight pieces meet like a picture frame; curves bend by tiny angles, where wedges do not show. */
function pathJoin(path: PathElement): 'mitre' | 'frame' {
  return path.smoothness === 0 ? 'frame' : 'mitre';
}

const softPathVertex = `
in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
}`;

/**
 * A path with soft ends and sides (UI-11): the texture repeats along the band (u in map pixels,
 * v 0…1 across), and fades out over `uFade` at the start and end of an open path and over
 * `uSoft` of the half width at the sides. Phase 17: `uOffset` shifts the texture along the path,
 * `uFlip` mirrors it across, and over `uTaper` the path narrows to a point at an open end, the
 * whole texture with it.
 */
const softPathFragment = `
in vec2 vUV;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform float uTile;
uniform float uLength;
uniform vec2 uFade;
uniform float uSoft;
uniform float uOffset;
uniform float uFlip;
uniform vec2 uTaper;
uniform float uSide;
void main() {
  float v = vUV.y;
  float a = 1.0;
  float w = 1.0;
  if (uTaper.x > 0.0) w = min(w, vUV.x / uTaper.x);
  if (uTaper.y > 0.0) w = min(w, (uLength - vUV.x) / uTaper.y);
  if (w < 1.0) {
    float across = (v - 0.5) / max(w, 0.0001);
    // The slanted sides run out over uSide, or they would show steps.
    a = clamp((0.5 - abs(across)) * max(w, 0.0001) / uSide, 0.0, 1.0);
    v = clamp(across + 0.5, 0.0, 1.0);
  }
  vec4 c = texture(uTexture, vec2(vUV.x / uTile + uOffset, uFlip > 0.5 ? 1.0 - v : v));
  if (uFade.x > 0.0) a *= smoothstep(0.0, uFade.x, vUV.x);
  if (uFade.y > 0.0) a *= smoothstep(0.0, uFade.y, uLength - vUV.x);
  if (uSoft > 0.0) a *= smoothstep(0.0, uSoft * 0.5, min(v, 1.0 - v));
  finalColor = c * a;
}`;

/** A path band with soft or pointed ends, soft sides or a shifted texture (UI-11, phase 17). */
function softPathMesh(
  line: readonly Point[],
  path: PathElement,
  texture: Texture,
  s: number,
): Container {
  const container = new Container();
  const thickness = path.width ?? texture.height * s;
  const band = wallBand(line, path.closed, { thickness, join: pathJoin(path) });
  if (band.indices.length === 0) return container;
  const uniforms = new UniformGroup({
    uTile: { value: texture.width * s, type: 'f32' },
    uLength: { value: band.length, type: 'f32' },
    // A closed path has no ends.
    uFade: {
      value: new Float32Array(path.closed ? [0, 0] : [path.fadeStart ?? 0, path.fadeEnd ?? 0]),
      type: 'vec2<f32>',
    },
    uSoft: { value: path.softEdge ?? 0, type: 'f32' },
    uOffset: { value: path.offset ?? 0, type: 'f32' },
    uFlip: { value: path.flip ? 1 : 0, type: 'f32' },
    // 2 of 256 map pixels per cell, as a share of the width.
    uSide: { value: (2 * s) / thickness, type: 'f32' },
    uTaper: {
      value: new Float32Array(path.closed ? [0, 0] : [path.taperStart ?? 0, path.taperEnd ?? 0]),
      type: 'vec2<f32>',
    },
  });
  const mesh = new Mesh<MeshGeometry, Shader>({
    geometry: new MeshGeometry({
      positions: new Float32Array(band.positions),
      uvs: new Float32Array(band.uvs),
      indices: new Uint32Array(band.indices),
    }),
    shader: Shader.from({
      gl: { vertex: softPathVertex, fragment: softPathFragment, name: 'lumencarta-soft-path' },
      resources: { softPathUniforms: uniforms, uTexture: texture.source },
    }),
    label: `${path.id}:soft`,
  });
  container.addChild(mesh);
  return container;
}

/** Floor fill: the tileset repeats 1:1 in DungeonDraft units from the map origin. */
function floorFill(room: RoomElement, texture: Texture | null, s: number): Graphics {
  return areaFill(room.polygons, texture, s);
}

function areaFill(polygons: RoomElement['polygons'], texture: Texture | null, s: number): Graphics {
  const g = new Graphics();
  for (const polygon of polygons) {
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

const softFloorVertex = `
in vec2 aPosition;
in vec2 aUV;
out vec2 vPos;
out vec2 vField;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vPos = aPosition;
  vField = aUV;
}`;

/** The floor texture, repeated from the map origin like every floor, times the edge field. */
const softFloorFragment = `
in vec2 vPos;
in vec2 vField;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform sampler2D uField;
uniform vec2 uTile;
void main() {
  finalColor = texture(uTexture, vPos / uTile) * texture(uField, vField).r;
}`;

/** A painted floor with a soft edge (phase 17): the edge field over it, cut to its exact shape. */
function softFloor(
  polygons: PatternElement['polygons'],
  edge: FloorEdge,
  texture: Texture,
  s: number,
  cellSizePx: number,
): Container {
  const field = edgeField(
    polygons,
    edge.width * cellSizePx,
    edge.smoothness ?? 0,
    edge.invert === true,
  );
  const rgba = new Uint8Array(field.alpha.length * 4);
  field.alpha.forEach((a, i) => rgba.fill(Math.round(a * 255), i * 4, i * 4 + 4));
  const source = new BufferImageSource({
    resource: rgba,
    width: field.width,
    height: field.height,
    alphaMode: 'premultiplied-alpha',
    scaleMode: 'linear',
  });
  // The quad from the first to the last sample; texel centres lie on the samples.
  const x1 = field.x + (field.width - 1) * field.step;
  const y1 = field.y + (field.height - 1) * field.step;
  const u = 0.5 / field.width;
  const v = 0.5 / field.height;
  const shader = Shader.from({
    gl: { vertex: softFloorVertex, fragment: softFloorFragment, name: 'lumencarta-soft-floor' },
    resources: {
      softFloorUniforms: new UniformGroup({
        uTile: {
          value: new Float32Array([texture.width * s, texture.height * s]),
          type: 'vec2<f32>',
        },
      }),
      uTexture: texture.source,
      uField: source,
    },
  });
  const mesh = new Mesh<MeshGeometry, Shader>({
    geometry: new MeshGeometry({
      positions: new Float32Array([field.x, field.y, x1, field.y, x1, y1, field.x, y1]),
      uvs: new Float32Array([u, v, 1 - u, v, 1 - u, 1 - v, u, 1 - v]),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    }),
    shader,
  });
  const shape = areaGraphics(polygons);
  const container = new Container({ children: [mesh, shape] });
  container.mask = shape;
  container.on('destroyed', () => {
    shader.destroy(); // lets go of the field before it is freed; the floor texture stays
    source.destroy();
  });
  return container;
}

/**
 * Posts at a wall line's corners and open ends (UI-12): squares of `size` map pixels centred on
 * the corner, turned with the outgoing wall; a placeholder square when the image is missing.
 */
function drawPosts(
  parent: Container,
  points: readonly Point[],
  closed: boolean,
  size: number,
  texture: Texture | null,
): void {
  for (const corner of wallCorners(points, closed)) {
    if (texture) {
      const sprite = new Sprite(texture);
      sprite.anchor.set(0.5);
      sprite.width = size;
      sprite.height = size;
      sprite.position.set(corner.x, corner.y);
      sprite.rotation = corner.angle;
      parent.addChild(sprite);
    } else {
      const g = new Graphics()
        .rect(-size / 2, -size / 2, size, size)
        .fill({ color: PLACEHOLDER, alpha: 0.6 });
      g.position.set(corner.x, corner.y);
      g.rotation = corner.angle;
      parent.addChild(g);
    }
  }
}

/** The area as one shape (used as a mask). */
function areaGraphics(polygons: Area): Graphics {
  const g = new Graphics({ label: 'area' });
  for (const polygon of polygons) {
    g.poly(polygon.outer.flatMap((p) => [p.x, p.y])).fill({ color: 0xffffff });
    for (const hole of polygon.holes) g.poly(hole.flatMap((p) => [p.x, p.y])).cut();
  }
  return g;
}

/** How far the mask around openings reaches from the map's origin, in map pixels. */
const MASK_REACH = 2 ** 18;

/**
 * Everything except the openings, as a mask for what they cut. PixiJS's own inverse masks must not
 * be used for this: a mask inside one (a floor with a soft edge) hides all that is drawn after it
 * (Q-167).
 */
export function exceptOpenings(openings: OpeningElement['polygons']): Graphics {
  const g = new Graphics({ label: 'except-openings' });
  // Holes of one shape must not overlap, openings may.
  const merged = normalizeArea(openings);
  const size = 2 * MASK_REACH;
  g.rect(-MASK_REACH, -MASK_REACH, size, size).fill({ color: 0xffffff });
  for (const { outer } of merged) g.poly(outer.flatMap((p) => [p.x, p.y])).cut();
  for (const { holes } of merged)
    for (const hole of holes) g.poly(hole.flatMap((p) => [p.x, p.y])).fill({ color: 0xffffff });
  return g;
}

const STONE = 0x8a8178;
const STONE_DARK = 0x3d3934;
const WOOD = 0x8a5a2b;
const WOOD_DARK = 0x4a2f16;

/**
 * Lumencarta's own look of a connection, in its rectangle from (0, 0), `s` = map pixels per
 * 1/256 cell. Steps, rungs and planks run across the longer side; stairs darken towards their far
 * end, so their direction shows.
 */
function connectionLook(element: ConnectionElement, s: number): Graphics {
  const { width: w, height: h } = element;
  const g = new Graphics({ label: `${element.id}:look` });
  const along = h >= w; // steps follow the longer side
  const length = along ? h : w;
  const line = 6 * s;
  const at = (t: number, a: number, b: number) =>
    along ? g.moveTo(a, t).lineTo(b, t) : g.moveTo(t, a).lineTo(t, b);
  if (element.type === 'stairs') {
    g.rect(0, 0, w, h).fill({ color: STONE });
    const steps = Math.max(2, Math.round(length / (48 * s)));
    for (let i = 0; i < steps; i++) {
      const t0 = (i * length) / steps;
      const band = length / steps;
      if (along) g.rect(0, t0, w, band);
      else g.rect(t0, 0, band, h);
      g.fill({ color: STONE_DARK, alpha: (0.6 * i) / steps });
      at(t0, 0, along ? w : h).stroke({ color: STONE_DARK, width: line });
    }
    g.rect(0, 0, w, h).stroke({ color: STONE_DARK, width: line * 1.5, alignment: 1 });
  } else if (element.type === 'ladder') {
    const across = along ? w : h;
    const rail = Math.min(across * 0.15, 24 * s);
    const rungs = Math.max(2, Math.round(length / (48 * s)));
    for (let i = 0; i < rungs; i++) {
      const t = ((i + 0.5) * length) / rungs;
      at(t, rail, across - rail).stroke({ color: WOOD, width: 12 * s });
    }
    if (along) {
      g.rect(0, 0, rail, h).rect(w - rail, 0, rail, h);
    } else {
      g.rect(0, 0, w, rail).rect(0, h - rail, w, rail);
    }
    g.fill({ color: WOOD }).stroke({ color: WOOD_DARK, width: line / 2 });
  } else {
    g.rect(0, 0, w, h).fill({ color: WOOD });
    const planks = Math.max(2, Math.round((along ? w : h) / (48 * s)));
    for (let i = 1; i < planks; i++) {
      const t = (i * (along ? w : h)) / planks;
      if (along) g.moveTo(t, 0).lineTo(t, h);
      else g.moveTo(0, t).lineTo(w, t);
    }
    g.stroke({ color: WOOD_DARK, width: line });
    g.rect(0, 0, w, h).stroke({ color: WOOD_DARK, width: line * 2, alignment: 1 });
    const r = Math.min(w, h) * 0.12;
    g.circle(w / 2, h / 2, r).stroke({ color: STONE_DARK, width: line * 1.5 });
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

/** The wall shadow field of some wall lines, or null when wall shadows are off. */
function wallShade(
  lines: readonly { points: readonly Point[]; closed: boolean }[],
  shadows: ShadowStyle,
  cellSizePx: number,
): WaterField | null {
  const w = shadows.walls;
  if (!w.enabled) return null;
  const widthPx = w.width * cellSizePx;
  return shadeField(lines, widthPx, w.strength, w.color, Math.max(2, widthPx / 8));
}

/** Fills a field texture over its box, or clipped to an area (rooms). */
function fieldFill(field: WaterField, area: RoomElement['polygons'] | null): Graphics {
  const texture = new Texture({
    source: new BufferImageSource({
      resource: field.rgba,
      width: field.width,
      height: field.height,
      alphaMode: 'no-premultiply-alpha',
      scaleMode: 'linear',
    }),
  });
  const g = new Graphics();
  const matrix = new Matrix().scale(field.step, field.step).translate(field.x, field.y);
  if (area) {
    for (const polygon of area) {
      g.poly(polygon.outer.flatMap((p) => [p.x, p.y]));
      g.fill({ texture, textureSpace: 'global', matrix });
      for (const hole of polygon.holes) g.poly(hole.flatMap((p) => [p.x, p.y])).cut();
    }
  } else {
    g.rect(field.x, field.y, field.width * field.step, field.height * field.step);
    g.fill({ texture, textureSpace: 'global', matrix });
  }
  g.on('destroyed', () => {
    // Frees the GPU memory. PixiJS warns "[BindGroup] a 'textureSource' was destroyed while still
    // bound": its batcher caches a bind group per set of textures it ever drew
    // (getTextureBatchBindGroup, never evicted) and that group notices the destroy. Harmless –
    // the group drops the texture – and not destroying would leak (phase 16, Q-127).
    texture.destroy(true);
  });
  return g;
}
