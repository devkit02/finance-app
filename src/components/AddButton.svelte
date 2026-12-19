<script lang="ts">
  // The «+» button at the bottom right, above the tab bar, on the transactions and accounts screens only. It opens a new
  // expense right away, with the keyboard for the amount;
  // income and transfer are a switch at the top of the form. On the accounts screen it opens a new account.

  import { primeKeyboard } from '../lib/keyboard';
  import { router } from '../lib/router.svelte';
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';

  const onAccounts = $derived(router.path === '/accounts');

  function press() {
    if (onAccounts) {
      ui.newAccount = true;
      return;
    }
    primeKeyboard();
    ui.openNew('expense');
  }
</script>

<div class="wrap">
  <button class="fab" onclick={press} aria-label={onAccounts ? 'Новый счёт' : 'Новая транзакция'} disabled={!app.snapshot}>
    <Icon name="plus" size={28} stroke={2.4} />
  </button>
</div>

<style>
  .wrap {
    position: fixed;
    right: calc(16px + env(safe-area-inset-right, 0px));
    bottom: calc(var(--tabbar) + 14px);
    z-index: 31;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 12px;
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
  .fab:active {
    transform: scale(0.92);
  }
  .fab:disabled {
    opacity: 0.4;
  }
</style>
