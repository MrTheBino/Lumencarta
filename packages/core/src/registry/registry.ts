import type { z } from 'zod';
import type { CommandDefinition } from '../commands/types';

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

  /** Registers a command; its MCP tool name must also be unique. */
  registerCommand(command: CommandDefinition): void {
    const clash = this.commands.list().find((c) => c.mcpName === command.mcpName);
    if (clash) {
      throw new Error(
        `MCP tool name "${command.mcpName}" of command "${command.type}" is already used by "${clash.type}".`,
      );
    }
    this.commands.register(command);
  }
}
