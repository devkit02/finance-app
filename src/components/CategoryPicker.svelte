<script lang="ts">
  import { colors } from '../lib/colors.svelte';
  import { isLeaf, topCategory, type Category, type Model } from '../lib/model';
  import Icon from './Icon.svelte';

  let {
    m,
    type,
    selected,
    onpick,
    onback,
    groups: pickGroups = false,
  }: {
    m: Model;
    type: 'expense' | 'income';
    selected: string | null;
    onpick: (id: string) => void;
    onback: () => void;
    /** A whole group can be picked too (for the filter). */
    groups?: boolean;
  } = $props();

  let q = $state('');

  const norm = (s: string) => s.toLowerCase().replaceAll('ё', 'е');

  // Groups: a category with subcategories is a group of its own; single top-level ones share a group at the end.
  const groups = $derived.by(() => {
    const visible = (c: Category) => c.type === type && (!c.archived || c.id === selected);
    const query = norm(q.trim());
    const hit = (c: Category) => {
      if (!query) return true;
      const p = c.parentId ? m.categoryById.get(c.parentId) : undefined;
      return norm(`${c.name} ${p?.name ?? ''} ${c.rule}`).includes(query);
    };
    const out: { id: string | null; title: string | null; color: string; items: Category[] }[] = [];
    const singles: Category[] = [];
    for (const c of m.categories) {
      if (c.parentId || !visible(c)) continue;
      if (isLeaf(c)) {
        if (hit(c)) singles.push(c);
        continue;
      }
      const items = c.children.map((id) => m.categoryById.get(id)!).filter((x) => x && visible(x) && isLeaf(x) && hit(x));
      if (items.length) out.push({ id: c.id, title: c.name, color: colors.of(c.id), items });
    }
    if (singles.length) out.push({ id: null, title: out.length ? 'Другие' : null, color: '', items: singles });
    return out;
  });
</script>

<div class="picker">
  <div class="bar">
    <button class="back" onclick={onback} aria-label="Назад"><Icon name="left" size={24} /></button>
    <input class="field" type="search" placeholder="Найти категорию" bind:value={q} />
  </div>
  {#each groups as g (g.title)}
    {#if g.title}
      <div class="gtitle">
        {#if g.color}<span class="sw" style:background={g.color}></span>{/if}{g.title}
      </div>
    {/if}
    <div class="items">
      {#if pickGroups && g.id}
        <button class="item all" class:on={g.id === selected} onclick={() => onpick(g.id!)}>Вся группа</button>
      {/if}
      {#each g.items as c (c.id)}
        <button class="item" class:on={c.id === selected} onclick={() => onpick(c.id)} title={c.rule}>
          {#if !c.parentId}<span class="sw" style:background={colors.of(topCategory(m, c.id)?.id)}></span>{/if}
          {c.name}
        </button>
      {/each}
    </div>
  {:else}
    <p class="muted">Ничего не найдено.</p>
  {/each}
</div>

<style>
  .bar {
    display: flex;
    gap: 8px;
    align-items: center;
    margin-bottom: 8px;
  }
  .back {
    display: grid;
    place-items: center;
    width: 40px;
    height: 44px;
    color: var(--accent);
  }
  .gtitle {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 16px 2px 8px;
    font-size: 13px;
    font-weight: 650;
    color: var(--text-2);
    text-transform: uppercase;
    letter-spacing: 0.02em;
  }
  .sw {
    width: 10px;
    height: 10px;
    border-radius: 3px;
    flex: none;
  }
  .items {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .item {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    padding: 8px 14px;
    border-radius: 14px;
    background: var(--surface);
    box-shadow: var(--shadow);
    font-size: 15px;
    text-align: left;
  }
  .item.all {
    font-weight: 600;
    color: var(--accent);
  }
  .item.on {
    background: var(--accent);
    color: var(--on-accent);
  }
</style>
