<script lang="ts">
  import FilterSheet from '../components/FilterSheet.svelte';
  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import NoData from '../components/NoData.svelte';
  import TxnRow from '../components/TxnRow.svelte';
  import TypeMark from '../components/TypeMark.svelte';
  import { filterChips, filterParams, matcher, parseFilter, type Filter } from '../lib/filter';
  import { formatDay, formatMoney, plural } from '../lib/format';
  import type { Txn } from '../lib/model';
  import { rates } from '../lib/rates.svelte';
  import { router } from '../lib/router.svelte';
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';

  const m = $derived(app.model);
  const f = $derived(parseFilter(router.params));
  // Один выбранный счёт — экран счёта: баланс сверху и остаток после каждой операции.
  const account = $derived(f.accounts.length === 1 ? m.accountById.get(f.accounts[0]) : undefined);

  let limit = $state(150);
  let filterOpen = $state(false);

  const filtered = $derived.by(() => {
    const ok = matcher(m, f);
    const out: Txn[] = [];
    for (let i = m.txns.length - 1; i >= 0; i--) if (ok(m.txns[i])) out.push(m.txns[i]);
    return out;
  });

  const chips = $derived(filterChips(m, f));

  function apply(next: Filter) {
    filterOpen = false;
    router.go('/ops', filterParams(next));
  }

  // Итог по отфильтрованному: расходы и доходы. Одна валюта — точно, несколько — в валюте из настроек.
  const summary = $derived.by(() => {
    if (!chips.length || (chips.length === 1 && account)) return null;
    const cur = (t: Txn) => m.accountById.get(t.account)?.currency ?? '';
    const flows = filtered.filter((t) => !t.future && (t.type === 'expense' || t.type === 'income'));
    if (!flows.length) return null;
    const curs = new Set(flows.map(cur));
    const one = curs.size === 1 ? [...curs][0] : null;
    if (!one && !rates.data) return null;
    const target = one ?? app.settings.currency;
    let exp = 0;
    let inc = 0;
    for (const t of flows) {
      const v = one ? t.amount : (rates.convert(t.amount, cur(t), target, t.date) ?? 0);
      if (t.type === 'expense') exp += v;
      else inc += v;
    }
    return { exp, inc, cur: target, approx: !one, hasExp: flows.some((t) => t.type === 'expense'), hasInc: flows.some((t) => t.type === 'income') };
  });

  // Остаток счёта после каждой операции — для сверки с банком.
  const running = $derived.by(() => {
    if (!account) return null;
    const id = account.id;
    const map = new Map<string, number>();
    let bal = 0;
    for (const t of m.txns) {
      if (t.account === id) bal += t.amount;
      if (t.toAccount === id) bal += t.toAmount;
      if (t.account === id || t.toAccount === id) map.set(t.id, bal);
    }
    return map;
  });

  // Операции будущих дат (части оплат наперёд) — отдельным блоком, ближайшие сверху.
  const upcoming = $derived(filtered.filter((t) => t.future).reverse());
  const past = $derived(filtered.filter((t) => !t.future));
  let showUpcoming = $state(false);

  function byDay(list: Txn[]) {
    const out: { date: string; items: Txn[] }[] = [];
    for (const t of list) {
      const last = out[out.length - 1];
      if (last && last.date === t.date) last.items.push(t);
      else out.push({ date: t.date, items: [t] });
    }
    return out;
  }
  const upcomingGroups = $derived(showUpcoming ? byDay(upcoming) : []);

  const groups = $derived.by(() => {
    const out: { date: string; items: Txn[] }[] = [];
    for (const t of past.slice(0, limit)) {
      const last = out[out.length - 1];
      if (last && last.date === t.date) last.items.push(t);
      else out.push({ date: t.date, items: [t] });
    }
    return out;
  });

  let sentinel = $state<HTMLElement>();
  $effect(() => {
    if (!sentinel) return;
    const io = new IntersectionObserver((e) => {
      if (e[0].isIntersecting && limit < past.length) limit += 200;
    }, { rootMargin: '600px' });
    io.observe(sentinel);
    return () => io.disconnect();
  });

  $effect(() => {
    // Новый фильтр — снова с начала списка.
    void f;
    limit = 150;
  });

  const title = $derived(account ? `${account.name} ${account.currency}` : 'Операции');
</script>

