import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import type { SessionCall } from './tools';

/**
 * Live mode (ADR-0004, docs/mcp-live-protocol.md): when the Lumencarta app runs, requests go to
 * the app over a local WebSocket, so Claude edits the map open in the editor and shares its
 * undo history. Must match `apps/desktop/src-tauri/src/bridge.rs`.
 */
export const PROTOCOL_VERSION = 1;

const discoverySchema = z.object({
  protocol: z.number().int(),
  port: z.number().int().min(1).max(65535),
  token: z.string().min(1),
  pid: z.number().int().min(1),
});

export type Discovery = z.infer<typeof discoverySchema>;

/** Directory of the app's discovery file; same rules as the app. */
export function discoveryDir(env: NodeJS.ProcessEnv = process.env): string {
  const override = env['LUMENCARTA_DISCOVERY_DIR'];
  if (override) return override;
  const runtime = env['XDG_RUNTIME_DIR'];
  if (runtime) return join(runtime, 'lumencarta');
  return join(tmpdir(), `lumencarta-${env['USER'] ?? env['USERNAME'] ?? 'user'}`);
}

/** True if a process with this PID exists. */
export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** Reads the discovery file. `null` if there is none, it is malformed, or the app is gone. */
export async function readDiscovery(
  dir: string,
  alive: (pid: number) => boolean = isProcessAlive,
): Promise<Discovery | null> {
  let text: string;
  try {
    text = await readFile(join(dir, 'app.json'), 'utf8');
  } catch {
    return null;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = discoverySchema.safeParse(raw);
  if (!parsed.success || !alive(parsed.data.pid)) return null;
  return parsed.data;
}

interface Waiting {
  resolve(value: unknown): void;
  reject(error: Error): void;
}

/** An authenticated connection to the running app. */
export class LiveConnection {
  #nextId = 1;
  readonly #waiting = new Map<number, Waiting>();
  #closed = false;

  private constructor(private readonly socket: WebSocket) {
    socket.addEventListener('message', (event) => {
      this.#onMessage(String(event.data));
    });
    socket.addEventListener('close', () => {
      this.#closed = true;
      for (const w of this.#waiting.values())
        w.reject(new Error('The Lumencarta app closed the connection.'));
      this.#waiting.clear();
    });
  }

  /** Connects and authenticates. Rejects with the app's message if the token or protocol is wrong. */
  static connect(discovery: Discovery, timeoutMs = 5000): Promise<LiveConnection> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(`ws://127.0.0.1:${discovery.port}`);
      const timer = setTimeout(() => {
        socket.close();
        reject(
          new Error(
            `The Lumencarta app did not answer on port ${discovery.port} within ${timeoutMs} ms.`,
          ),
        );
      }, timeoutMs);
      const fail = (message: string): void => {
        clearTimeout(timer);
        reject(new Error(message));
      };
      socket.addEventListener('error', () => {
        fail(`Cannot connect to the Lumencarta app on port ${discovery.port}.`);
      });
      socket.addEventListener('open', () => {
        socket.send(
          JSON.stringify({ type: 'hello', protocol: PROTOCOL_VERSION, token: discovery.token }),
        );
      });
      socket.addEventListener(
        'message',
        (event) => {
          clearTimeout(timer);
          const reply = JSON.parse(String(event.data)) as { type?: string; message?: string };
          if (reply.type === 'welcome') resolve(new LiveConnection(socket));
          else
            fail(`The Lumencarta app refused the connection: ${reply.message ?? 'unknown reason'}`);
        },
        { once: true },
      );
    });
  }

  get isOpen(): boolean {
    return !this.#closed && this.socket.readyState === WebSocket.OPEN;
  }

  request(request: unknown): Promise<unknown> {
    if (!this.isOpen)
      return Promise.reject(new Error('The connection to the Lumencarta app is closed.'));
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      this.#waiting.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ type: 'request', id, request }));
    });
  }

  close(): void {
    this.socket.close();
  }

  #onMessage(text: string): void {
    let message: { type?: string; id?: number; result?: unknown };
    try {
      message = JSON.parse(text) as typeof message;
    } catch {
      return;
    }
    if (message.type !== 'response' || typeof message.id !== 'number') return;
    const waiting = this.#waiting.get(message.id);
    if (!waiting) return;
    this.#waiting.delete(message.id);
    waiting.resolve(message.result);
  }
}

export interface Router {
  readonly call: SessionCall;
  /** "live" while connected to the app, otherwise "headless". */
  readonly mode: () => 'live' | 'headless';
  close(): void;
}

export interface RouterOptions {
  readonly headless: SessionCall;
  readonly dir: string;
  readonly alive?: (pid: number) => boolean;
  readonly log?: (message: string) => void;
}

/**
 * Routes each request to the running app if there is one, otherwise to the headless session.
 * The decision is made per call, so starting or closing the app takes effect immediately.
 */
export function createRouter(options: RouterOptions): Router {
  let live: LiveConnection | null = null;
  const log = options.log ?? (() => undefined);

  async function ensureLive(): Promise<LiveConnection | null> {
    if (live?.isOpen) return live;
    live = null;
    const discovery = await readDiscovery(options.dir, options.alive);
    if (!discovery) return null;
    if (discovery.protocol !== PROTOCOL_VERSION) {
      throw new Error(
        `The running Lumencarta app speaks bridge protocol ${discovery.protocol}, this MCP server ${PROTOCOL_VERSION}. Rebuild the MCP server (pnpm build:mcp) or update the app.`,
      );
    }
    live = await LiveConnection.connect(discovery);
    log(`Connected to the Lumencarta app (pid ${discovery.pid}); live mode.`);
    return live;
  }

  return {
    async call(request) {
      const connection = await ensureLive();
      return connection ? connection.request(request) : options.headless(request);
    },
    mode: () => (live?.isOpen ? 'live' : 'headless'),
    close() {
      live?.close();
    },
  };
}
