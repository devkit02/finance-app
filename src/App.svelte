<script lang="ts">
  import { onMount } from 'svelte';
  import { useRegisterSW } from 'virtual:pwa-register/svelte';
  import AccountSheet from './components/AccountSheet.svelte';
  import AddButton from './components/AddButton.svelte';
  import Icon from './components/Icon.svelte';
  import TabBar from './components/TabBar.svelte';
  import TxnForm from './components/TxnForm.svelte';
  import { trackViewport } from './lib/keyboard';
  import { rates } from './lib/rates.svelte';
  import { router } from './lib/router.svelte';
  import { app } from './lib/store.svelte';
  import { ui } from './lib/ui.svelte';
  import Accounts from './screens/Accounts.svelte';
  import Analytics from './screens/Analytics.svelte';
  import Asset from './screens/Asset.svelte';
  import Budgets from './screens/Budgets.svelte';
  import Capital from './screens/Capital.svelte';
  import Invest from './screens/Invest.svelte';
  import Projection from './screens/Projection.svelte';
  import Settings from './screens/Settings.svelte';
  import Transactions from './screens/Transactions.svelte';

  const { needRefresh, updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // Check for a new version once an hour and on returning to the app.
      if (!reg) return;
      setInterval(() => reg.update(), 60 * 60 * 1000);
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && reg.update());
    },
  });

  onMount(() => {
    app.init();
    rates.load();
    return trackViewport();
  });

  $effect(() => {
    void router.path;
    window.scrollTo(0, 0);
  });

  const showAuthBanner = $derived(app.error?.kind === 'auth' && router.path !== '/settings');
  // The «+» button only where adding belongs: transactions, and accounts (a new account).
  const showAdd = $derived(router.path === '/ops' || router.path === '/accounts');
</script>

<div class="shell" class:with-add={showAdd}>
  {#if showAuthBanner}
    <a class="banner" href="#/settings">
      <Icon name="alert" size={18} />
      <span>{app.error?.message}</span>
    </a>
  {/if}

  <main>
    {#if router.path === '/accounts'}
      <Accounts />
    {:else if router.path === '/stats'}
      <Analytics />
    {:else if router.path === '/budgets'}
      <Budgets />
    {:else if router.path === '/capital'}
      <Capital />
    {:else if router.path === '/projection'}
      <Projection />
    {:else if router.path === '/asset'}
      {#key router.params.id}
        <Asset id={router.params.id ?? ''} />
      {/key}
    {:else if router.path === '/invest'}
      {#key router.params.id}
        <Invest id={router.params.id ?? ''} />
      {/key}
    {:else if router.path === '/settings'}
      <Settings />
    {:else}
      <Transactions />
    {/if}
  </main>

  {#if showAdd}<AddButton />{/if}
  <TabBar />

  {#if ui.entry}
    {#key ui.entry}
      <TxnForm entry={ui.entry} />
    {/key}
  {/if}

  {#if ui.newAccount}
    <AccountSheet />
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
    /* Room for the tab bar, and the «+» button above it, so they don't cover the last row. */
    padding-bottom: calc(var(--tabbar) + 20px);
  }
  .shell.with-add {
    padding-bottom: calc(var(--tabbar) + 84px);
  }
  .banner {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: calc(var(--safe-top) + var(--edge-blur) + 10px) 16px 10px;
    background: var(--warn-soft);
    color: var(--warn);
    font-size: 14px;
    font-weight: 550;
    text-decoration: none;
  }
  .banner + main :global(header) {
    padding-top: 10px;
  }
  .toast {
    position: fixed;
    left: 50%;
    bottom: calc(var(--tabbar) + 84px);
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
    top: calc(var(--safe-top) + var(--edge-blur) + 8px);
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
