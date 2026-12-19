<script lang="ts">
  // Category choice for the filter and the analytics settings: «Расходы / Доходы» tabs above the list;
  // a whole group can be picked too.

  import type { Model } from '../lib/model';
  import CategoryPicker from './CategoryPicker.svelte';
  import TypeMark from './TypeMark.svelte';

  let {
    m,
    type,
    ontype,
    onpick,
    onback,
  }: {
    m: Model;
    type: 'expense' | 'income';
    ontype: (t: 'expense' | 'income') => void;
    onpick: (id: string) => void;
    onback: () => void;
  } = $props();

  const TYPES = ['expense', 'income'] as const;
</script>

<div class="seg" role="tablist">
  {#each TYPES as k (k)}
    <button role="tab" aria-selected={type === k} class:on={type === k} onclick={() => ontype(k)}>
      <TypeMark type={k} size={20} muted={type !== k} />{k === 'expense' ? 'Расходы' : 'Доходы'}
    </button>
  {/each}
</div>
{#key type}
  <CategoryPicker {m} {type} selected={null} groups {onpick} {onback} />
{/key}

<style>
  .seg {
    display: grid;
    grid-template-columns: 1fr 1fr;
    padding: 3px;
    margin-bottom: 8px;
    border-radius: 12px;
    background: var(--surface-3);
  }
  .seg button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: 38px;
    border-radius: 9px;
    font-weight: 600;
    color: var(--text-2);
  }
  .seg button.on {
    background: var(--surface);
    color: var(--text);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
  }
</style>
