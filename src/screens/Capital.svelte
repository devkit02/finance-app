<script lang="ts">
  // Капитал: деньги на всех счетах, долги мне и стоимость имущества. Оплаченное наперёд не входит: эти деньги уже потрачены.

  import Header from '../components/Header.svelte';
  import LineChart from '../components/LineChart.svelte';
  import { netWorthSeries } from '../lib/analytics';
  import { formatMoney, localDate, shiftMonth } from '../lib/format';
  import { isHolding, isMoneyAccount, type Account } from '../lib/model';
  import { rates } from '../lib/rates.svelte';
  import { router } from '../lib/router.svelte';
  import { app } from '../lib/store.svelte';

  const m = $derived(app.model);
  const cur = $derived(app.settings.currency);
  const today = localDate();
  const thisMonth = today.slice(0, 7);

  type Span = 12 | 36 | 0;
  let span = $state<Span>(0);
  const spans: { v: Span; label: string }[] = [
    { v: 12, label: 'Год' },
    { v: 36, label: '3 года' },
    { v: 0, label: 'Всё время' },
  ];

  const conv = (cents: number, from: string) => rates.convert(cents, from, cur, today) ?? 0;

  const groups = $derived.by(() => {
    if (!rates.data) return null;
    const sum = (f: (a: Account) => boolean) => {
      let s = 0;
      for (const a of m.accounts) if (f(a)) s += conv(m.balances.get(a.id) ?? 0, a.currency);
      return s;
    };
    const money = sum((a) => isMoneyAccount(a) && !a.archived);
    const archived = sum((a) => isMoneyAccount(a) && a.archived);
    const holdings = sum(isHolding);
    const debts = sum((a) => a.kind === 'debt');
    return { money, archived, debts, total: money + archived + holdings + debts };
  });
  const holdingList = $derived(m.accounts.filter((a) => isHolding(a) && (!a.archived || m.balances.get(a.id))));

  const series = $derived.by(() => {
    if (!rates.data || !m.txns.length) return [];
    const first = m.txns[0].date.slice(0, 7);
    const from = span && shiftMonth(thisMonth, -(span - 1)) > first ? shiftMonth(thisMonth, -(span - 1)) : first;
    const list: string[] = [];
    for (let k = from; k <= thisMonth; k = shiftMonth(k, 1)) list.push(k);
    return netWorthSeries(m, (c, from, date) => rates.convert(c, from, cur, date), list);
  });
  const change = $derived(series.length > 1 ? series[series.length - 1].value - series[0].value : null);
</script>

<Header title="Капитал" />

<div class="page">
  {#if !app.snapshot}
    <div class="empty card"><h3>Загружаю данные…</h3></div>
  {:else if groups}
    <div class="hero">
      <span class="muted">Сейчас</span>
      <span class="sum num">≈ {formatMoney(groups.total, cur, { cents: 'never' })}</span>
    </div>

    <div class="card list">
      <a class="row" href="#/">
        <span>Деньги на счетах</span>
        <span class="num">{formatMoney(groups.money, cur, { cents: 'never' })}</span>
      </a>
      {#if groups.archived}
        <div class="row">
          <span>На архивных счетах</span>
          <span class="num">{formatMoney(groups.archived, cur, { cents: 'never' })}</span>
        </div>
      {/if}
      {#each holdingList as a (a.id)}
        <a class="row" href={a.kind === 'asset' ? router.href('/asset', { id: a.id }) : router.href('/ops', { account: a.id })}>
          <span>{a.name}</span>
          <span class="num">{formatMoney(conv(m.balances.get(a.id) ?? 0, a.currency), cur, { cents: 'never' })}</span>
        </a>
      {/each}
      {#if groups.debts}
        <div class="row">
          <span>{groups.debts > 0 ? 'Мне должны' : 'Я должен'}</span>
          <span class="num">{formatMoney(Math.abs(groups.debts), cur, { cents: 'never' })}</span>
        </div>
      {/if}
    </div>

    <div class="seg" role="tablist">
      {#each spans as s (s.v)}
        <button role="tab" aria-selected={span === s.v} class:on={span === s.v} onclick={() => (span = s.v)}>{s.label}</button>
      {/each}
    </div>

    {#if series.length > 1}
      <div class="card block">
        {#if change !== null}
          <div class="change muted">
            За период <strong class="num" class:pos={change > 0} class:neg={change < 0}>{formatMoney(change, cur, { cents: 'never', plus: true })}</strong>
          </div>
        {/if}
        <LineChart points={series} currency={cur} />
        <p class="sub muted">
          Деньги на всех счетах, вложенное в брокера, долги мне и стоимость имущества, по курсу НБУ на середину месяца. Оплаченное наперёд не входит.
        </p>
      </div>
    {/if}
  {/if}
</div>

<style>
  .page {
    max-width: 720px;
    margin: 0 auto;
    padding: 4px 16px 24px;
  }
  .hero {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 4px 4px 14px;
  }
  .sum {
    font-size: 34px;
    font-weight: 750;
    letter-spacing: -0.02em;
  }
  .list {
    padding: 4px 0;
    margin-bottom: 16px;
  }
  .row {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 16px;
    color: var(--text);
    text-decoration: none;
  }
  .row + .row {
    border-top: 1px solid var(--line);
  }
  .seg {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 4px;
    padding: 4px;
    margin-bottom: 12px;
    border-radius: 14px;
    background: var(--surface-3);
  }
  .seg button {
    padding: 8px 0;
    border-radius: 10px;
    font-weight: 600;
    color: var(--text-2);
  }
  .seg button.on {
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow);
  }
  .block {
    padding: 14px 14px 12px;
  }
  .change {
    font-size: 14px;
    margin-bottom: 6px;
  }
  .pos {
    color: var(--pos);
  }
  .neg {
    color: var(--neg);
  }
  .sub {
    font-size: 13px;
    margin: 8px 0 0;
  }
  .empty {
    padding: 24px;
    text-align: center;
  }
</style>
