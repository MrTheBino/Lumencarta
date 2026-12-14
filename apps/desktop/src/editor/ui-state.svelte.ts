import { DEFAULT_TEXT, type TextValues } from './text-options';
import type { FloorEdge, SurfaceColor } from '@lumencarta/core';
import type { Grants, PluginStatus } from './plugins';
import type { PackOff, PackSummary } from './packs';
import { DEFAULT_SETTINGS, type AppSettings } from './settings';
import { LUMENCARTA_VERSION } from '@lumencarta/core';
import { z } from 'zod';
import { rememberRecent, TEXTURE_KINDS, type TextureKind } from './texture-options';
import {
  DEFAULT_FLOOR,
  DEFAULT_WALL,
  type HistorySummary,
  DEFAULT_LIGHT,
  type LightTexture,
  type MapState,
  type TextureRef,
  textureRefSchema,
} from '@lumencarta/core';
import type { ShapeKind, ToolKind } from './tools';
import { Catalog, type PackStatus } from '@lumencarta/ddpack';

const EMPTY_HISTORY: HistorySummary = {
  canUndo: false,
  canRedo: false,
  undoLabel: null,
  redoLabel: null,
  undoSteps: [],
  redoSteps: [],
  isDirty: false,
};

/** Reactive state the Svelte UI renders. Written only by the EditorController. */
/** What a colour of a new element is for. */
export type ColorSlot = 'wall' | 'floor' | 'door' | 'window' | 'pattern' | 'path';

export class EditorUiState {
  map = $state<MapState | null>(null);
  path = $state<string | null>(null);
  history = $state<HistorySummary>(EMPTY_HISTORY);
  gridVisible = $state(true);
  snap = $state(false);
  zoom = $state(1);
  /** Cursor position in cells (snapped when snapping is on), or empty. */
  cursor = $state('');
  /** Error or info shown to the user; never fail silently (CLAUDE.md). */
  message = $state<{ kind: 'error' | 'info'; text: string } | null>(null);
  /** Whether the "Map properties" panel is open. */
  propertiesOpen = $state(false);
  /** Whether the export panel is open. */
  exportOpen = $state(false);
  /** Whether the pack settings and report panel is open. */
  packsOpen = $state(false);
  /** Recently chosen textures per kind of choice, newest first (texture picker, UI-1). */
  recentTextures = $state<Partial<Record<TextureKind, TextureRef[]>>>(loadRecent());

