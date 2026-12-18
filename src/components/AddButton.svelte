<script lang="ts">
  // Кнопка «+» справа внизу. Нажатие раскрывает над ней выбор: снизу вверх расход, доход, перевод.
  // На экране счетов она сразу открывает создание счёта.

  import type { FlowType } from '../lib/model';
  import { router } from '../lib/router.svelte';
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';
  import TypeMark from './TypeMark.svelte';

  let open = $state(false);
  const options: { type: FlowType; label: string }[] = [
    { type: 'transfer', label: 'Перевод' },
    { type: 'income', label: 'Доход' },
    { type: 'expense', label: 'Расход' },
  ];

  $effect(() => {
    void router.path;
    open = false;
  });

  const onAccounts = $derived(router.path === '/accounts');

  function press() {
    if (onAccounts) ui.newAccount = true;
    else open = !open;
  }

  function pick(t: FlowType) {
    open = false;
    ui.openNew(t);
  }
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (open = false)} />

{#if open}
  <div class="scrim" onclick={() => (open = false)} role="presentation"></div>
{/if}
<div class="wrap">
  {#if open}
    <div class="dial">
      {#each options as o, i (o.type)}
        <button class="opt" style:animation-delay="{(options.length - 1 - i) * 35}ms" onclick={() => pick(o.type)}>
          <span>{o.label}</span>
          <TypeMark type={o.type} size={26} />
        </button>
      {/each}
    </div>
  {/if}
  <button
    class="fab"
    class:open
    onclick={press}
    aria-label={open ? 'Закрыть' : onAccounts ? 'Новый счёт' : 'Новая транзакция'}
    aria-expanded={open}
    disabled={!app.snapshot}>
    <Icon name="plus" size={28} stroke={2.4} />
  </button>
</div>

<style>
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 30;
    background: color-mix(in srgb, var(--bg) 55%, transparent);
    backdrop-filter: blur(2px);
    -webkit-backdrop-filter: blur(2px);
    animation: fade 0.15s ease;
  }
  .wrap {
    position: fixed;
    right: calc(16px + env(safe-area-inset-right, 0px));
    bottom: calc(var(--safe-bottom) + 18px);
    z-index: 31;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 12px;
  }
  .dial {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 10px;
  }
  .opt {
    display: flex;
    align-items: center;
    gap: 12px;
    height: 50px;
    padding: 0 12px 0 20px;
    border-radius: 25px;
    background: var(--surface);
    box-shadow: var(--shadow-lg);
    font-size: 16px;
    font-weight: 650;
    color: var(--text);
    animation: rise 0.18s ease both;
  }
  .opt:active {
    transform: scale(0.96);
  }
  .fab {
    display: grid;
    place-items: center;
    width: 60px;
    height: 60px;
    border-radius: 30px;
    background: linear-gradient(145deg, var(--accent-2), var(--accent));
    color: var(--on-accent);
    box-shadow: 0 8px 22px color-mix(in srgb, var(--accent) 42%, transparent);
    transition: transform 0.18s ease;
  }
  .fab.open {
    transform: rotate(45deg);
  }
  .fab:active {
    transform: scale(0.92);
  }
  .fab.open:active {
    transform: rotate(45deg) scale(0.92);
  }
  .fab:disabled {
    opacity: 0.4;
  }
  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(10px);
    }
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
</style>