<Header {title} back={account ? '#/accounts' : undefined}>
  {#snippet actions()}
    {#if app.snapshot}
      <button class="filter-btn" class:on={chips.length > 0} onclick={() => (filterOpen = true)} aria-label="Фильтр">
        <Icon name="filter" size={20} />
        {#if chips.length}<span class="badge">{chips.length}</span>{/if}
      </button>
    {/if}
  {/snippet}
</Header>

<div class="page">
  {#if account}
    <div class="acc-head card">
      <span class="muted">Баланс</span>
      <span class="bal num" class:neg={(m.balances.get(account.id) ?? 0) < 0}>{formatMoney(m.balances.get(account.id) ?? 0, account.currency)}</span>
      {#if account.note}<span class="note muted">{account.note}</span>{/if}
    </div>
  {/if}

  {#if chips.length}
    <div class="chips">
      {#each chips as c (c.key)}
        <button class="chip" onclick={() => apply(c.without)}>
          {#if c.type}<TypeMark type={c.type} size={20} />{/if}{c.label}
          <span class="x"><Icon name="x" size={14} /></span>
        </button>
      {/each}
      {#if chips.length > 1}
        <button class="chip reset" onclick={() => router.go('/ops')}>Сбросить</button>
      {/if}
    </div>
  {:else if app.snapshot}
    <button class="open-filter" onclick={() => (filterOpen = true)}>
      <Icon name="filter" size={18} />
      <span>Фильтр: счёт, категория, сумма, даты…</span>
    </button>
  {/if}

  {#if summary}
    <div class="summary card">
      <span class="muted">{plural(filtered.length, 'операция', 'операции', 'операций')}</span>
      <span class="sums num">
        {#if summary.hasExp}<span class:pos={summary.exp > 0}>{summary.approx ? '≈ ' : ''}{formatMoney(summary.exp, summary.cur, { plus: true, cents: 'auto' })}</span>{/if}
        {#if summary.hasInc}<span class="pos">{summary.approx && !summary.hasExp ? '≈ ' : ''}{formatMoney(summary.inc, summary.cur, { plus: true, cents: 'auto' })}</span>{/if}
      </span>
    </div>
  {/if}

  {#if !app.snapshot}
    <NoData />
  {:else if filtered.length === 0}
    <p class="muted center">Ничего не найдено.</p>
  {:else}
    {#if upcoming.length}
      <button class="upcoming" onclick={() => (showUpcoming = !showUpcoming)}>
        <Icon name="clock" size={16} />
        <span>Запланировано · {upcoming.length}</span>
        <span class="hint muted">оплачено наперёд, спишется в свой день</span>
        <span class="chev" class:open={showUpcoming}><Icon name="down" size={16} /></span>
      </button>
      {#each upcomingGroups as g (g.date)}
        <div class="day">{formatDay(g.date)}</div>
        <div class="list card future">
          {#each g.items as t (t.id)}
            <TxnRow {m} {t} account={account?.id} balance={running?.get(t.id)} onclick={() => ui.openEdit(t)} />
          {/each}
        </div>
      {/each}
    {/if}
    {#each groups as g (g.date)}
      <div class="day">{formatDay(g.date)}</div>
      <div class="list card">
        {#each g.items as t (t.id)}
          <TxnRow {m} {t} account={account?.id} balance={running?.get(t.id)} onclick={() => ui.openEdit(t)} />
        {/each}
      </div>
    {/each}
    <div bind:this={sentinel} class="sentinel">
      {#if limit < past.length}<span class="muted">Загружаю ещё…</span>{:else}<span class="muted">{plural(past.length, 'операция', 'операции', 'операций')}</span>{/if}
    </div>
  {/if}
</div>

{#if filterOpen}
  <FilterSheet {m} initial={f} onapply={apply} onclose={() => (filterOpen = false)} />
{/if}

<style>
  .page {
    max-width: 720px;
    margin: 0 auto;
    padding: 4px 16px 24px;
  }
  .acc-head {
    display: flex;
    flex-direction: column;
    padding: 14px 16px;
    margin-bottom: 12px;
  }
  .bal {
    font-size: 28px;
    font-weight: 750;
    letter-spacing: -0.01em;
  }
  .note {
    font-size: 13px;
    margin-top: 4px;
  }
  .filter-btn {
    position: relative;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    color: var(--accent);
  }
  .filter-btn.on {
    background: var(--accent-soft);
  }
  .badge {
    position: absolute;
    top: 2px;
    right: 0;
    min-width: 17px;
    height: 17px;
    padding: 0 4px;
    border-radius: 9px;
    background: var(--accent);
    color: var(--on-accent);
    font-size: 11px;
    font-weight: 700;
    line-height: 17px;
    text-align: center;
  }
  .open-filter {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    height: 44px;
    padding: 0 12px;
    border-radius: 12px;
    background: var(--surface-3);
    color: var(--text-2);
    text-align: left;
  }
  .summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 10px;
    padding: 12px 14px;
  }
  .sums {
    display: flex;
    gap: 12px;
    font-weight: 650;
  }
  .chips .chip {
    background: var(--surface);
    box-shadow: var(--shadow);
  }
  .chips .x {
    display: grid;
    color: var(--text-3);
  }
  .chips .reset {
    background: none;
    box-shadow: none;
    color: var(--accent);
    font-weight: 600;
  }
  .chips {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin-top: 10px;
  }
  .day {
    position: sticky;
    top: calc(var(--safe-top) + 64px);
    z-index: 1;
    margin: 0 -4px;
    padding: 14px 8px 6px;
    background: var(--bg);
    font-size: 14px;
    font-weight: 650;
    color: var(--text-2);
  }
  .list {
    overflow: hidden;
  }
  .list.future {
    opacity: 0.75;
  }
  .upcoming {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 8px;
    width: 100%;
    margin-top: 12px;
    padding: 12px 14px;
    border-radius: 14px;
    background: var(--surface);
    box-shadow: var(--shadow);
    font-weight: 600;
    text-align: left;
    color: var(--text);
  }
  .upcoming .hint {
    flex-basis: 100%;
    order: 3;
    font-size: 13px;
    font-weight: 400;
    padding-left: 24px;
  }
  .upcoming .chev {
    margin-left: auto;
    display: grid;
    color: var(--text-3);
    transition: transform 0.2s ease;
  }
  .upcoming .chev.open {
    transform: rotate(180deg);
  }
  .list :global(.row + .row) {
    border-top: 1px solid var(--line);
  }
  .center {
    text-align: center;
    margin-top: 40px;
  }
  .sentinel {
    text-align: center;
    padding: 20px 0 8px;
    font-size: 13px;
  }
</style>
