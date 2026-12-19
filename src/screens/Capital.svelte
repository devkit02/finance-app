<script lang="ts">
  // Capital: money on accounts, investments, assets and debts owed to me.
  // Archived accounts are forgotten: their balance doesn't count.

  import Header from '../components/Header.svelte';
  import FlowChart from '../components/FlowChart.svelte';
  import Icon from '../components/Icon.svelte';
  import LineChart from '../components/LineChart.svelte';
  import NoData from '../components/NoData.svelte';
  import { monthSeries, netWorthSeries } from '../lib/analytics';
  import { formatMoney, monthList } from '../lib/format';
  import { readProjection } from '../lib/projection';
  import { accountRoute, accountValue, isHolding, isMoneyAccount, type Account, type Txn } from '../lib/model';
  import { rates } from '../lib/rates.svelte';
  import { router } from '../lib/router.svelte';
  import { app } from '../lib/store.svelte';

  const m = $derived(app.model);
  const cur = $derived(app.settings.currency);
  const today = $derived(app.today);
  const thisMonth = $derived(today.slice(0, 7));

  // An investment account with an estimate counts by it.
  const worth = (a: Account) => accountValue(m, a, m.balances.get(a.id) ?? 0, today, (c, from) => rates.convert(c, from, cur, today)) ?? 0;

  const groups = $derived.by(() => {
    if (!rates.data) return null;
    const sum = (f: (a: Account) => boolean) => {
      let s = 0;
      for (const a of m.accounts) if (f(a)) s += worth(a);
      return s;
    };
    const money = sum((a) => isMoneyAccount(a) && !a.archived);
    const holdings = sum((a) => isHolding(a) && !a.archived);
    const debts = sum((a) => a.kind === 'debt' && !a.archived);
    return { money, debts, total: money + holdings + debts };
  });
  const holdingList = $derived(m.accounts.filter((a) => isHolding(a) && !a.archived));
  const projection = $derived(readProjection(m, today));
  // «до декабря 2029»: the month in the genitive, which Intl gives only next to a day.
  const until = $derived.by(() => {
    if (!projection) return '';
    const [y, mo] = projection.until.split('-').map(Number);
    return `до ${new Date(y, mo - 1, 1).toLocaleDateString('ru', { day: 'numeric', month: 'long' }).replace(/^\d+\s/, '')} ${y}`;
  });

  const series = $derived.by(() => {
    if (!rates.data || !m.txns.length) return [];
    return netWorthSeries(m, (c, from, date) => rates.convert(c, from, cur, date), monthList(m.firstDate.slice(0, 7), thisMonth));
  });
  // Income and expenses by month, all accounts and categories: the difference is what was added to net worth.
  const flows = $derived.by(() => {
    if (!rates.data || series.length < 2) return [];
    const val = (t: Txn) => rates.convert(t.amount, m.accountById.get(t.account)?.currency ?? cur, cur, t.date);
    return monthSeries(m, val, thisMonth, series.length, (t) => !t.future);
  });
</script>

<Header title="Капитал" />

<div class="page">
  {#if !app.snapshot}
    <NoData />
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
        {@const r = accountRoute(a)}
        <a class="row" href={router.href(r.path, r.params)}>
          <span>{a.name}</span>
          <span class="num">{formatMoney(worth(a), cur, { cents: 'never' })}</span>
        </a>
      {/each}
      {#if groups.debts}
        <div class="row">
          <span>{groups.debts > 0 ? 'Мне должны' : 'Я должен'}</span>
          <span class="num">{formatMoney(Math.abs(groups.debts), cur, { cents: 'never' })}</span>
        </div>
      {/if}
    </div>

    <a class="card forecast" href="#/projection">
      <Icon name="forecast" size={22} />
      <span class="ftext">
        <span>Прогноз</span>
        <span class="muted small">{until || 'не настроен'}</span>
      </span>
      <Icon name="right" size={18} />
    </a>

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
  .forecast {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 14px 12px 16px;
    margin-bottom: 16px;
    color: var(--text);
    text-decoration: none;
  }
  .forecast > :global(svg:first-child) {
    color: var(--accent);
  }
  .forecast > :global(svg:last-child) {
    color: var(--text-3);
  }
  .ftext {
    flex: 1;
    display: flex;
    flex-direction: column;
  }
  .small {
    font-size: 13px;
  }
  .flows {
    margin-top: 12px;
  }
</style>
