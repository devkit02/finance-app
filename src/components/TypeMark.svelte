<script lang="ts">
  // The transaction type mark: a red minus for an expense, a green plus for income, arrows for a transfer.
  import type { FlowType } from '../lib/model';
  import Icon from './Icon.svelte';

  let { type, size = 22, muted = false }: { type: FlowType; size?: number; muted?: boolean } = $props();

  const icon = $derived(type === 'expense' ? 'minus' : type === 'income' ? 'plus' : 'swap');
</script>

<span class="tm {type}" class:muted style:width="{size}px" style:height="{size}px">
  <Icon name={icon} size={Math.round(size * (type === 'transfer' ? 0.6 : 0.7))} stroke={2.6} />
</span>

<style>
  .tm {
    display: inline-grid;
    place-items: center;
    flex: none;
    border-radius: 50%;
    color: var(--c);
    background: color-mix(in srgb, var(--c) 16%, transparent);
    transition: color 0.15s ease, background 0.15s ease;
  }
  .expense {
    --c: var(--neg);
  }
  .income {
    --c: var(--pos);
  }
  .transfer {
    --c: var(--accent);
  }
  .muted {
    --c: var(--text-3);
  }
</style>
