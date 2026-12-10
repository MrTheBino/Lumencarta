import { z } from 'zod';
import {
  API_VERSION,
  NAME_PATTERN,
  type PluginCommand,
  type PluginContext,
  type PluginDefinition,
  type PluginExporter,
} from './define';
import type {
  CommandDescription,
  HostChannel,
  HostMessage,
  PluginDescription,
  WireError,
} from './protocol';

/** Thrown inside a plugin when the host refuses a call (missing permission, file error). */
export class HostCallError extends Error {
  override readonly name = 'HostCallError';
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function describeEntry(entry: PluginCommand | PluginExporter): CommandDescription {
  if (!NAME_PATTERN.test(entry.name)) {
    throw new Error(
      `Invalid command name "${entry.name}": use lower case letters, digits and dashes, starting with a letter.`,
    );
  }
  return {
    name: entry.name,
    title: entry.title,
    description: entry.description,
    params: z.toJSONSchema(entry.params, { io: 'input', unrepresentable: 'any' }),
    example: entry.example,
  };
}

/** What the plugin offers, as plain data for the host. */
export function describePlugin(plugin: PluginDefinition): PluginDescription {
  const commands = (plugin.commands ?? []).map(describeEntry);
  const exporters = (plugin.exporters ?? []).map((e) => ({
    ...describeEntry(e),
    fileExtension: e.fileExtension,
  }));
  const names = [...commands, ...exporters].map((c) => c.name);
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice !== undefined) throw new Error(`The name "${twice}" is used twice.`);
  return { apiVersion: API_VERSION, commands, exporters };
}

function toWireError(error: unknown): WireError {
  if (error instanceof HostCallError) return { code: error.code, message: error.message };
  if (error instanceof z.ZodError) {
    return {
      code: 'invalid_params',
      message: error.issues
        .map((i) => `${i.path.join('.') || '(params)'}: ${i.message}`)
        .join('; '),
    };
  }
  return { code: 'plugin_failed', message: error instanceof Error ? error.message : String(error) };
}

function randomId(): string {
  return `p-${crypto.randomUUID()}`;
}

/**
 * Answers the host's messages for `plugin` (worker side). `definePlugin` calls it when it runs
 * inside a host's worker.
 */
export function servePlugin(plugin: PluginDefinition, channel: HostChannel): void {
  let nextCall = 1;
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  const call = (method: 'files.read' | 'files.write' | 'log', args: unknown[]): Promise<unknown> =>
    new Promise((resolve, reject) => {
      const id = nextCall++;
      pending.set(id, { resolve, reject });
      channel.send({ kind: 'call', id, method, args });
    });
  const context: PluginContext = {
    files: {
      read: async (path) => String(await call('files.read', [path])),
      write: async (path, text) => {
        await call('files.write', [path, text]);
      },
    },
    log: (message) => {
      void call('log', [message]);
    },
    newId: randomId,
  };

  const handle = async (message: HostMessage): Promise<unknown> => {
    switch (message.kind) {
      case 'describe':
        return describePlugin(plugin);
      case 'run': {
        const command = plugin.commands?.find((c) => c.name === message.name);
        if (!command) throw new Error(`This plugin has no command "${message.name}".`);
        return command.run(message.map, command.params.parse(message.params), context);
      }
      case 'export': {
        const exporter = plugin.exporters?.find((c) => c.name === message.name);
        if (!exporter) throw new Error(`This plugin has no exporter "${message.name}".`);
        return exporter.run(message.map, exporter.params.parse(message.params), context);
      }
      case 'reply':
        return undefined;
    }
  };

  channel.onMessage((message) => {
    if (message.kind === 'reply') {
      const waiting = pending.get(message.id);
      pending.delete(message.id);
      if (!waiting) return;
      if (message.ok) waiting.resolve(message.value);
      else waiting.reject(new HostCallError(message.error.code, message.error.message));
      return;
    }
    const { id } = message;
    handle(message).then(
      (value) => {
        try {
          channel.send({ kind: 'result', id, ok: true, value });
        } catch (error) {
          channel.send({
            kind: 'result',
            id,
            ok: false,
            error: {
              code: 'invalid_result',
              message: `The result cannot be sent: ${toWireError(error).message}`,
            },
          });
        }
      },
      (error: unknown) => {
        channel.send({ kind: 'result', id, ok: false, error: toWireError(error) });
      },
    );
  });
}
