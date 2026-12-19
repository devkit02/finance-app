<script lang="ts">
  // Analytics settings: the period, and the accounts and categories that don't count.

  import { untrack } from 'svelte';
  import { rangePresets } from '../lib/analytics';
  import { colors } from '../lib/colors.svelte';
  import { currencySymbol, localDate } from '../lib/format';
  import { addCategory, monthRange } from '../lib/filter';
  import { categoryLabel, topCategory, type Model } from '../lib/model';
  import type { ScopeValue } from '../lib/scope.svelte';
  import CategoryTabsPicker from './CategoryTabsPicker.svelte';
  import Icon from './Icon.svelte';
  import Sheet from './Sheet.svelte';

  let { m, initial, onapply, onclose }: { m: Model; initial: ScopeValue; onapply: (v: ScopeValue) => void; onclose: () => void } =
    $props();

  let v = $state<ScopeValue>(untrack(() => structuredClone($state.snapshot(initial))));
  let picking = $state<'expense' | 'income' | null>(null);
  let showArchived = $state(untrack(() => initial.excludedAccounts.some((id) => m.accountById.get(id)?.archived)));
  const presets = rangePresets();

  const active = $derived(m.accounts.filter((a) => !a.archived));
  const archived = $derived(m.accounts.filter((a) => a.archived));
  const shown = $derived(showArchived ? [...active, ...archived] : active);

  function toggleAccount(id: string) {
    v.excludedAccounts = v.excludedAccounts.includes(id) ? v.excludedAccounts.filter((x) => x !== id) : [...v.excludedAccounts, id];
  }

  function excludeCategory(id: string) {
    v.excludedCategories = addCategory(v.excludedCategories, id);
    picking = null;
  }

  function reset() {
    const month = monthRange(localDate().slice(0, 7));
    v = { from: month.from, to: month.to, excludedAccounts: [], excludedCategories: [] };
  }

  const badDates = $derived(!!v.from && !!v.to && v.from > v.to);
</script>

<Sheet title={picking ? 'Не учитывать категорию' : 'Что считать'} {onclose} view={picking}>
  {#if picking}
    <CategoryTabsPicker {m} type={picking} ontype={(k) => (picking = k)} onpick={excludeCategory} onback={() => (picking = null)} />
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
        <p class="hint muted">Выключенный счёт не входит в расходы и доходы.</p>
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
  .actions {
    display: flex;
    gap: 10px;
  }
</style>