  /** Puts a chosen texture at the front of its recent list and keeps it for the next start. */
  rememberTexture(kind: TextureKind, ref: TextureRef): void {
    this.recentTextures = {
      ...this.recentTextures,
      [kind]: rememberRecent(this.recentTextures[kind] ?? [], ref),
    };
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(this.recentTextures));
    } catch {
      // storage full or not available: the list lasts for this session only
    }
  }

  /** The app's settings (P11-02) and whether their dialog is open. */
  settings = $state<AppSettings>(DEFAULT_SETTINGS);
  settingsOpen = $state(false);
  /** The shortcuts overview (P11-01) and the layer bar (Ctrl+L). */
  shortcutsOpen = $state(false);
  /** Help → About Lumencarta (UI-24). */
  aboutOpen = $state(false);
  layersOpen = $state(true);

  /** Whether the Plugins panel is open. */
  pluginsOpen = $state(false);
  /** Installed plugins and why some could not be loaded (ADR-0019). */
  pluginStatuses = $state<PluginStatus[]>([]);
  /** The user's permission decisions for plugins. */
  pluginGrants = $state<Grants>({ permissions: {}, disabled: [] });
  pluginsDir = $state('');
  /** Whether a plugin command is running. */
  pluginBusy = $state(false);
  /** Whether the asset browser is shown. */
  browserOpen = $state(true);
  /** The map editor or the pack editor (phase 14). */
  area = $state<'map' | 'packs'>('map');
  tool = $state<ToolKind>('navigate');
  /** Texture for new doors and windows. */
  doorStyle = $state<TextureRef>({ builtin: 'door-wood' });
  windowStyle = $state<TextureRef>({ builtin: 'window-glass' });
  /** Right-click menu of a door or window, in screen pixels relative to the canvas. */
  portalMenu = $state<{ id: string; x: number; y: number } | null>(null);
  shape = $state<ShapeKind>('rectangle');
  wallStyle = $state<TextureRef>(DEFAULT_WALL);
  floorStyle = $state<TextureRef | null>(DEFAULT_FLOOR);
  /** Room tool: a pattern laid over each new room in its shape (UI-5); null: none. */
  roomFill = $state<TextureRef | null>(null);
  /** Room tool: doors on the seam with touching rooms stay (UI-8). */
  keepDoors = $state(true);
  /** Floor tool: texture of painted floor, and erase mode. */
  patternStyle = $state<TextureRef>({ builtin: 'floor-wood' });
  floorErase = $state(false);
  /** Water tool: cut islands instead of adding water. */
  waterCut = $state(false);
  /** Opening tool (phase 12): close openings instead of cutting them. */
  openingClose = $state(false);
  /** Connection tool (phase 12): type, direction (to the floor above or below), look. */
  connectionType = $state<'stairs' | 'ladder' | 'trapdoor'>('stairs');
  connectionDirection = $state<'up' | 'down'>('up');
  connectionTexture = $state<TextureRef | null>(null);
  /** Assets chosen in the browser (click; Ctrl/Shift adds) for the scatter brush. */
  scatterSet = $state<{ pack: string; path: string; name: string }[]>([]);
  scatterSize = $state(3);
  scatterDensity = $state(1);
  scatterSpacing = $state(0.3);
  scatterRotation = $state<[number, number]>([0, 360]);
  scatterScale = $state<[number, number]>([0.8, 1.2]);
  scatterMirror = $state(false);
  /** Scatter brush: keep off paths, water and buildings, or off objects, by this many cells. */
  scatterOffGround = $state(false);
  scatterOffObjects = $state(false);
  scatterDistance = $state(0.25);
  /** Light tool: values of new lights (range in cells). */
  lightStyle = $state<{ range: number; intensity: number; color: string; texture: LightTexture }>({
    range: DEFAULT_LIGHT.range,
    intensity: DEFAULT_LIGHT.intensity,
    color: DEFAULT_LIGHT.color,
    texture: DEFAULT_LIGHT.texture,
  });
  /** Roof tool (ADR-0024): form, style and pitch of new roofs; roofs shown in full or as outlines. */
  roofForm = $state<'hip' | 'gable'>('hip');
  roofStyle = $state<Record<string, unknown>>({ builtin: 'roof-red-tiles' });
  roofPitch = $state(35);
  showRoofs = $state(true);
  /** Text tool (ADR-0029): words and look of new texts; texts for the game master shown or not. */
  textStyle = $state<TextValues>({ ...DEFAULT_TEXT });
  showGmTexts = $state(true);
  /** The outline view (UI-28): wall lines, doors, lights over the dimmed map; not in exports. */
  showOutlines = $state(false);
  /** Recording actions for a bug report (ADR-0025). */
  recording = $state(false);
  /** The tracing image panel (ADR-0028), and the file that cannot be read, if any. */
  tracingOpen = $state(false);
  tracingMissing = $state<string | null>(null);
  /** Points of the tracing image being clicked (cells): for its size, or for its position. */
  tracingPick = $state<{
    mode: 'fit' | 'corner';
    first: { x: number; y: number } | null;
    second: { x: number; y: number } | null;
  } | null>(null);
  /** Whether the map's lighting panel is open. */
  lightingOpen = $state(false);
  /** Whether the map's shadow settings panel is open. */
  shadowsOpen = $state(false);
  /** Picker (phase 17): an object was picked and every click places a copy. */
  stamping = $state(false);
  /** Select tool: IDs of the selected elements. */
  selection = $state<string[]>([]);
  /** Path tool: the selected path (editing), or null. */
  selectedPath = $state<string | null>(null);
  /**
   * Colours new elements take over from a picked one (phase 17), by what they are for. Choosing
   * another texture for the tool drops them.
   */
  newColors = $state<Partial<Record<ColorSlot, SurfaceColor>>>({});
  /** Soft edge of new painted floors, taken over from a picked one; null: hard. */
  patternEdge = $state<FloorEdge | null>(null);
  /** Texture for new paths. */
  pathStyle = $state<TextureRef>({ builtin: 'path-trail' });
  /** Path tool (UI-11): how new paths run out at their ends (cells) and how soft their sides are. */
  pathFadeStart = $state(0);
  pathFadeEnd = $state(0);
  pathSoftEdge = $state(0);
  /** Phase 17: pointed ends (cells), roundness, mirrored texture and where in it paths start. */
  pathTaperStart = $state(0);
  pathTaperEnd = $state(0);
  pathSmoothness = $state(1);
  pathFlip = $state(false);
  pathOffset = $state(0);
  /** Terrain brush (cells for size; 0–1 for the rest). Slot 1 is the base and erases. */
  terrainSlot = $state(2);
  brushSize = $state(1.5);
  brushSoftness = $state(0.5);
  brushOpacity = $state(1);
  brushFray = $state(0.3);
  /** Mood brush (ADR-0021): mode, colour (null: the mode's default), erase, and its own brush. */
  moodMode = $state<'darken' | 'tint' | 'lighten'>('darken');
  moodColor = $state<string | null>(null);
  moodErase = $state(false);
  moodSize = $state(2);
  moodSoftness = $state(0.8);
  moodStrength = $state(0.5);
  moodFray = $state(0.3);
  /** The Look panel (colour grading, vignette, glow). */
  lookOpen = $state(false);
  /** Layer that placing uses; null = the top layer of the first floor. */
  activeLayerId = $state<string | null>(null);
  /** Pack loading: null when idle. */
  packProgress = $state<{ done: number; total: number; fileName: string } | null>(null);
  packStatuses = $state<PackStatus[]>([]);
  /** Every pack of the pack folder with whether the open map uses it (UI-3). */
  packSummaries = $state<PackSummary[]>([]);
  /** Packs the map's elements use that are switched off or not installed. */
  packsOff = $state<PackOff[]>([]);
  packsDir = $state<string | null>(null);
  packsDirSource = $state('none');
  /** Running export: share of rows written (0–1); null when idle. */
  exportProgress = $state<number | null>(null);
  /** The asset catalog; replaced (not mutated) when packs are reloaded. */
  catalog = $state.raw(new Catalog([]));

  get title(): string {
    const name = this.map?.name ?? 'Lumencarta';
    // The version next to the name (UI-27).
    return `${this.history.isDirty ? '• ' : ''}${name} – Lumencarta ${LUMENCARTA_VERSION}`;
  }
}

const RECENT_KEY = 'lumencarta.recentTextures';

const recentSchema = z.partialRecord(z.enum(TEXTURE_KINDS), z.array(textureRefSchema));

/** The stored recent lists; anything unreadable is dropped. */
function loadRecent(): Partial<Record<TextureKind, TextureRef[]>> {
  try {
    const parsed = recentSchema.safeParse(JSON.parse(localStorage.getItem(RECENT_KEY) ?? '{}'));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}
