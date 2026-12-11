/**
 * Recorded actions (ADR-0025): the map at the start and every change as it was applied, so a
 * session can be replayed exactly – for bug reports and repeatable tests. Pure; no file access.
 */
import { z } from 'zod';
import type { Invocation } from '../commands/types';
import { MapDocument, type DocumentStep } from '../document/document';
import { CURRENT_FORMAT, parseMap, serializeMap } from '../file/format';
import type { MapState } from '../model/types';
import type { ExtensionRegistry } from '../registry/registry';

export const RECORDING_FORMAT = 'lumencarta-recording';
export const RECORDING_VERSION = 1;

/** A map as in a map file: `{format, version, map}`, so older maps migrate when replayed. */
type MapEnvelope = Record<string, unknown>;

export type RecordingStep =
  | { readonly do: Invocation }
  | { readonly transaction: string; readonly steps: readonly Invocation[] }
  | { readonly undo: number }
  | { readonly redo: number }
  | { readonly replace: MapEnvelope };

export interface Recording {
  readonly format: typeof RECORDING_FORMAT;
  readonly version: number;
  /** The Lumencarta version that recorded it. */
  readonly app: string;
  /** When recording started, ISO 8601. */
  readonly started: string;
  readonly map: MapEnvelope;
  readonly steps: readonly RecordingStep[];
  /** The map when recording stopped (a replay must give it). */
  readonly end: MapEnvelope;
}

const envelope = (map: MapState): MapEnvelope =>
  JSON.parse(serializeMap(map, CURRENT_FORMAT)) as MapEnvelope;

/** Records the changes of a document until `stop` is called. */
export class Recorder {
  readonly #steps: RecordingStep[] = [];
  readonly #start: MapEnvelope;
  readonly #started: string;
  readonly #unobserve: () => void;

  constructor(
    private readonly document: MapDocument,
    private readonly app: string,
    now: Date = new Date(),
  ) {
    this.#start = envelope(document.state);
    this.#started = now.toISOString();
    this.#unobserve = document.observeSteps((step) => {
      this.#steps.push(toRecordingStep(step));
    });
  }

  /** Steps recorded so far. */
  get length(): number {
    return this.#steps.length;
  }

  /** Stops recording and returns the recording. */
  stop(): Recording {
    this.#unobserve();
    return {
      format: RECORDING_FORMAT,
      version: RECORDING_VERSION,
      app: this.app,
      started: this.#started,
      map: this.#start,
      steps: [...this.#steps],
      end: envelope(this.document.state),
    };
  }
}

function toRecordingStep(step: DocumentStep): RecordingStep {
  if ('replace' in step) return { replace: envelope(step.replace) };
  return step;
}

/** The recording as file text: two-space JSON with a trailing newline. */
export function serializeRecording(recording: Recording): string {
  return `${JSON.stringify(recording, null, 2)}\n`;
}

const invocationSchema = z.object({ type: z.string().min(1), params: z.unknown() }).strict();
const stepSchema = z.union([
  z.object({ do: invocationSchema }).strict(),
  z.object({ transaction: z.string(), steps: z.array(invocationSchema) }).strict(),
  z.object({ undo: z.number().int().min(1) }).strict(),
  z.object({ redo: z.number().int().min(1) }).strict(),
  z.object({ replace: z.record(z.string(), z.unknown()) }).strict(),
]);
const recordingSchema = z
  .object({
    format: z.literal(RECORDING_FORMAT),
    version: z.number().int().min(1),
    app: z.string(),
    started: z.string(),
    map: z.record(z.string(), z.unknown()),
    steps: z.array(stepSchema),
    end: z.record(z.string(), z.unknown()),
  })
  .strict();

export type RecordingResult =
  | { readonly ok: true; readonly recording: Recording }
  | { readonly ok: false; readonly message: string };

/** Reads a recording file; never throws. */
export function parseRecording(text: string): RecordingResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { ok: false, message: `The recording is not valid JSON: ${(error as Error).message}` };
  }
  if (
    typeof raw !== 'object' ||
    raw === null ||
    (raw as { format?: unknown }).format !== RECORDING_FORMAT
  )
    return { ok: false, message: 'This is not a Lumencarta recording (.lcrec).' };
  const version = (raw as { version?: unknown }).version;
  if (typeof version === 'number' && version > RECORDING_VERSION)
    return {
      ok: false,
      message: `The recording was made by a newer Lumencarta (recording format ${String(version)}; this version reads up to ${String(RECORDING_VERSION)}). Update Lumencarta.`,
    };
  const parsed = recordingSchema.safeParse(raw);
  if (!parsed.success)
    return {
      ok: false,
      message: `The recording is damaged: ${parsed.error.issues
        .slice(0, 3)
        .map((i) => `${i.path.join('.') || '(file)'}: ${i.message}`)
        .join('; ')}`,
    };
  return { ok: true, recording: parsed.data };
}

export type ReplayResult =
  | {
      readonly ok: true;
      readonly map: MapState;
      /** Whether the replayed map equals the recorded end map exactly. */
      readonly matches: boolean;
      readonly steps: number;
    }
  | {
      readonly ok: false;
      readonly message: string;
      /** The step that failed, counted from 1 (0: the start map). */
      readonly step: number;
      /** The map as far as it got. */
      readonly map: MapState | null;
    };

function readMap(env: MapEnvelope, registry: ExtensionRegistry): MapState | string {
  const result = parseMap(JSON.stringify(env), CURRENT_FORMAT, registry);
  return result.ok ? result.map : result.error.message;
}

/** Replays a recording in a fresh document: the start map, then every step. */
export function replayRecording(registry: ExtensionRegistry, recording: Recording): ReplayResult {
  const start = readMap(recording.map, registry);
  if (typeof start === 'string')
    return { ok: false, step: 0, map: null, message: `The start map cannot be read: ${start}` };
  const doc = new MapDocument(registry, start);
  const fail = (step: number, message: string): ReplayResult => ({
    ok: false,
    step,
    map: doc.state,
    message: `Step ${String(step)}: ${message}`,
  });
  for (const [index, step] of recording.steps.entries()) {
    const n = index + 1;
    if ('do' in step) {
      const result = doc.dispatch(step.do);
      if (!result.ok) return fail(n, `${step.do.type} failed: ${result.error.message}`);
    } else if ('transaction' in step) {
      let failure: string | null = null;
      try {
        doc.transaction(step.transaction, () => {
          for (const invocation of step.steps) {
            const result = doc.dispatch(invocation);
            if (!result.ok) throw new Error(`${invocation.type} failed: ${result.error.message}`);
          }
        });
      } catch (error) {
        failure = error instanceof Error ? error.message : String(error);
      }
      if (failure !== null) return fail(n, `"${step.transaction}": ${failure}`);
    } else if ('undo' in step) {
      const undone = doc.undo(step.undo);
      if (undone.length !== step.undo)
        return fail(n, `undo ${String(step.undo)} reverted only ${String(undone.length)} steps`);
    } else if ('redo' in step) {
      const redone = doc.redo(step.redo);
      if (redone.length !== step.redo)
        return fail(n, `redo ${String(step.redo)} repeated only ${String(redone.length)} steps`);
    } else {
      const map = readMap(step.replace, registry);
      if (typeof map === 'string') return fail(n, `the new map cannot be read: ${map}`);
      doc.replace(map);
    }
  }
  const end = readMap(recording.end, registry);
  // Compared in the file form (sorted keys), so the order of fields does not matter.
  const matches = typeof end !== 'string' && serializeMap(end) === serializeMap(doc.state);
  return { ok: true, map: doc.state, matches, steps: recording.steps.length };
}
