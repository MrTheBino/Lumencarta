import type { PackEditor } from './editor/pack-editor.svelte';
import type { MemoryPackHost } from './editor/pack-host';
// Bridge to the Tauri shell. In a plain browser (Playwright, vite dev) the calls are no-ops.
import { invoke, isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type { EditorController } from './editor/controller';
import type { EditorUiState } from './editor/ui-state.svelte';

export type Scene =
  | 'editor'
  | 'editor-fixture'
  | 'grid-fixture'
  | 'perf'
  | 'terrain-perf'
  | 'objects-perf'
  /** Hidden render mode for the MCP server without a running editor (ADR-0017). */
  | 'render-service';

export interface LaunchOptions {
  readonly scene: Scene;
  /** Sprite count for the performance scene. */
  readonly perfSprites: number;
  /** LUMENCARTA_PERF_COLORS: tints of the objects in `objects-perf` (0: none). */
  readonly perfColors: number;
  /** LUMENCARTA_SMOKE: run the start-up self-test and exit. */
  readonly smoke: boolean;
}

const DEFAULT_PERF_SPRITES = 5000;

function parseCount(value: string | null | undefined): number {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_PERF_SPRITES;
}

function sceneFromQuery(): Scene {
  const params = new URLSearchParams(window.location.search);
  if (params.get('fixture') === 'grid') return 'grid-fixture';
  if (params.get('fixture') === 'editor') return 'editor-fixture';
  if (params.get('scene') === 'perf') return 'perf';
  if (params.get('scene') === 'terrain-perf') return 'terrain-perf';
  if (params.get('scene') === 'objects-perf') return 'objects-perf';
  return 'editor';
}

export async function launchOptions(): Promise<LaunchOptions> {
  if (!isTauri()) {
    const sprites = new URLSearchParams(window.location.search).get('sprites');
    return {
      scene: sceneFromQuery(),
      perfSprites: parseCount(sprites),
      perfColors: 0,
      smoke: false,
    };
  }
  const options = await invoke<{
    scene: string | null;
    perf_sprites: number | null;
    perf_colors: number | null;
    smoke: boolean;
  }>('launch_options');
  return {
    scene:
      (['perf', 'terrain-perf', 'objects-perf', 'render-service'] as const).find(
        (sc) => sc === options.scene,
      ) ?? 'editor',
    perfSprites: parseCount(options.perf_sprites?.toString()),
    perfColors: options.perf_colors ?? 0,
    smoke: options.smoke,
  };
}

export async function logRenderer(info: string): Promise<void> {
  console.info(`[renderer] ${info}`);
  if (isTauri()) await invoke('log_renderer', { info });
}

/** Forwards uncaught errors to the shell's stderr; in a browser they stay in the console. */
export function installErrorForwarding(): void {
  const forward = (message: string): void => {
    if (isTauri()) void invoke('log_frontend_error', { message });
  };
  window.addEventListener('error', (event) => {
    forward(`${event.message} at ${event.filename}:${event.lineno}:${event.colno}`);
  });
  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    const reason: unknown = event.reason;
    forward(reason instanceof Error ? `${reason.message}\n${reason.stack ?? ''}` : String(reason));
  });
}

/** Whether the previous session ended unexpectedly, and where the reports are (P11-04). */
export async function previousSession(): Promise<{ crashed: boolean; logDir: string } | null> {
  if (!isTauri()) return null;
  return invoke<{ crashed: boolean; logDir: string }>('previous_session');
}

/** Prints a line to the app's stdout (Tauri) or the console. */
export async function logInfo(message: string): Promise<void> {
  console.info(message);
  if (isTauri()) await invoke('log_info', { message });
}

export async function frameRendered(): Promise<void> {
  window.__lumencartaReady = true;
  if (isTauri()) await invoke('frame_rendered');
}

/** Closes the window, as File → Quit and the start-up self-test do; asks about unsaved changes. */
export async function closeWindow(): Promise<void> {
  if (isTauri()) await getCurrentWindow().close();
}

export async function reportPerf(report: string): Promise<void> {
  console.info(`[perf] ${report}`);
  if (isTauri()) await invoke('report_perf', { report });
}

declare global {
  interface Window {
    /** Set after the first frame is on screen; used by screenshot tests. */
    __lumencartaReady?: boolean;
    /** Dev builds only: access for end-to-end tests. */
    __lumencarta?: {
      controller: EditorController | null;
      ui?: EditorUiState;
      packEditor?: PackEditor;
      packHost?: MemoryPackHost;
      /** What closing the window asks first (UI-29). */
      mayQuit?: () => Promise<boolean>;
    };
  }
}
