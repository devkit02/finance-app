<script lang="ts">
  // Which categories have a budget: tap to pick or drop, «Готово» saves all of it in one commit.
  // A whole category with subcategories can have a budget of its own, as can each subcategory.
  // Next to each category, what it took on average a month lately: to see what is worth a budget.

  import { untrack } from 'svelte';
  import { colors } from '../lib/colors.svelte';
  import { formatMoney } from '../lib/format';
  import { isLeaf, isTaxCategory, type Category, type Model } from '../lib/model';
  import Icon from './Icon.svelte';
  import Sheet from './Sheet.svelte';

  let {
    m,
    current,
    spend,
    skip,
    currency,
    onapply,
    onclose,
  }: {
    m: Model;
    /** Categories that have a budget now. */
    current: string[];
    /** Average spending a month by category, parents included. */
    spend: Map<string, number>;
    /** Categories that can't have a budget: an asset's loss of value. */
    skip: Set<string>;
    currency: string;
    onapply: (added: string[], removed: string[]) => void;
    onclose: () => void;
  } = $props();

  // The sheet edits its own copy of the choice, taken when it opens.
  let picked = $state(new Set(untrack(() => current)));
  const added = $derived([...picked].filter((c) => !current.includes(c)));
  const removed = $derived(current.filter((c) => !picked.has(c)));
  const changed = $derived(added.length + removed.length > 0);

  const ok = (c: Category | undefined): c is Category =>
    !!c && c.type === 'expense' && !isTaxCategory(c.id) && !skip.has(c.id) && (!c.archived || current.includes(c.id));
  // Top categories in the data's order, each with its subcategories.
  const groups = $derived(
    m.categories
      .filter((c) => !c.parentId && ok(c))
      .map((c) => ({ top: c, kids: isLeaf(c) ? [] : c.children.map((id) => m.categoryById.get(id)).filter(ok) })),
  );

  function toggle(id: string) {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    picked = next;
  }
  const avg = (id: string) => {
    const v = spend.get(id) ?? 0;
    return Math.round(v / 100) > 0 ? formatMoney(v, currency, { cents: 'never' }) : '';
  };
  const mayClose = () => !changed || confirm('Закрыть без сохранения? Выбор пропадёт.');
</script>

{#snippet item(c: Category, label: string, top: boolean)}
  <button class="item" class:top class:on={picked.has(c.id)} onclick={() => toggle(c.id)} aria-pressed={picked.has(c.id)}>
    {#if top}<i class="sw" style:background={colors.of(c.id)}></i>{/if}
    <span class="name">{label}</span>
    <span class="avg num muted">{avg(c.id)}</span>
    <span class="mark"><Icon name="check" size={15} stroke={2.6} /></span>
  </button>
{/snippet}

<Sheet title="Категории с бюджетом" {onclose} guard={mayClose}>
  <p class="hint muted">Справа — сколько уходило в среднем в месяц за последние три месяца.</p>
  {#each groups as g (g.top.id)}
    <div class="card list">
      {@render item(g.top, g.kids.length ? `${g.top.name} — вся категория` : g.top.name, true)}
      {#each g.kids as c (c.id)}{@render item(c, c.name, false)}{/each}
    </div>
  {/each}
  {#snippet footer()}
    <button class="btn primary wide" disabled={!changed} onclick={() => onapply(added, removed)}>
      {#if !changed}Ничего не изменено{:else}Готово{added.length ? ` · +${added.length}` : ''}{removed.length ? ` · −${removed.length}` : ''}{/if}
    </button>
  {/snippet}
</Sheet>

<style>
  .hint {
    font-size: 13px;
    margin: 0 4px 12px;
  }
  .list {
    margin-bottom: 12px;
    overflow: hidden;
  }
  .item {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 46px;
    padding: 8px 14px 8px 16px;
    text-align: left;
    color: var(--text);
  }
  .item + .item {
    border-top: 1px solid var(--line);
  }
  .item:not(.top) {
    padding-left: 34px;
  }
  .top .name {
    font-weight: 600;
  }
  .sw {
    width: 10px;
    height: 10px;
    border-radius: 3px;
    flex: none;
  }
  .name {
    flex: 1;
    min-width: 0;
  }
  .avg {
    font-size: 13px;
  }
  .mark {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 12px;
    border: 1.5px solid var(--line-strong);
    color: transparent;
    flex: none;
  }
  .on {
    background: var(--accent-soft);
  }
  .on .mark {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
  }
</style>
