<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { MENUS, type MenuHost, type MenuItem } from '../editor/menu';
  import { keysOf } from '../editor/shortcuts';

  // UI-23 (Q-136): the menu bar, drawn by the app. Alt + the underlined letter opens a menu;
  // arrows move, Enter runs, Escape closes.

  let { host }: { host: MenuHost } = $props();
  const ui = $derived(host.ui);
  const mac = navigator.platform.toLowerCase().includes('mac');

  /** The open menu's index, or null. */
  let open = $state<number | null>(null);
  /** The entry whose list of entries is open beside it (its ID), or null. */
  let sub = $state<string | null>(null);
  let bar: HTMLElement | undefined = $state();

  const enabled = (item: MenuItem): boolean => item.enabled?.(ui, host) ?? true;

  async function openMenu(
    index: number,
    focus: 'first' | 'last' | 'none' = 'first',
  ): Promise<void> {
    open = (index + MENUS.length) % MENUS.length;
    sub = null;
    await tick();
    if (focus === 'none') return;
    const items = [
      ...(bar?.querySelectorAll<HTMLButtonElement>('.items [role^="menuitem"]') ?? []),
    ];
    const usable = items.filter((b) => !b.disabled);
    (focus === 'first' ? usable[0] : usable.at(-1))?.focus();
  }

  function close(): void {
    open = null;
    sub = null;
  }

  /** Opens the list beside an entry; by key its first entry gets the focus. */
  async function openSub(item: MenuItem, focus: boolean): Promise<void> {
    if (!item.submenu || !enabled(item)) return;
    sub = item.id;
    if (!focus) return;
    await tick();
    bar?.querySelector<HTMLButtonElement>('.items .items button')?.focus();
  }

  /** Closes the list beside an entry, back to that entry. Returns whether one had the focus. */
  function leaveSub(): boolean {
    const owner = sub;
    if (owner === null || !focusedItem()?.closest('.items .items')) return false;
    sub = null;
    bar?.querySelector<HTMLButtonElement>(`[data-testid="menu-item-${owner}"]`)?.focus();
    return true;
  }

  function run(item: MenuItem): void {
    if (!enabled(item)) return;
    if (item.submenu) {
      void openSub(item, true);
      return;
    }
    close();
    item.run(host);
  }

  /** Moves the focus within the open menu. */
  function move(step: number): void {
    const list = focusedItem()?.closest('.items') ?? bar?.querySelector('.items');
    const items = [
      ...(list?.querySelectorAll<HTMLButtonElement>(
        ':scope > button:not([disabled]), :scope > .entry > button:not([disabled])',
      ) ?? []),
    ];
    if (items.length === 0) return;
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(at + step + items.length) % items.length]?.focus();
  }

  /** The entry of the open menu that has the focus. */
  function focusedItem(): HTMLButtonElement | null {
    const active = document.activeElement;
    return active instanceof HTMLButtonElement && active.closest('.items') ? active : null;
  }

  function onMenuKey(event: KeyboardEvent): void {
    if (open === null) return;
    const keys: Record<string, () => void> = {
      ArrowDown: () => {
        move(1);
      },
      ArrowUp: () => {
        move(-1);
      },
      ArrowRight: () => {
        const item = MENUS[open ?? 0]?.items.find(
          (i) => i?.submenu && focusedItem()?.dataset['testid'] === `menu-item-${i.id}`,
        );
        if (item) void openSub(item, true);
        else void openMenu(open === null ? 0 : open + 1);
      },
      ArrowLeft: () => {
        if (!leaveSub()) void openMenu(open === null ? 0 : open - 1);
      },
      Escape: () => {
        if (!leaveSub()) close();
      },
      // Enter is also an editor shortcut (finish a shape): the menu runs the focused entry.
      Enter: () => {
        focusedItem()?.click();
      },
      ' ': () => {
        focusedItem()?.click();
      },
      Home: () => void openMenu(open ?? 0, 'first'),
      End: () => void openMenu(open ?? 0, 'last'),
    };
    const action = keys[event.key];
    if (!action) return;
    event.preventDefault();
    event.stopPropagation(); // not also an editor shortcut (Escape, arrows)
    action();
  }

  onMount(() => {
    // Alt + letter opens a menu; while one is open its keys come first (capture phase).
    const onKey = (event: KeyboardEvent): void => {
      if (open !== null && !event.altKey) {
        onMenuKey(event);
        // While a menu is open its keys are not editor shortcuts too ("G", "E", …).
        event.stopPropagation();
        return;
      }
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const index = MENUS.findIndex((m) => m.key === event.key.toLowerCase());
      if (index < 0) return;
      event.preventDefault();
      event.stopPropagation();
      void openMenu(index);
    };
    const onPointer = (event: PointerEvent): void => {
      if (open !== null && !bar?.contains(event.target as Node)) close();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onPointer, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onPointer, true);
    };
  });
