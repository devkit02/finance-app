<script lang="ts">
  // Budgets: how much a month I mean to spend by category. Each number is a text field; a change is saved
  // when the field loses focus, an empty field removes the budget. Under each one, what was actually spent
  // in the last three full months. The projection takes its expenses from here, analytics compares with them.

  import CategoryPicker from '../components/CategoryPicker.svelte';
  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import NoData from '../components/NoData.svelte';
  import Sheet from '../components/Sheet.svelte';
  import { lastFullMonths, spendByBudget } from '../lib/budgets';
  import { colors } from '../lib/colors.svelte';
  import { centsToInput, centsToStr, currencySymbol, formatMoney, formatMonthShort, parseUserAmount } from '../lib/format';
  import { categoryLabel, topCategory, type Budget, type Txn } from '../lib/model';
  import { assetTracks } from '../lib/projection';
  import { rates } from '../lib/rates.svelte';
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';

  const m = $derived(app.model);
  const cur = $derived(app.settings.currency);
  const thisMonth = $derived(app.today.slice(0, 7));
  const months = $derived(lastFullMonths(thisMonth, 3));
  const conv = (c: number, from: string) => rates.convert(c, from, cur, app.today) ?? 0;
  const money = (v: number) => formatMoney(v, cur, { cents: 'never' });

  // Asset loss of value is not money spent: it has no budget.
  const skip = $derived(new Set(assetTracks(m).flatMap((t) => [...t.plan.categories])));
  const spend = $derived.by(() => {
    if (!rates.data) return null;
    const val = (t: Txn) => rates.convert(t.amount, m.accountById.get(t.account)?.currency ?? cur, cur, t.date);
    return spendByBudget(m, val, months, skip);
  });
  const avg = (arr: number[] | undefined) => (arr ? arr.reduce((s, v) => s + v, 0) / arr.length : 0);

  // Categories picked with «Добавить» that have no number yet.
  let added = $state<string[]>([]);
  const rows = $derived([
    ...m.budgets,
    ...added.filter((c) => !m.budgets.some((b) => b.category === c)).map((c): Budget => ({ category: c, amount: 0, currency: cur, note: '' })),
  ]);

  const order = $derived(new Map(m.categories.map((c, i) => [c.id, i])));
  const groups = $derived.by(() => {
    const map = new Map<string, { id: string; name: string; total: number; items: Budget[] }>();
    for (const b of rows) {
      const top = topCategory(m, b.category);
      const id = top?.id ?? b.category;
      let g = map.get(id);
      if (!g) map.set(id, (g = { id, name: top?.name ?? b.category, total: 0, items: [] }));
      g.items.push(b);
      g.total += conv(b.amount, b.currency);
    }
    const list = [...map.values()];
    for (const g of list) g.items.sort((a, b) => (order.get(a.category) ?? 0) - (order.get(b.category) ?? 0));
    return list.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  });
  // A category without subcategories, or budgeted as a whole, needs no header of its own: those share one card.
  const whole = (g: { id: string; items: Budget[] }) => g.items.length === 1 && g.items[0].category === g.id;
  const split = $derived({ multi: groups.filter((g) => !whole(g)), single: groups.filter(whole) });
  const total = $derived(rows.reduce((s, b) => s + conv(b.amount, b.currency), 0));
  const factTotal = $derived(spend ? [...spend.byBudget.values()].reduce((s, a) => s + avg(a), 0) : 0);
  const outside = $derived(
    spend
      ? [...spend.outside.entries()]
          .map(([id, arr]) => ({ id, v: avg(arr) }))
          .filter((x) => Math.round(x.v / 100) > 0)
          .sort((a, b) => b.v - a.v)
      : [],
  );
  const monthsLabel = $derived(`${formatMonthShort(months[0])} – ${formatMonthShort(months[2])}`);

  const label = (b: Budget, alone = false) => {
    const c = m.categoryById.get(b.category);
    return !c ? b.category : c.parentId || alone || !c.children.length ? c.name : 'Вся категория';
  };

  function commit(b: Budget, text: string) {
    const v = text.trim() ? parseUserAmount(text) : 0;
    if (v == null) {
      ui.flash('Не похоже на сумму');
      return;
    }
    if (v === b.amount) return;
    const name = categoryLabel(m, b.category);
    const exists = m.budgets.some((x) => x.category === b.category);
    if (!v) {
      added = added.filter((c) => c !== b.category);
      if (!exists) return;
      app.enqueue({ kind: 'budget', message: `Бюджет: ${name} убран`, category: b.category, row: null });
      ui.flash('Бюджет убран');
      return;
    }
    const row = { category: b.category, amount: centsToStr(v), currency: b.currency };
    const was = exists ? `${formatMoney(b.amount, b.currency, { cents: 'never' })} → ` : '';
    app.enqueue({ kind: 'budget', message: `Бюджет: ${name} ${was}${formatMoney(v, b.currency, { cents: 'never' })} в месяц`, category: b.category, row });
    added = added.filter((c) => c !== b.category);
  }

  let picking = $state(false);
  function add(id: string) {
    picking = false;
    if (m.budgets.some((b) => b.category === id) || added.includes(id)) return;
    added = [...added, id];
    // Focus the new field once it is on screen.
    requestAnimationFrame(() => document.getElementById('budget-' + id)?.focus());
  }
