<script lang="ts">
  import { isTauri } from '@tauri-apps/api/core';
  import type { EditorController } from '../editor/controller';
  import type { EditorUiState } from '../editor/ui-state.svelte';
  import PluginEntry from './PluginEntry.svelte';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
  }
  let { controller, ui }: Props = $props();

  const PERMISSION_TEXT: Record<string, string> = {
    'files.read': 'Read files',
    'files.write': 'Write files',
  };

  function decision(pluginId: string, permission: string): 'granted' | 'denied' | null {
    return ui.pluginGrants.permissions[pluginId]?.[permission] ?? null;
  }

  async function reload(): Promise<void> {
    const host = controller.plugins?.host;
    if (host) await controller.loadPlugins(host);
  }
</script>

<section class="panel" data-testid="plugins-panel">
  <header>
    <h2>Plugins</h2>
    <button onclick={() => (ui.pluginsOpen = false)} aria-label="Close">×</button>
  </header>
  <div class="path" title={ui.pluginsDir}>{ui.pluginsDir}</div>
  <div class="actions">
    <button
      disabled={!isTauri()}
      onclick={() => void controller.chooseAndInstallPlugin('file')}
      title="Install or update a plugin from a .lcplugin file"
      data-testid="plugin-install"
    >
      Install…
    </button>
    <button
      disabled={!isTauri()}
      onclick={() => void controller.chooseAndInstallPlugin('folder')}
      title="Install or update a built plugin from its folder"
    >
      Install folder…
    </button>
    <button onclick={() => void reload()}>Reload</button>
  </div>
  <div class="hint">
    Plugins run in a sandbox. They can read or write files only with your permission.
  </div>
  {#if ui.pluginStatuses.length === 0}
    <div class="summary">No plugins installed.</div>
  {/if}
  <ul>
    {#each ui.pluginStatuses as plugin (plugin.folder)}
      <li class:error={plugin.error !== null} data-testid={`plugin-${plugin.folder}`}>
        <div class="title">
          {#if plugin.id !== null}
            {@const id = plugin.id}
            <input
              type="checkbox"
              checked={plugin.enabled}
              title={plugin.enabled ? 'On: switch off' : 'Off: switch on'}
              onchange={(e) => void controller.setPluginEnabled(id, e.currentTarget.checked)}
              data-testid="plugin-enabled"
            />
          {/if}
          <strong>{plugin.name}</strong>
          {#if plugin.version}<small>{plugin.version}</small>{/if}
          {#if plugin.id !== null}
            {@const id = plugin.id}
            <button
              class="remove"
              title="Remove this plugin"
              onclick={() => void controller.removePlugin(id, plugin.name)}
              data-testid="plugin-remove"
            >
              Remove
            </button>
          {/if}
        </div>
        {#if !plugin.enabled}
          <small>Switched off: its commands are not offered (also not to Claude).</small>
        {:else if plugin.error !== null}
          <small class="problem">{plugin.error}</small>
        {:else}
          {#if plugin.description}<small>{plugin.description}</small>{/if}
          {#each plugin.permissions as permission (permission)}
            {@const state = plugin.id === null ? null : decision(plugin.id, permission)}
            <div class="permission" data-testid={`permission-${permission}`}>
              <span>
                {PERMISSION_TEXT[permission] ?? permission}:
                <em>{state ?? 'asks for permission'}</em>
              </span>
              <button
                class:chosen={state === 'granted'}
                onclick={() =>
                  plugin.id &&
                  void controller.decidePluginPermission(plugin.id, permission, 'granted')}
              >
                Allow
              </button>
              <button
                class:chosen={state === 'denied'}
                onclick={() =>
                  plugin.id &&
                  void controller.decidePluginPermission(plugin.id, permission, 'denied')}
              >
                Deny
              </button>
            </div>
          {/each}
          {#each plugin.entries as entry (entry.type)}
            <PluginEntry {controller} {ui} {entry} />
          {/each}
        {/if}
      </li>
    {/each}
  </ul>
</section>

<style>
  .panel {
    position: absolute;
    top: 52px;
    right: 12px;
    z-index: 6;
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 420px;
    max-height: calc(100% - 70px);
    overflow-y: auto;
    padding: 12px;
    background: #1a1e26;
    border: 1px solid #343b47;
    border-radius: 6px;
    color: #d6dae2;
    font:
      13px 'Lumencarta Sans',
      sans-serif;
  }
  header {
    display: flex;
    justify-content: space-between;
  }
  h2 {
    margin: 0;
    font-size: 14px;
  }
  .path {
    font-family: 'Lumencarta Mono', monospace;
    word-break: break-all;
  }
  .hint,
  small {
    display: block;
    color: #8c95a4;
    font-size: 12px;
  }
  .problem {
    color: #f08c8c;
  }
  .actions {
    display: flex;
    gap: 6px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  li {
    border: 1px solid #2a303b;
    border-radius: 4px;
    padding: 8px;
  }
  .title {
    display: flex;
    gap: 8px;
    align-items: baseline;
  }
  .title .remove {
    margin-left: auto;
    padding: 1px 6px;
    font-size: 11px;
  }
  .permission {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 6px 0;
  }
  .permission span {
    flex: 1;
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
    cursor: default;
  }
  button.chosen {
    background: #34507a;
  }
</style>
