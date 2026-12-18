<script lang="ts">
  // Настройка аналитики: период, счета и категории, которые не учитываются.

  import { untrack } from 'svelte';
  import { rangePresets } from '../lib/analytics';
  import { colors } from '../lib/colors.svelte';
  import { currencySymbol, localDate } from '../lib/format';
  import { monthRange } from '../lib/filter';
  import { categoryLabel, topCategory, type Model } from '../lib/model';
  import type { ScopeValue } from '../lib/scope.svelte';
  import CategoryPicker from './CategoryPicker.svelte';
  import Icon from './Icon.svelte';
  import Sheet from './Sheet.svelte';
  import TypeMark from './TypeMark.svelte';

  let { m, initial, onapply, onclose }: { m: Model; initial: ScopeValue; onapply: (v: ScopeValue) => void; onclose: () => void } =
    $props();

  let v = $state<ScopeValue>(untrack(() => structuredClone($state.snapshot(initial))));
  let picking = $state<'expense' | 'income' | null>(null);
  let showArchived = $state(untrack(() => initial.excludedAccounts.some((id) => m.accountById.get(id)?.archived)));
  const presets = rangePresets();
  const PICK_TYPES = ['expense', 'income'] as const;

  const active = $derived(m.accounts.filter((a) => !a.archived));
  const archived = $derived(m.accounts.filter((a) => a.archived));
  const shown = $derived(showArchived ? [...active, ...archived] : active);

  let anchor = $state<HTMLElement>();
  $effect(() => {
    void picking;
    anchor?.parentElement?.scrollTo(0, 0);
  });

  function toggleAccount(id: string) {
    v.excludedAccounts = v.excludedAccounts.includes(id) ? v.excludedAccounts.filter((x) => x !== id) : [...v.excludedAccounts, id];
  }

  function excludeCategory(id: string) {
    if (!v.excludedCategories.some((c) => id === c || id.startsWith(c + '.'))) {
      v.excludedCategories = [...v.excludedCategories.filter((c) => !c.startsWith(id + '.')), id];
    }
    picking = null;
  }

  function reset() {
    const month = monthRange(localDate().slice(0, 7));
    v = { from: month.from, to: month.to, excludedAccounts: [], excludedCategories: [] };
  }

  const badDates = $derived(!!v.from && !!v.to && v.from > v.to);
</script>

<Sheet title={picking ? 'Не учитывать категорию' : 'Что считать'} {onclose}>
  <div bind:this={anchor} hidden></div>
  {#if picking}
    <div class="seg" role="tablist">
      {#each PICK_TYPES as k (k)}
        <button role="tab" aria-selected={picking === k} class:on={picking === k} onclick={() => (picking = k)}>
          <TypeMark type={k} size={20} muted={picking !== k} />{k === 'expense' ? 'Расходы' : 'Доходы'}
        </button>
      {/each}
    </div>
    {#key picking}
      <CategoryPicker {m} type={picking} selected={null} groups onpick={excludeCategory} onback={() => (picking = null)} />
    {/key}
  {:else}
    <div class="form">
      <section>
        <span class="label">Период</span>
        <div class="chips">
          {#each presets as p (p.label)}
            <button class="chip" class:on={v.from === p.from && v.to === p.to} onclick={() => ((v.from = p.from), (v.to = p.to))}>
              {p.label}
            </button>
          {/each}
        </div>
        <div class="row2">
          <label><span class="sub">С</span><input class="field" type="date" bind:value={v.from} /></label>
          <label><span class="sub">По</span><input class="field" type="date" bind:value={v.to} /></label>
        </div>
        <p class="hint muted">
          {#if badDates}<span class="neg">Начало позже конца.</span>{:else}Любые две даты. Пустое поле — без границы. «3, 6, 12 месяцев» — целые месяцы до текущего.{/if}
        </p>
      </section>

      <section>
        <div class="label-row">
          <span class="label">Счета</span>
          {#if v.excludedAccounts.length}
            <button class="link" onclick={() => (v.excludedAccounts = [])}>Все</button>
          {/if}
        </div>
        <div class="chips">
          {#each shown as a (a.id)}
            <button class="chip" class:on={!v.excludedAccounts.includes(a.id)} class:arch={a.archived} onclick={() => toggleAccount(a.id)}>
              {a.name} <span class="sym">{currencySymbol(a.currency)}</span>
            </button>
          {/each}
          {#if !showArchived && archived.length}
            <button class="chip ghost" onclick={() => (showArchived = true)}>Архивные · {archived.length}</button>
          {/if}
        </div>
        <p class="hint muted">Выключенный счёт не входит ни в расходы и доходы, ни в капитал.</p>
      </section>

      <section>
        <span class="label">Не учитывать категории</span>
        <div class="chips">
          {#each v.excludedCategories as id (id)}
            <button class="chip on" onclick={() => (v.excludedCategories = v.excludedCategories.filter((c) => c !== id))}>
              <span class="sw" style:background={colors.of(topCategory(m, id)?.id)}></span>
              {categoryLabel(m, id)}
              <Icon name="x" size={14} />
            </button>
          {/each}
          <button class="chip ghost" onclick={() => (picking = 'expense')}><Icon name="plus" size={16} /> Добавить</button>
        </div>
        <p class="hint muted">Для разовых трат вроде переезда, чтобы видеть обычные расходы на жизнь. Запоминается на этом устройстве.</p>
      </section>
    </div>
  {/if}

  {#snippet footer()}
    {#if !picking}
      <div class="actions">
        <button class="btn" onclick={reset}>Сбросить</button>
        <button class="btn primary wide" disabled={badDates} onclick={() => onapply(v)}>Показать</button>
      </div>
    {/if}
  {/snippet}
</Sheet>

<style>
  .form {
    display: flex;
    flex-direction: column;
    gap: 22px;
  }
  section {
    display: flex;
    flex-direction: column;
  }
  .label-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }
  .link {
    color: var(--accent);
    font-weight: 600;
    font-size: 14px;
    padding: 0 2px 6px;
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
  .chips .chip.arch:not(.on) {
    color: var(--text-2);
  }
  .chips .chip.ghost {
    background: none;
    box-shadow: inset 0 0 0 1px var(--line);
    color: var(--accent);
    font-weight: 600;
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
  .sub {
    font-size: 12px;
    color: var(--text-2);
    margin-left: 2px;
  }
  .hint {
    font-size: 13px;
    margin: 8px 2px 0;
  }
  .neg {
    color: var(--neg);
  }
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
  .actions {
    display: flex;
    gap: 10px;
  }
</style>
