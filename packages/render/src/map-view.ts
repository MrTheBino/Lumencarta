import type { Camera, MapState } from '@lumencarta/core';
import { Container, Graphics, Rectangle, type Renderer } from 'pixi.js';
import { FloorContent, openingsGraphics } from './floor-content';
import { GradingFilter } from './grading';
import { LightMap } from './light-map';
import { LightMarkers } from './light-markers';
import { OUTLINE_DIM, OutlineView } from './outline-view';
import { RoofView, type RoofMode } from './roof-view';
import { textResolution } from './text-pieces';
import { TextMarks } from './text-marks';
import { TextView } from './text-view';
import type { TextureCache } from './textures';
import { TracingView } from './tracing-view';
import { createGridLayer, DEFAULT_GRID_STYLE } from './grid-layer';

/** View settings: not part of the map, not undoable (ADR-0006). */
export interface ViewState {
  readonly camera: Camera;
  readonly gridVisible: boolean;
  /** Floor shown in the editor; null = the first floor. */
  readonly floorId: string | null;
  /** Show markers of lights (the light and select tools). */
  readonly lightMarkers?: boolean;
  /**
   * How strongly the floor below shows through where this floor is empty, 0 to 1 (phase 12;
   * editor only). In openings it always shows fully. Default 0.
   */
  readonly floorBelow?: number;
  /** Roofs drawn in full (default) or as outlines only, so the inside stays editable (ADR-0024). */
  readonly roofs?: RoofMode;
  /** The outline view (UI-28): the map dimmed, its wall lines, doors, lights … on top. */
  readonly outlines?: boolean;
  /** Show the texts for the game master too (ADR-0029). Default true. */
  readonly gmTexts?: boolean;
}

export const MAP_BACKGROUND = 0x232833;

/** The editor's light map: a quarter of the map's resolution (Q-055), at most this many pixels per side. */
const LIGHT_PREVIEW_SCALE = 0.25;
const LIGHT_PREVIEW_MAX = 2048;

/**
 * Draws a map: its area and grid, seen through the camera. Reads the model only; never changes
 * it (CLAUDE.md rule 1). Parts are rebuilt only when the data they depend on changed.
 */
export class MapView {
  /** Add this to the stage. */
  readonly root = new Container({ label: 'map-view' });
  readonly #world = new Container({ label: 'world' });
  /** Map, content and grid: what the light map multiplies (the light acts on the finished image). */
  readonly #lit = new Container({ label: 'lit' });
  readonly #light: LightMap | undefined;
  /** Colour grading and vignette of the map's look (ADR-0021), after the light. */
  readonly #grading = new GradingFilter();
  readonly #markers = new LightMarkers();
  readonly #outlines = new OutlineView();
  /** Covers the map while its outlines show. */
  readonly #dim = new Graphics({ label: 'outline-dim' });
  /** Draws the outlines again when an object's outline finished loading. */
  #refreshOutlines: (() => void) | undefined;
  #lightDirty = false;
  /** Drawn above the map in map pixels (tool previews). */
  readonly overlay = new Container({ label: 'overlay' });
  readonly #background = new Graphics({ label: 'map-background' });
  readonly #content: FloorContent | undefined;
  /** Roofs above the lit map (ADR-0024). */
  readonly #roofs: RoofView | undefined;
  /** Texts above light, look and roofs (ADR-0029). */
  readonly #texts: TextView | undefined;
  readonly #textMarks = new TextMarks();
  /** The floor below this one (phase 12), under a veil of the background colour. */
  readonly #below: FloorContent | undefined;
  readonly #veil = new Container({ label: 'floor-below-veil' });
  readonly #veilFill = new Graphics();
  #veilMask: Graphics | undefined;
  #veilKey: unknown;
  readonly #textures: TextureCache | undefined;
  /** The floor's tracing image (ADR-0028), under the map's content or over the whole map. */
  readonly #tracingUnder: TracingView | undefined;
  readonly #tracingOver: TracingView | undefined;
  #grid: Graphics | undefined;
  #gridKey = '';

