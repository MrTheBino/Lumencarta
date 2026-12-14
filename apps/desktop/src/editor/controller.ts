import {
  BUILTIN_TEXTURES,
  Recorder,
  serializeRecording,
  createBuiltinRegistry,
  EditorSession,
  fitToViewport,
  panBy,
  randomIdGenerator,
  screenToWorld,
  snapToGrid,
  worldToScreen,
  zoomAt,
  type Camera,
  type FileAccess,
  type Invocation,
  type MapState,
  type NewMapOptions,
  type Point,
  DEFAULT_PAINT_COLOR,
  DEFAULT_TERRAIN_SLOTS,
  isPaintElement,
  PAINT_PER_CELL,
  type PaintElement,
  isTerrainElement,
  SplatRaster,
  StrokePainter,
  type TerrainElement,
  isPathElement,
  type PathElement,
  isAssetElement,
  isWaterElement,
  isRoofElement,
  assetPixelScale,
  type AssetElement,
  applyInvocation,
  type ExtensionRegistry,
  isPatternElement,
  isLightElement,
  isTextElement,
  textCorners,
  type LightElement,
  alignBox,
  alignMoves,
  distributeMoves,
  outerBox,
  translateElement,
  type AlignMode,
  type Box,
  type BoxedElement,
  type DistributeMode,
  type ElementMove,
  type SurfaceColor,
  alignTracing,
  fitTracing,
  type TracingImage,
  type FootprintKind,
} from '@lumencarta/core';
import {
  findBuiltin,
  hostLine,
  isPortalElement,
  isRoomElement,
  isWallElement,
  nearestHost,
  portalCentre,
  type Element,
  type TextureRef,
} from '@lumencarta/core';
import { invoke } from '@tauri-apps/api/core';
import { ask, open } from '@tauri-apps/plugin-dialog';
import { readImageSize, roofStyles, type PackFile } from '@lumencarta/ddpack';
import {
  curveTolerancePx,
  ringsOf as ringsOfArea,
  nearestOnPolyline,
  pathCurve,
  pointAtDistance,
  pointInArea,
} from '@lumencarta/geometry';
import { MapView, TextureCache } from '@lumencarta/render';
import {
  Graphics,
  UPDATE_PRIORITY,
  type Application,
  type FederatedPointerEvent,
  type FederatedWheelEvent,
} from 'pixi.js';
import {
  exportFoundryScene,
  exportMap,
  floorPaths,
  renderPreview,
  type ExportFormat,
  type ExportRequest,
  type ExportResult,
  type ExportSink,
  type PreviewOptions,
  type SceneExportRequest,
  type SceneExportResult,
} from './exporting';
import { APP_VERSION } from './pack-editor.svelte';
import { similarElements } from './similar';
import { addRecent, recentLabel } from './recent';
import { textValues } from './text-options';
import { savedGradients } from './gradients.svelte';
import { unsaved } from './unsaved.svelte';
import {
  chooseExportPath,
  existingFiles,
  chooseFileToOpen,
  chooseFileToSave,
  chooseFolder,
  chooseLcplugin,
  choosePluginFolder,
  confirmPluginInstall,
  confirmForget,
  confirmRestore,
  chooseRecordingPath,
} from './files';
import { lockedLayerHit } from './layer-lock';
import { shortcutFor, TOOL_KEYS } from './shortcuts';
import { Autosaver, parseRecovery, recoveredMap, type RecoveryStore } from './recovery';
import { parseSettings, type AppSettings, type SettingsHost } from './settings';
import { continueWall, snapToWalls } from './wall-snap';
import { packsOff, type PackService } from './packs';
import { PluginManager, type Decision, type PluginHost } from './plugins';
import { installQuestion, previewInstall, type PluginFile } from './plugin-install';
import { MemoryPictures, type PictureFiles } from './pictures';
import { ToolState, type ShapeKind, type ToolContext, type ToolKind } from './tools';
import { FrameTracer, type GestureTrace } from './frame-tracer';
import type { ColorSlot, EditorUiState } from './ui-state.svelte';

/** Zoom factor per wheel notch. */
const WHEEL_ZOOM = 1.15;

/** One element a brush stroke paints into (terrain, or mood paint). */
interface StrokeTarget {
  readonly element: TerrainElement | PaintElement;
  /** Index in the layer; a new element is inserted there. */
  readonly index: number;
  readonly isNew: boolean;
  readonly raster: SplatRaster;
  readonly painter: StrokePainter;
}

/** Kinds the scatter brush keeps off outside of rooms. */
const OUTDOORS: readonly FootprintKind[] = ['room', 'roof'];

/** How strongly the floor below shows through in the editor (phase 12). */
const FLOOR_BELOW_ALPHA = 0.3;

/**
 * Connects an EditorSession (model, history, files) with the PixiJS view and the Svelte UI.
 * All map changes go through the session (CLAUDE.md rule 2); view state stays here.
 */
/** Outline of selected elements, and of the one the others align to. */
const SELECTION_COLOR = 0x6ad0ff;
const REFERENCE_COLOR = 0x7fd67f;

/**
 * Recoloured copies the hidden render mode keeps after a picture is done: nothing on screen holds
 * them there, and the next picture is mostly of the same map. The app ends after a minute without
 * requests, and the memory with it.
 */
const HIDDEN_IDLE_COPIES = 500;