</script>

{#snippet entry(item: MenuItem | null, top: boolean)}
  {#if item === null}
    <div class="separator" role="separator"></div>
  {:else if item.submenu}
    <div class="entry">
      <button
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={sub === item.id}
        disabled={!enabled(item)}
        onclick={() => {
          run(item);
        }}
        onpointerenter={() => void openSub(item, false)}
        data-testid="menu-item-{item.id}"
      >
        <span class="check"></span>
        <span class="label">{item.label}</span>
        <span class="keys">▸</span>
      </button>
      {#if sub === item.id}
        <div class="items beside" role="menu" aria-label={item.label}>
          {#each item.submenu(ui) as inner, n (inner?.id ?? `sep-${String(n)}`)}
            {@render entry(inner, false)}
          {/each}
        </div>
      {/if}
    </div>
  {:else}
    <button
      role={item.checked ? 'menuitemcheckbox' : 'menuitem'}
      aria-checked={item.checked ? item.checked(ui) : undefined}
      disabled={!enabled(item)}
      title={item.detail === undefined ? undefined : `${item.label} – ${item.detail}`}
      onclick={() => {
        run(item);
      }}
      onpointerenter={() => {
        if (top) sub = null;
      }}
      data-testid="menu-item-{item.id}"
    >
      <span class="check">{item.checked?.(ui) ? '✓' : ''}</span>
      <span class="label">{item.labelNow?.(ui) ?? item.label}</span>
      {#if item.detail === undefined}
        <span class="keys">{item.shortcut ? keysOf(item.shortcut, mac) : ''}</span>
      {:else}
        <span class="keys detail"><bdi>{item.detail}</bdi></span>
      {/if}
    </button>
  {/if}
{/snippet}

<div class="menubar" role="menubar" aria-label="Menu" bind:this={bar} data-testid="menu-bar">
  {#each MENUS as menu, i (menu.id)}
    <div class="menu">
      <button
        class="title"
        class:open={open === i}
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={open === i}
        onclick={() => {
          if (open === i) close();
          else void openMenu(i, 'none');
        }}
        onpointerenter={() => {
          if (open !== null && open !== i) void openMenu(i, 'none');
        }}
        data-testid="menu-{menu.id}"
      >
        <u>{menu.label.slice(0, 1)}</u>{menu.label.slice(1)}
      </button>
      {#if open === i}
        <div class="items" role="menu" aria-label={menu.label}>
          {#each menu.items as item, k (item?.id ?? `sep-${String(k)}`)}
            {@render entry(item, true)}
          {/each}
        </div>
      {/if}
    </div>
  {/each}
</div>

<style>
  .menubar {
    display: flex;
    align-items: stretch;
    box-sizing: border-box;
    height: 26px;
    padding: 0 6px;
    background: #0f1217;
    border-bottom: 1px solid #262b35;
    color: #d6dae2;
    font:
      13px 'Lumencarta Sans',
      sans-serif;
    position: relative;
    z-index: 30;
  }
  .menu {
    position: relative;
  }
  .title {
    height: 100%;
    padding: 0 10px;
    background: none;
    border: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .title u {
    text-decoration-color: #7d8697;
  }
  .title:hover,
  .title.open {
    background: #222832;
  }
  .items {
    position: absolute;
    top: 100%;
    left: 0;
    min-width: 240px;
    padding: 4px 0;
    background: #1a1e26;
    border: 1px solid #343b47;
    border-radius: 0 0 6px 6px;
    box-shadow: 0 6px 16px rgb(0 0 0 / 40%);
  }
  .entry {
    position: relative;
  }
  .items.beside {
    top: -5px;
    left: 100%;
    width: max-content;
    max-width: min(620px, calc(100vw - 260px));
    border-radius: 6px;
  }
  .items.beside button {
    grid-template-columns: 18px auto minmax(0, 1fr);
    gap: 6px 14px;
  }
  .detail {
    overflow: hidden;
    /* A long folder loses its start: its end tells the maps apart. */
    direction: rtl;
    text-align: right;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .items button {
    display: grid;
    grid-template-columns: 18px 1fr auto;
    gap: 6px;
    align-items: center;
    width: 100%;
    padding: 5px 12px 5px 8px;
    background: none;
    border: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .items button:hover:not(:disabled),
  .items button:focus-visible {
    background: #2b4f8a;
    outline: none;
  }
  .items button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .check {
    color: #f0c46a;
    text-align: center;
  }
  .keys {
    color: #8b93a3;
    font-size: 12px;
  }
  .separator {
    height: 1px;
    margin: 4px 0;
    background: #343b47;
  }
</style>
