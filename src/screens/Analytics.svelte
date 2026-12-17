<script lang="ts">
  import Columns from '../components/Columns.svelte';
  import Donut from '../components/Donut.svelte';
  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import LineChart from '../components/LineChart.svelte';
  import {
    averageBefore,
    categoryTree,
    inPeriod,
    monthSeries,
    netWorthSeries,
    shiftPeriod,
    tagSums,
    topExpenses,
    totals,
    type Period,
    type PeriodKind,
  } from '../lib/analytics';
  import { colors } from '../lib/colors.svelte';
  import { formatDateShort, formatMoney, formatMonth, formatMonthShort, localDate, shiftMonth } from '../lib/format';
  import type { Txn } from '../lib/model';
  import { rates } from '../lib/rates.svelte';
  import { router } from '../lib/router.svelte';
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';

  const m = $derived(app.model);
  const cur = $derived(app.settings.currency);
  const today = localDate();
  const thisMonth = today.slice(0, 7);

  let period = $state<Period>({ kind: 'month', key: thisMonth });
  let flow = $state<'expense' | 'income'>('expense');
  let selected = $state<string | null>(null);
  let open = $state<Set<string>>(new Set());

  function setKind(k: PeriodKind) {
    const key = k === 'month' ? (period.kind === 'year' ? `${period.key}-${period.key === today.slice(0, 4) ? today.slice(5, 7) : '12'}` : thisMonth) : k === 'year' ? (period.key || today).slice(0, 4) : '';
    period = { kind: k, key };
    selected = null;
  }

  // Суммы в валюте показа, один раз на все операции.
  const vals = $derived.by(() => {
    const out = new Array<number | null>(m.txns.length);
    for (const t of m.txns) {
      const c = m.accountById.get(t.account)?.currency ?? cur;
      out[t.seq] = rates.convert(t.amount, c, cur, t.date);
    }
    return out;
  });
  const val = (t: Txn) => vals[t.seq] ?? null;

  const periodTxns = $derived(m.txns.filter((t) => inPeriod(t.date, period)));
  const tot = $derived(totals(periodTxns, val));
  const tree = $derived(categoryTree(m, periodTxns, val, flow));
  const flowTotal = $derived(tree.reduce((s, n) => s + Math.max(0, n.amount), 0));
  const maxNode = $derived(Math.max(1, ...tree.map((n) => n.amount)));

  const catFilter = $derived.by(() => {
    const s = selected;
    if (!s || s === '__other') return undefined;
    return (t: Txn) => t.category === s || t.category.startsWith(s + '.');
  });
  const selectedName = $derived(selected && selected !== '__other' ? (m.categoryById.get(selected)?.name ?? null) : null);

  const trend = $derived.by(() => {
    const pick = (p: { expense: number; income: number }) => (flow === 'expense' ? p.expense : p.income);
    if (period.kind === 'month') {
      return monthSeries(m, val, period.key, 12, catFilter).map((p) => ({ key: p.month, label: formatMonthShort(p.month), value: pick(p) }));
    }
    if (period.kind === 'year') {
      return monthSeries(m, val, `${period.key}-12`, 12, catFilter).map((p) => ({ key: p.month, label: formatMonthShort(p.month), value: pick(p) }));
    }
    const first = m.txns[0]?.date.slice(0, 4) ?? today.slice(0, 4);
    const years: { key: string; label: string; value: number }[] = [];
    for (let y = Number(first); y <= Number(today.slice(0, 4)); y++) {
      const s = monthSeries(m, val, `${y}-12`, 12, catFilter);
      years.push({ key: String(y), label: String(y), value: s.reduce((a, p) => a + pick(p), 0) });
    }
    return years;
  });

  const average = $derived.by(() => {
    if (period.kind === 'month') {
      if (flow === 'expense') return averageBefore(m, val, period.key, 6, catFilter);
      const s = monthSeries(m, val, shiftMonth(period.key, -1), 6, catFilter);
      return s.reduce((a, p) => a + p.income, 0) / 6;
    }
    const nonzero = trend.filter((t) => t.value !== 0);
    return nonzero.length ? nonzero.reduce((a, t) => a + t.value, 0) / nonzero.length : null;
  });

  const expenseAvg = $derived(period.kind === 'month' ? averageBefore(m, val, period.key, 6) : null);
  // Текущий месяц ещё не закончился: сравниваем с тем, сколько обычно уходит к этому дню.
  const monthShare = $derived.by(() => {
    if (period.kind !== 'month' || period.key !== thisMonth) return 1;
    const [y, mo] = period.key.split('-').map(Number);
    return Number(today.slice(8, 10)) / new Date(y, mo, 0).getDate();
  });
  const delta = $derived(expenseAvg ? (tot.expense - expenseAvg * monthShare) / (expenseAvg * monthShare) : null);

  const perDay = $derived.by(() => {
    if (period.kind !== 'month') return null;
    const [y, mo] = period.key.split('-').map(Number);
    const days = period.key === thisMonth ? Number(today.slice(8, 10)) : new Date(y, mo, 0).getDate();
    return tot.expense / Math.max(1, days);
  });

  const tags = $derived(tagSums(m, periodTxns, val));
  const top = $derived(topExpenses(periodTxns, val, 5));

  const worth = $derived.by(() => {
    if (!rates.data || !m.txns.length) return [];
    const months: string[] = [];
    for (let k = m.txns[0].date.slice(0, 7); k <= thisMonth; k = shiftMonth(k, 1)) months.push(k);
    return netWorthSeries(m, (c, from, date) => rates.convert(c, from, cur, date), months);
  });

  const periodLabel = $derived(period.kind === 'month' ? formatMonth(period.key) : period.kind === 'year' ? period.key : 'Всё время');
  const canNext = $derived(period.kind === 'month' ? period.key < thisMonth : period.kind === 'year' ? period.key < today.slice(0, 4) : false);
  const canPrev = $derived(
    period.kind !== 'all' && !!m.txns.length && period.key > m.txns[0].date.slice(0, period.kind === 'month' ? 7 : 4),
  );

  function toggle(id: string) {
    const s = new Set(open);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    open = s;
    selected = selected === id ? null : id;
  }

  function ops(params: Record<string, string | undefined>) {
    router.go('/ops', { ...params, period: period.key || undefined });
  }

  function selectBar(key: string) {
    if (period.kind === 'all') period = { kind: 'year', key };
    else period = { kind: 'month', key };
  }

  const pct = (v: number, total: number) => (total ? Math.round((v / total) * 100) : 0);
  // Крупные суммы без копеек, мелкие — с копейками, чтобы не превращались в «0 €».
  const money = (v: number) => formatMoney(v, cur, { cents: Math.abs(v) < 1000 ? 'always' : 'never' });
