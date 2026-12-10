import type { z } from 'zod';
import type { CommandDefinition } from '../commands/types';
import type {
  PluginCommandDefinition,
  PluginExporterDefinition,
} from '../plugin-commands/definitions';

/** Something that can be registered under a unique ID. */
interface Registrable {
  readonly id: string;
}

/** One kind of extension (commands, generators, …). IDs are unique within a slot. */
export class RegistrySlot<T> {
  readonly #entries = new Map<string, T>();

  constructor(
    private readonly what: string,
    private readonly idOf: (entry: T) => string,
  ) {}

  register(entry: T): void {
    const id = this.idOf(entry);
    if (this.#entries.has(id)) {
      throw new Error(`${this.what} "${id}" is already registered. IDs must be unique.`);
    }
    this.#entries.set(id, entry);
  }

  get(id: string): T | undefined {
    return this.#entries.get(id);
  }

  has(id: string): boolean {
    return this.#entries.has(id);
  }

  list(): T[] {
    return [...this.#entries.values()];
  }

  /** Removes every entry for which `test` is true. */
  removeWhere(test: (entry: T) => boolean): void {
    for (const [id, entry] of this.#entries) if (test(entry)) this.#entries.delete(id);
  }
}

/** A kind of element that can live on a layer (e.g. `asset` in phase 2, `room` in phase 3). */
export interface ElementKindDefinition extends Registrable {
  readonly title: string;
  /** Validates elements of this kind in commands and when loading files. */
  readonly schema?: z.ZodType;
}

/** An interactive editor tool (e.g. room tool, terrain brush). */
export interface ToolDefinition extends Registrable {
  readonly title: string;
}

/** A procedural generator (e.g. caves). */
export interface GeneratorDefinition extends Registrable {
  readonly title: string;
}

/** Reads another format into a map (e.g. `.dungeondraft_map`). */
export interface ImporterDefinition extends Registrable {
  readonly title: string;
  readonly fileExtensions: readonly string[];
}

/** Writes a map to another format (e.g. PNG, dd2vtt). */
export interface ExporterDefinition extends Registrable {
  readonly title: string;
  readonly fileExtensions: readonly string[];
}

/**
 * The extension registry. Built-in features register here exactly like plugins will
 * (roadmap principle 6, CLAUDE.md rule 7). Nothing is hard-wired.
 */
export class ExtensionRegistry {
  readonly commands = new RegistrySlot<CommandDefinition>('Command', (c) => c.type);
  readonly elementKinds = new RegistrySlot<ElementKindDefinition>('Element kind', (k) => k.id);
  readonly tools = new RegistrySlot<ToolDefinition>('Tool', (t) => t.id);
  readonly generators = new RegistrySlot<GeneratorDefinition>('Generator', (g) => g.id);
  readonly importers = new RegistrySlot<ImporterDefinition>('Importer', (i) => i.id);
  readonly exporters = new RegistrySlot<ExporterDefinition>('Exporter', (e) => e.id);
  /** Commands of plugins (ADR-0019): asynchronous, run in a sandbox. */
  readonly pluginCommands = new RegistrySlot<PluginCommandDefinition>(
    'Plugin command',
    (c) => c.type,
  );
  readonly pluginExporters = new RegistrySlot<PluginExporterDefinition>(
    'Plugin exporter',
    (e) => e.type,
  );

  /** Registers a command; its type and MCP tool name must also be unique. */
  registerCommand(command: CommandDefinition): void {
    this.#checkUnique(command.type, command.mcpName);
    this.commands.register(command);
  }

  /** Registers a plugin command; its type and MCP tool name must be unique among all commands. */
  registerPluginCommand(command: PluginCommandDefinition): void {
    this.#checkUnique(command.type, command.mcpName);
    this.pluginCommands.register(command);
  }

  /** Registers a plugin exporter; its type and MCP tool name must be unique among all commands. */
  registerPluginExporter(exporter: PluginExporterDefinition): void {
    this.#checkUnique(exporter.type, exporter.mcpName);
    this.pluginExporters.register(exporter);
  }

  /** Removes everything a plugin registered (when it is reloaded or turned off). */
  unregisterPlugin(pluginId: string): void {
    this.pluginCommands.removeWhere((c) => c.pluginId === pluginId);
    this.pluginExporters.removeWhere((e) => e.pluginId === pluginId);
  }

  #checkUnique(type: string, mcpName: string): void {
    const all = [
      ...this.commands.list(),
      ...this.pluginCommands.list(),
      ...this.pluginExporters.list(),
    ];
    const clash = all.find((c) => c.mcpName === mcpName);
    if (clash) {
      throw new Error(
        `MCP tool name "${mcpName}" of command "${type}" is already used by "${clash.type}".`,
      );
    }
    if (all.some((c) => c.type === type))
      throw new Error(`Command "${type}" is already registered. IDs must be unique.`);
  }
}
