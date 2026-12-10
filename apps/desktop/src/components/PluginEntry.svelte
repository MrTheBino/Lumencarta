<script lang="ts">
  import type { EditorController } from '../editor/controller';
  import { choosePluginExportPath } from '../editor/files';
  import { formFields, formParams } from '../editor/plugin-form';
  import type { PluginEntryInfo } from '../editor/plugins';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
    entry: PluginEntryInfo;
  }
  let { controller, ui, entry }: Props = $props();

  const fields = $derived(formFields(entry.params, entry.example));
  let values = $state<Record<string, string | boolean>>({});
  let problem = $state<string | null>(null);
  const layers = $derived(
    (ui.map?.floors ?? []).flatMap((f) =>
      f.layers.map((l) => ({ id: l.id, name: `${f.name} › ${l.name}` })),
    ),
  );

  function valueOf(key: string, initial: string | boolean): string | boolean {
    return values[key] ?? initial;
  }

  /** A layer field shows the active layer unless a layer of this map was chosen. */
  function layerValue(key: string, initial: string | boolean): string {
    const value = textValue(key, initial);
    return layers.some((l) => l.id === value) ? value : (controller.activeLayer()?.layerId ?? '');
  }

  function textValue(key: string, initial: string | boolean): string {
    const value = valueOf(key, initial);
    return typeof value === 'string' ? value : '';
  }

  function set(key: string, value: string | boolean): void {
    values = { ...values, [key]: value };
  }

  async function run(): Promise<void> {
    let params: Record<string, unknown>;
    const filled = { ...values };
    for (const field of fields)
      if (field.kind === 'layer') filled[field.key] = layerValue(field.key, field.initial);
    try {
      params = formParams(fields, filled);
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
      return;
    }
    problem = null;
    if (entry.fileExtension === null) {
      await controller.runPluginCommand(entry.type, params);
      return;
    }
    const path = await choosePluginExportPath(
      entry.fileExtension,
      entry.title,
      ui.map?.name ?? 'map',
    );
    if (path !== null) await controller.exportWithPlugin(entry.type, params, path);
  }
</script>

<details class="entry" data-testid={`plugin-entry-${entry.type}`}>
  <summary>{entry.title}</summary>
  <p class="hint">{entry.description}</p>
  {#each fields as field (field.key)}
    <label title={field.description}>
      <span>{field.label}{field.required ? ' *' : ''}</span>
      {#if field.kind === 'boolean'}
        <input
          type="checkbox"
          checked={valueOf(field.key, field.initial) === true}
          onchange={(e) => {
            set(field.key, e.currentTarget.checked);
          }}
        />
      {:else if field.kind === 'choice'}
        <select
          value={textValue(field.key, field.initial)}
          onchange={(e) => {
            set(field.key, e.currentTarget.value);
          }}
        >
          {#if !field.required}<option value="">(default)</option>{/if}
          {#each field.choices as choice (choice)}
            <option value={choice}>{choice}</option>
          {/each}
        </select>
      {:else if field.kind === 'layer'}
        <select
          value={layerValue(field.key, field.initial)}
          onchange={(e) => {
            set(field.key, e.currentTarget.value);
          }}
        >
          {#each layers as layer (layer.id)}
            <option value={layer.id}>{layer.name}</option>
          {/each}
        </select>
      {:else}
        <input
          type="text"
          inputmode={field.kind === 'number' || field.kind === 'integer' ? 'decimal' : 'text'}
          value={textValue(field.key, field.initial)}
          placeholder={field.required ? '' : '(default)'}
          oninput={(e) => {
            set(field.key, e.currentTarget.value);
          }}
        />
      {/if}
    </label>
  {/each}
  {#if problem}<p class="problem">{problem}</p>{/if}
  <button disabled={ui.pluginBusy} onclick={() => void run()} data-testid="plugin-run">
    {entry.fileExtension === null ? 'Run' : `Export .${entry.fileExtension}…`}
  </button>
</details>

<style>
  .entry {
    border-top: 1px solid #2a303b;
    padding: 6px 0;
  }
  summary {
    cursor: pointer;
  }
  label {
    display: grid;
    grid-template-columns: 110px 1fr;
    align-items: center;
    gap: 6px;
    margin: 4px 0;
  }
  input[type='text'],
  select {
    background: #11151c;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 3px 6px;
    font: inherit;
    min-width: 0;
  }
  .hint {
    color: #8c95a4;
    font-size: 12px;
    margin: 4px 0;
  }
  .problem {
    color: #f08c8c;
    margin: 4px 0;
  }
  button {
    background: #222832;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 4px 9px;
    font: inherit;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.4;
  }
</style>
