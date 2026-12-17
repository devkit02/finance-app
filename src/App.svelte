<script lang="ts">
  import { onMount } from 'svelte';
  import { useRegisterSW } from 'virtual:pwa-register/svelte';
  import EntrySheet from './components/EntrySheet.svelte';
  import Icon from './components/Icon.svelte';
  import { rates } from './lib/rates.svelte';
  import { router } from './lib/router.svelte';
  import { app } from './lib/store.svelte';
  import { ui } from './lib/ui.svelte';
  import Accounts from './screens/Accounts.svelte';
  import Analytics from './screens/Analytics.svelte';
  import Settings from './screens/Settings.svelte';
  import Transactions from './screens/Transactions.svelte';

  const { needRefresh, updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // Проверять новую версию раз в час и при возвращении в приложение.
      if (!reg) return;
      setInterval(() => reg.update(), 60 * 60 * 1000);
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && reg.update());
    },
  });

  onMount(() => {
    app.init();
    rates.load();
  });

  const tabs = [
    { path: '/', icon: 'wallet', label: 'Счета' },
    { path: '/ops', icon: 'list', label: 'Операции' },
    { path: '/stats', icon: 'pie', label: 'Аналитика' },
    { path: '/settings', icon: 'settings', label: 'Настройки' },
  ];

  $effect(() => {
    void router.path;
    window.scrollTo(0, 0);
  });

  const showAuthBanner = $derived(app.error?.kind === 'auth' && router.path !== '/settings');
</script>

<div class="shell">
  {#if showAuthBanner}
    <a class="banner" href="#/settings">
      <Icon name="alert" size={18} />
      <span>{app.error?.message}</span>
    </a>
  {/if}

  <main>
    {#if router.path === '/ops'}
      <Transactions />
    {:else if router.path === '/stats'}
      <Analytics />
    {:else if router.path === '/settings'}
      <Settings />
    {:else}
      <Accounts />
    {/if}
  </main>

  <nav class="tabbar">
    <div class="tabs">
      {#each tabs.slice(0, 2) as t (t.path)}
        <a href={'#' + t.path} class:on={router.path === t.path}><Icon name={t.icon} size={23} /><span>{t.label}</span></a>
      {/each}
      <button class="add" onclick={() => ui.openNew()} aria-label="Новая операция" disabled={!app.snapshot}>
        <Icon name="plus" size={28} stroke={2.4} />
      </button>
      {#each tabs.slice(2) as t (t.path)}
        <a href={'#' + t.path} class:on={router.path === t.path}><Icon name={t.icon} size={23} /><span>{t.label}</span></a>
      {/each}
    </div>
  </nav>

  {#if ui.entry}
    {#key ui.entry}
      <EntrySheet entry={ui.entry} />
    {/key}
  {/if}

  {#if ui.toast}
    <div class="toast" role="status">{ui.toast}</div>
  {/if}

  {#if $needRefresh}
    <div class="update">
      <span>Есть новая версия</span>
      <button onclick={() => updateServiceWorker(true)}>Обновить</button>
    </div>
  {/if}
</div>

<style>
  .shell {
    min-height: 100dvh;
    padding-bottom: calc(var(--nav-h) + var(--safe-bottom) + 16px);
  }
  .banner {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: calc(var(--safe-top) + 10px) 16px 10px;
    background: var(--warn-soft);
    color: var(--warn);
    font-size: 14px;
    font-weight: 550;
    text-decoration: none;
  }
  .banner + main :global(header) {
    padding-top: 10px;
  }
  .tabbar {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 20;
    padding-bottom: var(--safe-bottom);
    background: color-mix(in srgb, var(--surface) 86%, transparent);
    backdrop-filter: saturate(180%) blur(20px);
    -webkit-backdrop-filter: saturate(180%) blur(20px);
    border-top: 1px solid var(--line);
  }
  .tabs {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    align-items: center;
    max-width: 640px;
    height: var(--nav-h);
    margin: 0 auto;
  }
  .tabs a {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    font-size: 10.5px;
    font-weight: 600;
    color: var(--text-3);
    text-decoration: none;
    padding-top: 4px;
  }
  .tabs a.on {
    color: var(--accent);
  }
  .add {
    justify-self: center;
    display: grid;
    place-items: center;
    width: 54px;
    height: 54px;
    border-radius: 18px;
    background: linear-gradient(145deg, var(--accent-2), var(--accent));
    color: var(--on-accent);
    box-shadow: 0 6px 18px color-mix(in srgb, var(--accent) 40%, transparent);
    transition: transform 0.12s ease;
  }
  .add:active {
    transform: scale(0.92);
  }
  .add:disabled {
    opacity: 0.4;
  }
  .toast {
    position: fixed;
    left: 50%;
    bottom: calc(var(--nav-h) + var(--safe-bottom) + 18px);
    transform: translateX(-50%);
    z-index: 60;
    max-width: calc(100% - 32px);
    padding: 10px 16px;
    border-radius: 14px;
    background: var(--text);
    color: var(--bg);
    font-size: 14px;
    font-weight: 550;
    box-shadow: var(--shadow-lg);
    animation: pop 0.2s ease;
  }
  .update {
    position: fixed;
    left: 16px;
    right: 16px;
    top: calc(var(--safe-top) + 8px);
    z-index: 70;
    max-width: 480px;
    margin: 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 10px 10px 16px;
    border-radius: 16px;
    background: var(--surface);
    box-shadow: var(--shadow-lg);
    font-weight: 600;
  }
  .update button {
    padding: 8px 14px;
    border-radius: 10px;
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 650;
  }
  @keyframes pop {
    from {
      opacity: 0;
      transform: translate(-50%, 8px);
    }
  }
</style>
