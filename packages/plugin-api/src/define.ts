import type { MapState } from '@lumencarta/core';
import type { z } from 'zod';

/** Major version of the plugin API. `apiVersion` in plugin.json must name it. */
export const API_VERSION = 1;

/** What the host offers a running plugin. File access needs the permissions in plugin.json. */
export interface PluginContext {
  readonly files: {
    /** Reads a text file. Needs the permission `files.read`, granted by the user. */
    read(path: string): Promise<string>;
    /** Writes a text file. Needs the permission `files.write`, granted by the user. */
    write(path: string, text: string): Promise<void>;
  };
  /** Writes a line to the host's log (MCP server: stderr; app: the developer console). */
  log(message: string): void;
  /** A new, unique element ID. */
  newId(): string;
}

/** A command: changes elements of the map it gets and returns the new map. */
export interface PluginCommand<S extends z.ZodObject = z.ZodObject> {
  /** Lower case with dashes, e.g. `scatter`. Type: `<plugin id>.<name>`; MCP tool: `<plugin_id>_<name>`. */
  readonly name: string;
  /** Short label, also the label of the undo step. */
  readonly title: string;
  /** What it does, for the MCP tool description: say what each parameter means. */
  readonly description: string;
  readonly params: S;
  /** A valid call, shown in the MCP tool description. */
  readonly example: z.input<S>;
  /**
   * Gets a copy of the map; returns the changed map. API 1: only elements on existing layers may
   * change. Throw an Error to fail with its message; the map then stays as it was.
   */
  run(map: MapState, params: z.output<S>, context: PluginContext): MapState | Promise<MapState>;
}

/** An exporter: turns the map into the text of a file. The host writes the file. */
export interface PluginExporter<S extends z.ZodObject = z.ZodObject> {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  /** Without the dot, e.g. `json`. */
  readonly fileExtension: string;
  readonly params: S;
  readonly example: z.input<S>;
  run(map: MapState, params: z.output<S>, context: PluginContext): string | Promise<string>;
}

export interface PluginDefinition {
  readonly commands?: readonly PluginCommand[];
  readonly exporters?: readonly PluginExporter[];
}

/** Declares a command with its parameter types inferred from `params`. */
export function pluginCommand<S extends z.ZodObject>(command: PluginCommand<S>): PluginCommand {
  return command;
}

/** Declares an exporter with its parameter types inferred from `params`. */
export function pluginExporter<S extends z.ZodObject>(exporter: PluginExporter<S>): PluginExporter {
  return exporter;
}

export const NAME_PATTERN = /^[a-z][a-z0-9-]{0,39}$/;