  /**
   * Without textures, map elements are not drawn (e.g. the grid-only fixture). Without a renderer,
   * light is not drawn.
   */
  constructor(
    textures?: TextureCache,
    private readonly renderer?: Renderer,
  ) {
    this.#lit.addChild(this.#background, this.#grading.frame);
    this.#textures = textures;
    if (textures) {
      this.#below = new FloorContent(textures);
      this.#veil.addChild(this.#veilFill);
      this.#content = new FloorContent(textures, { markSecretDoors: true });
      this.#lit.addChild(this.#below.root, this.#veil, this.#content.root);
      if (renderer) {
        this.#light = new LightMap(textures);
        this.#light.onChange = () => {
          this.#lightDirty = true;
          this.#drawLight();
          this.#refreshOutlines?.();
        };
        this.#lit.addChild(this.#light.sprite);
      }
    }
    if (textures) {
      this.#roofs = new RoofView(textures);
      this.#texts = new TextView(textures);
      this.#tracingUnder = new TracingView(textures);
      this.#tracingOver = new TracingView(textures);
    }
    this.#world.addChild(
      ...(this.#tracingUnder ? [this.#tracingUnder.root] : []),
      this.#lit,
      this.#dim,
      ...(this.#roofs ? [this.#roofs.root] : []),
      ...(this.#texts ? [this.#texts.root] : []),
      ...(this.#tracingOver ? [this.#tracingOver.root] : []),
      this.#outlines.root,
      this.#textMarks.root,
      this.#markers.root,
      this.overlay,
    );
    this.root.addChild(this.#world);
  }

  update(map: MapState, view: ViewState): void {
    const width = map.widthCells * map.cellSizePx;
    const height = map.heightCells * map.cellSizePx;

    const gridKey = `${map.widthCells}x${map.heightCells}@${map.cellSizePx}`;
    if (gridKey !== this.#gridKey) {
      this.#gridKey = gridKey;
      this.#background.clear().rect(0, 0, width, height).fill({ color: MAP_BACKGROUND });
      this.#dim
        .clear()
        .rect(0, 0, width, height)
        .fill({ color: MAP_BACKGROUND, alpha: OUTLINE_DIM });
      this.#grid?.destroy();
      this.#grid = createGridLayer(
        { widthCells: map.widthCells, heightCells: map.heightCells, cellSize: map.cellSizePx },
        { ...DEFAULT_GRID_STYLE, pixelLine: true },
      );
      this.#lit.addChild(this.#grid); // lit like the rest (DungeonDraft lights the grid too)
      this.#lit.filterArea = new Rectangle(0, 0, width, height);
      this.#lightDirty = true;
    }
    if (this.#grid) this.#grid.visible = view.gridVisible;
    this.#content?.update(map, view.floorId);
    const outlines = view.outlines === true;
    this.#roofs?.update(map, view.floorId, outlines ? 'outline' : (view.roofs ?? 'full'));
    const under = this.#updateTracing(map, view);
    this.#updateBelow(map, view, width, height, under);
    this.#markers.update(map, view.floorId, outlines || (view.lightMarkers ?? false));
    this.#content?.setZoom(view.camera.zoom);
    this.#below?.setZoom(view.camera.zoom);
    if (this.#light?.update(map, view.floorId)) this.#lightDirty = true;
    this.#dim.visible = outlines;
    this.#refreshOutlines = () => {
      const floor = map.floors.find((f) => f.id === view.floorId) ?? map.floors[0];
      this.#outlines.update(map, floor, outlines, view.camera.zoom, () =>
        floor ? (this.#light?.blockerOutlines(map, floor) ?? []) : [],
      );
    };
    this.#refreshOutlines();
    this.#grading.update(map.look, width, height);
    this.#mapSize = { width, height };
    this.#drawLight();

    const { x, y, zoom } = view.camera;
    this.#textMarks.update(map, view.floorId, view.gmTexts ?? true);
    const screen = this.renderer?.screen;
    this.#texts?.update(map, view.floorId, {
      gm: view.gmTexts ?? true,
      unit: 1,
      resolution: textResolution(zoom * (this.renderer?.resolution ?? 1)),
      visible: screen
        ? { x0: x, y0: y, x1: x + screen.width / zoom, y1: y + screen.height / zoom }
        : null,
    });
    this.#world.scale.set(zoom);
    this.#world.position.set(-x * zoom, -y * zoom);
  }

  #mapSize = { width: 1, height: 1 };

  /**
   * The tracing image lies outside the light and the look, so a dark map does not hide it. Under
   * the map it lies on the plain background, which then leaves the lit part too. Returns whether
   * a picture lies under the map.
   */
  #updateTracing(map: MapState, view: ViewState): boolean {
    const floor = map.floors.find((f) => f.id === view.floorId) ?? map.floors[0];
    const tracing = floor?.tracing?.visible === true ? floor.tracing : null;
    const under = tracing?.place === 'under';
    this.#tracingUnder?.update(under ? tracing : null, map.cellSizePx);
    this.#tracingOver?.update(under ? null : tracing, map.cellSizePx);
    const parent = under ? this.#world : this.#lit;
    if (this.#background.parent !== parent) parent.addChildAt(this.#background, 0);
    return under;
  }

  /**
   * The floor below (the next lower one) is drawn under a veil of the background colour: it shows
   * faintly where this floor is empty, and fully in this floor's openings (the veil is cut there).
   * Not while a tracing image lies there: the picture shows instead.
   */
  #updateBelow(
    map: MapState,
    view: ViewState,
    width: number,
    height: number,
    tracing: boolean,
  ): void {
    const below = this.#below;
    const content = this.#content;
    if (!below || !content) return;
    const index = map.floors.findIndex((f) => f.id === view.floorId);
    const lower = tracing ? undefined : map.floors[(index === -1 ? 0 : index) - 1];
    below.root.visible = lower !== undefined;
    this.#veil.visible = lower !== undefined;
    if (!lower) return;
    below.update(map, lower.id);
    const alpha = 1 - Math.min(1, Math.max(0, view.floorBelow ?? 0));
    const openings = content.openings;
    // Fully veiled and nothing cut: the floor below would not show at all.
    below.root.visible = alpha < 1 || openings.length > 0;
    const key = [width, height, alpha, openings];
    const old = this.#veilKey as unknown[] | undefined;
    if (old?.length === key.length && old.every((v, i) => v === key[i])) return;
    this.#veilKey = key;
    this.#veilFill.clear().rect(0, 0, width, height).fill({ color: MAP_BACKGROUND, alpha });
    this.#veil.mask = null;
    this.#veilMask?.destroy();
    this.#veilMask = undefined;
    if (openings.length > 0) {
      this.#veilMask = openingsGraphics(openings);
      this.#veil.addChild(this.#veilMask);
      this.#veil.setMask({ mask: this.#veilMask, inverse: true });
    }
  }