/** Whether two maps choose the same packs; null: every pack. */
function sameChoice(a: readonly string[] | null, b: readonly string[] | null): boolean {
  if (a === null || b === null) return a === b;
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

/** The view's textures, with the packs' rules for colourable images. */
function textureCache(packs: PackService, pictures: PictureFiles, hidden: boolean): TextureCache {
  return new TextureCache(
    (ref) => packs.loadTexture(ref),
    (ref) => ('builtin' in ref ? undefined : packs.catalog.colorLimits(ref.pack, ref.path)),
    (path) => pictures.read(path),
    hidden ? HIDDEN_IDLE_COPIES : undefined,
  );
}

export class EditorController {
  readonly session: EditorSession;
  /** The session's registry (previews run commands without changing the document). */
  readonly #registry: ExtensionRegistry;
  #view: MapView;
  #camera: Camera = { x: 0, y: 0, zoom: 1 };
  #panning: { last: Point } | null = null;
  #spaceDown = false;
  readonly #tools = new ToolState();
  /** Door/window tool: where the portal would go. */
  #portalHover: { points: readonly Point[]; closed: boolean; at: number; width: number } | null =
    null;
  /** Move tool: the room or wall being dragged. */
  #moveDrag: { id: string; kind: 'room' | 'wall'; from: Point; to: Point } | null = null;
  #preview = new Graphics({ label: 'tool-preview' });
  /**
   * Terrain or mood stroke in progress: painted live into copies of the elements it changes,
   * dispatched as one command on release.
   */
  #stroke: {
    kind: 'terrain' | 'mood';
    layerId: string;
    targets: StrokeTarget[];
    points: Point[];
    seed: number;
    radius: number;
  } | null = null;
  /** The map shown while a stroke is in progress (the document is unchanged until release). */
  #shown: MapState | null = null;
  /** Path tool: the selected path, and a control point being dragged. */
  #pathSel: string | null = null;
  #pathDrag: { id: string; index: number; points: Point[] } | null = null;
  /** Extending the selected path beyond one of its ends (UI-15): the new points so far. */
  #pathExtend: { id: string; atStart: boolean; points: Point[] } | null = null;
  #pathCursor: Point | null = null;
  /** Scatter brush: the stroke so far and its fixed seed (preview and result are identical). */
  #scatter: { layerId: string; points: Point[]; seed: number } | null = null;
  /** Select tool: selected element IDs (several only for objects) and a drag in progress. */
  #selection: string[] = [];
  #selectDrag: { from: Point; to: Point; ids: string[] } | null = null;
  /** What the others align to (Q-157): the element clicked first; null after a selection box. */
  #reference: string | null = null;
  /** Select tool: rotating or scaling one object with its handles. */
  #transform: {
    id: string;
    mode: 'rotate' | 'scale';
    centre: Point;
    rotation: number;
    scale: number;
    startAngle: number;
    startDistance: number;
    value: number;
  } | null = null;
  /** Select tool: a selection box dragged on empty space. */
  #box: { from: Point; to: Point; add: boolean } | null = null;
  /** Light tool: a light being placed (centre, and the point that sets its range). */
  #lightDrag: { from: Point; to: Point } | null = null;
  /** Last left click (time, screen point): PixiJS gives no click count on pointerdown. */
  #lastClick: { time: number; at: Point } | null = null;
  /** Map point under the pointer (brush outline). */
  #pointer: Point | null = null;
  readonly #cleanup: (() => void)[] = [];

  constructor(
    private readonly app: Application,
    private readonly ui: EditorUiState,
    private readonly files: FileAccess,
    readonly packs: PackService,
    readonly exportSink: ExportSink,
    readonly pictures: PictureFiles = new MemoryPictures(),
    /**
     * The hidden render mode (ADR-0017): nobody sees the editor's view, so the map is not drawn
     * there, only into the pictures asked for.
     */
    private readonly hidden = false,
  ) {
    this.#registry = createBuiltinRegistry();
    this.session = new EditorSession({
      registry: this.#registry,
      ids: randomIdGenerator,
      files,
      onFile: (path) => {
        this.#rememberMap(path);
      },
    });
    this.#view = new MapView(textureCache(packs, pictures, hidden), app.renderer);
    this.#view.overlay.addChild(this.#preview);
    app.stage.addChild(this.#view.root);
    this.#cleanup.push(
      this.session.document.subscribe((_state, reason) => {
        if (reason === 'replace') this.fit();
        // The picked object hangs over the map as it is now (undo, a change by Claude).
        if (this.#stamp) this.#stampPreview();
        else this.#sync();
        this.#recoveryFollows(reason);
        // An opened map may use packs that are off or missing even with the same choice.
        if (reason === 'replace' && this.#packChoice !== undefined)
          this.ui.packsOff = packsOff(this.session.document.state, this.packs);
        this.#packsFollowed = Promise.all([this.#packsFollowed, this.#followPackChoice()]);
      }),
    );
    this.#bindInput();
    // Frame traces (ADR-0025): the first and the last callback of every frame; the application
    // renders between them (at LOW priority).
    const frameStart = () => {
      this.#tracer.frameStart(performance.now());
    };
    const frameEnd = () => {
      this.#tracer.frameEnd(performance.now());
    };
    app.ticker.add(frameStart, undefined, UPDATE_PRIORITY.INTERACTION);
    app.ticker.add(frameEnd, undefined, UPDATE_PRIORITY.UTILITY);
    this.#cleanup.push(() => {
      app.ticker.remove(frameStart);
      app.ticker.remove(frameEnd);
    });
    this.fit();
  }

  readonly #tracer = new FrameTracer();
  #recorder: Recorder | null = null;

  /** Starts recording actions (ADR-0025): the map now, then every change. */
  startRecording(): void {
    if (this.#recorder) return;
    this.#recorder = new Recorder(this.session.document, APP_VERSION);
    this.ui.recording = true;
    this.#info('Recording actions. Reproduce the problem, then stop and save the recording.');
  }

  /**
   * Stops recording and asks where to save the `.lcrec`. Returns the path, or null when nothing
   * was recording or the dialog was cancelled (the recording is then dropped, with a message).
   */
  async stopRecording(): Promise<string | null> {
    const recorder = this.#recorder;
    if (!recorder) return null;
    this.#recorder = null;
    this.ui.recording = false;
    const recording = recorder.stop();
    const path = await chooseRecordingPath(`${this.session.document.state.name} recording`);
    if (path === null) {
      this.#info('The recording was not saved.');
      return null;
    }
    try {
      await this.files.write(path, serializeRecording(recording));
    } catch (error) {
      this.#error(
        `Cannot save the recording "${path}": ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
    this.#info(`Recording saved: ${path} (${String(recording.steps.length)} steps).`);
    return path;
  }

  /** Map size for frame traces, e.g. "100x100". */
  #mapSize(): string {
    const map = this.session.document.state;
    return `${String(map.widthCells)}x${String(map.heightCells)}`;
  }

  /** Work the editor's light map did for the moon or sun light (tests and diagnosis). */
  sunStats(): { readonly shadows: number; readonly masks: number } | null {
    return this.#view.sunStats;
  }

  /** The frame traces of the last gestures (ADR-0025); `clear` empties the list afterwards. */
  frameTraces(clear = false): { ok: true; gestures: readonly GestureTrace[] } {
    const gestures = this.#tracer.gestures();
    if (clear) this.#tracer.clear();
    return { ok: true, gestures };
  }

  /**
   * A scripted brush stroke (ADR-0025, Q-124): along the points (cells), one new point per frame
   * every quarter cell, through the same stroke code as the mouse; committed as one undo step.
   * Returns the stroke's frame trace.
   */
  async scriptedStroke(request: {
    readonly tool: 'terrain' | 'mood';
    readonly points: readonly Point[];
    readonly size?: number | undefined;
    readonly slot?: number | undefined;
  }): Promise<
    | { ok: true; trace: GestureTrace | null; commitMs: number }
    | { ok: false; error: { code: string; message: string } }
  > {
    if (!this.activeLayer())
      return {
        ok: false,
        error: { code: 'no_layer', message: 'The map has no layer to paint on.' },
      };
    this.setTool(request.tool);
    if (request.tool === 'terrain') {
      if (request.size !== undefined) this.ui.brushSize = request.size;
      if (request.slot !== undefined) this.ui.terrainSlot = request.slot;
    } else if (request.size !== undefined) this.ui.moodSize = request.size;
    const cell = this.session.document.state.cellSizePx;
    const path: Point[] = [];
    request.points.forEach((p, i) => {
      const prev = request.points[i - 1];
      if (!prev) {
        path.push(p);
        return;
      }
      const steps = Math.max(1, Math.ceil(Math.hypot(p.x - prev.x, p.y - prev.y) / 0.25));
      for (let k = 1; k <= steps; k++)
        path.push({
          x: prev.x + ((p.x - prev.x) * k) / steps,
          y: prev.y + ((p.y - prev.y) * k) / steps,
        });
    });
    const screen = (p: Point) => this.toScreen({ x: p.x * cell, y: p.y * cell });
    const nextFrame = () =>
      new Promise<void>((resolve) => {
        this.app.ticker.addOnce(() => {
          resolve();
        });
      });
    const [first, ...rest] = path;
    if (!first) return { ok: true, trace: null, commitMs: 0 };
    this.#tracer.begin(request.tool, this.#mapSize());
    await nextFrame();
    this.beginStrokeAt(screen(first));
    for (const p of rest) {
      await nextFrame();
      this.extendStrokeAt(screen(p));
    }
    await nextFrame();
    const trace = this.#tracer.end();
    // Releasing commits the stroke as one command (it paints the stroke again from its points).
    const before = performance.now();
    this.endStroke();
    return { ok: true, trace, commitMs: Number((performance.now() - before).toFixed(1)) };
  }

  // --- view -------------------------------------------------------------------------------

  fit(): void {
    const map = this.session.document.state;
    this.#camera = fitToViewport(
      { width: map.widthCells * map.cellSizePx, height: map.heightCells * map.cellSizePx },
      { width: this.app.screen.width, height: this.app.screen.height },
    );
    this.#sync();
  }

  /** Pans by screen pixels and zooms around the screen centre (performance scene, tests). */
  moveCamera(dx: number, dy: number, zoomFactor = 1): void {
    this.#camera = panBy(this.#camera, dx, dy);
    if (zoomFactor !== 1)
      this.#camera = zoomAt(
        this.#camera,
        { x: this.app.screen.width / 2, y: this.app.screen.height / 2 },
        zoomFactor,
      );
    this.#sync();
  }

  /**
   * Roof styles to choose from (ADR-0024): the built-in ones, then each complete style (all four
   * parts) of the loaded packs, as `roof.add` takes them.
   */
  roofStyleChoices(): { title: string; style: Record<string, unknown> }[] {
    const out: { title: string; style: Record<string, unknown> }[] = BUILTIN_TEXTURES.filter(
      (t) => t.kind === 'roof',
    ).map((t) => ({ title: t.title, style: { builtin: t.id } }));
    for (const s of this.packs.statuses) {
      if (s.status !== 'loaded') continue;
      for (const r of roofStyles(s.pack.textures)) {
        const { tiles, edge, ridge, hip } = r.parts;
        if (!tiles || !edge || !ridge || !hip) continue;
        out.push({
          title: `${r.name} (${s.pack.info.name})`,
          style: { pack: s.pack.info.id, folder: r.folder, parts: { tiles, edge, ridge, hip } },
        });
      }
    }
    return out;
  }

  /** Roofs in full or as outlines only (ADR-0024: the inside stays editable). */
  toggleRoofs(): void {
    this.ui.showRoofs = !this.ui.showRoofs;
    this.#sync();
  }

  /** Texts for the game master shown in the editor or not (ADR-0029). */
  toggleGmTexts(): void {
    this.ui.showGmTexts = !this.ui.showGmTexts;
    this.#sync();
  }

  /** The outline view on or off (UI-28). */
  toggleOutlines(): void {
    this.ui.showOutlines = !this.ui.showOutlines;
    this.#sync();
  }

  toggleGrid(): void {
    this.ui.gridVisible = !this.ui.gridVisible;
    this.#sync();
  }

  /** Shows or hides the floor below (phase 12); remembered in the settings. */
  async toggleFloorBelow(): Promise<void> {
    await this.saveSettings({ ...this.ui.settings, floorBelow: !this.ui.settings.floorBelow });
    this.#sync();
  }

  toggleSnap(): void {
    this.ui.snap = !this.ui.snap;
  }

  /** Re-renders after the canvas size changed. */
  resized(): void {
    this.#sync();
  }

  // --- history ----------------------------------------------------------------------------

  undo(): void {
    this.#guard(() => this.session.undo());
  }

  redo(): void {
    this.#guard(() => this.session.redo());
  }

  /**
   * Runs a command made by hand in the editor. Refused when it would change a locked layer (UI-2);
   * MCP and plugins go through the session directly and are not bound by the lock. `quiet`: what
   * the command says about the change is plain to see and not shown as a message.
   */
  #run(invocation: Invocation, quiet = false): ReturnType<EditorSession['dispatch']> {
    const locked = lockedLayerHit(this.session.document.state, invocation);
    if (locked !== null)
      return {
        ok: false,
        error: {
          code: 'conflict',
          message: `Layer "${locked}" is locked. Unlock it in the layer bar to change it.`,
        },
      };
    const result = this.session.dispatch(invocation);
    // What the command says about the change (e.g. doors a merge removed) is shown, never lost.
    if (result.ok && result.notes && !quiet) this.#info(result.notes.join(' '));
    return result;
  }

  /** Runs a command; failures are shown, but "nothing changed" is not a failure. */
  dispatchQuiet(invocation: Invocation): boolean {
    const result = this.#run(invocation);
    if (!result.ok && result.error.code !== 'no_change') this.#error(result.error.message);
    return result.ok;
  }

  /** Runs a command and reports failures to the user. */
  dispatch(invocation: Invocation): boolean {
    const result = this.#run(invocation);
    if (!result.ok) this.#error(result.error.message);
    return result.ok;
  }

  setMapProperties(
    props: Partial<Pick<MapState, 'name' | 'widthCells' | 'heightCells' | 'cellSizePx'>>,
  ): boolean {
    const map = this.session.document.state;
    const changed = Object.fromEntries(
      Object.entries(props).filter(([key, value]) => map[key as keyof typeof props] !== value),
    );
    if (Object.keys(changed).length === 0) return true;
    return this.dispatch({ type: 'map.setProperties', params: changed });
  }

  // --- layers and assets ------------------------------------------------------------------

  /** The layer placing uses (see `resolveActiveLayer`). */
  activeLayer(): { floorId: string; layerId: string } | null {
    return resolveActiveLayer(this.session.document.state, this.ui.activeLayerId);
  }

  setActiveLayer(layerId: string): void {
    this.ui.activeLayerId = layerId;
    this.#sync();
  }

  // --- layer bar (UI-2) -------------------------------------------------------------------

  /** Shows another floor: its top layer becomes the active one. */
  setActiveFloor(floorId: string): void {
    const floor = this.session.document.state.floors.find((f) => f.id === floorId);
    const top = floor?.layers.at(-1);
    if (top) this.setActiveLayer(top.id);
  }

  /** Index of the active floor (floors are ordered bottom to top). */
  #activeFloorIndex(): number {
    const floorId = this.activeLayer()?.floorId;
    return this.session.document.state.floors.findIndex((f) => f.id === floorId);
  }

  /** Goes to the floor above (+1) or below (-1), if there is one (Page Up / Page Down). */
  stepFloor(delta: 1 | -1): void {
    const next = this.session.document.state.floors[this.#activeFloorIndex() + delta];
    if (next) this.setActiveFloor(next.id);
  }

  /** Adds a floor above or below the active one and makes it active. One undo step. */
  addFloor(where: 'above' | 'below'): void {
    const floors = this.session.document.state.floors;
    const names = new Set(floors.map((f) => f.name));
    let n = floors.length + 1;
    while (names.has(`Floor ${String(n)}`)) n++;
    const id = randomIdGenerator();
    const layerId = randomIdGenerator();
    const at = this.#activeFloorIndex();
    const index = where === 'above' ? at + 1 : Math.max(0, at);
    if (
      this.dispatch({
        type: 'floor.add',
        params: { id, layerId, name: `Floor ${String(n)}`, index },
      })
    )
      this.setActiveLayer(layerId);
  }

  /** Removes a floor with everything on it (undo brings it back). */
  removeFloor(floorId: string): void {
    if (this.dispatch({ type: 'floor.remove', params: { id: floorId } }))
      this.#info('Floor removed. Undo brings it back with its layers.');
  }

  renameFloor(floorId: string, name: string): void {
    const trimmed = name.trim();
    if (trimmed === '') return;
    this.dispatchQuiet({ type: 'floor.rename', params: { id: floorId, name: trimmed } });
  }

  /** Moves a floor to a position (0 = lowest). */
  moveFloor(floorId: string, index: number): void {
    this.dispatchQuiet({ type: 'floor.move', params: { id: floorId, index } });
  }

  /**
   * Where the connection tool leads: the floor above or below (the chosen direction), the other
   * one if that does not exist; null on a map with one floor.
   */
  connectionTarget(): string | null {
    const floors = this.session.document.state.floors;
    const at = this.#activeFloorIndex();
    const [first, second] = this.ui.connectionDirection === 'up' ? [1, -1] : [-1, 1];
    return floors[at + first]?.id ?? floors[at + second]?.id ?? null;
  }

  /** Adds a layer above the active one and makes it active. */
  addLayer(): void {
    const active = this.activeLayer();
    const floor = this.session.document.state.floors.find((f) => f.id === active?.floorId);
    if (!active || !floor) return;
    const names = new Set(floor.layers.map((l) => l.name));
    let n = floor.layers.length + 1;
    while (names.has(`Layer ${String(n)}`)) n++;
    const id = randomIdGenerator();
    const index = floor.layers.findIndex((l) => l.id === active.layerId) + 1;
    if (
      this.dispatch({
        type: 'layer.add',
        params: { floorId: floor.id, id, name: `Layer ${String(n)}`, index },
      })
    )
      this.setActiveLayer(id);
  }

  /** Removes a layer with its elements (undo brings it back). Locked layers stay. */
  removeLayer(layerId: string): void {
    if (this.dispatch({ type: 'layer.remove', params: { id: layerId } }))
      this.#info('Layer removed. Undo brings it back with its elements.');
  }

  renameLayer(layerId: string, name: string): void {
    const trimmed = name.trim();
    if (trimmed === '') return;
    this.dispatchQuiet({ type: 'layer.rename', params: { id: layerId, name: trimmed } });
  }

  /** Moves a layer to a position in its floor (0 = bottom). */
  moveLayer(layerId: string, index: number): void {
    this.dispatchQuiet({ type: 'layer.move', params: { id: layerId, index } });
  }

  setLayerVisible(layerId: string, visible: boolean): void {
    this.dispatchQuiet({ type: 'layer.setVisible', params: { id: layerId, visible } });
  }

  setLayerLocked(layerId: string, locked: boolean): void {
    this.dispatchQuiet({ type: 'layer.setLocked', params: { id: layerId, locked } });
    // A locked layer's elements cannot stay selected.
    if (locked) {
      const layer = this.session.document.state.floors
        .flatMap((f) => f.layers)
        .find((l) => l.id === layerId);
      const ids = new Set(layer?.elements.map((e) => e.id));
      if (this.ui.selection.some((id) => ids.has(id))) this.setTool(this.ui.tool);
    }
  }

  /** Places an asset at a screen point (e.g. a drop), snapped when snapping is on. One undo step. */
  placeAssetAt(screen: Point, asset: { pack: string; path: string }): boolean {
    const target = this.activeLayer();
    if (!target) return false;
    const map = this.session.document.state;
    let world = screenToWorld(this.#camera, screen);
    if (this.ui.snap) world = snapToGrid(world, map.cellSizePx, 2);
    return this.dispatch({
      type: 'asset.place',
      params: {
        layerId: target.layerId,
        pack: asset.pack,
        path: asset.path,
        x: Math.round(world.x),
        y: Math.round(world.y),
      },
    });
  }

  /** The map's pack choice the loaded packs follow (UI-3). */
  #packChoice: readonly string[] | null | undefined = undefined;
  #packsFollowed: Promise<unknown> = Promise.resolve();

  /**
   * Resolves when the packs the open map chooses are loaded. Pictures wait for it: the change takes
   * the view's textures away, also from a picture already being drawn.
   */
  async packsFollowed(): Promise<void> {
    await this.#packsFollowed;
  }

  #showPacks(): void {
    this.ui.packStatuses = this.packs.statuses;
    this.ui.packSummaries = this.packs.summaries;
    this.ui.catalog = this.packs.catalog;
    this.ui.packsOff = packsOff(this.session.document.state, this.packs);
    this.packsChanged();
  }

  /**
   * Follows the open map's pack choice (a new or opened map, the Packs panel, undo, Claude): the
   * newly used packs are loaded, the others dropped, without a restart (UI-3).
   */
  async #followPackChoice(): Promise<void> {
    const chosen = this.session.document.state.packs ?? null;
    // By content: a map opened anew, or sent by Claude for a picture, has a list of its own, and
    // loading the packs again would throw every texture away (Q-171).
    if (this.#packChoice === undefined || sameChoice(chosen, this.#packChoice)) return;
    this.#packChoice = chosen;
    try {
      await this.packs.choose(chosen);
      this.#showPacks();
      const off = this.ui.packsOff.filter((p) => p.reason === 'off');
      if (off.length > 0)
        this.#info(
          `This map uses ${off.map((p) => `"${p.name}"`).join(', ')}, switched off for it. Switch them on under Packs.`,
        );
    } catch (error) {
      this.#error(
        `Loading packs failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** Chooses the packs of the open map (one undo step); null: every pack. */
  choosePacks(packs: readonly string[] | null): void {
    this.dispatchQuiet({ type: 'map.setPacks', params: { packs } });
  }

  /**
   * Tries a pack draft from the pack editor on the map (phase 14): loaded for this session, over a
   * folder pack with the same ID, without saving it.
   */
  async tryPack(file: PackFile): Promise<void> {
    const id = await this.packs.addTemporary(file);
    this.#showPacks();
    this.#info(`Pack "${id}" from the pack editor is on the map until you reload the packs.`);
  }

  /**
   * Adds a Lumencarta pack (`.lcpack`, e.g. bought from an artist) to the pack folder and reloads
   * the packs. Asks before replacing a pack file of the same name (a new version).
   */
  async addPackFile(): Promise<void> {
    const path = await open({
      multiple: false,
      directory: false,
      filters: [{ name: 'Lumencarta pack', extensions: ['lcpack'] }],
    });
    if (typeof path !== 'string') return;
    try {
      let name: string;
      try {
        name = await invoke<string>('install_pack', { path, replace: false });
      } catch (error) {
        const text = String(error);
        if (!text.startsWith('exists:')) throw error;
        const file = text.slice('exists:'.length);
        const replace = await ask(
          `The pack folder already has ${file}. Replace it with this one?`,
          {
            kind: 'warning',
          },
        );
        if (!replace) return;
        name = await invoke<string>('install_pack', { path, replace: true });
      }
      await this.loadPacks();
      this.#info(`${name} was added to the pack folder.`);
    } catch (error) {
      this.#error(
        `Adding the pack failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** Loads (or reloads) the packs from the pack folder, with progress and a report. */
  async loadPacks(): Promise<void> {
    try {
      const settings = await this.packs.host.settings();
      this.ui.packsDir = settings.packsDir;
      this.ui.packsDirSource = settings.packsDirSource;
      this.ui.packProgress = { done: 0, total: 0, fileName: '' };
      const chosen = this.session.document.state.packs ?? null;
      await this.packs.load((done, total, fileName) => {
        this.ui.packProgress = { done, total, fileName };
      }, chosen);
      this.#packChoice = chosen;
      this.#showPacks();
      const problems = this.packs.statuses.filter((s) => s.status === 'error').length;
      if (problems > 0)
        this.#info(`${problems} pack(s) could not be loaded. See Packs for details.`);
    } catch (error) {
      this.#error(
        `Loading packs failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.ui.packProgress = null;
    }
  }

  // --- plugins (ADR-0019) ------------------------------------------------------------------

  /** Loaded plugins; null until `loadPlugins` ran. */
  plugins: PluginManager | null = null;

  /** Loads (or reloads) the plugins from the plugin folder into this editor. */
  async loadPlugins(host: PluginHost): Promise<void> {
    this.plugins?.close();
    this.plugins = new PluginManager(host, this.#registry);
    try {
      this.ui.pluginsDir = await host.dir();
      this.ui.pluginStatuses = await this.plugins.load();
      this.ui.pluginGrants = this.plugins.grants;
      const problems = this.ui.pluginStatuses.filter((s) => s.error !== null).length;
      if (problems > 0)
        this.#info(`${problems} plugin(s) could not be loaded. See Plugins for details.`);
    } catch (error) {
      this.#error(
        `Loading plugins failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** Runs a plugin command as one undo step; shows why if it fails. */
  async runPluginCommand(type: string, params: unknown): Promise<boolean> {
    this.ui.pluginBusy = true;
    try {
      const result = await this.session.runPluginCommand({ type, params });
      if (!result.ok) {
        this.#error(result.error.message);
        return false;
      }
      return true;
    } finally {
      this.ui.pluginBusy = false;
    }
  }

  /** Runs a plugin exporter and writes its file to `path`. */
  async exportWithPlugin(type: string, params: unknown, path: string): Promise<boolean> {
    const host = this.plugins?.host;
    if (!host) return false;
    this.ui.pluginBusy = true;
    try {
      const result = await this.session.runPluginExport(type, params);
      if (!result.ok) {
        this.#error(result.error.message);
        return false;
      }
      await host.writeFile(path, result.text);
      this.#info(`Exported to ${path}.`);
      return true;
    } catch (error) {
      this.#error(
        `Cannot write "${path}": ${error instanceof Error ? error.message : String(error)}`,
      );
      return false;
    } finally {
      this.ui.pluginBusy = false;
    }
  }

  // --- plugin manager (P11-05) ---------------------------------------------------------------

  /**
   * Installs or updates a plugin from its files after asking (its permissions are confirmed here
   * and granted, Q-078), then reloads the plugins.
   */
  async installPluginFiles(
    files: readonly PluginFile[],
    ask: (question: string) => Promise<boolean> = confirmPluginInstall,
  ): Promise<boolean> {
    const manager = this.plugins;
    if (!manager) return false;
    const installed = new Map(
      this.ui.pluginStatuses.flatMap((s) => (s.id ? [[s.id, s.version] as const] : [])),
    );
    const check = previewInstall(files, installed, (id) =>
      Object.entries(manager.grants.permissions[id] ?? {})
        .filter(([, d]) => d === 'granted')
        .map(([p]) => p),
    );
    if (!check.ok) {
      this.#error(`Cannot install the plugin: ${check.message}`);
      return false;
    }
    const { manifest } = check.preview;
    if (!(await ask(installQuestion(check.preview)))) return false;
    try {
      await manager.host.install(manifest.id, files);
      for (const permission of check.preview.newPermissions)
        await manager.decide(manifest.id, permission, 'granted');
    } catch (error) {
      this.#error(`Installing failed: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
    await this.loadPlugins(manager.host);
    this.#info(`Installed "${manifest.name}" ${manifest.version}.`);
    return true;
  }

  /** Lets the user choose a .lcplugin file or a plugin folder and installs it. */
  async chooseAndInstallPlugin(kind: 'file' | 'folder'): Promise<void> {
    try {
      const files = kind === 'file' ? await chooseLcplugin() : await choosePluginFolder();
      if (files) await this.installPluginFiles(files);
    } catch (error) {
      this.#error(
        `Cannot read the plugin: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** Switches a plugin off (it is not loaded, in the app and the MCP server) or on again. */
  async setPluginEnabled(pluginId: string, enabled: boolean): Promise<void> {
    const manager = this.plugins;
    if (!manager) return;
    try {
      await manager.host.setEnabled(pluginId, enabled);
    } catch (error) {
      this.#error(
        `Cannot switch the plugin: ${error instanceof Error ? error.message : String(error)}`,
      );
      return;
    }
    await this.loadPlugins(manager.host);
  }

  /** Removes an installed plugin after asking. */
  async removePlugin(
    pluginId: string,
    name: string,
    ask: (question: string) => Promise<boolean> = confirmPluginInstall,
  ): Promise<void> {
    const manager = this.plugins;
    if (!manager) return;
    if (!(await ask(`Remove the plugin "${name}"? Its commands are gone after that.`))) return;
    try {
      await manager.host.remove(pluginId);
    } catch (error) {
      this.#error(
        `Cannot remove the plugin: ${error instanceof Error ? error.message : String(error)}`,
      );
      return;
    }
    await this.loadPlugins(manager.host);
    this.#info(`Removed "${name}".`);
  }

  /** Stores the user's decision on a plugin permission (asked once, kept in plugins.json). */
  async decidePluginPermission(
    pluginId: string,
    permission: string,
    decision: Decision,
  ): Promise<void> {
    if (!this.plugins) return;
    try {
      await this.plugins.decide(pluginId, permission, decision);
      this.ui.pluginGrants = this.plugins.grants;
    } catch (error) {
      this.#error(
        `Cannot store the permission: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** Lets the user choose the pack folder, saves it and loads the packs. */
  async choosePacksDir(): Promise<void> {
    const dir = await chooseFolder();
    if (dir === null) return;
    try {
      await this.packs.host.setPacksDir(dir);
    } catch (error) {
      this.#error(error instanceof Error ? error.message : String(error));
      return;
    }
    await this.loadPacks();
  }

  /** Rebuilds the view after packs were (re)loaded, so assets and placeholders are redrawn. */
  packsChanged(): void {
    this.app.stage.removeChild(this.#view.root);
    this.#view.destroy();
    this.#view = new MapView(
      textureCache(this.packs, this.pictures, this.hidden),
      this.app.renderer,
    );
    this.#tracingPath = null;
    this.#preview = new Graphics({ label: 'tool-preview' });
    this.#view.overlay.addChild(this.#preview);
    this.app.stage.addChildAt(this.#view.root, 0);
    this.#sync();
  }

  /**
   * Exports the map as PNG, WebP or dd2vtt (ADR-0013). Reports progress in the UI and errors as
   * messages; returns null when it failed.
   */
  async exportMap(request: ExportRequest): Promise<ExportResult | null> {
    const textures = this.#view.textures;
    if (!textures) {
      this.#error('Export is not available in this view.');
      return null;
    }
    if (this.ui.exportProgress !== null) {
      this.#error('An export is already running.');
      return null;
    }
    this.ui.exportProgress = 0;
    // The map view is not drawn while the export runs: the export pauses to let the window draw
    // its progress (UI-21), and each map frame there would only slow it down.
    this.app.ticker.stop();
    try {
      const result = await exportMap(
        this.app.renderer,
        textures,
        this.session.document.state,
        request,
        this.exportSink,
        (done) => {
          this.ui.exportProgress = done;
        },
      );
      this.#info(`Exported ${String(result.width)}×${String(result.height)} px to ${result.path}.`);
      return result;
    } catch (error) {
      this.#error(`Export failed: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    } finally {
      this.ui.exportProgress = null;
      this.app.ticker.start();
    }
  }

  /**
   * Exports every floor as one Foundry V14 scene with levels (`.lcscene`, ADR-0020), for the
   * Lumencarta importer module. Returns null when it failed.
   */
  async exportFoundryScene(request: SceneExportRequest): Promise<SceneExportResult | null> {
    const textures = this.#view.textures;
    if (!textures) {
      this.#error('Export is not available in this view.');
      return null;
    }
    if (this.ui.exportProgress !== null) {
      this.#error('An export is already running.');
      return null;
    }
    this.ui.exportProgress = 0;
    // The map view is not drawn while the export runs: the export pauses to let the window draw
    // its progress (UI-21), and each map frame there would only slow it down.
    this.app.ticker.stop();
    try {
      const result = await exportFoundryScene(
        this.app.renderer,
        textures,
        this.session.document.state,
        { app: APP_VERSION, ...request },
        this.exportSink,
        (done) => {
          this.ui.exportProgress = done;
        },
      );
      this.#info(
        `Exported ${result.levels === 1 ? '1 floor' : `${String(result.levels)} floors`} to ${result.path}.` +
          (result.warnings.length > 0 ? ` ${result.warnings.join(' ')}` : ''),
      );
      return result;
    } catch (error) {
      this.#error(`Export failed: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    } finally {
      this.ui.exportProgress = null;
      this.app.ticker.start();
    }
  }

  /** Asks for a file name, then exports the Foundry scene (the Export panel). */
  async exportSceneWithDialog(
    request: Omit<SceneExportRequest, 'path'>,
  ): Promise<SceneExportResult | null> {
    const path = await chooseExportPath('lcscene', this.session.document.state.name);
    if (path === null) return null;
    return this.exportFoundryScene({ ...request, path });
  }

  /** Asks for a file name, then exports (the Export panel). */
  async exportWithDialog(request: Omit<ExportRequest, 'path'>): Promise<ExportResult | null> {
    const path = await chooseExportPath(request.format, this.session.document.state.name);
    if (path === null) return null;
    return this.exportMap({ ...request, path });
  }

  /**
   * Asks for a file name once, then exports every floor to a file of its own (the Export panel).
   * Stops at the first floor that fails, with its message. Returns whether all were written.
   */
  async exportFloorsWithDialog(
    request: Omit<ExportRequest, 'path' | 'format'> & { readonly format: ExportFormat | 'lcscene' },
  ): Promise<boolean> {
    const { name, floors } = this.session.document.state;
    const chosen = await chooseExportPath(request.format, name);
    if (chosen === null) return false;
    const paths = floorPaths(chosen, floors);
    const there = await existingFiles(paths);
    if (
      there.length > 0 &&
      !(await ask(`These files exist already and will be replaced:\n${there.join('\n')}`, {
        title: 'Export every floor',
        kind: 'warning',
        okLabel: 'Replace',
        cancelLabel: 'Cancel',
      }))
    )
      return false;
    for (const [i, floor] of floors.entries()) {
      const path = paths[i] ?? chosen;
      const { format, ...rest } = request;
      const done =
        format === 'lcscene'
          ? await this.exportFoundryScene({ ...rest, path, floorId: floor.id })
          : await this.exportMap({ ...rest, format, path, floorId: floor.id });
      if (!done) return false;
    }
    this.#info(
      `Exported ${String(floors.length)} floors to files of their own, from ${paths[0] ?? chosen}.`,
    );
    return true;
  }

  /** A small image of the map with baked light (MCP `bake_preview`). */
  async previewImage(options: PreviewOptions): Promise<unknown> {
    const textures = this.#view.textures;
    if (!textures)
      return {
        ok: false,
        error: { code: 'not_available', message: 'The preview is not available in this view.' },
      };
    try {
      const result = await renderPreview(
        this.app.renderer,
        textures,
        this.session.document.state,
        options,
      );
      return { ok: true, ...result };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'preview_failed',
          message: `The preview failed: ${error instanceof Error ? error.message : String(error)}`,
        },
      };
    }
  }

  /** Screen position of a map point (self-test and tests). */
  toScreen(world: Point): Point {
    return worldToScreen(this.#camera, world);
  }

  /** Resolves when all asset textures in view are loaded (screenshot tests). */
  whenIdle(): Promise<void> {
    return this.#view.whenIdle();
  }

  // --- tracing image (ADR-0028) -------------------------------------------------------------

  /** The tracing image last looked at, so a missing file is reported once. */
  #tracingPath: string | null = null;

  /** The shown floor and its tracing image. */
  #tracingFloor(): { floorId: string; tracing: TracingImage | undefined } | null {
    const floorId = this.activeLayer()?.floorId;
    const floor = this.session.document.state.floors.find((f) => f.id === floorId);
    return floor ? { floorId: floor.id, tracing: floor.tracing } : null;
  }

  /** Changes the shown floor's tracing image: one undo step. */
  setTracing(change: Partial<TracingImage> | { path: null }): void {
    const at = this.#tracingFloor();
    if (at)
      this.dispatchQuiet({ type: 'floor.setTracing', params: { floorId: at.floorId, ...change } });
    if ('path' in change) this.pickTracing(null);
  }

  /** Takes a picture file as tracing image; the same file again reads it anew. */
  chooseTracing(path: string): void {
    this.#view.reloadPicture(path);
    this.#tracingPath = null;
    this.setTracing({ path });
    this.#sync();
  }

  /** The next clicks on the map choose points of the picture; null ends that. */
  pickTracing(mode: 'fit' | 'corner' | null): void {
    this.ui.tracingPick = mode === null ? null : { mode, first: null, second: null };
    this.#drawPreview();
  }

  #tracingClick(screen: Point): void {
    const pick = this.ui.tracingPick;
    const tracing = this.#tracingFloor()?.tracing;
    if (!pick || !tracing) return;
    const cell = this.session.document.state.cellSizePx;
    const world = screenToWorld(this.#camera, screen);
    const p = { x: world.x / cell, y: world.y / cell };
    if (pick.mode === 'corner') {
      const { x, y } = alignTracing(tracing, p);
      this.setTracing({ x, y });
      this.pickTracing(null);
      return;
    }
    this.ui.tracingPick =
      pick.first && !pick.second ? { ...pick, second: p } : { mode: 'fit', first: p, second: null };
    this.#drawPreview();
  }

  /** Scales the picture so that the two clicked points lie this many cells apart. */
  fitTracing(cells: number): void {
    const { first, second } = this.ui.tracingPick ?? {};
    const tracing = this.#tracingFloor()?.tracing;
    if (!first || !second || !tracing) return;
    const fitted = fitTracing(tracing, first, second, cells);
    if (!fitted) {
      this.#error('The picture cannot be scaled like this: choose two points farther apart.');
      return;
    }
    this.setTracing({ x: fitted.x, y: fitted.y, width: fitted.width });
    this.pickTracing(null);
  }

  /** Says so once when the shown floor's picture cannot be read. */
  #checkTracing(): void {
    const tracing = this.#tracingFloor()?.tracing;
    const path = tracing?.visible ? tracing.path : null;
    if (path === this.#tracingPath) return;
    this.#tracingPath = path;
    this.ui.tracingMissing = null;
    const picture = path === null ? undefined : this.#view.textures?.picture(path);
    void picture?.texture.then((texture) => {
      picture.release();
      if (texture || this.#tracingPath !== path) return;
      this.ui.tracingMissing = path;
      this.#info(
        `The tracing image cannot be read: ${path ?? ''}. Choose it again under Map → Tracing image.`,
      );
    });
  }

  /** The points clicked in the picture, and the line between them. */
  #drawTracingPick(g: Graphics): void {
    const pick = this.ui.tracingPick;
    if (!pick) return;
    const cell = this.session.document.state.cellSizePx;
    const points = [pick.first, pick.second].flatMap((p) =>
      p ? [{ x: p.x * cell, y: p.y * cell }] : [],
    );
    const [a, b] = points;
    const s = 1 / this.#camera.zoom;
    if (a && b)
      g.moveTo(a.x, a.y)
        .lineTo(b.x, b.y)
        .stroke({ color: SELECTION_COLOR, width: 2 * s });
    for (const p of points)
      g.circle(p.x, p.y, 7 * s)
        .stroke({ color: 0x12151b, width: 4 * s })
        .circle(p.x, p.y, 7 * s)
        .stroke({ color: SELECTION_COLOR, width: 2 * s })
        .circle(p.x, p.y, 1.5 * s)
        .fill({ color: SELECTION_COLOR });
  }

  // --- drawing tools ----------------------------------------------------------------------

  setTool(tool: ToolKind): void {
    this.#tools.cancel();
    this.#portalHover = null;
    this.#moveDrag = null;
    this.#pointer = null;
    this.#pathSel = null;
    this.#pathDrag = null;
    this.#pathExtend = null;
    this.ui.selectedPath = null;
    this.#selection = [];
    this.#selectDrag = null;
    this.#transform = null;
    this.#box = null;
    this.ui.selection = [];
    this.#lightDrag = null;
    this.#stamp = null;
    this.ui.stamping = false;
    this.#shown = null;
    this.ui.tool = tool;
    this.#sync(); // light markers follow the tool
    this.#drawPreview();
  }

  setShape(shape: ShapeKind): void {
    this.#tools.cancel();
    this.ui.shape = shape;
    this.#drawPreview();
  }

  /** Finishes a polygon, curve or open wall (Enter). */
  finishShape(): void {
    this.#runTool(this.#tools.finish(this.#toolContext()));
  }

  #toolContext(): ToolContext {
    return {
      tool: this.ui.tool,
      shape: this.ui.shape,
      layerId: this.activeLayer()?.layerId ?? null,
      wall: this.ui.wallStyle,
      floor: this.ui.floorStyle,
      keepDoors: this.ui.keepDoors,
      pathTexture: this.ui.pathStyle,
      pathSoft: {
        fadeStart: this.ui.pathFadeStart * this.session.document.state.cellSizePx,
        fadeEnd: this.ui.pathFadeEnd * this.session.document.state.cellSizePx,
        softEdge: this.ui.pathSoftEdge,
        taperStart: this.ui.pathTaperStart * this.session.document.state.cellSizePx,
        taperEnd: this.ui.pathTaperEnd * this.session.document.state.cellSizePx,
        smoothness: this.ui.pathSmoothness,
        flip: this.ui.pathFlip,
        offset: this.ui.pathOffset,
      },
      colors: this.ui.newColors,
      floorEdge: this.ui.patternEdge,
      waterCut: this.ui.waterCut,
      floorTexture: this.ui.patternStyle,
      floorErase: this.ui.floorErase,
      openingClose: this.ui.openingClose,
      roof: { form: this.ui.roofForm, style: this.ui.roofStyle, pitch: this.ui.roofPitch },
      connection: {
        type: this.ui.connectionType,
        toFloor: this.connectionTarget(),
        texture: this.ui.connectionTexture,
      },
      closeDistance: 10 / this.#camera.zoom,
    };
  }

  #toolPoint(screen: Point): Point {
    const map = this.session.document.state;
    const world = screenToWorld(this.#camera, screen);
    // Wall points snap onto other walls (UI-7), within about 12 screen pixels.
    const layerId = this.activeLayer()?.layerId;
    if (this.ui.tool === 'wall' && layerId) {
      const onWall = snapToWalls(map, layerId, world, 12 / this.#camera.zoom);
      if (onWall) return onWall;
    }
    return this.ui.snap ? snapToGrid(world, map.cellSizePx, 2) : world;
  }

  // --- terrain brush (ADR-0014) -------------------------------------------------------------

  /** Starts a terrain or mood brush stroke at map point `p` on the active layer. */
  #startStroke(p: Point): void {
    const target = this.activeLayer();
    const map = this.session.document.state;
    const layer = map.floors
      .find((f) => f.id === target?.floorId)
      ?.layers.find((l) => l.id === target?.layerId);
    if (!target || !layer) {
      this.#error('There is no layer to paint on.');
      return;
    }
    const mood = this.ui.tool === 'mood';
    const size = mood ? this.ui.moodSize : this.ui.brushSize;
    const radius = (size * map.cellSizePx) / 2;
    const seed = Math.floor(Math.random() * 2 ** 31);
    const brush = {
      radius,
      softness: mood ? this.ui.moodSoftness : this.ui.brushSoftness,
      opacity: mood ? this.ui.moodStrength : this.ui.brushOpacity,
      fray: mood ? this.ui.moodFray : this.ui.brushFray,
      seed,
    };
    const targets: StrokeTarget[] = [];
    if (mood) {
      // Mood paint (ADR-0021): into the paint of this mode and colour, or erase all paint.
      const paints = layer.elements
        .map((e, index) => ({ e, index }))
        .filter((x): x is { e: PaintElement; index: number } => isPaintElement(x.e));
      const color = this.ui.moodColor ?? DEFAULT_PAINT_COLOR[this.ui.moodMode];
      const chosen = this.ui.moodErase
        ? paints
        : paints.filter((x) => x.e.mode === this.ui.moodMode && x.e.color === color);
      if (this.ui.moodErase && chosen.length === 0) {
        this.#error('There is no mood paint on this layer to erase.');
        return;
      }
      const list =
        chosen.length > 0 || this.ui.moodErase
          ? chosen.map((x) => ({ element: x.e, index: x.index, isNew: false }))
          : [
              {
                element: {
                  id: 'paint-preview',
                  kind: 'paint',
                  mode: this.ui.moodMode,
                  color,
                  opacity: 1,
                  tiles: {},
                } satisfies PaintElement,
                index: layer.elements.length,
                isNew: true,
              },
            ];
      for (const t of list) {
        const raster = new SplatRaster(
          map.widthCells,
          map.heightCells,
          2,
          t.element.tiles,
          PAINT_PER_CELL,
        );
        const painter = new StrokePainter(raster, map.cellSizePx, {
          ...brush,
          slot: this.ui.moodErase ? 0 : 1,
        });
        targets.push({ ...t, raster, painter });
      }
    } else {
      const index = layer.elements.findIndex(isTerrainElement);
      const existing = layer.elements[index];
      const terrain: TerrainElement =
        existing && isTerrainElement(existing)
          ? existing
          : {
              id: 'terrain-preview',
              kind: 'terrain',
              slots: [...DEFAULT_TERRAIN_SLOTS],
              tiles: {},
            };
      if (this.ui.terrainSlot > terrain.slots.length) {
        this.#error(
          `Slot ${String(this.ui.terrainSlot)} has no texture yet: choose a texture for it first.`,
        );
        return;
      }
      const raster = new SplatRaster(
        map.widthCells,
        map.heightCells,
        terrain.slots.length,
        terrain.tiles,
      );
      const painter = new StrokePainter(raster, map.cellSizePx, {
        ...brush,
        slot: this.ui.terrainSlot - 1,
      });
      targets.push({
        element: terrain,
        index: index < 0 ? 0 : index,
        isNew: index < 0,
        raster,
        painter,
      });
    }
    this.#stroke = {
      kind: mood ? 'mood' : 'terrain',
      layerId: target.layerId,
      targets,
      points: [],
      seed,
      radius,
    };
    this.#extendStroke(p);
  }

  /** Adds a point to the stroke and shows the result live. */
  #extendStroke(p: Point): void {
    const stroke = this.#stroke;
    if (!stroke) return;
    const last = stroke.points.at(-1);
    // Points closer than a tenth of the radius add nothing visible; the result does not depend
    // on the spacing (StrokePainter), so they are skipped to keep the command small.
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < Math.max(1, stroke.radius / 10)) return;
    stroke.points.push(p);
    for (const t of stroke.targets) t.painter.add(p);
    const map = this.session.document.state;
    const painted = new Map(
      stroke.targets.map((t) => [t.element.id, { ...t.element, tiles: t.raster.toTiles() }]),
    );
    this.#shown = {
      ...map,
      floors: map.floors.map((f) => ({
        ...f,
        layers: f.layers.map((l) => {
          if (l.id !== stroke.layerId) return l;
          const elements: Element[] = l.elements.map((e) => painted.get(e.id) ?? e);
          for (const t of stroke.targets)
            if (t.isNew) elements.splice(t.index, 0, painted.get(t.element.id) ?? t.element);
          return { ...l, elements };
        }),
      })),
    };
    this.#sync();
  }

  /** Ends the stroke: one command, the same result as the preview. */
  #finishStroke(): void {
    const stroke = this.#stroke;
    this.#stroke = null;
    this.#shown = null;
    if (!stroke || stroke.points.length === 0) {
      this.#sync();
      return;
    }
    const common = {
      layerId: stroke.layerId,
      points: stroke.points,
      unit: 'px',
      size: stroke.radius * 2,
      seed: stroke.seed,
    };
    const result = this.#run(
      stroke.kind === 'mood'
        ? {
            type: 'paint.stroke',
            params: {
              ...common,
              mode: this.ui.moodMode,
              ...(this.ui.moodColor !== null && { color: this.ui.moodColor }),
              erase: this.ui.moodErase,
              softness: this.ui.moodSoftness,
              strength: this.ui.moodStrength,
              fray: this.ui.moodFray,
            },
          }
        : {
            type: 'terrain.paint',
            params: {
              ...common,
              slot: this.ui.terrainSlot,
              softness: this.ui.brushSoftness,
              opacity: this.ui.brushOpacity,
              fray: this.ui.brushFray,
            },
          },
    );
    // Painting over what already looks like this is not an error.
    if (!result.ok && result.error.code !== 'no_change') this.#error(result.error.message);
    this.#sync();
  }

  /** Gives a terrain slot (1–8) of the active layer a texture (one undo step). */
  setTerrainSlot(slot: number, texture: TextureRef): void {
    const target = this.activeLayer();
    if (!target) return;
    const result = this.#run({
      type: 'terrain.setSlot',
      params: { layerId: target.layerId, slot, texture },
    });
    if (!result.ok && result.error.code !== 'no_change') this.#error(result.error.message);
  }

  /** The colours of a terrain slot (1–8) of the active layer (one undo step); null: none. */
  setTerrainColor(slot: number, color: SurfaceColor | null): void {
    const target = this.activeLayer();
    if (target)
      this.dispatchQuiet({
        type: 'terrain.setSlot',
        params: { layerId: target.layerId, slot, color },
      });
  }

  /** Paints a stroke through screen points like a mouse drag (tests and the performance scene). */
  paintStrokeAt(screenPoints: readonly Point[]): void {
    const [first, ...rest] = screenPoints;
    if (!first) return;
    this.beginStrokeAt(first);
    for (const p of rest) this.extendStrokeAt(p);
    this.endStroke();
  }

  /** Stroke steps like pointer down, move and up (the performance scene drives them per frame). */
  beginStrokeAt(screen: Point): void {
    this.#startStroke(this.#brushPoint(screen));
  }

  extendStrokeAt(screen: Point): void {
    this.#extendStroke(this.#brushPoint(screen));
  }

  endStroke(): void {
    this.#finishStroke();
  }

  /** Brush points are never snapped: painting follows the pointer. */
  #brushPoint(screen: Point): Point {
    return screenToWorld(this.#camera, screen);
  }

  // --- scatter brush (ADR-0015) -------------------------------------------------------------

  /** What the brush keeps off (Q-152). Where a stroke starts inside a room, only its walls. */
  #scatterAvoid(from: Point): { kinds: FootprintKind[]; distance: number } | null {
    const { scatterOffGround, scatterOffObjects, scatterDistance } = this.ui;
    if (!scatterOffGround && !scatterOffObjects) return null;
    const indoors = this.#floorElements().some(
      ({ element }) => isRoomElement(element) && pointInArea(element.polygons, from),
    );
    const kinds: FootprintKind[] = [];
    if (scatterOffGround)
      kinds.push('path', 'water', 'wall', 'opening', 'connection', ...(indoors ? [] : OUTDOORS));
    if (scatterOffObjects) kinds.push('asset');
    return { kinds, distance: scatterDistance * this.session.document.state.cellSizePx };
  }

  /** Pack images whose size the brush needs: the chosen objects, and those on the floor. */
  #scatterImages(): { pack: string; path: string }[] {
    const out = new Map<string, { pack: string; path: string }>();
    const add = ({ pack, path }: { pack: string; path: string }) => {
      out.set(`${pack}\0${path}`, { pack, path });
    };
    this.ui.scatterSet.forEach(add);
    for (const { element } of this.#floorElements()) {
      if (isAssetElement(element)) add(element);
      const texture = isPathElement(element)
        ? element.texture
        : isWallElement(element) || isRoomElement(element)
          ? element.wall
          : null;
      if (texture && 'pack' in texture) add(texture);
    }
    return [...out.values()];
  }

  /** Loads the images whose size the brush needs; null when all sizes are known. */
  #loadScatterSizes(): Promise<unknown> | null {
    const textures = this.#view.textures;
    if (!textures || !(this.ui.scatterOffGround || this.ui.scatterOffObjects)) return null;
    const unknown = this.#scatterImages().filter(
      (ref) => !textures.sizeOf(ref) && !this.#scatterAsked.has(`${ref.pack}\0${ref.path}`),
    );
    if (unknown.length === 0) return null;
    return Promise.all(
      unknown.map(async (ref) => {
        await textures.get(ref);
        this.#scatterAsked.add(`${ref.pack}\0${ref.path}`); // missing ones are not asked again
      }),
    );
  }
  readonly #scatterAsked = new Set<string>();

  #scatterParams(stroke: { layerId: string; points: Point[]; seed: number }, idPrefix: string) {
    const map = this.session.document.state;
    return {
      idPrefix,
      layerId: stroke.layerId,
      assets: this.ui.scatterSet.map((a) => ({ pack: a.pack, path: a.path })),
      points: stroke.points,
      unit: 'px',
      size: this.ui.scatterSize * map.cellSizePx,
      density: this.ui.scatterDensity,
      spacing: this.ui.scatterSpacing * map.cellSizePx,
      rotation: { min: this.ui.scatterRotation[0], max: this.ui.scatterRotation[1] },
      scale: { min: this.ui.scatterScale[0], max: this.ui.scatterScale[1] },
      mirror: this.ui.scatterMirror,
      ...this.#scatterKeepOff(stroke.points[0]),
      seed: stroke.seed,
    };
  }

  #scatterKeepOff(from: Point | undefined) {
    const avoid = from ? this.#scatterAvoid(from) : null;
    if (!avoid) return {};
    const imageSizes = this.#scatterImages().flatMap((ref) => {
      const size = this.#view.textures?.sizeOf(ref);
      return size ? [{ ...ref, ...size }] : [];
    });
    return { avoid, imageSizes };
  }

  #scatterStart(p: Point): void {
    const target = this.activeLayer();
    if (!target) return;
    if (this.ui.scatterSet.length === 0) {
      this.#info('Choose one or more assets in the browser first (click; Ctrl+click adds more).');
      return;
    }
    this.#scatter = {
      layerId: target.layerId,
      points: [p],
      seed: Math.floor(Math.random() * 2 ** 31),
    };
    this.#scatterPreview();
  }

  #scatterMove(p: Point): void {
    const stroke = this.#scatter;
    if (!stroke) return;
    const last = stroke.points.at(-1);
    const minStep = (this.ui.scatterSize * this.session.document.state.cellSizePx) / 6;
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < minStep) return;
    stroke.points.push(p);
    this.#scatterPreview();
  }

  /** Range of the light being placed: the drag distance in cells, or the tool's range for a click. */
  #lightRange(): number {
    const d = this.#lightDrag;
    const cell = this.session.document.state.cellSizePx;
    if (!d) return this.ui.lightStyle.range;
    const dragged = Math.hypot(d.to.x - d.from.x, d.to.y - d.from.y) / cell;
    return dragged >= 0.25
      ? Math.min(100, Math.round(dragged * 100) / 100)
      : this.ui.lightStyle.range;
  }

  #lightInvocation(id: string): Invocation | null {
    const d = this.#lightDrag;
    const layer = this.activeLayer();
    if (!d || !layer) return null;
    const s = this.ui.lightStyle;
    return {
      type: 'light.add',
      params: {
        id,
        layerId: layer.layerId,
        x: d.from.x,
        y: d.from.y,
        range: this.#lightRange(),
        intensity: s.intensity,
        color: s.color,
        texture: s.texture,
      },
    };
  }

  /** Shows the light live while it is placed: the same command on a copy (light map included). */
  #lightPreview(): void {
    const invocation = this.#lightInvocation('light-preview');
    const outcome = invocation
      ? applyInvocation(this.#registry, this.session.document.state, invocation)
      : null;
    this.#shown = outcome?.ok ? outcome.state : null;
    this.#sync();
  }

  #lightUp(): void {
    const invocation = this.#lightInvocation(randomIdGenerator());
    this.#lightDrag = null;
    this.#shown = null;
    if (invocation) this.dispatch(invocation);
    this.#sync();
    this.#drawPreview();
  }

  /** The command that writes the tool's text at the pointer, or null. */
  #textInvocation(id: string): Invocation | null {
    const layerId = this.activeLayer()?.layerId;
    if (!this.#pointer || !layerId || this.ui.textStyle.text.trim() === '') return null;
    const { x, y } = this.#pointer;
    const at = { x: Math.round(x), y: Math.round(y), unit: 'px' };
    return { type: 'text.add', params: { ...this.ui.textStyle, id, layerId, ...at } };
  }

  /** Shows the text at the pointer: the same command on a copy of the map. */
  #textPreview(): void {
    const invocation = this.#textInvocation('text-preview');
    const outcome = invocation
      ? applyInvocation(this.#registry, this.session.document.state, invocation)
      : null;
    this.#shown = outcome?.ok ? outcome.state : null;
    this.#sync();
  }

  #placeText(): void {
    const invocation = this.#textInvocation(randomIdGenerator());
    this.#shown = null;
    if (invocation) this.dispatch(invocation);
    else if (this.activeLayer()) this.#info('Type the text first, then click on the map.');
    this.#sync();
  }

  /** Changes the selected lights (several at once): one undo step. */
  updateSelectedLights(change: Record<string, unknown>): void {
    const lights = this.selected().filter(isLightElement);
    if (lights.length === 0) return;
    const result = this.#run({
      type: 'light.update',
      params: { lights: lights.map((l) => ({ id: l.id, ...change })) },
    });
    if (!result.ok && result.error.code !== 'no_change') this.#error(result.error.message);
  }

  /** Shows the scatter result live: the same command on a copy, without touching the history. */
  #scatterPreview(): void {
    const stroke = this.#scatter;
    if (!stroke) return;
    const outcome = applyInvocation(this.#registry, this.session.document.state, {
      type: 'assets.scatter',
      params: this.#scatterParams(stroke, 'scatter-preview'),
    });
    this.#shown = outcome.ok ? outcome.state : null;
    this.#sync();
  }

  #scatterEnd(): void {
    const stroke = this.#scatter;
    this.#scatter = null;
    const commit = (): void => {
      this.#shown = null;
      if (stroke) {
        const result = this.#run(
          { type: 'assets.scatter', params: this.#scatterParams(stroke, randomIdGenerator()) },
          true,
        );
        if (!result.ok && result.error.code !== 'no_change') this.#error(result.error.message);
      }
      this.#sync();
    };
    // A stroke faster than the images load waits for their sizes, so nothing overlaps.
    const sizes = this.#loadScatterSizes();
    if (sizes) void sizes.then(commit);
    else commit();
  }

  /** Scatters along screen points like a mouse drag (tests and the performance scene). */
  scatterAt(screenPoints: readonly Point[]): void {
    const [first, ...rest] = screenPoints;
    if (!first) return;
    this.#scatterStart(screenToWorld(this.#camera, first));
    for (const q of rest) this.#scatterMove(screenToWorld(this.#camera, q));
    this.#scatterEnd();
  }

  // --- selecting and changing any element -------------------------------------------------

  /** Elements of the shown floor's visible, unlocked layers, top first, with their layer. */
  #floorElements(): { element: Element; layerId: string }[] {
    const floorId = this.activeLayer()?.floorId;
    const floor = this.session.document.state.floors.find((f) => f.id === floorId);
    return (floor?.layers ?? [])
      .filter((l) => l.visible && l.locked !== true)
      .flatMap((l) => l.elements.map((element) => ({ element, layerId: l.id })))
      .reverse();
  }

  /** True if the map point lies on the drawn image of an asset (rotation, scale, mirror). */
  #onAsset(a: AssetElement, p: Point): boolean {
    const map = this.session.document.state;
    const size = this.#view.textures?.sizeOf({ pack: a.pack, path: a.path }) ?? {
      width: 256,
      height: 256,
    };
    const f = assetPixelScale(map.cellSizePx, a.scale);
    const r = (-a.rotation * Math.PI) / 180;
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    const lx = (dx * Math.cos(r) - dy * Math.sin(r)) / f;
    const ly = (dx * Math.sin(r) + dy * Math.cos(r)) / f;
    return Math.abs(lx) <= size.width / 2 && Math.abs(ly) <= size.height / 2;
  }

  /** The topmost element under a screen point: objects, doors, paths, walls, water, rooms. */
  elementAt(screen: Point): Element | undefined {
    const map = this.session.document.state;
    const p = screenToWorld(this.#camera, screen);
    const near = Math.max(0.15 * map.cellSizePx, 6 / this.#camera.zoom);
    const all = this.#floorElements();
    const layerOf = new Map(all.map((x) => [x.element.id, x.layerId]));
    const byLayer = (id: string) =>
      all.filter((x) => x.layerId === layerOf.get(id)).map((x) => x.element);
    const tests: ((e: Element) => boolean)[] = [
      // Lights first: their marker is small and drawn above everything.
      (e) =>
        isLightElement(e) &&
        Math.hypot(p.x - e.x, p.y - e.y) <= Math.max(0.2 * map.cellSizePx, 10 / this.#camera.zoom),
      // Texts lie above all that is drawn.
      (e) =>
        isTextElement(e) &&
        (this.ui.showGmTexts || e.audience === 'all') &&
        pointInArea([{ outer: textCorners(e, map.cellSizePx), holes: [] }], p),
      // Roofs lie above everything else; as outlines only their edge is picked (ADR-0024).
      (e) =>
        isRoofElement(e) &&
        (this.ui.showRoofs && !this.ui.showOutlines
          ? pointInArea([{ outer: e.outline, holes: [] }], p)
          : nearestOnPolyline(e.outline, true, p).offset <= near),
      (e) => isAssetElement(e) && this.#onAsset(e, p),
      (e) => {
        if (!isPortalElement(e)) return false;
        const line = hostLine(
          byLayer(e.id).find((h) => h.id === e.host.element),
          e.host.ring,
        );
        if (!line) return false;
        const c = portalCentre(line, e.at);
        return Math.hypot(p.x - c.x, p.y - c.y) <= Math.max(e.width / 2, near);
      },
      (e) => isPathElement(e) && this.#pathAt(screen)?.id === e.id,
      (e) => isWallElement(e) && nearestOnPolyline(e.points, e.closed, p).offset <= near,
      (e) => isWaterElement(e) && pointInArea(e.polygons, p),
      (e) => isPatternElement(e) && pointInArea(e.polygons, p),
      (e) =>
        isRoomElement(e) &&
        (pointInArea(e.polygons, p) ||
          ringsOfArea(e.polygons).some((r) => nearestOnPolyline(r, true, p).offset <= near)),
    ];
    for (const test of tests) {
      const hit = all.find((x) => test(x.element));
      if (hit) return hit.element;
    }
    return undefined;
  }

  /** The textures the view draws with (tests, measurements). */
  get textures(): TextureCache | undefined {
    return this.#view.textures;
  }

  /** The selected elements (select tool). */
  selected(): Element[] {
    const ids = new Set(this.#selection);
    return this.#floorElements()
      .map((x) => x.element)
      .filter((e) => ids.has(e.id));
  }

  /**
   * Selects elements by ID. `reference`: the one the others align to (Q-157), by default the only
   * one selected.
   */
  select(
    ids: readonly string[],
    reference: string | null = ids.length === 1 ? (ids[0] ?? null) : null,
  ): void {
    this.#reference = reference !== null && ids.includes(reference) ? reference : null;
    this.#selection = [...ids];
    this.ui.selection = [...ids];
    this.#drawPreview();
  }

  /** Corners and rotate handle of a single selected object, in map pixels. */
  #handles(): { asset: AssetElement; corners: Point[]; rotate: Point } | null {
    const [only, more] = this.selected();
    if (!only || more || !isAssetElement(only)) return null;
    const map = this.session.document.state;
    const size = this.#view.textures?.sizeOf({ pack: only.pack, path: only.path }) ?? {
      width: 256,
      height: 256,
    };
    const f = assetPixelScale(map.cellSizePx, only.scale);
    const r = (only.rotation * Math.PI) / 180;
    const at = (u: number, v: number): Point => ({
      x: only.x + u * Math.cos(r) - v * Math.sin(r),
      y: only.y + u * Math.sin(r) + v * Math.cos(r),
    });
    const hw = (size.width * f) / 2;
    const hh = (size.height * f) / 2;
    return {
      asset: only,
      corners: [at(-hw, -hh), at(hw, -hh), at(hw, hh), at(-hw, hh)],
      rotate: at(0, -hh - 24 / this.#camera.zoom),
    };
  }

  #transformHandleAt(screenPoint: Point): 'rotate' | 'scale' | null {
    const h = this.#handles();
    if (!h) return null;
    const near = (q: Point) => {
      const sp = this.toScreen(q);
      return Math.hypot(sp.x - screenPoint.x, sp.y - screenPoint.y) <= 8;
    };
    if (near(h.rotate)) return 'rotate';
    if (h.corners.some(near)) return 'scale';
    return null;
  }

  #selectDown(screen: Point, shift: boolean): void {
    const handle = this.#transformHandleAt(screen);
    const h = this.#handles();
    if (handle && h) {
      const p = screenToWorld(this.#camera, screen);
      const centre = { x: h.asset.x, y: h.asset.y };
      this.#transform = {
        id: h.asset.id,
        mode: handle,
        centre,
        rotation: h.asset.rotation,
        scale: h.asset.scale,
        startAngle: Math.atan2(p.y - centre.y, p.x - centre.x),
        startDistance: Math.max(1, Math.hypot(p.x - centre.x, p.y - centre.y)),
        value: handle === 'rotate' ? h.asset.rotation : h.asset.scale,
      };
      return;
    }
    const hit = this.elementAt(screen);
    if (!hit) {
      const p = screenToWorld(this.#camera, screen);
      this.#box = { from: p, to: p, add: shift };
      if (!shift) this.select([]);
      return;
    }
    if (shift) {
      // Shift adds or removes; the element clicked first stays the reference.
      const ids = this.#selection.includes(hit.id)
        ? this.#selection.filter((id) => id !== hit.id)
        : [...this.#selection, hit.id];
      this.select(ids, this.#reference ?? (this.#selection.length === 0 ? hit.id : null));
    } else if (!this.#selection.includes(hit.id)) {
      this.select([hit.id]);
    }
    // Doors and windows stay in their wall; everything else can be dragged, all together.
    if (this.#selection.includes(hit.id) && translateElement(hit, 0, 0)) {
      const at = this.#toolPoint(screen);
      this.#selectDrag = { from: at, to: at, ids: this.#movableIds() };
    }
  }

  /** The selected elements that can be moved (doors and windows move with their wall). */
  #movableIds(): string[] {
    return this.selected()
      .filter((e) => translateElement(e, 0, 0) !== null)
      .map((e) => e.id);
  }

  #selectMove(screen: Point, snap = false): void {
    const t = this.#transform;
    if (t) {
      const p = screenToWorld(this.#camera, screen);
      if (t.mode === 'rotate') {
        let deg =
          t.rotation +
          ((Math.atan2(p.y - t.centre.y, p.x - t.centre.x) - t.startAngle) * 180) / Math.PI;
        if (snap) deg = Math.round(deg / 15) * 15;
        t.value = Math.round(deg * 10) / 10;
      } else {
        const ratio = Math.hypot(p.x - t.centre.x, p.y - t.centre.y) / t.startDistance;
        t.value = Math.min(20, Math.max(0.05, Math.round(t.scale * ratio * 100) / 100));
      }
      const map = this.session.document.state;
      const field = t.mode === 'rotate' ? 'rotation' : 'scale';
      this.#shown = {
        ...map,
        floors: map.floors.map((f) => ({
          ...f,
          layers: f.layers.map((l) => ({
            ...l,
            elements: l.elements.map((e) => (e.id === t.id ? { ...e, [field]: t.value } : e)),
          })),
        })),
      };
      this.#sync();
      this.#drawPreview();
      return;
    }
    if (this.#box) {
      this.#box.to = screenToWorld(this.#camera, screen);
      this.#drawPreview();
      return;
    }
    const drag = this.#selectDrag;
    if (!drag) return;
    drag.to = this.#toolPoint(screen);
    const dx = drag.to.x - drag.from.x;
    const dy = drag.to.y - drag.from.y;
    const ids = new Set(drag.ids);
    const map = this.session.document.state;
    this.#shown = {
      ...map,
      floors: map.floors.map((f) => ({
        ...f,
        layers: f.layers.map((l) => ({
          ...l,
          elements: l.elements.map((e) => (ids.has(e.id) ? (translateElement(e, dx, dy) ?? e) : e)),
        })),
      })),
    };
    this.#sync();
    this.#drawPreview();
  }

  #selectUp(): void {
    const t = this.#transform;
    if (t) {
      this.#transform = null;
      this.#shown = null;
      this.updateSelectedAssets(t.mode === 'rotate' ? { rotation: t.value } : { scale: t.value });
      this.#sync();
      this.#drawPreview();
      return;
    }
    const box = this.#box;
    if (box) {
      this.#box = null;
      const x0 = Math.min(box.from.x, box.to.x);
      const x1 = Math.max(box.from.x, box.to.x);
      const y0 = Math.min(box.from.y, box.to.y);
      const y1 = Math.max(box.from.y, box.to.y);
      const inside = this.#elementsIn({ x0, y0, x1, y1 });
      const keep = box.add ? this.#selection : [];
      this.select([...new Set([...keep, ...inside])], box.add ? this.#reference : null);
      return;
    }
    const drag = this.#selectDrag;
    this.#selectDrag = null;
    this.#shown = null;
    if (drag) {
      const dx = drag.to.x - drag.from.x;
      const dy = drag.to.y - drag.from.y;
      if (dx !== 0 || dy !== 0) {
        this.#moveBy(drag.ids, dx, dy);
      }
    }
    this.#sync();
    this.#drawPreview();
  }

  /** Moves elements together in one undo step, with the command made for their kind if there is one. */
  #moveBy(ids: readonly string[], dx: number, dy: number): void {
    const known = new Map(this.#floorElements().map((x) => [x.element.id, x.element]));
    const elements = ids.flatMap((id) => {
      const e = known.get(id);
      return e ? [e] : [];
    });
    const [first, more] = elements;
    if (!first) return;
    if (elements.every(isAssetElement))
      this.dispatch({
        type: 'asset.update',
        params: { assets: ids.map((id) => ({ id, dx, dy })) },
      });
    else if (elements.every(isLightElement))
      this.dispatch({
        type: 'light.update',
        params: { lights: ids.map((id) => ({ id, dx, dy })) },
      });
    else if (!more && (isRoomElement(first) || isWallElement(first)))
      this.dispatch({
        type: isRoomElement(first) ? 'room.move' : 'wall.move',
        params: { id: first.id, dx, dy, unit: 'px' },
      });
    else
      this.dispatch({
        type: 'elements.move',
        params: { unit: 'px', moves: ids.map((id) => ({ id, dx, dy })) },
      });
  }

  /**
   * Elements inside a selection box, of every kind the select tool picks: objects, lights and doors
   * by their centre, the others with all their points. A door counts only without its wall, with
   * which it moves and is deleted anyway.
   */
  #elementsIn(box: Box): string[] {
    const within = (p: Point) => p.x >= box.x0 && p.x <= box.x1 && p.y >= box.y0 && p.y <= box.y1;
    const all = this.#floorElements().map((x) => x.element);
    const inside = (e: Element): boolean => {
      if (isTextElement(e)) return (this.ui.showGmTexts || e.audience === 'all') && within(e);
      if (isAssetElement(e) || isLightElement(e)) return within(e);
      if (isWallElement(e) || isPathElement(e)) return e.points.every(within);
      if (isRoofElement(e)) return e.outline.every(within);
      if (isRoomElement(e) || isWaterElement(e) || isPatternElement(e))
        return e.polygons.every((p) => p.outer.every(within));
      return false;
    };
    const ids = new Set(all.filter(inside).map((e) => e.id));
    for (const e of all) {
      if (!isPortalElement(e) || ids.has(e.host.element)) continue;
      const line = hostLine(
        all.find((h) => h.id === e.host.element),
        e.host.ring,
      );
      if (line && within(portalCentre(line, e.at))) ids.add(e.id);
    }
    return all.filter((e) => ids.has(e.id)).map((e) => e.id);
  }

  /** The boxes of the selection if all of it can be aligned (objects and lights), else null. */
  #alignBoxes(): BoxedElement[] | null {
    const cell = this.session.document.state.cellSizePx;
    const boxes: BoxedElement[] = [];
    for (const e of this.selected()) {
      const box = alignBox(e, cell, (a) =>
        this.#view.textures?.sizeOf({ pack: a.pack, path: a.path }),
      );
      if (!box) return null;
      boxes.push(box);
    }
    return boxes;
  }

  /** Selects everything on the floor that looks like the selection (visible, unlocked layers). */
  selectSimilar(): void {
    const models = this.selected();
    if (models.length === 0) return;
    const all = this.#floorElements().map((x) => x.element);
    const ids = similarElements(all, models).map((e) => e.id);
    this.select(ids);
    this.#info(`${String(ids.length)} selected.`);
  }

  /** Aligns the selected objects and lights in one undo step (Q-157). */
  alignSelection(mode: AlignMode): void {
    const boxes = this.#alignBoxes();
    if (!boxes || boxes.length < 2) return;
    const reference = boxes.find((b) => b.id === this.#reference);
    this.#applyMoves(alignMoves(boxes, mode, reference ?? outerBox(boxes)));
  }

  /** Makes the gaps between the selected objects and lights equal, in one undo step. */
  distributeSelection(mode: DistributeMode): void {
    const boxes = this.#alignBoxes();
    if (boxes && boxes.length >= 3) this.#applyMoves(distributeMoves(boxes, mode));
  }

  #applyMoves(moves: readonly ElementMove[]): void {
    if (moves.length > 0)
      this.dispatch({ type: 'elements.move', params: { unit: 'px', moves: [...moves] } });
  }

  /** Deletes the selection as one undo step. */
  deleteSelection(): void {
    const ids = [...this.#selection];
    if (ids.length === 0) return;
    this.#guard(() => {
      this.session.document.transaction('Delete', () => {
        for (const id of ids) {
          // Doors go with their room or wall when that was deleted just before.
          if (!this.selected().some((e) => e.id === id)) continue;
          const result = this.#run({ type: 'element.remove', params: { id } });
          if (!result.ok) throw new Error(result.error.message);
        }
      });
    });
    this.select([]);
  }

  /** Changes the selected objects (several at once): one undo step. */
  updateSelectedAssets(change: Record<string, unknown>, extra: Record<string, unknown> = {}): void {
    const assets = this.selected().filter(isAssetElement);
    if (assets.length === 0) return;
    const result = this.#run({
      type: 'asset.update',
      params: { assets: assets.map((a) => ({ id: a.id, ...change })), ...extra },
    });
    if (!result.ok && result.error.code !== 'no_change') this.#error(result.error.message);
  }

  /**
   * Runs a style command on the selection, which is of one kind: one undo step for all of them.
   * "No change" is not an error.
   */
  changeSelected(type: string, params: Record<string, unknown>): void {
    const elements = this.selected();
    const run = (id: string) => {
      const result = this.#run({ type, params: { id, ...params } });
      if (!result.ok && result.error.code !== 'no_change') throw new Error(result.error.message);
    };
    this.#guard(() => {
      const [first, more] = elements;
      if (first && !more) run(first.id);
      else if (first)
        this.session.document.transaction(this.#registry.commands.get(type)?.title ?? type, () => {
          for (const e of elements) run(e.id);
        });
    });
  }

  /** Copies the selected objects and texts half a cell to the lower right and selects the copies. */
  duplicateSelection(): void {
    const copied = this.selected().filter((e) => isAssetElement(e) || isTextElement(e));
    const target = this.activeLayer();
    if (copied.length === 0 || !target) return;
    const offset = this.session.document.state.cellSizePx / 2;
    const ids: string[] = [];
    this.#guard(() => {
      this.session.document.transaction('Duplicate', () => {
        for (const a of copied) {
          const id = randomIdGenerator();
          const layerId =
            this.#floorElements().find((x) => x.element.id === a.id)?.layerId ?? target.layerId;
          // Every field of the object, also those added later: what is not copied is named here.
          const look = Object.fromEntries(
            Object.entries(a).filter(([key]) => key !== 'id' && key !== 'kind'),
          );
          const result = this.#run({
            type: isTextElement(a) ? 'text.add' : 'asset.place',
            params: {
              ...(isTextElement(a) ? { ...textValues(a), unit: 'px' } : look),
              id,
              layerId,
              x: a.x + offset,
              y: a.y + offset,
            },
          });
          if (!result.ok) throw new Error(result.error.message);
          ids.push(id);
        }
      });
    });
    this.select(ids);
  }

  /** Outline of the selection, the handles of a single object and the selection box. */
  #drawSelection(g: Graphics): void {
    this.#drawOutlines(g);
    const z = this.#camera.zoom;
    if (this.#box) {
      const b = this.#box;
      g.rect(
        Math.min(b.from.x, b.to.x),
        Math.min(b.from.y, b.to.y),
        Math.abs(b.to.x - b.from.x),
        Math.abs(b.to.y - b.from.y),
      )
        .fill({ color: 0x6ad0ff, alpha: 0.08 })
        .stroke({ color: 0x6ad0ff, width: 1, pixelLine: true });
    }
    if (this.#selectDrag) return;
    const h = this.#handles();
    if (!h) return;
    const shown = this.#transform;
    if (shown) return; // the object itself shows the change
    const top = {
      x: (h.corners[0]?.x ?? 0) / 2 + (h.corners[1]?.x ?? 0) / 2,
      y: (h.corners[0]?.y ?? 0) / 2 + (h.corners[1]?.y ?? 0) / 2,
    };
    g.moveTo(top.x, top.y)
      .lineTo(h.rotate.x, h.rotate.y)
      .stroke({ color: 0x6ad0ff, width: 1, pixelLine: true });
    g.circle(h.rotate.x, h.rotate.y, 6 / z)
      .fill({ color: 0x12151b })
      .stroke({ color: 0x6ad0ff, width: 2 / z });
    for (const c of h.corners)
      g.rect(c.x - 5 / z, c.y - 5 / z, 10 / z, 10 / z)
        .fill({ color: 0x12151b })
        .stroke({ color: 0x6ad0ff, width: 2 / z });
  }

  /** A selected light: its reach (range) and a ring around its marker. */
  #lightOutline(
    g: Graphics,
    light: LightElement,
    cellSizePx: number,
    color: number,
    width: number,
  ): void {
    g.circle(light.x, light.y, light.range * cellSizePx).stroke({ color, width, alpha: 0.6 });
    g.circle(light.x, light.y, 0.22 * cellSizePx).stroke({ color, width });
  }

  #drawOutlines(g: Graphics): void {
    const map = this.#shown ?? this.session.document.state;
    const ids = new Set(this.#selection);
    const width = 2 / this.#camera.zoom;
    const elements = map.floors.flatMap((f) => f.layers).flatMap((l) => l.elements);
    // With several to align, the one the others go to stands out (Q-157).
    const marked = this.#selection.length > 1 && this.#alignBoxes() ? this.#reference : null;
    for (const e of elements) {
      if (!ids.has(e.id)) continue;
      const color = e.id === marked ? REFERENCE_COLOR : SELECTION_COLOR;
      if (isAssetElement(e)) {
        const size = this.#view.textures?.sizeOf({ pack: e.pack, path: e.path }) ?? {
          width: 256,
          height: 256,
        };
        const f = assetPixelScale(map.cellSizePx, e.scale);
        const r = (e.rotation * Math.PI) / 180;
        const corners = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([u = 0, v = 0]) => {
          const x = (u * size.width * f) / 2;
          const y = (v * size.height * f) / 2;
          return [e.x + x * Math.cos(r) - y * Math.sin(r), e.y + x * Math.sin(r) + y * Math.cos(r)];
        });
        g.poly(corners.flat()).stroke({ color, width });
      } else if (isTextElement(e)) {
        g.poly(textCorners(e, map.cellSizePx).flatMap((q) => [q.x, q.y])).stroke({ color, width });
      } else if (isLightElement(e)) {
        this.#lightOutline(g, e, map.cellSizePx, color, width);
      } else if (isRoofElement(e)) {
        g.poly(e.outline.flatMap((q) => [q.x, q.y])).stroke({ color, width });
      } else if (isRoomElement(e) || isWaterElement(e) || isPatternElement(e)) {
        for (const ring of ringsOfArea(e.polygons))
          g.poly(ring.flatMap((q) => [q.x, q.y])).stroke({ color, width });
      } else if (isWallElement(e) || isPathElement(e)) {
        const [first, ...rest] = e.points;
        if (!first) continue;
        g.moveTo(first.x, first.y);
        for (const q of rest) g.lineTo(q.x, q.y);
        if (e.closed) g.closePath();
        g.stroke({ color, width });
      } else if (isPortalElement(e)) {
        const host = elements.find((h) => h.id === e.host.element);
        const line = hostLine(host, e.host.ring);
        if (!line) continue;
        const c = portalCentre(line, e.at);
        g.circle(c.x, c.y, e.width / 2).stroke({ color, width });
      }
    }
  }

  // --- picker -----------------------------------------------------------------------------

  /** The picked object's values without its place; every click places a copy (Q-155). */
  #stamp: Record<string, unknown> | null = null;

  /** Takes over the look of the element under the pointer and switches to its tool. */
  #pickAt(screen: Point): void {
    const e = this.elementAt(screen);
    if (!e) {
      this.#info('Nothing to pick here.');
      return;
    }
    const ui = this.ui;
    const cell = this.session.document.state.cellSizePx;
    if (isAssetElement(e)) {
      this.#stamp = Object.fromEntries(
        Object.entries(e).filter(([key]) => !['id', 'kind', 'x', 'y'].includes(key)),
      );
      ui.stamping = true;
      this.#pointer = this.#toolPoint(screen);
      this.#stampPreview();
    } else if (isRoomElement(e)) {
      ui.wallStyle = e.wall;
      ui.floorStyle = e.floor;
      this.#takeColors({ wall: e.wallColor, floor: e.floorColor });
      this.setTool('room');
    } else if (isWallElement(e)) {
      ui.wallStyle = e.wall;
      this.#takeColors({ wall: e.color });
      this.setTool('wall');
    } else if (isPathElement(e)) {
      ui.pathStyle = e.texture;
      ui.pathFadeStart = (e.fadeStart ?? 0) / cell;
      ui.pathFadeEnd = (e.fadeEnd ?? 0) / cell;
      ui.pathSoftEdge = e.softEdge ?? 0;
      ui.pathTaperStart = (e.taperStart ?? 0) / cell;
      ui.pathTaperEnd = (e.taperEnd ?? 0) / cell;
      ui.pathSmoothness = e.smoothness ?? 1;
      ui.pathFlip = e.flip === true;
      ui.pathOffset = e.offset ?? 0;
      this.#takeColors({ path: e.color });
      this.setTool('path');
    } else if (isPatternElement(e)) {
      ui.patternStyle = e.texture;
      ui.floorErase = false;
      ui.patternEdge = e.edge ?? null;
      this.#takeColors({ pattern: e.color });
      this.setTool('floor');
    } else if (isPortalElement(e)) {
      if (e.portal === 'window') ui.windowStyle = e.texture;
      else ui.doorStyle = e.texture;
      this.#takeColors({ [e.portal === 'window' ? 'window' : 'door']: e.color });
      this.setTool(e.portal === 'window' ? 'window' : 'door');
    } else if (isLightElement(e)) {
      ui.lightStyle = {
        range: e.range,
        intensity: e.intensity,
        color: e.color,
        texture: e.texture,
      };
      this.setTool('light');
    } else if (isTextElement(e)) {
      ui.textStyle = textValues(e);
      this.setTool('text');
    } else if (isRoofElement(e)) {
      ui.roofForm = e.form;
      ui.roofStyle = e.style;
      ui.roofPitch = e.pitch;
      this.setTool('roof');
    } else if (isWaterElement(e)) {
      ui.waterCut = false;
      this.setTool('water');
    }
  }

  /** New elements of these kinds take the picked colours; undefined: the plain texture. */
  #takeColors(colors: Partial<Record<ColorSlot, SurfaceColor | undefined>>): void {
    const all = { ...this.ui.newColors, ...colors };
    this.ui.newColors = Object.fromEntries(
      Object.entries(all).filter(([, color]) => color !== undefined),
    );
  }

  /** The command that places the picked object at the pointer, or null. */
  #stampInvocation(id: string): Invocation | null {
    const layerId = this.activeLayer()?.layerId;
    if (!this.#stamp || !this.#pointer || !layerId) return null;
    const { x, y } = this.#pointer;
    return {
      type: 'asset.place',
      params: { ...this.#stamp, id, layerId, x: Math.round(x), y: Math.round(y) },
    };
  }

  /** Shows the picked object at the pointer: the same command on a copy of the map. */
  #stampPreview(): void {
    const invocation = this.#stampInvocation('stamp-preview');
    const outcome = invocation
      ? applyInvocation(this.#registry, this.session.document.state, invocation)
      : null;
    this.#shown = outcome?.ok ? outcome.state : null;
    this.#sync();
  }

  #placeStamp(): void {
    const invocation = this.#stampInvocation(randomIdGenerator());
    this.#shown = null;
    if (invocation) this.dispatch(invocation);
    this.#stampPreview();
  }

  /** Drops the picked object; the picker stays active. */
  #endStamp(): void {
    this.#stamp = null;
    this.ui.stamping = false;
    this.#shown = null;
    this.#sync();
  }

  // --- editing paths ----------------------------------------------------------------------

  /** Paths of the shown floor's unlocked layers, top layer first. */
  #floorPaths(): PathElement[] {
    const floorId = this.activeLayer()?.floorId;
    const floor = this.session.document.state.floors.find((f) => f.id === floorId);
    return (floor?.layers ?? [])
      .filter((l) => l.visible && l.locked !== true)
      .flatMap((l) => l.elements)
      .filter(isPathElement)
      .reverse();
  }

  /** The path whose drawn curve is under the screen point (within its half width, at least 8 px). */
  #pathAt(screen: Point): PathElement | undefined {
    const map = this.session.document.state;
    const p = screenToWorld(this.#camera, screen);
    return this.#floorPaths().find((path) => {
      const line = pathCurve(
        path.points,
        path.closed,
        curveTolerancePx(map.cellSizePx),
        path.smoothness,
      );
      const half = Math.max((path.width ?? 96 * (map.cellSizePx / 256)) / 2, 8 / this.#camera.zoom);
      return line.length > 1 && nearestOnPolyline(line, path.closed, p).offset <= half;
    });
  }

  /** Index of the selected path's control point under the screen point. */
  #handleAt(screen: Point): number | null {
    const path = this.#floorPaths().find((q) => q.id === this.#editedPathId());
    if (!path) return null;
    const i = path.points.findIndex((q) => {
      const s = this.toScreen(q);
      return Math.hypot(s.x - screen.x, s.y - screen.y) <= 8;
    });
    return i >= 0 ? i : null;
  }

  /** Where a double click on the selected path's control polygon inserts a point. */
  #segmentAt(screen: Point): { index: number; at: Point } | null {
    const path = this.#floorPaths().find((q) => q.id === this.#editedPathId());
    if (!path) return null;
    const pts = path.points.map((q) => this.toScreen(q));
    const count = path.closed ? pts.length : pts.length - 1;
    for (let i = 0; i < count; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if (!a || !b) continue;
      const near = nearestOnPolyline([a, b], false, screen);
      if (near.offset <= 8) return { index: i + 1, at: screenToWorld(this.#camera, near.point) };
    }
    return null;
  }

  /** Changes the selected path (texture from the toolbar, points from editing): one undo step. */
  updateSelectedPath(change: {
    points?: Point[];
    texture?: TextureRef;
    fadeStart?: number;
    fadeEnd?: number;
    softEdge?: number;
    taperStart?: number;
    taperEnd?: number;
    smoothness?: number;
    flip?: boolean;
    offset?: number;
    reverse?: true;
  }): void {
    const id = this.#editedPathId();
    if (!id) return;
    const result = this.#run({
      type: 'path.update',
      params: { id, unit: 'px', ...change },
    });
    if (!result.ok && result.error.code !== 'no_change') this.#error(result.error.message);
  }

  /** The selected path's ID (toolbar). */
  get selectedPath(): string | null {
    return this.#pathSel;
  }

  /**
   * The path whose points are being edited: the path tool's selected path, or a single path
   * selected with the select tool (UI-17: selecting a path starts editing it).
   */
  #editedPathId(): string | null {
    if (this.ui.tool === 'path') return this.#pathSel;
    if (this.ui.tool !== 'select' || this.#selection.length !== 1) return null;
    const [only] = this.selected();
    return only && isPathElement(only) ? only.id : null;
  }

  /** Path tool pointer down. Returns true when it handled the click (editing, not drawing). */
  #pathDown(screen: Point, button: number, clicks: number): boolean {
    if (this.#tools.busy) return false;
    if (this.#pathEditDown(screen, button, clicks)) return true;
    if (button !== 0) return false;
    // A single click on the selected path's control polygon keeps it selected.
    if (this.#pathSel && this.#segmentAt(screen)) return true;
    const hit = this.#pathAt(screen);
    if (hit) {
      this.#pathSel = hit.id;
      this.ui.selectedPath = hit.id;
      this.#drawPreview();
      return true;
    }
    if (this.#pathSel) {
      this.#pathSel = null;
      this.ui.selectedPath = null;
      this.#drawPreview();
      return true;
    }
    return false;
  }

  /**
   * Editing the points of the edited path (path tool, or a path selected with the select tool):
   * extending beyond an end, dragging or removing a point, a double click inserting one. Returns
   * true when the click was such an edit.
   */
  #pathEditDown(screen: Point, button: number, clicks: number): boolean {
    // Extending beyond an end (UI-15): clicks add points, a double click or Enter finishes.
    if (this.#pathExtend) {
      if (button === 2) this.cancelPathExtend();
      else if (button === 0) {
        if (clicks >= 2) this.finishPathExtend();
        else this.#pathExtend.points.push(this.#toolPoint(screen));
      }
      this.#drawPreview();
      return true;
    }
    const handle = this.#handleAt(screen);
    const path = this.#floorPaths().find((q) => q.id === this.#editedPathId());
    if (path && handle !== null) {
      if (button === 2) {
        const points = path.points.filter((_, i) => i !== handle);
        if (points.length >= (path.closed ? 3 : 2)) this.updateSelectedPath({ points });
        else this.#info('A path needs at least ' + (path.closed ? 'three' : 'two') + ' points.');
      } else {
        this.#pathDrag = { id: path.id, index: handle, points: [...path.points] };
      }
      this.#drawPreview();
      return true;
    }
    if (button !== 0 || clicks < 2 || !path) return false;
    const segment = this.#segmentAt(screen);
    if (!segment) return false;
    const points = [...path.points];
    points.splice(segment.index, 0, segment.at);
    this.updateSelectedPath({ points });
    this.#drawPreview();
    return true;
  }

  /** Moves the dragged control point and shows the path live. */
  #pathMove(screen: Point): void {
    const drag = this.#pathDrag;
    if (!drag) return;
    drag.points[drag.index] = this.#toolPoint(screen);
    const map = this.session.document.state;
    this.#shown = {
      ...map,
      floors: map.floors.map((f) => ({
        ...f,
        layers: f.layers.map((l) => ({
          ...l,
          elements: l.elements.map((e) =>
            e.id === drag.id && isPathElement(e) ? { ...e, points: [...drag.points] } : e,
          ),
        })),
      })),
    };
    this.#sync();
    this.#drawPreview();
  }

  #pathUp(): void {
    const drag = this.#pathDrag;
    this.#pathDrag = null;
    this.#shown = null;
    if (drag) {
      const path = this.#floorPaths().find((q) => q.id === drag.id);
      const moved = !path || JSON.stringify(drag.points) !== JSON.stringify(path.points);
      if (moved) this.updateSelectedPath({ points: drag.points });
      else if (!path.closed && (drag.index === 0 || drag.index === path.points.length - 1)) {
        // A click on an end point without moving it: extend the path from there (UI-15).
        this.#pathExtend = { id: path.id, atStart: drag.index === 0, points: [] };
        this.#info(
          'Click to add points beyond this end; Enter or a double click finishes, Backspace removes the last point, Escape cancels.',
        );
      }
    }
    this.#sync();
    this.#drawPreview();
  }

  /** Whether the selected path is being extended (UI-15). */
  get extendingPath(): boolean {
    return this.#pathExtend !== null;
  }

  /** Ends extending the selected path: the new points become one undo step. */
  finishPathExtend(): void {
    const ext = this.#pathExtend;
    this.#pathExtend = null;
    this.#pathCursor = null;
    const path = this.#floorPaths().find((q) => q.id === ext?.id);
    if (ext && path && ext.points.length > 0)
      this.updateSelectedPath({
        points: ext.atStart
          ? [...[...ext.points].reverse(), ...path.points]
          : [...path.points, ...ext.points],
      });
    this.#drawPreview();
  }

  cancelPathExtend(): void {
    this.#pathExtend = null;
    this.#pathCursor = null;
    this.#drawPreview();
  }

  // --- doors, windows, moving --------------------------------------------------------------

  /** Width of a portal texture along the wall, in map pixels. */
  async portalWidth(texture: TextureRef): Promise<number> {
    const s = this.session.document.state.cellSizePx / 256;
    if ('builtin' in texture) return (findBuiltin(texture.builtin)?.width ?? 256) * s;
    const bytes = await this.packs.loadBytes(texture.pack, texture.path);
    const size = bytes ? readImageSize(bytes) : null;
    return (size?.width ?? 256) * s;
  }

  /** The active layer's element list. */
  #layerElements(): readonly Element[] {
    const target = this.activeLayer();
    const map = this.session.document.state;
    return (
      map.floors.flatMap((f) => f.layers).find((l) => l.id === target?.layerId)?.elements ?? []
    );
  }

  /** Nearest wall position for a portal of `width` near a screen point (snapped along the wall). */
  #portalTarget(
    screen: Point,
    width: number,
  ): {
    points: readonly Point[];
    closed: boolean;
    at: number;
    width: number;
    centre: Point;
  } | null {
    const target = this.activeLayer();
    const map = this.session.document.state;
    const layer = map.floors.flatMap((f) => f.layers).find((l) => l.id === target?.layerId);
    if (!layer) return null;
    const world = screenToWorld(this.#camera, screen);
    const host = nearestHost(layer, world);
    if (!host || host.offset > 0.75 * map.cellSizePx) return null;
    const step = map.cellSizePx / 2;
    const at = this.ui.snap ? Math.round(host.at / step) * step : host.at;
    const centre = pointAtDistance(host.line.points, host.line.closed, at).point;
    return { points: host.line.points, closed: host.line.closed, at, width, centre };
  }

  async #placePortalAt(screen: Point): Promise<void> {
    const kind = this.ui.tool === 'window' ? 'window' : 'door';
    const texture = kind === 'window' ? this.ui.windowStyle : this.ui.doorStyle;
    await this.placePortal(screen, texture, kind, this.ui.newColors[kind]);
  }

  /** Places a door or window from a texture at a screen point (tools and asset drops). */
  async placePortal(
    screen: Point,
    texture: TextureRef,
    kind: 'door' | 'window',
    color?: SurfaceColor,
  ): Promise<boolean> {
    const width = await this.portalWidth(texture);
    const target = this.#portalTarget(screen, width);
    const layerId = this.activeLayer()?.layerId;
    if (!target || !layerId) {
      this.#info('Move the pointer onto a wall to place a door or window.');
      return false;
    }
    return this.dispatch({
      type: kind === 'window' ? 'window.place' : 'door.place',
      params: {
        layerId,
        unit: 'px',
        near: target.centre,
        texture,
        width,
        ...(color && { color }),
      },
    });
  }

  /** The room or free wall under a screen point on the active layer (walls first, then rooms). */
  #hostAt(screen: Point): { id: string; kind: 'room' | 'wall' } | null {
    const world = screenToWorld(this.#camera, screen);
    const near = 0.3 * this.session.document.state.cellSizePx;
    const elements = [...this.#layerElements()].reverse();
    for (const e of elements) {
      if (isWallElement(e) && nearestOnPolyline(e.points, e.closed, world).offset <= near) {
        return { id: e.id, kind: 'wall' };
      }
    }
    for (const e of elements) {
      if (isRoomElement(e) && pointInArea(e.polygons, world)) return { id: e.id, kind: 'room' };
    }
    return null;
  }

  /** The door or window under a screen point on the active layer. */
  portalAt(screen: Point): string | null {
    const world = screenToWorld(this.#camera, screen);
    const elements = this.#layerElements();
    for (const e of elements) {
      if (!isPortalElement(e)) continue;
      const line = hostLine(
        elements.find((h) => h.id === e.host.element),
        e.host.ring,
      );
      if (!line) continue;
      const c = portalCentre(line, e.at);
      if (Math.hypot(world.x - c.x, world.y - c.y) <= e.width / 2) return e.id;
    }
    return null;
  }

  #runTool(command: Invocation | null): void {
    const fill = this.ui.roomFill;
    if (command?.type === 'room.add' && fill) this.#addRoomWithFill(command, fill);
    // Cutting a room also cuts the floor patterns there, e.g. a fill (P11-06, Q-079).
    else if (command?.type === 'room.subtract') this.#cutWithPatterns(command);
    // A wall started or ended at a free wall's end continues that wall (UI-7).
    else if (command) this.dispatch(continueWall(this.session.document.state, command));
    this.#drawPreview();
  }

  /**
   * The cut tool: cuts the shape out of the rooms and out of the floor patterns of the layer, in
   * one undo step (P11-06). Nothing to cut in one of them is fine; nothing in both says why.
   */
  #cutWithPatterns(cut: Invocation): void {
    const p = cut.params as { layerId: string; unit: string; shape: unknown };
    const steps: Invocation[] = [
      cut,
      { type: 'pattern.subtract', params: { layerId: p.layerId, unit: p.unit, shape: p.shape } },
    ];
    // Filled in by the transaction below (a closure, so kept in an object).
    const outcome = { changed: false, nothing: '' };
    try {
      this.session.document.transaction('Cut out of rooms', () => {
        for (const step of steps) {
          const result = this.#run(step);
          if (result.ok) outcome.changed = true;
          // "Nothing there to cut" from one of the two is fine as long as the other cut something.
          else if (result.error.code === 'not_found' || result.error.code === 'no_change')
            outcome.nothing ||= result.error.message;
          else throw new Error(result.error.message);
        }
      });
    } catch (error) {
      this.#error(error instanceof Error ? error.message : String(error));
      return;
    }
    if (!outcome.changed) this.#error(outcome.nothing);
  }

  /**
   * The room tool with a pattern fill (UI-5): the room and a floor area of the pattern in its
   * shape, in one undo step.
   */
  #addRoomWithFill(room: Invocation, fill: TextureRef): void {
    const p = room.params as { layerId: string; unit: string; shape: unknown };
    try {
      this.session.document.transaction('Add room with floor pattern', () => {
        for (const invocation of [
          room,
          {
            type: 'pattern.add',
            params: { layerId: p.layerId, unit: p.unit, shape: p.shape, texture: fill },
          },
        ]) {
          const result = this.#run(invocation);
          if (!result.ok) throw new Error(result.error.message);
        }
      });
    } catch (error) {
      this.#error(error instanceof Error ? error.message : String(error));
    }
  }

  #drawPreview(): void {
    const g = this.#preview;
    g.clear();
    this.#drawTracingPick(g);
    if (this.ui.tool === 'select') this.#drawSelection(g);
    const editedPath = this.#editedPathId();
    if (editedPath) {
      const path = this.#pathDrag
        ? {
            points: this.#pathDrag.points,
            closed: this.#floorPaths().find((q) => q.id === editedPath)?.closed ?? false,
          }
        : this.#floorPaths().find((q) => q.id === editedPath);
      if (path) {
        const [first, ...rest] = path.points;
        if (first) {
          g.moveTo(first.x, first.y);
          for (const q of rest) g.lineTo(q.x, q.y);
          if (path.closed) g.closePath();
          g.stroke({ color: 0xf0c46a, width: 1, pixelLine: true, alpha: 0.6 });
        }
        for (const q of path.points)
          g.circle(q.x, q.y, 6 / this.#camera.zoom)
            .fill({ color: 0x12151b })
            .stroke({ color: 0xf0c46a, width: 2 / this.#camera.zoom });
        // Extending beyond an end (UI-15): the new points and the line to the pointer.
        const ext = this.#pathExtend;
        const end = ext ? (ext.atStart ? path.points[0] : path.points.at(-1)) : undefined;
        if (ext && end) {
          const line = [end, ...ext.points, ...(this.#pathCursor ? [this.#pathCursor] : [])];
          const [a, ...more] = line;
          if (a && more.length > 0) {
            g.moveTo(a.x, a.y);
            for (const q of more) g.lineTo(q.x, q.y);
            g.stroke({ color: 0xf0c46a, width: 2 / this.#camera.zoom, alpha: 0.9 });
          }
          for (const q of ext.points)
            g.circle(q.x, q.y, 5 / this.#camera.zoom).fill({ color: 0xf0c46a });
        }
      }
    }
    if (this.ui.tool === 'scatter' && this.#pointer) {
      const r = (this.ui.scatterSize * this.session.document.state.cellSizePx) / 2;
      g.circle(this.#pointer.x, this.#pointer.y, r).stroke({
        color: 0x9ad06a,
        width: 1.5 / this.#camera.zoom,
        alpha: 0.9,
      });
      return;
    }
    if (this.ui.tool === 'light') {
      const centre = this.#lightDrag?.from ?? this.#pointer;
      if (centre) {
        const r = this.#lightRange() * this.session.document.state.cellSizePx;
        g.circle(centre.x, centre.y, r).stroke({
          color: 0xf0c46a,
          width: 1.5 / this.#camera.zoom,
          alpha: 0.9,
        });
      }
      return;
    }
    if ((this.ui.tool === 'terrain' || this.ui.tool === 'mood') && this.#pointer) {
      const mood = this.ui.tool === 'mood';
      const size = mood ? this.ui.moodSize : this.ui.brushSize;
      const softness = mood ? this.ui.moodSoftness : this.ui.brushSoftness;
      const r = (size * this.session.document.state.cellSizePx) / 2;
      g.circle(this.#pointer.x, this.#pointer.y, r)
        .stroke({ color: 0xf0c46a, width: 1.5 / this.#camera.zoom, alpha: 0.9 })
        .circle(this.#pointer.x, this.#pointer.y, r * (1 - softness))
        .stroke({ color: 0xf0c46a, width: 1 / this.#camera.zoom, alpha: 0.4 });
      return;
    }
    if (this.#portalHover) {
      const h = this.#portalHover;
      const a = pointAtDistance(h.points, h.closed, h.at - h.width / 2).point;
      const b = pointAtDistance(h.points, h.closed, h.at + h.width / 2).point;
      g.moveTo(a.x, a.y)
        .lineTo(b.x, b.y)
        .stroke({ color: 0xf0c46a, width: 6 / this.#camera.zoom, alpha: 0.9 });
      return;
    }
    if (this.#moveDrag) {
      const d = this.#moveDrag;
      const dx = d.to.x - d.from.x;
      const dy = d.to.y - d.from.y;
      const element = this.#layerElements().find((e) => e.id === d.id);
      const isRoom = element !== undefined && isRoomElement(element);
      const outlines =
        element && isRoomElement(element)
          ? element.polygons.map((p) => p.outer)
          : element && isWallElement(element)
            ? [element.points]
            : [];
      for (const ring of outlines) {
        const first = ring[0];
        if (!first) continue;
        g.moveTo(first.x + dx, first.y + dy);
        for (const p of ring.slice(1)) g.lineTo(p.x + dx, p.y + dy);
        if (isRoom) g.closePath();
      }
      g.stroke({ color: 0xf0c46a, width: 2, pixelLine: true });
      return;
    }
    const preview = this.#tools.preview(this.#toolContext());
    if (!preview) return;
    const color =
      this.ui.tool === 'subtract' ||
      (this.ui.tool === 'water' && this.ui.waterCut) ||
      (this.ui.tool === 'floor' && this.ui.floorErase) ||
      (this.ui.tool === 'opening' && this.ui.openingClose)
        ? 0xe07a7a
        : this.ui.tool === 'water'
          ? 0x6ad0d8
          : 0xf0c46a;
    if (preview.kind === 'box') {
      let w = preview.to.x - preview.from.x;
      let h = preview.to.y - preview.from.y;
      if (preview.circle) {
        const size = Math.max(Math.abs(w), Math.abs(h));
        w = Math.sign(w || 1) * size;
        h = Math.sign(h || 1) * size;
      }
      const x = Math.min(preview.from.x, preview.from.x + w);
      const y = Math.min(preview.from.y, preview.from.y + h);
      if (preview.shape === 'ellipse')
        g.ellipse(x + Math.abs(w) / 2, y + Math.abs(h) / 2, Math.abs(w) / 2, Math.abs(h) / 2);
      else g.rect(x, y, Math.abs(w), Math.abs(h));
      g.fill({ color, alpha: 0.15 }).stroke({ color, width: 2, pixelLine: true });
      return;
    }
    const raw = preview.cursor ? [...preview.points, preview.cursor] : [...preview.points];
    const map = this.session.document.state;
    const pts = preview.path
      ? pathCurve(raw, false, curveTolerancePx(map.cellSizePx), this.ui.pathSmoothness)
      : raw;
    const first = pts[0];
    if (!first) return;
    if (preview.path) {
      // The control polygon, faint, under the smoothed path.
      g.moveTo(raw[0]?.x ?? first.x, raw[0]?.y ?? first.y);
      for (const p of raw.slice(1)) g.lineTo(p.x, p.y);
      g.stroke({ color, width: 1, pixelLine: true, alpha: 0.35 });
    }
    g.moveTo(first.x, first.y);
    for (const p of pts.slice(1)) g.lineTo(p.x, p.y);
    if (preview.closedLoop && pts.length > 2) g.closePath().fill({ color, alpha: 0.12 });
    g.stroke({ color, width: 2, pixelLine: true });
    for (const p of preview.points) g.circle(p.x, p.y, 4 / this.#camera.zoom).fill({ color });
  }

  // --- files ------------------------------------------------------------------------------

  /**
   * Whether the open map may be replaced or closed: asks when it has unsaved changes, with the
   * choice to save it first (UI-29).
   */
  mayLeaveMap(): Promise<boolean> {
    return unsaved.mayLeave({
      what: 'map',
      name: this.session.document.state.name,
      dirty: () => this.session.document.history.isDirty,
      save: () => this.save(),
    });
  }

  async newMap(options: Partial<NewMapOptions> = {}): Promise<void> {
    if (!(await this.mayLeaveMap())) return;
    // New maps start with the size and cell size from the settings (P11-02).
    const result = this.session.createMap({ ...this.ui.settings.newMap, ...options }, true);
    if (!result.ok) this.#error(result.error.message);
  }

  async open(): Promise<void> {
    if (!(await this.mayLeaveMap())) return;
    const path = await chooseFileToOpen();
    if (path === null) return;
    const result = await this.session.open(path, true);
    if (!result.ok) this.#error(result.error.message);
    else this.#opened(result.migratedFrom);
  }

  #opened(migratedFrom: number | null): void {
    if (migratedFrom !== null)
      this.#info(`Upgraded from file format ${migratedFrom}. Saving writes the current format.`);
  }

  // --- recent maps (Q-179) -----------------------------------------------------------------

  /** Opens a map of the list. One that cannot be read can be taken off the list. */
  async openRecent(path: string): Promise<void> {
    if (!(await this.mayLeaveMap())) return;
    const result = await this.session.open(path, true);
    if (result.ok) this.#opened(result.migratedFrom);
    else if (result.error.code !== 'file_error') this.#error(result.error.message);
    else if (await confirmForget(recentLabel(path).name, result.error.message)) {
      const recentMaps = this.ui.settings.recentMaps.filter((p) => p !== path);
      await this.saveSettings({ ...this.ui.settings, recentMaps });
    }
  }

  async clearRecent(): Promise<void> {
    await this.saveSettings({ ...this.ui.settings, recentMaps: [] });
  }

  /** The open map's file goes on top of the list, whoever opened or saved it (Claude too). */
  #rememberMap(path: string): void {
    if (this.hidden) return; // renders maps for Claude, nobody works in it
    const { settings } = this.ui;
    if (settings.recentMaps[0] === path) return;
    const next = { ...settings, recentMaps: addRecent(settings.recentMaps, path) };
    // Before the settings are read (a map opened at the very start) nothing may be written.
    if (this.#settingsHost) void this.saveSettings(next);
    else this.ui.settings = next;
  }

  async save(): Promise<void> {
    if (this.session.path === null) {
      await this.saveAs();
      return;
    }
    const result = await this.session.save();
    if (!result.ok) this.#error(result.error.message);
    else this.#saved();
  }

  async saveAs(): Promise<void> {
    const path = await chooseFileToSave(this.session.document.state.name);
    if (path === null) return;
    const result = await this.session.save(path);
    if (!result.ok) this.#error(result.error.message);
    else this.#saved();
  }

  /** How long the note after saving stays (UI-22). */
  static readonly SAVED_NOTE_MS = 3000;
  #savedNotes = 0;

  /** A short note at the bottom after saving (UI-22); it goes by itself unless replaced. */
  #saved(): void {
    const text = `Saved to ${this.session.path ?? 'the map file'}.`;
    this.#info(text);
    const note = ++this.#savedNotes;
    setTimeout(() => {
      if (note === this.#savedNotes && this.ui.message?.text === text) this.ui.message = null;
    }, EditorController.SAVED_NOTE_MS);
  }

  // --- settings (P11-02) -------------------------------------------------------------------

  #settingsHost: SettingsHost | null = null;
  #recoveryStore: RecoveryStore | null = null;
  /** Autosave interval forced for tests (browser build `?autosave=<seconds>`). */
  #autosaveOverrideMs: number | null = null;

  /** Loads the settings and applies them: grid and snap at start, autosave. */
  async loadSettings(
    host: SettingsHost,
    store: RecoveryStore,
    autosaveOverrideMs: number | null = null,
  ): Promise<void> {
    this.#settingsHost = host;
    this.#recoveryStore = store;
    this.#autosaveOverrideMs = autosaveOverrideMs;
    const early = [...this.ui.settings.recentMaps];
    try {
      this.ui.settings = parseSettings(await host.load());
    } catch (error) {
      this.#error(
        `Cannot read the settings: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (early.length > 0)
      await this.saveSettings({
        ...this.ui.settings,
        recentMaps: early.reduceRight(addRecent, this.ui.settings.recentMaps),
      });
    savedGradients.connect(this.ui.settings.gradients, (gradients) =>
      this.saveSettings({ ...this.ui.settings, gradients }),
    );
    this.ui.gridVisible = this.ui.settings.gridAtStart;
    this.ui.snap = this.ui.settings.snapAtStart;
    this.#applyAutosave();
    this.#sync();
  }

  /** Stores new settings; autosave follows at once, grid and snap apply at the next start. */
  async saveSettings(next: AppSettings): Promise<boolean> {
    const settings = parseSettings(next);
    try {
      await this.#settingsHost?.save(settings);
    } catch (error) {
      this.#error(
        `Cannot save the settings: ${error instanceof Error ? error.message : String(error)}`,
      );
      return false;
    }
    this.ui.settings = settings;
    this.#applyAutosave();
    return true;
  }

  #applyAutosave(): void {
    if (!this.#recoveryStore) return;
    const minutes = this.ui.settings.autosaveMinutes;
    this.startAutosave(
      this.#recoveryStore,
      this.#autosaveOverrideMs ?? (minutes > 0 ? minutes * 60_000 : null),
    );
  }

  // --- autosave and recovery (P11-03) ------------------------------------------------------

  #autosaver: Autosaver | null = null;
  #autosaveTimer: ReturnType<typeof setInterval> | null = null;
  #mapId = '';

  /** Writes a recovery copy of unsaved work every `intervalMs`; null stops it. */
  startAutosave(store: RecoveryStore, intervalMs: number | null): void {
    if (this.#autosaveTimer !== null) clearInterval(this.#autosaveTimer);
    this.#autosaveTimer = null;
    this.#autosaver = new Autosaver(store);
    this.#mapId = this.session.document.state.id;
    if (intervalMs !== null)
      this.#autosaveTimer = setInterval(() => {
        void this.autosaveNow();
      }, intervalMs);
  }

  /** One autosave step now (the timer, and tests). */
  async autosaveNow(): Promise<boolean> {
    const saver = this.#autosaver;
    if (!saver) return false;
    const { document } = this.session;
    try {
      return await saver.tick({
        map: document.state,
        path: this.session.path,
        dirty: document.history.isDirty,
      });
    } catch (error) {
      this.#error(`Autosave failed: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }

  /** Shows an information line to the user (start-up notices). */
  notice(text: string): void {
    this.#info(text);
  }

  /** The user discarded the open map's unsaved changes (closing the app): its copy goes. */
  async discardRecovery(): Promise<void> {
    await this.#autosaver?.forget(this.session.document.state.id);
  }

  /** Keeps recovery files in step: a saved map, or one left after discarding, loses its copy. */
  #recoveryFollows(reason: string): void {
    const saver = this.#autosaver;
    if (!saver) return;
    const id = this.session.document.state.id;
    if (reason === 'saved') void saver.forget(id);
    if (reason === 'replace' && id !== this.#mapId) void saver.forget(this.#mapId);
    this.#mapId = id;
  }

  /**
   * Offers unsaved work found after a crash, newest first (Q-076). Restored work keeps its file and
   * stays marked as unsaved; discarded work is deleted.
   */
  async offerRecovery(
    store: RecoveryStore,
    ask: (name: string, when: string) => Promise<boolean> = confirmRestore,
  ): Promise<void> {
    const found = (await store.list())
      .flatMap((f) => {
        const r = parseRecovery(f.id, f.text);
        return r ? [r] : [];
      })
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    for (const recovery of found) {
      const when = new Date(recovery.savedAt).toLocaleString();
      if (!(await ask(recovery.name, when))) {
        await store.remove(recovery.mapId);
        continue;
      }
      const map = recoveredMap(recovery, this.#registry);
      if (!map.ok) {
        this.#error(`The unsaved work on "${recovery.name}" cannot be read: ${map.message}`);
        continue;
      }
      const result = this.session.restoreUnsaved(map.map, recovery.path);
      if (!result.ok) {
        this.#error(result.error.message);
        continue;
      }
      this.#info(
        `Restored the unsaved work on "${recovery.name}" from ${when}. Save it to keep it.`,
      );
      return;
    }
  }

  destroy(): void {
    if (this.#autosaveTimer !== null) clearInterval(this.#autosaveTimer);
    this.plugins?.close();
    for (const fn of this.#cleanup) fn();
    this.#view.destroy();
  }

  // --- internals --------------------------------------------------------------------------

  #sync(): void {
    const map = this.session.document.state;
    if (!this.hidden) this.#drawMap(map);
    this.#checkTracing();
    this.ui.map = map;
    this.ui.path = this.session.path;
    this.ui.history = this.session.document.history;
    this.ui.zoom = this.#camera.zoom;
  }

  #drawMap(map: MapState): void {
    this.#view.update(this.#shown ?? map, {
      camera: this.#camera,
      gridVisible: this.ui.gridVisible,
      floorId: this.activeLayer()?.floorId ?? null,
      lightMarkers: ['light', 'select', 'pick'].includes(this.ui.tool),
      floorBelow: this.ui.settings.floorBelow ? FLOOR_BELOW_ALPHA : 0,
      roofs: this.ui.showRoofs ? 'full' : 'outline',
      outlines: this.ui.showOutlines,
      gmTexts: this.ui.showGmTexts,
    });
  }

  #guard(action: () => void): void {
    try {
      action();
    } catch (error) {
      this.#error(error instanceof Error ? error.message : String(error));
    }
  }

  /** The error message shown to the user right now, if any (the live bridge passes it on). */
  lastError(): string | null {
    return this.ui.message?.kind === 'error' ? this.ui.message.text : null;
  }

  #error(text: string): void {
    this.ui.message = { kind: 'error', text };
  }

  #info(text: string): void {
    this.ui.message = { kind: 'info', text };
  }

  #bindInput(): void {
    const stage = this.app.stage;
    stage.eventMode = 'static';
    stage.hitArea = this.app.screen;

    stage.on('wheel', (e: FederatedWheelEvent) => {
      const factor = e.deltaY < 0 ? WHEEL_ZOOM : 1 / WHEEL_ZOOM;
      this.#camera = zoomAt(this.#camera, { x: e.global.x, y: e.global.y }, factor);
      this.#sync();
    });
    stage.on('pointerdown', (e: FederatedPointerEvent) => {
      // A gesture is traced from pointer down to pointer up (ADR-0025).
      if (e.button === 0 || e.button === 1)
        this.#tracer.begin(
          this.#spaceDown || e.button === 1 ? 'pan' : this.ui.tool,
          this.#mapSize(),
        );
      // Points of the tracing image come before every tool; space still moves the view.
      if (this.ui.tracingPick && e.button === 0 && !this.#spaceDown) {
        this.#tracingClick({ x: e.global.x, y: e.global.y });
        return;
      }
      if (e.button === 1 || (e.button === 0 && (this.#spaceDown || this.ui.tool === 'navigate'))) {
        this.#panning = { last: { x: e.global.x, y: e.global.y } };
        return;
      }
      const screen = { x: e.global.x, y: e.global.y };
      let clicks = 1;
      if (e.button === 0) {
        const now = performance.now();
        const last = this.#lastClick;
        if (
          last &&
          now - last.time < 400 &&
          Math.hypot(last.at.x - screen.x, last.at.y - screen.y) < 6
        )
          clicks = 2;
        this.#lastClick = { time: now, at: screen };
      }
      if (this.ui.tool === 'path' && this.#pathDown(screen, e.button, clicks)) return;
      // A path selected with the select tool is edited right away (UI-17).
      if (
        this.ui.tool === 'select' &&
        !this.#tools.busy &&
        this.#editedPathId() !== null &&
        this.#pathEditDown(screen, e.button, clicks)
      )
        return;
      if (this.ui.tool === 'scatter' && e.button === 0) {
        this.#scatterStart(screenToWorld(this.#camera, screen));
        return;
      }
      if (this.ui.tool === 'select' && e.button === 0) {
        this.#selectDown(screen, e.shiftKey);
        return;
      }
      if (e.button === 2) {
        const id = this.portalAt(screen);
        this.ui.portalMenu = id ? { id, x: screen.x, y: screen.y } : null;
        return;
      }
      if (e.button !== 0) return;
      this.ui.portalMenu = null;
      if (this.ui.tool === 'pick') {
        if (this.#stamp) {
          this.#pointer = this.#toolPoint(screen);
          this.#placeStamp();
        } else this.#pickAt(screen);
        return;
      }
      if (this.ui.tool === 'door' || this.ui.tool === 'window') {
        void this.#placePortalAt(screen);
        return;
      }
      if (this.ui.tool === 'terrain' || this.ui.tool === 'mood') {
        this.#startStroke(this.#brushPoint(screen));
        return;
      }
      if (this.ui.tool === 'text') {
        this.#pointer = this.#toolPoint(screen);
        this.#placeText();
        return;
      }
      if (this.ui.tool === 'light') {
        const at = this.#toolPoint(screen);
        this.#lightDrag = { from: at, to: at };
        this.#lightPreview();
        return;
      }
      if (this.ui.tool === 'move') {
        const host = this.#hostAt(screen);
        const at = this.#toolPoint(screen);
        this.#moveDrag = host ? { ...host, from: at, to: at } : null;
        return;
      }
      this.#runTool(this.#tools.down(this.#toolContext(), this.#toolPoint(e.global), e.shiftKey));
    });
    stage.on('pointermove', (e: FederatedPointerEvent) => {
      if (this.#panning) {
        this.#camera = panBy(
          this.#camera,
          e.global.x - this.#panning.last.x,
          e.global.y - this.#panning.last.y,
        );
        this.#panning = { last: { x: e.global.x, y: e.global.y } };
        this.#sync();
      }
      this.#updateCursor({ x: e.global.x, y: e.global.y });
      const screen = { x: e.global.x, y: e.global.y };
      if (this.#pathDrag) {
        this.#pathMove(screen);
        return;
      }
      if (this.#pathExtend) {
        this.#pathCursor = this.#toolPoint(screen);
        this.#drawPreview();
        return;
      }
      if (this.#selectDrag || this.#transform || this.#box) {
        this.#selectMove(screen, e.shiftKey);
        return;
      }
      if (this.ui.tool === 'scatter') {
        this.#pointer = screenToWorld(this.#camera, screen);
        void this.#loadScatterSizes();
        if (this.#scatter) this.#scatterMove(this.#pointer);
        this.#drawPreview();
        return;
      }
      if (this.ui.tool === 'pick') {
        if (this.#stamp) {
          this.#pointer = this.#toolPoint(screen);
          this.#stampPreview();
        }
        return;
      }
      if (this.ui.tool === 'terrain' || this.ui.tool === 'mood') {
        this.#pointer = this.#brushPoint(screen);
        if (this.#stroke) this.#extendStroke(this.#pointer);
        this.#drawPreview();
        return;
      }
      if (this.ui.tool === 'text') {
        this.#pointer = this.#toolPoint(screen);
        this.#textPreview();
        return;
      }
      if (this.ui.tool === 'light') {
        this.#pointer = this.#toolPoint(screen);
        if (this.#lightDrag) {
          this.#lightDrag = { ...this.#lightDrag, to: this.#pointer };
          this.#lightPreview();
        }
        this.#drawPreview();
        return;
      }
      if (this.ui.tool === 'door' || this.ui.tool === 'window') {
        const texture = this.ui.tool === 'window' ? this.ui.windowStyle : this.ui.doorStyle;
        const s = this.session.document.state.cellSizePx / 256;
        const width =
          'builtin' in texture ? (findBuiltin(texture.builtin)?.width ?? 256) * s : 256 * s;
        this.#portalHover = this.#portalTarget(screen, width);
        this.#drawPreview();
      } else if (this.#moveDrag) {
        this.#moveDrag = { ...this.#moveDrag, to: this.#toolPoint(screen) };
        this.#drawPreview();
      } else if (this.ui.tool !== 'navigate' && this.ui.tool !== 'move') {
        this.#tools.move(this.#toolContext(), this.#toolPoint(e.global), e.shiftKey);
        this.#drawPreview();
      }
    });
    const stopPan = (e?: FederatedPointerEvent): void => {
      this.#panning = null;
      if (this.#tracer.active) this.#tracer.end();
      if (this.#stroke) {
        this.#finishStroke();
        return;
      }
      if (this.#pathDrag) {
        this.#pathUp();
        return;
      }
      if (this.#selectDrag || this.#transform || this.#box) {
        this.#selectUp();
        return;
      }
      if (this.#scatter) {
        this.#scatterEnd();
        return;
      }
      if (this.#lightDrag) {
        this.#lightUp();
        return;
      }
      if (e?.button === 0 && this.#moveDrag) {
        const d = { ...this.#moveDrag, to: this.#toolPoint(e.global) };
        this.#moveDrag = null;
        const dx = d.to.x - d.from.x;
        const dy = d.to.y - d.from.y;
        if (dx !== 0 || dy !== 0) {
          const type = d.kind === 'room' ? 'room.move' : 'wall.move';
          this.dispatch({ type, params: { id: d.id, dx, dy, unit: 'px' } });
        }
        this.#drawPreview();
        return;
      }
      if (e?.button === 0 && this.ui.tool !== 'navigate' && this.ui.tool !== 'move') {
        if (this.ui.tool === 'pick') return;
        this.#runTool(this.#tools.up(this.#toolContext(), this.#toolPoint(e.global)));
      }
    };
    stage.on('pointerup', stopPan);
    stage.on('pointerupoutside', stopPan);

    const onKeyDown = (e: KeyboardEvent): void => {
      // The pack editor has its own controls; map shortcuts would act on the hidden map.
      if (isTyping(e) || this.ui.area === 'packs') return;
      const selecting = this.ui.tool === 'select' && this.#selection.length > 0;
      const drawing = this.#tools.busy || this.#pathExtend !== null;
      const shortcut = shortcutFor(e, { selecting: selecting && !drawing, drawing });
      const action = shortcut ? this.#shortcutActions()[shortcut.id] : undefined;
      const handled = action !== undefined && run(action);
      if (handled) e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent): void => {
      if (e.key === ' ') this.#spaceDown = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    this.#cleanup.push(() => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    });
  }

  /** The actions behind shortcuts (a test checks every shortcut has one). */
  shortcutActionIds(): string[] {
    return Object.keys(this.#shortcutActions());
  }

  /** Runs what a shortcut does (the menu bar, UI-23). Returns false for an unknown ID. */
  runShortcutAction(id: string): boolean {
    const action = this.#shortcutActions()[id];
    if (!action) return false;
    action();
    return true;
  }

  /** What each shortcut does (the keys are in `shortcuts.ts`, P11-01). */
  #shortcutActions(): Record<string, () => void> {
    const ui = this.ui;
    const toggle =
      (key: 'exportOpen' | 'pluginsOpen' | 'packsOpen' | 'browserOpen' | 'layersOpen') => () => {
        ui[key] = !ui[key];
      };
    const actions: Record<string, () => void> = {
      'file.new': () => void this.newMap(),
      'file.open': () => void this.open(),
      'file.save': () => void this.save(),
      'file.saveAs': () => void this.saveAs(),
      'file.export': toggle('exportOpen'),
      'edit.undo': () => {
        this.undo();
      },
      'edit.redo': () => {
        this.redo();
      },
      'selection.duplicate': () => {
        this.duplicateSelection();
      },
      'selection.similar': () => {
        this.selectSimilar();
      },
      'selection.delete': () => {
        this.deleteSelection();
      },
      'selection.mirror': () => {
        const assets = this.selected().filter(isAssetElement);
        this.updateSelectedAssets({ mirror: !assets.every((a) => a.mirror) });
      },
      'selection.forward': () => {
        this.updateSelectedAssets({}, { order: 'forward' });
      },
      'selection.backward': () => {
        this.updateSelectedAssets({}, { order: 'backward' });
      },
      'drawing.finish': () => {
        if (this.#pathExtend) this.finishPathExtend();
        else this.finishShape();
      },
      'drawing.undoPoint': () => {
        if (this.#pathExtend) this.#pathExtend.points.pop();
        else this.#tools.undoPoint();
        this.#drawPreview();
      },
      'drawing.cancel': () => {
        if (this.ui.tracingPick) this.pickTracing(null);
        else if (this.#pathExtend) this.cancelPathExtend();
        else if (this.#stamp) this.#endStamp();
        else if (this.#tools.busy) this.#tools.cancel();
        else if (this.#selection.length > 0) this.select([]);
        else if (this.#pathSel) {
          this.#pathSel = null;
          this.ui.selectedPath = null;
        } else this.setTool('navigate');
        this.#drawPreview();
      },
      'view.floorUp': () => {
        this.stepFloor(1);
      },
      'view.floorDown': () => {
        this.stepFloor(-1);
      },
      'view.grid': () => {
        this.toggleGrid();
      },
      'view.outlines': () => {
        this.toggleOutlines();
      },
      'view.snap': () => {
        this.toggleSnap();
      },
      'view.fit': () => {
        this.fit();
      },
      'view.zoomIn': () => {
        this.moveCamera(0, 0, 1.25);
      },
      'view.zoomOut': () => {
        this.moveCamera(0, 0, 0.8);
      },
      'view.pan': () => {
        this.#spaceDown = true;
      },
      'panel.shortcuts': () => {
        ui.shortcutsOpen = !ui.shortcutsOpen;
      },
      'panel.settings': () => {
        ui.settingsOpen = true;
      },
      'panel.layers': toggle('layersOpen'),
      'panel.assets': toggle('browserOpen'),
      'panel.plugins': toggle('pluginsOpen'),
      'panel.packs': toggle('packsOpen'),
    };
    for (const { tool } of TOOL_KEYS)
      actions[`tool.${tool}`] = () => {
        this.setTool(tool);
      };
    return actions;
  }

  #updateCursor(screen: Point): void {
    const map = this.session.document.state;
    let world = screenToWorld(this.#camera, screen);
    if (this.ui.snap) world = snapToGrid(world, map.cellSizePx, 2);
    const cx = world.x / map.cellSizePx;
    const cy = world.y / map.cellSizePx;
    this.ui.cursor = `${cx.toFixed(2)}, ${cy.toFixed(2)}`;
  }
}

function run(action: () => void): true {
  action();
  return true;
}

function isTyping(e: KeyboardEvent): boolean {
  const target = e.target;
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

/** The chosen layer if it still exists, else the top layer of the first floor. */
export function resolveActiveLayer(
  map: MapState,
  activeLayerId: string | null,
): { floorId: string; layerId: string } | null {
  for (const floor of map.floors) {
    const layer = floor.layers.find((l) => l.id === activeLayerId);
    if (layer) return { floorId: floor.id, layerId: layer.id };
  }
  const floor = map.floors[0];
  const top = floor?.layers.at(-1);
  return floor && top ? { floorId: floor.id, layerId: top.id } : null;
}
