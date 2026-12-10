import type { MapState } from '@lumencarta/core';

/**
 * Messages between a plugin's worker and its host (ADR-0019). Part of the plugin API: a change
 * that old plugins cannot answer needs a new API major version.
 */

/** What a plugin may ask the host to do; each needs the permission of the same name. */
export const PERMISSIONS = ['files.read', 'files.write'] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** A JSON Schema object, as `z.toJSONSchema` writes it. */
export type JsonSchema = Record<string, unknown>;

export interface CommandDescription {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly params: JsonSchema;
  readonly example: Record<string, unknown>;
}

export interface ExporterDescription extends CommandDescription {
  readonly fileExtension: string;
}

export interface PluginDescription {
  readonly apiVersion: number;
  readonly commands: readonly CommandDescription[];
  readonly exporters: readonly ExporterDescription[];
}

export interface WireError {
  readonly code: string;
  readonly message: string;
}

export type HostMessage =
  | { readonly kind: 'describe'; readonly id: number }
  | {
      readonly kind: 'run' | 'export';
      readonly id: number;
      readonly name: string;
      readonly map: MapState;
      readonly params: unknown;
    }
  /** The answer to a `call` of the plugin. */
  | { readonly kind: 'reply'; readonly id: number; readonly ok: true; readonly value: unknown }
  | { readonly kind: 'reply'; readonly id: number; readonly ok: false; readonly error: WireError };

export type PluginMessage =
  | { readonly kind: 'result'; readonly id: number; readonly ok: true; readonly value: unknown }
  | { readonly kind: 'result'; readonly id: number; readonly ok: false; readonly error: WireError }
  | {
      readonly kind: 'call';
      readonly id: number;
      readonly method: 'files.read' | 'files.write' | 'log';
      readonly args: readonly unknown[];
    };

/**
 * The channel the host's worker bootstrap puts on `globalThis.__lumencartaHost` before the
 * plugin's code runs.
 */
export interface HostChannel {
  send(message: PluginMessage): void;
  onMessage(handler: (message: HostMessage) => void): void;
}

export const HOST_CHANNEL_KEY = '__lumencartaHost';