  /**
   * Draws the light map again when it changed, at a quarter of the map's resolution (Q-055; at most
   * 2048 px per side), and switches the filter on only when it changes the image.
   */
  #drawLight(): void {
    const light = this.#light;
    const grading = this.#grading.active ? [this.#grading] : [];
    if (!light || !this.renderer) {
      this.#lit.filters = grading;
      return;
    }
    this.#lit.filters = [...(light.active ? [light.filter] : []), ...grading];
    if (!this.#lightDirty || !light.active) return;
    this.#lightDirty = false;
    const { width, height } = this.#mapSize;
    const scale = Math.min(LIGHT_PREVIEW_SCALE, LIGHT_PREVIEW_MAX / Math.max(width, height));
    light.render(this.renderer, { x: 0, y: 0, width, height }, scale);
  }

  /** Reads the tracing image of a path again (its file was changed or put back). */
  reloadPicture(path: string): void {
    this.#tracingUnder?.reload();
    this.#tracingOver?.reload();
    this.#textures?.forgetPicture(path);
  }

  /** The texture cache of this view (shared with image export, so textures decode once). */
  get textures(): TextureCache | undefined {
    return this.#textures;
  }

  /** Work done for the moon or sun light (see `LightMap.sunStats`); null without a light map. */
  get sunStats(): { readonly shadows: number; readonly masks: number } | null {
    return this.#light ? { ...this.#light.sunStats } : null;
  }

  /** Resolves when no asset texture is loading. */
  whenIdle(): Promise<void> {
    return this.#textures?.whenIdle() ?? Promise.resolve();
  }

  destroy(): void {
    this.#refreshOutlines = undefined;
    this.#light?.destroy();
    this.#roofs?.destroy();
    this.#texts?.destroy();
    this.#tracingUnder?.destroy();
    this.#tracingOver?.destroy();
    this.#veil.mask = null;
    this.#below?.destroy();
    this.root.destroy({ children: true });
  }
}
