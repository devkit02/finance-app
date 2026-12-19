<script module lang="ts">
  // The analytics view survives leaving for another screen: coming back, you see what you left.
  const view = $state({
    flow: 'expense' as 'expense' | 'income',
    selected: null as string | null,
    open: [] as string[],
    scrollY: 0,
  });
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import BreakdownSheet from '../components/BreakdownSheet.svelte';
  import Donut from '../components/Donut.svelte';
  import PaceChart from '../components/PaceChart.svelte';
  import FilterButton from '../components/FilterButton.svelte';
  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import NoData from '../components/NoData.svelte';
  import ScopeSheet from '../components/ScopeSheet.svelte';
  import {
    averageBefore,
    categoryTree,
    dayDiff,
    rangeLabel,
    shiftRange,
    totals,
    wholeMonths,
  } from '../lib/analytics';
  import { budgetOf, lastFullMonths, monthShapes } from '../lib/budgets';
  import { colors } from '../lib/colors.svelte';
  import { formatDateShort, formatMoney } from '../lib/format';
  import { categoryLabel, isTaxCategory, topCategory, type Txn } from '../lib/model';
  import { assetTracks } from '../lib/projection';
  import { rates } from '../lib/rates.svelte';
  import { router } from '../lib/router.svelte';
  import { activeExclusions, scope, scopeMatcher, type ScopeValue } from '../lib/scope.svelte';
  import { app } from '../lib/store.svelte';

  const m = $derived(app.model);
  const cur = $derived(app.settings.currency);
  const today = $derived(app.today);
  const thisMonth = $derived(today.slice(0, 7));

  let sheetOpen = $state(false);
  // The category whose «what the amount is made of» sheet is open.
  let breakdown = $state<string | null>(null);
  const flow = $derived(view.flow);
  const open = $derived(new Set(view.open));

  onMount(() => {
    const y = view.scrollY;
    requestAnimationFrame(() => window.scrollTo(0, y));
    const save = () => (view.scrollY = window.scrollY);
    window.addEventListener('scroll', save, { passive: true });
    return () => window.removeEventListener('scroll', save);
  });

  // The actual bounds: an empty one means from the first record or up to today. Parts of payments for future months don't count.
  // Salary and taxes sit in the month they are for (adate), so the first date can be before the first record.
  const firstDate = $derived(m.firstDate || today);
  const lo = $derived(scope.from || firstDate);
  const hi = $derived(scope.to && scope.to < today ? scope.to : today);
  const excl = $derived(activeExclusions(m, scope.value));
  const inScope = $derived(scopeMatcher({ excludedAccounts: excl.accounts, excludedCategories: excl.categories }));
  const counted = (t: Txn) => !t.future && inScope(t);

  function apply(v: ScopeValue) {
    scope.set(v);
    sheetOpen = false;
    view.selected = null;
  }

  // Amounts in the display currency, once for all transactions. A part of a payment over several months is at the payment day's rate.
  const vals = $derived.by(() => {
    const out = new Map<Txn, number | null>();
    for (const t of m.atxns) {
      const c = m.accountById.get(t.account)?.currency ?? cur;
      out.set(t, rates.convert(t.amount, c, cur, t.date));
    }
    return out;
  });
  const val = (t: Txn) => vals.get(t) ?? null;

  const periodTxns = $derived(m.atxns.filter((t) => t.adate >= lo && t.adate <= hi && counted(t)));
  const tot = $derived(totals(periodTxns, val));
  const tree = $derived(categoryTree(m, periodTxns, val, flow));
  const flowTotal = $derived(tree.reduce((s, n) => s + Math.max(0, n.amount), 0));
  const maxNode = $derived(Math.max(1, ...tree.map((n) => n.amount)));

  // The period's length up to today: for the daily and monthly averages.
  const days = $derived(Math.max(1, dayDiff(lo, hi) + 1));
  const months = $derived(days / 30.4375);
  const oneMonth = $derived(wholeMonths(scope.from, scope.to) === 1 ? scope.from.slice(0, 7) : null);

  // One month is compared with the average of the 6 months before it; the current one up to the same day of the month.
  const expenseAvg = $derived(oneMonth ? averageBefore(m, val, oneMonth, 6, counted) : null);
  const monthShare = $derived.by(() => {
    if (oneMonth !== thisMonth) return 1;
    const [y, mo] = thisMonth.split('-').map(Number);
    return Number(today.slice(8, 10)) / new Date(y, mo, 0).getDate();
  });
  const delta = $derived(expenseAvg ? (tot.expense - expenseAvg * monthShare) / (expenseAvg * monthShare) : null);
  const perDay = $derived(tot.expense / days);
  const perMonth = $derived(months >= 1.5 ? tot.expense / months : null);

  const label = $derived(rangeLabel(scope.from, scope.to));
  const isAll = $derived(!scope.from && !scope.to);
  const canShift = $derived(!!scope.from && !!scope.to);
  const canNext = $derived(canShift && shiftRange(scope.from, scope.to, 1).from <= today);
  const canPrev = $derived(canShift && shiftRange(scope.from, scope.to, -1).to >= firstDate);

  function shift(dir: 1 | -1) {
    const r = shiftRange(scope.from, scope.to, dir);
    apply({ ...scope.value, from: r.from, to: r.to });
  }

  function toggle(id: string) {
    view.open = open.has(id) ? view.open.filter((x) => x !== id) : [...view.open, id];
    view.selected = view.selected === id ? null : id;
  }

  // The parts analytics counted in a category: the same rules as categoryTree.
  const breakdownTxns = $derived.by(() => {
    if (!breakdown) return [];
    const tax = isTaxCategory(breakdown);
    return periodTxns.filter(
      (t) => t.category === breakdown && (flow === 'expense' ? t.type === 'expense' && !tax : t.type === 'income' || tax),
    );
  });

  // Go to the transactions with the same period and accounts.
  function ops(params: Record<string, string | undefined>) {
    const accounts = excl.accounts.length ? m.accounts.filter((a) => !excl.accounts.includes(a.id)).map((a) => a.id).join(',') : undefined;
    router.go('/ops', { ...params, from: scope.from || undefined, to: scope.to || undefined, account: accounts });
  }

  const scopeChips = $derived.by(() => {
    const out: { key: string; label: string; remove: () => void }[] = [];
    if (excl.accounts.length) {
      const on = m.accounts.filter((a) => !a.archived && !excl.accounts.includes(a.id)).length;
      const all = m.accounts.filter((a) => !a.archived).length;
      out.push({ key: 'acc', label: `Счета: ${on} из ${all}`, remove: () => apply({ ...scope.value, excludedAccounts: [] }) });
    }
    for (const id of excl.categories) {
      out.push({
        key: 'c:' + id,
        label: 'Без «' + categoryLabel(m, id) + '»',
        remove: () => apply({ ...scope.value, excludedCategories: scope.excludedCategories.filter((c) => c !== id) }),
      });
    }
    return out;
  });

  // Budgets for the period, when it is whole months (up to a year): per top category and per budgeted category.
  const periodMonths = $derived(wholeMonths(scope.from, scope.to));
  const showBudgets = $derived(flow === 'expense' && m.budgets.length > 0 && !!periodMonths && periodMonths <= 12);
  const budgetBy = $derived.by(() => {
    const top = new Map<string, number>();
    const own = new Map<string, number>();
    if (!showBudgets || !rates.data) return { top, own };
    for (const b of m.budgets) {
      const v = (rates.convert(b.amount, b.currency, cur, today) ?? 0) * periodMonths!;
      own.set(b.category, v);
      const t = topCategory(m, b.category)?.id ?? b.category;
      top.set(t, (top.get(t) ?? 0) + v);
    }
    return { top, own };
  });
  const scale = $derived(Math.max(maxNode, ...budgetBy.top.values()));
  // The part of a category's spending that its budgets cover: not the car's loss of value inside Транспорт.
  const covered = (id: string, amount: number, kids: { id: string; amount: number }[]) =>
    kids.length ? kids.reduce((s, c) => s + (budgetOf(m, c.id) ? c.amount : 0), 0) : budgetOf(m, id) ? amount : 0;

  // One month of expenses: spending by day against the plan. The plan is the budgets, and the line is then only
  // the budgeted categories; without budgets, all expenses against the usual month (6 months before).
  // The plan builds up the way each budget's spending did in the 3 months before: rent comes at the start
  // of the month, groceries all along. A budget with no history there is spread evenly.
  const declineCats = $derived(new Set(assetTracks(m).flatMap((t) => [...t.plan.categories])));
  const pace = $derived.by(() => {
    if (!oneMonth || flow !== 'expense' || !rates.data) return null;
    const byBudget = m.budgets.length > 0;
    const days = new Date(Number(oneMonth.slice(0, 4)), Number(oneMonth.slice(5, 7)), 0).getDate();
    const even = Array.from({ length: days }, (_, d) => (d + 1) / days);
    const hist = lastFullMonths(oneMonth, 3);
    let curve: number[];
    if (byBudget) {
      const shapes = monthShapes(m, val, hist, days, (t) => (counted(t) && !isTaxCategory(t.category) ? (budgetOf(m, t.category)?.category ?? null) : null));
      curve = new Array<number>(days).fill(0);
      for (const b of m.budgets) {
        const v = rates.convert(b.amount, b.currency, cur, today) ?? 0;
        const sh = shapes.get(b.category) ?? even;
        for (let d = 0; d < days; d++) curve[d] += v * sh[d];
      }
    } else {
      if (!expenseAvg) return null;
      const sh = monthShapes(m, val, hist, days, (t) => (counted(t) && !isTaxCategory(t.category) ? 'all' : null)).get('all') ?? even;
      curve = sh.map((x) => x * expenseAvg);
    }
    if (!curve[days - 1]) return null;
    const daily = new Array<number>(days).fill(0);
    let outside = 0;
    for (const t of periodTxns) {
      if (t.type !== 'expense' || isTaxCategory(t.category)) continue;
      const v = val(t);
      if (v == null) continue;
      if (byBudget && !budgetOf(m, t.category)) {
        if (!declineCats.has(t.category)) outside -= v;
        continue;
      }
      daily[Number(t.adate.slice(8, 10)) - 1] -= v;
    }
    const last = oneMonth === thisMonth ? Number(today.slice(8, 10)) : days;
    const spent: number[] = [];
    let sum = 0;
    for (let d = 0; d < last; d++) spent.push((sum += daily[d]));
    return { curve, spent, byBudget, outside };
  });

  const pct = (v: number, total: number) => (total ? Math.round((v / total) * 100) : 0);
  // Large amounts without cents, small ones with cents, so they don't turn into «0 €».
  const money = (v: number) => formatMoney(v, cur, { cents: Math.abs(v) < 1000 ? 'always' : 'never' });
