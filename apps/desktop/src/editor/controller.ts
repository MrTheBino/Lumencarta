import {
  createBuiltinRegistry,
  EditorSession,
  fitToViewport,
  panBy,
  randomIdGenerator,
  screenToWorld,
  snapToGrid,
  zoomAt,
  type Camera,
  type FileAccess,
  type Invocation,
  type MapState,
  type NewMapOptions,
  type Point,
} from '@lumencarta/core';
import { AssetTextures, MapView } from '@lumencarta/render';
import type { Application, FederatedPointerEvent, FederatedWheelEvent } from 'pixi.js';
import { chooseFileToOpen, chooseFileToSave, chooseFolder, confirmDiscard } from './files';
import type { PackService } from './packs';
import type { EditorUiState } from './ui-state.svelte';

/** Zoom factor per wheel notch. */
const WHEEL_ZOOM = 1.15;

/**
 * Connects an EditorSession (model, history, files) with the PixiJS view and the Svelte UI.
 * All map changes go through the session (CLAUDE.md rule 2); view state stays here.
 */
export class EditorController {
  readonly session: EditorSession;
  #view: MapView;
  #camera: Camera = { x: 0, y: 0, zoom: 1 };
  #panning: { last: Point } | null = null;
  #spaceDown = false;
  readonly #cleanup: (() => void)[] = [];

  constructor(
    private readonly app: Application,
    private readonly ui: EditorUiState,
    files: FileAccess,
    readonly packs: PackService,
  ) {
    this.session = new EditorSession({
      registry: createBuiltinRegistry(),
      ids: randomIdGenerator,
      files,
    });
    this.#view = new MapView(new AssetTextures((pack, path) => packs.loadBytes(pack, path)));
    app.stage.addChild(this.#view.root);
    this.#cleanup.push(
      this.session.document.subscribe((_state, reason) => {
        if (reason === 'replace') this.fit();
        this.#sync();
      }),
    );
    this.#bindInput();
    this.fit();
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

  toggleGrid(): void {
    this.ui.gridVisible = !this.ui.gridVisible;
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

  /** Runs a command and reports failures to the user. */
  dispatch(invocation: Invocation): boolean {
    const result = this.session.dispatch(invocation);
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

  /** Loads (or reloads) the packs from the pack folder, with progress and a report. */
  async loadPacks(): Promise<void> {
    try {
      const settings = await this.packs.host.settings();
      this.ui.packsDir = settings.packsDir;
      this.ui.packsDirSource = settings.packsDirSource;
      this.ui.packProgress = { done: 0, total: 0, fileName: '' };
      await this.packs.load((done, total, fileName) => {
        this.ui.packProgress = { done, total, fileName };
      });
      this.ui.packStatuses = this.packs.statuses;
      this.ui.catalog = this.packs.catalog;
      this.packsChanged();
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
    this.#view = new MapView(new AssetTextures((pack, path) => this.packs.loadBytes(pack, path)));
    this.app.stage.addChildAt(this.#view.root, 0);
    this.#sync();
  }

  /** Resolves when all asset textures in view are loaded (screenshot tests). */
  whenIdle(): Promise<void> {
    return this.#view.whenIdle();
  }

  // --- files ------------------------------------------------------------------------------

  async newMap(options: Partial<NewMapOptions> = {}): Promise<void> {
    if (!(await this.#mayDiscard())) return;
    const result = this.session.createMap(options, true);
    if (!result.ok) this.#error(result.error.message);
  }

  async open(): Promise<void> {
    if (!(await this.#mayDiscard())) return;
    const path = await chooseFileToOpen();
    if (path === null) return;
    const result = await this.session.open(path, true);
    if (!result.ok) {
      this.#error(result.error.message);
    } else if (result.migratedFrom !== null) {
      this.#info(
        `Upgraded from file format ${result.migratedFrom}. Saving writes the current format.`,
      );
    }
  }

  async save(): Promise<void> {
    if (this.session.path === null) {
      await this.saveAs();
      return;
    }
    const result = await this.session.save();
    if (!result.ok) this.#error(result.error.message);
  }

  async saveAs(): Promise<void> {
    const path = await chooseFileToSave(this.session.document.state.name);
    if (path === null) return;
    const result = await this.session.save(path);
    if (!result.ok) this.#error(result.error.message);
  }

  destroy(): void {
    for (const fn of this.#cleanup) fn();
    this.#view.destroy();
  }

  // --- internals --------------------------------------------------------------------------

  #sync(): void {
    const map = this.session.document.state;
    this.#view.update(map, {
      camera: this.#camera,
      gridVisible: this.ui.gridVisible,
      floorId: this.activeLayer()?.floorId ?? null,
    });
    this.ui.map = map;
    this.ui.path = this.session.path;
    this.ui.history = this.session.document.history;
    this.ui.zoom = this.#camera.zoom;
  }

  async #mayDiscard(): Promise<boolean> {
    return !this.session.document.history.isDirty || (await confirmDiscard());
  }

  #guard(action: () => void): void {
    try {
      action();
    } catch (error) {
      this.#error(error instanceof Error ? error.message : String(error));
    }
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
      if (e.button === 1 || (e.button === 0 && this.#spaceDown)) {
        this.#panning = { last: { x: e.global.x, y: e.global.y } };
      }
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
    });
    const stopPan = (): void => {
      this.#panning = null;
    };
    stage.on('pointerup', stopPan);
    stage.on('pointerupoutside', stopPan);

    const onKeyDown = (e: KeyboardEvent): void => {
      if (isTyping(e)) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const handled = ((): boolean => {
        if (mod && key === 'z' && !e.shiftKey)
          return run(() => {
            this.undo();
          });
        if (mod && ((key === 'z' && e.shiftKey) || key === 'y'))
          return run(() => {
            this.redo();
          });
        if (mod && key === 'n') return run(() => void this.newMap());
        if (mod && key === 'o') return run(() => void this.open());
        if (mod && key === 's' && e.shiftKey) return run(() => void this.saveAs());
        if (mod && key === 's') return run(() => void this.save());
        if (mod) return false;
        if (key === 'g')
          return run(() => {
            this.toggleGrid();
          });
        if (key === 's')
          return run(() => {
            this.toggleSnap();
          });
        if (key === 'f')
          return run(() => {
            this.fit();
          });
        if (key === ' ')
          return run(() => {
            this.#spaceDown = true;
          });
        return false;
      })();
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
