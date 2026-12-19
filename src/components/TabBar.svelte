<script lang="ts">
  // The tab bar at the bottom: the five main screens. The rest are reached from them: the forecast, the car and
  // the broker account from Капитал, settings from Счета; their tab stays lit there.
  // Tapping the tab you are on brings its screen back to the top.

  import { router } from '../lib/router.svelte';
  import Icon, { type IconName } from './Icon.svelte';

  interface Tab {
    path: string;
    icon: IconName;
    label: string;
  }

  const tabs: Tab[] = [
    { path: '/ops', icon: 'list', label: 'Транзакции' },
    { path: '/accounts', icon: 'wallet', label: 'Счета' },
    { path: '/stats', icon: 'pie', label: 'Аналитика' },
    { path: '/budgets', icon: 'target', label: 'Бюджеты' },
    { path: '/capital', icon: 'trend', label: 'Капитал' },
  ];

  // The tab a screen belongs to.
  const current = $derived.by(() => {
    const p = router.path;
    if (p === '/ops') return router.params.account ? '/accounts' : '/ops';
    if (p === '/settings') return '/accounts';
    if (p === '/projection' || p === '/asset' || p === '/invest') return '/capital';
    return p;
  });

  function tap(e: MouseEvent, t: Tab) {
    if (router.path === t.path && !Object.keys(router.params).length) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }
</script>

<nav class="bar" aria-label="Разделы">
  {#each tabs as t (t.path)}
    <a href={'#' + t.path} class:on={current === t.path} aria-current={current === t.path ? 'page' : undefined} onclick={(e) => tap(e, t)}>
      <Icon name={t.icon} size={24} stroke={current === t.path ? 2.2 : 1.8} />
      <span>{t.label}</span>
    </a>
  {/each}
</nav>

<style>
  .bar {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 30;
    display: flex;
    justify-content: center;
    padding: 6px max(4px, env(safe-area-inset-right, 0px)) calc(var(--safe-bottom) + 4px) max(4px, env(safe-area-inset-left, 0px));
    background: color-mix(in srgb, var(--bg) 94%, transparent);
    backdrop-filter: saturate(180%) blur(18px);
    -webkit-backdrop-filter: saturate(180%) blur(18px);
    border-top: 1px solid var(--line);
  }
  a {
    flex: 1;
    max-width: 120px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    min-height: var(--tabbar-h);
    padding-top: 2px;
    color: var(--text-2);
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.01em;
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
  }
  a.on {
    color: var(--accent);
  }
  span {
    white-space: nowrap;
  }
</style>
