<script lang="ts">
  // Капитал: деньги на счетах, вложения, имущество и долги мне. Оплаченное наперёд не входит: эти деньги уже потрачены.
  // Архивные счета забыты: их остаток не считается.

  import Header from '../components/Header.svelte';
  import FlowChart from '../components/FlowChart.svelte';
  import LineChart from '../components/LineChart.svelte';
  import { monthSeries, netWorthSeries } from '../lib/analytics';
  import { formatMoney, shiftMonth } from '../lib/format';
  import { isHolding, isMoneyAccount, type Account, type Txn } from '../lib/model';
  import { rates } from '../lib/rates.svelte';
  import { router } from '../lib/router.svelte';
  import { app } from '../lib/store.svelte';

  const m = $derived(app.model);
  const cur = $derived(app.settings.currency);
  const today = $derived(app.today);
  const thisMonth = $derived(today.slice(0, 7));

  const conv = (cents: number, from: string) => rates.convert(cents, from, cur, today) ?? 0;

  const groups = $derived.by(() => {
    if (!rates.data) return null;
    const sum = (f: (a: Account) => boolean) => {
      let s = 0;
      for (const a of m.accounts) if (f(a)) s += conv(m.balances.get(a.id) ?? 0, a.currency);
      return s;
    };
    const money = sum((a) => isMoneyAccount(a) && !a.archived);
    const holdings = sum((a) => isHolding(a) && !a.archived);
    const debts = sum((a) => a.kind === 'debt' && !a.archived);
    return { money, debts, total: money + holdings + debts };
  });
  const holdingList = $derived(m.accounts.filter((a) => isHolding(a) && !a.archived));

  const series = $derived.by(() => {
    if (!rates.data || !m.txns.length) return [];
    const list: string[] = [];
    for (let k = m.firstDate.slice(0, 7); k <= thisMonth; k = shiftMonth(k, 1)) list.push(k);
    return netWorthSeries(m, (c, from, date) => rates.convert(c, from, cur, date), list);
  });
  // Доходы и расходы по месяцам, все счета и категории: разница между ними — сколько прибавилось к капиталу.
  const flows = $derived.by(() => {
    if (!rates.data || series.length < 2) return [];
    const val = (t: Txn) => rates.convert(t.amount, m.accountById.get(t.account)?.currency ?? cur, cur, t.date);
    return monthSeries(m, val, thisMonth, series.length, (t) => !t.future);
  });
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
      <a class="row" href="#/accounts">
        <span>Деньги на счетах</span>
        <span class="num">{formatMoney(groups.money, cur, { cents: 'never' })}</span>
      </a>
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


    {#if series.length > 1}
      <div class="card block">
        <LineChart points={series} currency={cur} />
      </div>
      <div class="card block flows">
        <FlowChart points={flows} currency={cur} />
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
  .block {
    padding: 14px 14px 12px;
  }
  .flows {
    margin-top: 12px;
  }
  .empty {
    padding: 24px;
    text-align: center;
  }
</style>
