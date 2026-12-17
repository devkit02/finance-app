<script lang="ts">
  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import TxnRow from '../components/TxnRow.svelte';
  import { formatDay, formatMoney, formatMonth } from '../lib/format';
  import { categoryLabel, type Txn } from '../lib/model';
  import { router } from '../lib/router.svelte';
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';

  const m = $derived(app.model);
  const p = $derived(router.params);
  const account = $derived(p.account ? m.accountById.get(p.account) : undefined);

  let query = $state('');
  let limit = $state(150);

  function matchesCategory(t: Txn, id: string): boolean {
    return t.category === id || t.category.startsWith(id + '.');
  }

  const filtered = $derived.by(() => {
    const q = query.trim().toLowerCase().replaceAll('ё', 'е');
    const out: Txn[] = [];
    for (let i = m.txns.length - 1; i >= 0; i--) {
      const t = m.txns[i];
      if (p.account && t.account !== p.account && t.toAccount !== p.account) continue;
      if (p.category && !matchesCategory(t, p.category)) continue;
      if (p.tag && !t.tags.includes(p.tag)) continue;
      if (p.period && !t.date.startsWith(p.period)) continue;
      if (p.type && t.type !== p.type) continue;
      if (q) {
        const hay = [
          t.note,
          t.counterparty,
          m.categoryById.get(t.category)?.name ?? '',
          m.accountById.get(t.account)?.name ?? '',
          t.row.amount,
        ]
          .join(' ')
          .toLowerCase()
          .replaceAll('ё', 'е');
        if (!hay.includes(q)) continue;
      }
      out.push(t);
    }
    return out;
  });

  // Остаток счёта после каждой операции — для сверки с банком.
  const running = $derived.by(() => {
    if (!p.account) return null;
    const map = new Map<string, number>();
    let bal = 0;
    for (const t of m.txns) {
      if (t.account === p.account) bal += t.amount;
      if (t.toAccount === p.account) bal += t.toAmount;
      if (t.account === p.account || t.toAccount === p.account) map.set(t.id, bal);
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

  const chips = $derived.by(() => {
    const c: { key: string; label: string }[] = [];
    if (p.category) c.push({ key: 'category', label: categoryLabel(m, p.category) });
    if (p.tag) c.push({ key: 'tag', label: '#' + (m.tagById.get(p.tag)?.name ?? p.tag) });
    if (p.period) c.push({ key: 'period', label: p.period.length === 7 ? formatMonth(p.period) : p.period });
    if (p.type) c.push({ key: 'type', label: p.type === 'income' ? 'Доходы' : p.type === 'expense' ? 'Расходы' : 'Переводы' });
    return c;
  });

  function clear(key: string) {
    const next = { ...p };
    delete next[key];
    router.go('/ops', next);
  }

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
    void p;
    void query;
    limit = 150;
  });

  const title = $derived(account ? `${account.name} ${account.currency}` : 'Операции');
</script>

<Header {title} back={account ? '#/' : undefined} />

<div class="page">
  {#if account}
    <div class="acc-head card">
      <span class="muted">Баланс</span>
      <span class="bal num" class:neg={(m.balances.get(account.id) ?? 0) < 0}>{formatMoney(m.balances.get(account.id) ?? 0, account.currency)}</span>
      {#if account.note}<span class="note muted">{account.note}</span>{/if}
    </div>
  {/if}

  <label class="search">
    <Icon name="search" size={18} />
    <input type="search" placeholder="Поиск по описанию, категории, сумме" bind:value={query} />
  </label>

  {#if chips.length}
    <div class="chips">
      {#each chips as c (c.key)}
        <button class="chip on" onclick={() => clear(c.key)}>{c.label} <Icon name="x" size={14} /></button>
      {/each}
    </div>
  {/if}

  {#if !app.snapshot}
    <p class="muted center">Данные ещё не загружены.</p>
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
            <TxnRow {m} {t} account={p.account} balance={running?.get(t.id)} onclick={() => ui.openEdit(t)} />
          {/each}
        </div>
      {/each}
    {/if}
    {#each groups as g (g.date)}
      <div class="day">{formatDay(g.date)}</div>
      <div class="list card">
        {#each g.items as t (t.id)}
          <TxnRow {m} {t} account={p.account} balance={running?.get(t.id)} onclick={() => ui.openEdit(t)} />
        {/each}
      </div>
    {/each}
    <div bind:this={sentinel} class="sentinel">
      {#if limit < past.length}<span class="muted">Загружаю ещё…</span>{:else}<span class="muted">{past.length} операций</span>{/if}
    </div>
  {/if}
</div>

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
  .search {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 44px;
    padding: 0 12px;
    border-radius: 12px;
    background: var(--surface-3);
    color: var(--text-2);
  }
  .search input {
    flex: 1;
    border: none;
    outline: none;
    background: none;
    color: var(--text);
    min-width: 0;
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