</script>

<Header title="Бюджеты" />

<div class="page">
  {#if !app.snapshot}
    <NoData />
  {:else}
    <div class="card sumcard">
      <span class="muted">В месяц по бюджетам</span>
      <span class="big num">{money(total)}</span>
      {#if spend}
        <span class="sub muted">
          За {monthsLabel} по этим категориям уходило в среднем {money(factTotal)} в месяц{#if outside.length}, вне бюджетов — ещё {money(
              outside.reduce((s, x) => s + x.v, 0),
            )}{/if}.
        </span>
      {/if}
    </div>

    {#snippet budgetRow(b: Budget, alone: boolean)}
      {@const fact = spend?.byBudget.get(b.category)}
      <div class="row">
        <label class="main" for={'budget-' + b.category}>
          <span class="name">{#if alone}<i class="sw" style:background={colors.of(b.category)}></i>{/if}{label(b, alone)}</span>
          <span class="fact muted num">
            {#if fact}{fact.map((v, k) => `${formatMonthShort(months[k]).split(' ')[0]} ${Math.round(v / 100)}`).join(' · ')}{:else}за {monthsLabel} трат не было{/if}
          </span>
        </label>
        <span class="inbox">
          <input
            id={'budget-' + b.category}
            class="field num"
            inputmode="decimal"
            autocomplete="off"
            placeholder="0"
            value={b.amount ? centsToInput(b.amount) : ''}
            onchange={(e) => commit(b, e.currentTarget.value)} />
          <span class="sym">{currencySymbol(b.currency)}</span>
        </span>
      </div>
    {/snippet}

    {#each split.multi as g (g.id)}
      <div class="group">
        <div class="ghead">
          <span><i class="sw" style:background={colors.of(g.id)}></i>{g.name}</span>
          <span class="num muted">{money(g.total)}</span>
        </div>
        <div class="card list">
          {#each g.items as b (b.category)}{@render budgetRow(b, false)}{/each}
        </div>
      </div>
    {/each}
    {#if split.single.length}
      <div class="group">
        <div class="card list">
          {#each split.single as g (g.id)}{@render budgetRow(g.items[0], true)}{/each}
        </div>
      </div>
    {/if}

    <button class="add" onclick={() => (picking = true)}><Icon name="plus" size={18} />Добавить бюджет</button>

    {#if outside.length}
      <div class="group">
        <div class="ghead"><span>Вне бюджетов, в среднем за {monthsLabel}</span></div>
        <div class="card list">
          {#each outside as x (x.id)}
            <button class="row out" onclick={() => add(x.id)}>
              <span class="name">{categoryLabel(m, x.id)}</span>
              <span class="num muted">{money(x.v)}</span>
              <span class="plus"><Icon name="plus" size={16} /></span>
            </button>
          {/each}
        </div>
      </div>
    {/if}

    <p class="hint muted">
      Пустое поле убирает бюджет. Бюджет на категорию целиком считает все её подкатегории. Траты на несколько месяцев
      считаются по месяцам, как в аналитике. Прогноз берёт расходы отсюда.
    </p>
  {/if}
</div>

{#if picking}
  <Sheet title="Бюджет на категорию" onclose={() => (picking = false)}>
    <CategoryPicker {m} type="expense" selected={null} groups onpick={add} onback={() => (picking = false)} />
  </Sheet>
{/if}

<style>
  .page {
    max-width: 720px;
    margin: 0 auto;
    padding: 4px 16px 24px;
  }
  .sumcard {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 14px 16px;
    margin-bottom: 8px;
  }
  .big {
    font-size: 34px;
    font-weight: 750;
    letter-spacing: -0.02em;
  }
  .sub {
    font-size: 13.5px;
  }
  .group {
    margin-top: 16px;
  }
  .ghead {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    padding: 0 4px 6px;
    font-size: 14px;
    font-weight: 650;
  }
  .sw {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 3px;
    margin-right: 8px;
  }
  .list {
    padding: 2px 0;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    padding: 10px 14px 10px 16px;
    text-align: left;
    color: var(--text);
  }
  .row + .row {
    border-top: 1px solid var(--line);
  }
  .main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .name {
    flex: 1;
    font-weight: 550;
  }
  .fact {
    font-size: 12.5px;
  }
  .inbox {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .inbox .field {
    width: 92px;
    min-height: 40px;
    padding: 8px 10px;
    text-align: right;
    font-weight: 650;
  }
  .sym {
    color: var(--text-2);
    font-weight: 600;
  }
  .out .plus {
    display: grid;
    color: var(--accent);
  }
  .add {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    width: 100%;
    margin-top: 16px;
    padding: 12px;
    color: var(--accent);
    font-weight: 600;
  }
  .hint {
    font-size: 13px;
    margin: 16px 4px 0;
  }
</style>
