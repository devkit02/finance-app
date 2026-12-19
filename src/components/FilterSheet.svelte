<script lang="ts">
  // The transactions filter. A copy is edited and applied to the list with the «Показать» button.

  import { untrack } from 'svelte';
  import { colors } from '../lib/colors.svelte';
  import { addCategory, emptyFilter, FLOW_TYPES, matcher, periodPresets, TYPE_LABEL, type Filter } from '../lib/filter';
  import { currencySymbol } from '../lib/format';
  import { categoryLabel, topCategory, type Model } from '../lib/model';
  import CategoryTabsPicker from './CategoryTabsPicker.svelte';
  import Icon from './Icon.svelte';
  import Sheet from './Sheet.svelte';
  import TypeMark from './TypeMark.svelte';

  let { m, initial, onapply, onclose }: { m: Model; initial: Filter; onapply: (f: Filter) => void; onclose: () => void } =
    $props();

  let f = $state<Filter>(untrack(() => structuredClone($state.snapshot(initial))));
  let picking = $state<'expense' | 'income' | null>(null);
  let showArchived = $state(untrack(() => initial.accounts.some((id) => m.accountById.get(id)?.archived)));

  const count = $derived.by(() => {
    const ok = matcher(m, f);
    let n = 0;
    for (const t of m.txns) if (ok(t)) n++;
    return n;
  });

  const accounts = $derived(m.accounts.filter((a) => !a.archived || f.accounts.includes(a.id)));
  const archived = $derived(m.accounts.filter((a) => a.archived));
  const currencies = $derived([...new Set(m.accounts.map((a) => a.currency))]);
  const tags = $derived(m.tags.filter((t) => !t.archived || f.tags.includes(t.id)));
  const archivedTags = $derived(m.tags.filter((t) => t.archived && !f.tags.includes(t.id)));
  let showArchivedTags = $state(false);

  const presets = periodPresets();

  function toggle(k: 'types' | 'accounts' | 'currencies' | 'tags', v: string) {
    const arr: string[] = f[k];
    (f as Record<typeof k, string[]>)[k] = arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
  }

  function setPreset(p: { from: string; to: string }) {
    const on = f.from === p.from && f.to === p.to;
    f.from = on ? '' : p.from;
    f.to = on ? '' : p.to;
  }

  function pickCategory(id: string) {
    f.categories = addCategory(f.categories, id);
    picking = null;
  }
</script>

