<script lang="ts">
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';

  const pending = $derived(app.outbox.length);
  const offline = $derived(app.error?.kind === 'offline');
  const failed = $derived(!!app.error && !offline);

  function click() {
    if (!app.configured) {
      location.hash = '#/settings';
      return;
    }
    if (app.error && !app.syncing) ui.flash(app.error.message);
    app.sync();
  }

  const title = $derived(
    !app.configured
      ? 'Подключите репозиторий в настройках'
      : app.syncing
        ? 'Синхронизация…'
        : app.error
          ? app.error.message
          : pending
            ? `Не отправлено: ${pending}`
            : 'Всё синхронизировано',
  );
</script>

<button class="sync" class:failed class:offline onclick={click} aria-label={title} {title}>
  <span class="icon" class:spinning={app.syncing}><Icon name={offline ? 'offline' : 'sync'} size={20} /></span>
  {#if pending}
    <span class="badge num"><Icon name="up" size={11} stroke={3} />{pending}</span>
  {:else if failed}
    <span class="dot"></span>
  {/if}
</button>

<style>
  .sync {
    position: relative;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--surface);
    box-shadow: var(--shadow);
    color: var(--accent);
    transition: transform 0.1s ease;
  }
  .sync:active {
    transform: scale(0.92);
  }
  .sync.offline {
    color: var(--text-3);
  }
  .sync.failed {
    color: var(--neg);
  }
  .icon {
    display: grid;
  }
  .spinning {
    animation: spin 0.9s linear infinite;
  }
  .badge {
    position: absolute;
    top: -4px;
    right: -6px;
    display: inline-flex;
    align-items: center;
    gap: 1px;
    min-width: 20px;
    height: 20px;
    padding: 0 5px 0 3px;
    border-radius: 10px;
    background: var(--warn);
    color: #fff;
    font-size: 12px;
    font-weight: 700;
    border: 2px solid var(--bg);
  }
  .dot {
    position: absolute;
    top: 2px;
    right: 2px;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--neg);
    border: 2px solid var(--bg);
  }
</style>
