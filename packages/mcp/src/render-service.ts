import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { LiveConnection, readDiscovery } from './live';

/** A running render app the service can send requests to. */
export interface RenderApp {
  request(request: unknown): Promise<unknown>;
  stop(): void;
}

export interface RenderServiceOptions {
  /** Starts the app in render mode; rejects with a clear message if it cannot. */
  readonly launch: () => Promise<RenderApp>;
  /** The app is stopped after this long without requests. */
  readonly idleMs?: number;
}

/**
 * Renders previews and exports without a running editor (ADR-0017): starts the installed app in
 * its hidden render mode on first use, sends it `{op: "render", map, request}` and stops it after a
 * minute without requests.
 */
export class RenderService {
  #app: Promise<RenderApp> | null = null;
  /** The started app, known synchronously (so `stop` works in an exit handler). */
  #running: RenderApp | null = null;
  #timer: NodeJS.Timeout | undefined;
  #busy = 0;

  constructor(private readonly options: RenderServiceOptions) {}

  async render(map: unknown, request: unknown): Promise<unknown> {
    this.#busy++;
    clearTimeout(this.#timer);
    try {
      this.#app ??= this.options.launch();
      let app: RenderApp;
      try {
        app = await this.#app;
        this.#running = app;
      } catch (error) {
        this.#app = null;
        return {
          ok: false,
          error: {
            code: 'needs_app',
            message: error instanceof Error ? error.message : String(error),
          },
        };
      }
      try {
        return await app.request({ op: 'render', map, request });
      } catch (error) {
        // The app went away: start it again next time.
        this.#app = null;
        this.#running = null;
        app.stop();
        throw error;
      }
    } finally {
      this.#busy--;
      if (this.#busy === 0) {
        this.#timer = setTimeout(() => {
          this.stop();
        }, this.options.idleMs ?? 60_000);
        this.#timer.unref();
      }
    }
  }

  /** Stops the render app if it runs (synchronously, so it also works while the process exits). */
  stop(): void {
    clearTimeout(this.#timer);
    const starting = this.#app;
    this.#app = null;
    if (this.#running) {
      this.#running.stop();
      this.#running = null;
    } else
      void starting?.then(
        (a) => {
          a.stop();
        },
        () => undefined,
      );
  }
}

/**
 * Where the Lumencarta app is: `LUMENCARTA_APP`; else the build next to this server in the
 * repository; else the app that installed this server (`app.json` next to it, R-04); else
 * `lumencarta-desktop` on the PATH.
 */
export function findApp(
  env: NodeJS.ProcessEnv = process.env,
  here = dirname(process.argv[1] ?? ''),
): string {
  const explicit = env['LUMENCARTA_APP'];
  if (explicit) return explicit;
  const exe = process.platform === 'win32' ? 'lumencarta-desktop.exe' : 'lumencarta-desktop';
  const repoBuild = resolve(here, '../../../apps/desktop/src-tauri/target/release', exe);
  if (existsSync(repoBuild)) return repoBuild;
  try {
    const installed = (
      JSON.parse(readFileSync(join(here, 'app.json'), 'utf8')) as { app?: unknown }
    ).app;
    if (typeof installed === 'string' && existsSync(installed)) return installed;
  } catch {
    // no app.json: not installed by the app
  }
  return exe;
}

/** Starts the app binary in render mode with a private discovery folder and connects to it. */
export function launchApp(
  binary: string,
  log: (message: string) => void,
): () => Promise<RenderApp> {
  return async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lumencarta-render-'));
    const child = spawn(binary, [], {
      env: { ...process.env, LUMENCARTA_SCENE: 'render-service', LUMENCARTA_DISCOVERY_DIR: dir },
      // stdout belongs to the MCP protocol: the app's output must not reach it.
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    child.stderr.on('data', (chunk: Buffer) => {
      log(`[render app] ${chunk.toString().trimEnd()}`);
    });
    const cleanup = (): void => {
      child.kill('SIGTERM');
      rmSync(dir, { recursive: true, force: true });
    };
    const started: { failure: Error | null } = { failure: null };
    child.on('error', (error) => {
      started.failure = new Error(
        `Cannot start the Lumencarta app for rendering (${binary}): ${error.message}. Install Lumencarta, or set LUMENCARTA_APP to the app's path.`,
      );
    });
    child.on('exit', () => {
      rmSync(dir, { recursive: true, force: true });
    });
    // The app writes its discovery file when the bridge listens (after the packs are loaded).
    for (let i = 0; i < 600; i++) {
      if (started.failure) throw started.failure;
      const discovery = await readDiscovery(dir);
      if (discovery) {
        const connection = await LiveConnection.connect(discovery);
        log(`Render app started (pid ${String(discovery.pid)}).`);
        return {
          request: (r) => connection.request(r),
          stop: () => {
            connection.close();
            cleanup();
          },
        };
      }
      await sleep(100);
    }
    cleanup();
    throw new Error('The Lumencarta app did not start its render mode within 60 s.');
  };
}