<Sheet title={picking ? 'Категория' : 'Фильтр'} {onclose} view={picking}>
  {#if picking}
    <CategoryTabsPicker {m} type={picking} ontype={(k) => (picking = k)} onpick={pickCategory} onback={() => (picking = null)} />
  {:else}
    <div class="form">
      <section>
        <span class="label">Тип</span>
        <div class="chips types">
          {#each FLOW_TYPES as t (t)}
            <button class="chip" class:on={f.types.includes(t)} onclick={() => toggle('types', t)}>
              <TypeMark type={t} size={22} />{TYPE_LABEL[t]}
            </button>
          {/each}
        </div>
      </section>

      <section>
        <span class="label">Период</span>
        <div class="chips">
          {#each presets as p (p.label)}
            <button class="chip" class:on={f.from === p.from && f.to === p.to} onclick={() => setPreset(p)}>{p.label}</button>
          {/each}
        </div>
        <div class="row2">
          <label><span class="sub">С</span><input class="field" type="date" bind:value={f.from} /></label>
          <label><span class="sub">По</span><input class="field" type="date" bind:value={f.to} /></label>
        </div>
      </section>

      <section>
        <span class="label">Счета</span>
        <div class="chips">
          {#each accounts as a (a.id)}
            <button class="chip" class:on={f.accounts.includes(a.id)} onclick={() => toggle('accounts', a.id)}>
              {a.name} <span class="sym">{currencySymbol(a.currency)}</span>
            </button>
          {/each}
          {#if showArchived}
            {#each archived as a (a.id)}
              {#if !f.accounts.includes(a.id)}
                <button class="chip arch" onclick={() => toggle('accounts', a.id)}>
                  {a.name} <span class="sym">{currencySymbol(a.currency)}</span>
                </button>
              {/if}
            {/each}
          {:else if archived.length}
            <button class="chip ghost" onclick={() => (showArchived = true)}>Архивные · {archived.length}</button>
          {/if}
        </div>
      </section>

      <section>
        <span class="label">Валюта</span>
        <div class="chips">
          {#each currencies as c (c)}
            <button class="chip" class:on={f.currencies.includes(c)} onclick={() => toggle('currencies', c)}>
              {c} <span class="sym">{currencySymbol(c)}</span>
            </button>
          {/each}
        </div>
      </section>

      <section>
        <span class="label">Категории</span>
        <div class="chips">
          {#each f.categories as id (id)}
            <button class="chip on" onclick={() => (f.categories = f.categories.filter((c) => c !== id))}>
              <span class="sw" style:background={colors.of(topCategory(m, id)?.id)}></span>
              {categoryLabel(m, id)}
              <Icon name="x" size={14} />
            </button>
          {/each}
          <button class="chip ghost" onclick={() => (picking = 'expense')}><Icon name="plus" size={16} /> Добавить</button>
        </div>
      </section>

      <section>
        <span class="label">Сумма</span>
        <div class="row2 tight">
          <input class="field num" inputmode="decimal" placeholder="от" bind:value={f.min} />
          <input class="field num" inputmode="decimal" placeholder="до" bind:value={f.max} />
        </div>
      </section>

      <section>
        <span class="label">Описание</span>
        <input class="field" type="search" placeholder="Слово из описания или «С кем»" bind:value={f.q} enterkeyhint="done" />
      </section>

      {#if tags.length || archivedTags.length}
        <section>
          <span class="label">Теги</span>
          <div class="chips">
            {#each tags as t (t.id)}
              <button class="chip" class:on={f.tags.includes(t.id)} onclick={() => toggle('tags', t.id)}>#{t.name}</button>
            {/each}
            {#if showArchivedTags}
              {#each archivedTags as t (t.id)}
                <button class="chip arch" onclick={() => toggle('tags', t.id)}>#{t.name}</button>
              {/each}
            {:else if archivedTags.length}
              <button class="chip ghost" onclick={() => (showArchivedTags = true)}>Прошлые · {archivedTags.length}</button>
            {/if}
          </div>
        </section>
      {/if}
    </div>
  {/if}

  {#snippet footer()}
    {#if !picking}
      <div class="actions">
        <button class="btn" onclick={() => (f = emptyFilter())}>Сбросить</button>
        <button class="btn primary wide" onclick={() => onapply(f)} disabled={count === 0}>
          {count === 0 ? 'Ничего не найдено' : `Показать ${count}`}
        </button>
      </div>
    {/if}
  {/snippet}
</Sheet>

<style>
  .form {
    display: flex;
    flex-direction: column;
    gap: 20px;
  }
  section {
    display: flex;
    flex-direction: column;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .chips .chip {
    background: var(--surface);
    box-shadow: var(--shadow);
  }
  .chips .chip.on {
    background: var(--accent);
    color: var(--on-accent);
  }
  .chips.types {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
  }
  .chips.types .chip {
    justify-content: center;
    gap: 6px;
    padding: 6px 8px;
    font-size: 14px;
  }
  .chips .chip.ghost {
    background: none;
    box-shadow: inset 0 0 0 1px var(--line);
    color: var(--accent);
    font-weight: 600;
  }
  .chips .chip.arch {
    color: var(--text-2);
  }
  .chip.on :global(.tm) {
    background: var(--on-accent);
  }
  .sym {
    opacity: 0.6;
  }
  .sw {
    width: 10px;
    height: 10px;
    border-radius: 3px;
    flex: none;
  }
  .row2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    margin-top: 10px;
  }
  .row2.tight {
    margin-top: 0;
  }
  .row2 label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }
  .row2 .field {
    min-width: 0;
    background: var(--surface);
    -webkit-appearance: none;
    appearance: none;
  }
  .field {
    background: var(--surface);
  }
  .sub {
    font-size: 12px;
    color: var(--text-2);
    margin-left: 2px;
  }
  .actions {
    display: flex;
    gap: 10px;
  }
</style>
