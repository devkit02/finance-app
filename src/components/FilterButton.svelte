<script lang="ts">
  // The filter button in the header: lit when something is picked, with the number of conditions in a circle.

  import Icon from './Icon.svelte';

  let { count, label, onclick }: { count: number; label: string; onclick: () => void } = $props();
</script>

<button class="filter-btn" class:on={count > 0} {onclick} aria-label={label}>
  <Icon name="filter" size={20} />
  {#if count}<span class="badge">{count}</span>{/if}
</button>

<style>
  .filter-btn {
    position: relative;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    color: var(--accent);
  }
  .filter-btn.on {
    background: var(--accent-soft);
  }
  .badge {
    position: absolute;
    top: 2px;
    right: 0;
    min-width: 17px;
    height: 17px;
    padding: 0 4px;
    border-radius: 9px;
    background: var(--accent);
    color: var(--on-accent);
    font-size: 11px;
    font-weight: 700;
    line-height: 17px;
    text-align: center;
  }
</style>