</script>

<Header title="Аналитика">
  {#snippet actions()}
    {#if app.snapshot}
      <FilterButton count={scopeChips.length} label="Что считать" onclick={() => (sheetOpen = true)} />
    {/if}
  {/snippet}
</Header>

<div class="page">
  <div class="controls">
    <div class="nav">
      <button disabled={!canPrev} onclick={() => shift(-1)} aria-label="Раньше"><Icon name="left" size={22} /></button>
      <button class="plabel" onclick={() => (sheetOpen = true)}>
        <span>{label}</span>
        {#if isAll}
          <span class="pdates muted">{formatDateShort(lo)} – {formatDateShort(hi)}</span>
        {:else if !wholeMonths(scope.from, scope.to)}
          <span class="pdates muted">{days} дн.</span>
        {/if}
      </button>
      <button disabled={!canNext} onclick={() => shift(1)} aria-label="Позже"><Icon name="right" size={22} /></button>
    </div>
    {#if scopeChips.length}
      <div class="schips">
        {#each scopeChips as c (c.key)}
          <button class="chip" onclick={c.remove}>{c.label} <span class="x"><Icon name="x" size={14} /></span></button>
        {/each}
      </div>
    {/if}
  </div>

  {#if !app.snapshot}
    <NoData />
  {:else}
    {#if !rates.data}
      <p class="warnbox">{rates.failed ? 'Не удалось загрузить курсы валют: суммы в других валютах не учтены.' : 'Загружаю курсы валют…'}</p>
    {/if}

    <div class="tiles">
      <button class="tile card" class:on={flow === 'expense'} onclick={() => ((view.flow = 'expense'), (view.selected = null))}>
        <span class="tl">Расходы</span>
        <span class="tv num">{formatMoney(tot.expense, cur, { cents: 'never' })}</span>
        {#if delta !== null && Number.isFinite(delta)}
          <span class="td">{delta > 0 ? '+' : '−'}{Math.abs(Math.round(delta * 100))}% к {monthShare < 1 ? 'обычному темпу' : 'среднему'}</span>
        {:else if perMonth !== null}
          <span class="td">≈ {formatMoney(perMonth, cur, { cents: 'never' })} в месяц</span>
        {:else}
          <span class="td">{formatMoney(perDay, cur, { cents: 'never' })} в день</span>
        {/if}
      </button>
      <button class="tile card" class:on={flow === 'income'} onclick={() => ((view.flow = 'income'), (view.selected = null))}>
        <span class="tl">Доходы</span>
        <span class="tv num">{formatMoney(tot.income, cur, { cents: 'never' })}</span>
        <span class="td">
          {#if tot.income > 0}
            {tot.income >= tot.expense ? 'отложено' : 'перерасход'}
            {Math.abs(pct(tot.income - tot.expense, tot.income))}%
          {:else}&nbsp;{/if}
        </span>
      </button>
    </div>
    {#if tot.taxes}
      <p class="sub muted">
        Доходы — после налогов: до налогов {formatMoney(tot.income + tot.taxes, cur, { cents: 'never' })}, налоги
        {formatMoney(tot.taxes, cur, { cents: 'never' })}. В расходы налоги не входят.
      </p>
    {/if}
    {#if delta !== null}
      <p class="sub muted">В среднем {formatMoney(perDay, cur, { cents: 'never' })} в день · сравнение со средним за 6 месяцев до этого{monthShare < 1 ? ' на этот же день месяца' : ''}</p>
    {:else if perMonth !== null}
      <p class="sub muted">
        Траты в среднем {formatMoney(perMonth, cur, { cents: 'never' })} в месяц и {formatMoney(perDay, cur, { cents: 'never' })} в день за
        {Math.round(months * 10) / 10} мес.{scopeChips.length ? ' без исключённого' : ''}
      </p>
    {/if}

    {#if tree.length}
      <div class="card block">
        {#if pace}
          <PaceChart month={oneMonth!} spent={pace.spent} plan={pace.curve} planLabel={pace.byBudget ? 'бюджет' : 'обычно'} currency={cur} />
          <p class="note muted">
            {#if pace.byBudget}
              Траты в категориях с бюджетом{pace.outside >= 100 ? `, вне бюджетов ещё ${formatMoney(pace.outside, cur, { cents: 'never' })}` : ''}.
              Снижение стоимости машины и налоги не входят. <a href="#/budgets">Бюджеты</a>
            {:else}
              Все расходы. Пунктир — средний месяц за полгода до этого. Бюджеты задаются на <a href="#/budgets">своём экране</a>.
            {/if}
          </p>
        {:else}
          <Donut nodes={tree} currency={cur} bind:selected={view.selected} />
        {/if}
        <div class="cats">
          {#each tree as n (n.id)}
            {@const hasKids = n.children.length > 0}
            {@const budget = budgetBy.top.get(n.id)}
            {@const inBudget = budget ? covered(n.id, n.amount, n.children) : 0}
            <button
              class="cat"
              class:sel={view.selected === n.id}
              onclick={() => (hasKids ? toggle(n.id) : (breakdown = n.id))}>
              <span class="sw" style:background={colors.of(n.id)}></span>
              <span class="cname">{n.name}</span>
              <span class="cval num">{money(n.amount)}</span>
              {#if budget}
                <span class="cpct num" class:over={inBudget > budget}>из {formatMoney(budget, cur, { cents: 'never' }).replace(/\s?[^\d\s]+$/, '')}</span>
              {:else}
                <span class="cpct num">{pct(n.amount, flowTotal)}%</span>
              {/if}
              <span class="meter">
                <span class="fill" style:width="{Math.max(0, (n.amount / scale) * 100)}%" style:background={colors.of(n.id)}>
                  {#if budget && inBudget < n.amount}<span class="unbudgeted" style:width="{(1 - Math.max(0, inBudget) / n.amount) * 100}%"></span>{/if}
                </span>
                {#if budget}<span class="btick" style:left="{(budget / scale) * 100}%"></span>{/if}
              </span>
              {#if hasKids}<span class="chev" class:open={open.has(n.id)}><Icon name="down" size={16} /></span>{:else}<span class="chev"><Icon name="right" size={16} /></span>{/if}
            </button>
            {#if hasKids && open.has(n.id)}
              {#each n.children as c (c.id)}
                {@const cbudget = budgetBy.own.get(c.id)}
                <button
                  class="cat child"
                  class:sel={view.selected === c.id}
                  onclick={() => (breakdown = c.id)}>
                  <span class="cname">{c.name}</span>
                  <span class="cval num">{money(c.amount)}</span>
                  {#if cbudget}
                    <span class="cpct num" class:over={c.amount > cbudget}>из {formatMoney(cbudget, cur, { cents: 'never' }).replace(/\s?[^\d\s]+$/, '')}</span>
                  {:else}
                    <span class="cpct num">{pct(c.amount, n.amount)}%</span>
                  {/if}
                  <span class="chev"><Icon name="right" size={16} /></span>
                </button>
              {/each}
            {/if}
          {/each}
        </div>
      </div>
    {:else}
      <p class="muted center">За этот период {flow === 'expense' ? 'расходов' : 'доходов'} нет.</p>
    {/if}

  {/if}
</div>

{#if breakdown}
  {@const id = breakdown}
  <BreakdownSheet
    {m}
    title={categoryLabel(m, id)}
    period={label}
    txns={breakdownTxns}
    {val}
    sign={flow === 'expense' ? -1 : 1}
    currency={cur}
    onall={() => {
      ops({ category: id, type: isTaxCategory(id) ? 'expense' : flow });
      breakdown = null;
    }}
    onclose={() => (breakdown = null)} />
{/if}

{#if sheetOpen}
  <ScopeSheet {m} initial={scope.value} onapply={apply} onclose={() => (sheetOpen = false)} />
{/if}

<style>
  .page {
    max-width: 720px;
    margin: 0 auto;
    padding: 0 16px 24px;
  }
  .controls {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-bottom: 14px;
  }
  .nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .nav button {
    display: grid;
    place-items: center;
    width: 44px;
    height: 40px;
    color: var(--accent);
  }
  .nav button:disabled {
    color: var(--text-3);
  }
  .plabel {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 0;
    text-align: center;
    font-weight: 700;
    font-size: 18px;
    color: var(--text);
  }
  .pdates {
    font-size: 12px;
    font-weight: 500;
  }
  .schips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .schips .chip {
    background: var(--surface);
    box-shadow: var(--shadow);
    font-size: 14px;
  }
  .schips .x {
    display: grid;
    color: var(--text-3);
  }
  .tiles {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .tile {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    padding: 14px;
    text-align: left;
    border: 2px solid transparent;
    transition: border-color 0.15s ease;
  }
  .tile.on {
    border-color: var(--accent);
  }
  .tl {
    font-size: 13px;
    color: var(--text-2);
    font-weight: 600;
  }
  .tv {
    font-size: 24px;
    font-weight: 750;
    letter-spacing: -0.01em;
    white-space: nowrap;
  }
  .td {
    font-size: 13px;
    color: var(--text-2);
  }
  .sub {
    font-size: 13px;
    margin: 8px 4px 0;
  }
  .block {
    padding: 16px 14px;
    margin-top: 12px;
  }
  .cats {
    margin-top: 12px;
  }
  .cat {
    display: grid;
    grid-template-columns: 12px 1fr auto 58px 18px;
    grid-template-areas: 'sw name val pct chev' '. meter meter meter .';
    align-items: center;
    column-gap: 10px;
    row-gap: 6px;
    width: 100%;
    padding: 10px 4px;
    text-align: left;
    border-top: 1px solid var(--line);
  }
  .cat.sel {
    background: var(--accent-soft);
    border-radius: 10px;
  }
  .cat.child {
    grid-template-areas: 'sw name val pct chev';
    padding: 8px 4px 8px 26px;
    font-size: 15px;
  }
  .sw {
    grid-area: sw;
    width: 12px;
    height: 12px;
    border-radius: 3px;
  }
  .cname {
    grid-area: name;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .cval {
    grid-area: val;
    font-weight: 650;
    white-space: nowrap;
  }
  .cpct {
    grid-area: pct;
    font-size: 13px;
    color: var(--text-2);
    text-align: right;
  }
  .chev {
    grid-area: chev;
    display: grid;
    color: var(--text-3);
    transition: transform 0.2s ease;
  }
  .chev.open {
    transform: rotate(180deg);
  }
  .meter {
    position: relative;
    grid-area: meter;
    height: 6px;
    border-radius: 3px;
    background: var(--surface-2);
  }
  .fill {
    display: block;
    height: 100%;
    border-radius: 3px;
  }
  .fill {
    position: relative;
    overflow: hidden;
  }
  /* Spending outside the budgets (the car's loss of value): the paler end of the bar. */
  .unbudgeted {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    background: var(--surface);
    opacity: 0.6;
  }
  /* The budget for the period: a mark across the bar. */
  .btick {
    position: absolute;
    top: -3px;
    width: 2px;
    height: 12px;
    margin-left: -1px;
    border-radius: 1px;
    background: var(--text);
  }
  .cpct.over {
    color: var(--neg);
  }
  .note {
    font-size: 12.5px;
    margin: 8px 2px 0;
  }
  .center {
    text-align: center;
    margin: 30px 0;
  }
  .warnbox {
    font-size: 13px;
    padding: 10px 12px;
    border-radius: 12px;
    background: var(--warn-soft);
    color: var(--warn);
    margin: 0 0 12px;
  }
</style>