</script>

<Header title="Аналитика" />

<div class="page">
  <div class="controls">
    <div class="seg">
      {#each [['month', 'Месяц'], ['year', 'Год'], ['all', 'Всё']] as [k, l] (k)}
        <button class:on={period.kind === k} onclick={() => setKind(k as PeriodKind)}>{l}</button>
      {/each}
    </div>
    <div class="nav">
      <button disabled={!canPrev} onclick={() => ((period = shiftPeriod(period, -1)), (selected = null))} aria-label="Раньше"
        ><Icon name="left" size={22} /></button>
      <span class="plabel">{periodLabel}</span>
      <button disabled={!canNext} onclick={() => ((period = shiftPeriod(period, 1)), (selected = null))} aria-label="Позже"
        ><Icon name="right" size={22} /></button>
    </div>
  </div>

  {#if !app.snapshot}
    <p class="muted center">Данные ещё не загружены.</p>
  {:else}
    {#if !rates.data}
      <p class="warnbox">{rates.failed ? 'Не удалось загрузить курсы валют: суммы в других валютах не учтены.' : 'Загружаю курсы валют…'}</p>
    {/if}

    <div class="tiles">
      <button class="tile card" class:on={flow === 'expense'} onclick={() => ((flow = 'expense'), (selected = null))}>
        <span class="tl">Расходы</span>
        <span class="tv num">{formatMoney(tot.expense, cur, { cents: 'never' })}</span>
        {#if delta !== null && Number.isFinite(delta)}
          <span class="td">{delta > 0 ? '+' : '−'}{Math.abs(Math.round(delta * 100))}% к {monthShare < 1 ? 'обычному темпу' : 'среднему'}</span>
        {:else if perDay !== null}
          <span class="td">{formatMoney(perDay, cur, { cents: 'never' })} в день</span>
        {/if}
      </button>
      <button class="tile card" class:on={flow === 'income'} onclick={() => ((flow = 'income'), (selected = null))}>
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
    {#if perDay !== null && delta !== null}
      <p class="sub muted">В среднем {formatMoney(perDay, cur, { cents: 'never' })} в день · сравнение со средним за 6 месяцев{monthShare < 1 ? ' на этот же день месяца' : ''}</p>
    {/if}

    {#if tree.length}
      <div class="card block">
        <Donut nodes={tree} currency={cur} bind:selected />
        <div class="cats">
          {#each tree as n (n.id)}
            {@const hasKids = n.children.length > 0}
            <button
              class="cat"
              class:sel={selected === n.id}
              onclick={() => (hasKids ? toggle(n.id) : ops({ category: n.id, type: flow }))}>
              <span class="sw" style:background={colors.of(n.id)}></span>
              <span class="cname">{n.name}</span>
              <span class="cval num">{money(n.amount)}</span>
              <span class="cpct num">{pct(n.amount, flowTotal)}%</span>
              <span class="meter"><span style:width="{Math.max(0, (n.amount / maxNode) * 100)}%" style:background={colors.of(n.id)}></span></span>
              {#if hasKids}<span class="chev" class:open={open.has(n.id)}><Icon name="down" size={16} /></span>{:else}<span class="chev"><Icon name="right" size={16} /></span>{/if}
            </button>
            {#if hasKids && open.has(n.id)}
              {#each n.children as c (c.id)}
                <button class="cat child" class:sel={selected === c.id} onclick={() => ops({ category: c.id, type: flow })}>
                  <span class="cname">{c.name}</span>
                  <span class="cval num">{money(c.amount)}</span>
                  <span class="cpct num">{pct(c.amount, n.amount)}%</span>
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

    <div class="section-title">
      {flow === 'expense' ? 'Расходы' : 'Доходы'} по {period.kind === 'all' ? 'годам' : 'месяцам'}{selectedName ? ` · ${selectedName}` : ''}
    </div>
    <div class="card block">
      <Columns items={trend} currency={cur} selected={period.key} {average} onselect={selectBar} />
    </div>

    {#if flow === 'expense' && top.length}
      <div class="section-title">Самые крупные траты</div>
      <div class="card list">
        {#each top as { t, v } (t.id)}
          <button class="li" onclick={() => ui.openEdit(t)}>
            <span class="lmain">
              <span class="ltitle">{t.note || m.categoryById.get(t.category)?.name}</span>
              <span class="lsub muted">{m.categoryById.get(t.category)?.name} · {formatDateShort(t.date)}</span>
            </span>
            <span class="num lval">{money(v)}</span>
          </button>
        {/each}
      </div>
    {/if}

    {#if tags.length}
      <div class="section-title">Поездки и события</div>
      <div class="card list">
        {#each tags as g (g.id)}
          <button class="li" onclick={() => router.go('/ops', { tag: g.id })}>
            <span class="lmain">
              <span class="ltitle">{g.name}</span>
              <span class="lsub muted">{formatDateShort(g.from)}{g.from !== g.to ? ' – ' + formatDateShort(g.to) : ''} · {g.count} оп.</span>
            </span>
            <span class="num lval">{money(g.amount)}</span>
          </button>
        {/each}
      </div>
    {/if}

    {#if worth.length > 1}
      <div class="section-title">Капитал</div>
      <div class="card block">
        <LineChart points={worth} currency={cur} />
        <p class="sub muted">Сумма счетов, включая долги мне и вложенное в брокера, по курсу НБУ на середину месяца. Оплаченное наперёд не входит.</p>
      </div>
    {/if}
  {/if}
</div>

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
  .seg {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    padding: 3px;
    border-radius: 12px;
    background: var(--surface-3);
  }
  .seg button {
    height: 34px;
    border-radius: 9px;
    font-weight: 600;
    font-size: 15px;
    color: var(--text-2);
  }
  .seg button.on {
    background: var(--surface);
    color: var(--text);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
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
    font-weight: 700;
    font-size: 18px;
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
    grid-template-columns: 12px 1fr auto 40px 18px;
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
    grid-area: meter;
    height: 6px;
    border-radius: 3px;
    background: var(--surface-2);
    overflow: hidden;
  }
  .meter span {
    display: block;
    height: 100%;
    border-radius: 3px;
  }
  .list {
    overflow: hidden;
  }
  .li {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    padding: 12px 16px;
    text-align: left;
    border-bottom: 1px solid var(--line);
  }
  .li:last-child {
    border-bottom: none;
  }
  .lmain {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .ltitle {
    font-weight: 550;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lsub {
    font-size: 13px;
  }
  .lval {
    font-weight: 650;
    white-space: nowrap;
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
