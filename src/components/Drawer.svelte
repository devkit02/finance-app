<script lang="ts">
  // Меню разделов: выезжает слева по кнопке в шапке. Имущество попадает сюда само, по счетам с kind=asset.

  import { router } from '../lib/router.svelte';
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';
  import Icon, { type IconName } from './Icon.svelte';

  interface Item {
    href: string;
    path: string;
    id?: string;
    icon: IconName;
    label: string;
  }

  const assets = $derived(app.model.accounts.filter((a) => a.kind === 'asset' && !a.archived));
  const investments = $derived(app.model.accounts.filter((a) => a.kind === 'investment' && !a.archived));
  const items = $derived<Item[]>([
    { href: '#/ops', path: '/ops', icon: 'list', label: 'Транзакции' },
    { href: '#/accounts', path: '/accounts', icon: 'wallet', label: 'Счета' },
    { href: '#/stats', path: '/stats', icon: 'pie', label: 'Аналитика' },
    { href: '#/budgets', path: '/budgets', icon: 'target', label: 'Бюджеты' },
    { href: '#/capital', path: '/capital', icon: 'trend', label: 'Капитал' },
    { href: '#/projection', path: '/projection', icon: 'forecast', label: 'Прогноз' },
    ...investments.map((a): Item => ({ href: router.href('/invest', { id: a.id }), path: '/invest', id: a.id, icon: 'trend', label: a.name })),
    ...assets.map((a): Item => ({ href: router.href('/asset', { id: a.id }), path: '/asset', id: a.id, icon: 'box', label: a.name })),
  ]);
  const isOn = (it: Item) => router.path === it.path && (!it.id || router.params.id === it.id);
  const close = () => (ui.menu = false);
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && close()} />

<div class="scrim" onclick={close} role="presentation"></div>
<nav class="drawer" aria-label="Разделы">
  {#each items as it (it.href)}
    <a href={it.href} class:on={isOn(it)} onclick={close}><Icon name={it.icon} size={22} /><span>{it.label}</span></a>
  {/each}
  <div class="sep"></div>
  <a href="#/settings" class:on={router.path === '/settings'} onclick={close}><Icon name="settings" size={22} /><span>Настройки</span></a>
</nav>

<style>
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 50;
    background: rgba(0, 0, 0, 0.32);
    animation: fade 0.18s ease;
  }
  .drawer {
    position: fixed;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 51;
    width: min(280px, 82vw);
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: calc(var(--safe-top) + 18px) 12px calc(var(--safe-bottom) + 16px);
    background: var(--surface);
    box-shadow: var(--shadow-lg);
    overflow-y: auto;
    animation: slide 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  a {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 12px 14px;
    border-radius: 14px;
    color: var(--text);
    font-size: 17px;
    font-weight: 600;
    text-decoration: none;
  }
  a :global(svg) {
    color: var(--text-2);
  }
  a.on {
    background: var(--accent-soft);
    color: var(--accent);
  }
  a.on :global(svg) {
    color: var(--accent);
  }
  .sep {
    flex: 1;
    min-height: 16px;
  }
  @keyframes slide {
    from {
      transform: translateX(-100%);
    }
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
</style>
