<script lang="ts">
  import Columns from '../components/Columns.svelte';
  import Donut from '../components/Donut.svelte';
  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import LineChart from '../components/LineChart.svelte';
  import ScopeSheet from '../components/ScopeSheet.svelte';
  import {
    averageBefore,
    categoryTree,
    dayDiff,
    monthsBetween,
    monthSeries,
    netWorthSeries,
    rangeLabel,
    shiftRange,
    tagSums,
    topExpenses,
    totals,
    wholeMonths,
  } from '../lib/analytics';
  import { colors } from '../lib/colors.svelte';
  import { monthRange } from '../lib/filter';
  import { formatDateShort, formatMoney, formatMonthShort, localDate, shiftMonth } from '../lib/format';
  import { categoryLabel, type Txn } from '../lib/model';
  import { rates } from '../lib/rates.svelte';
  import { router } from '../lib/router.svelte';
  import { activeExclusions, scope, scopeMatcher, type ScopeValue } from '../lib/scope.svelte';
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';

  const m = $derived(app.model);
  const cur = $derived(app.settings.currency);
  const today = localDate();
  const thisMonth = today.slice(0, 7);

  let flow = $state<'expense' | 'income'>('expense');
  let selected = $state<string | null>(null);
  let open = $state<Set<string>>(new Set());
  let sheetOpen = $state(false);

  // Фактические границы: пустая — от первой записи или до сегодня. Будущие части оплат наперёд не считаются.
  const firstDate = $derived(m.txns[0]?.date ?? today);
  const lo = $derived(scope.from || firstDate);
  const hi = $derived(scope.to && scope.to < today ? scope.to : today);
  const excl = $derived(activeExclusions(m, scope.value));
  const inScope = $derived(scopeMatcher({ excludedAccounts: excl.accounts, excludedCategories: excl.categories }));
  const counted = (t: Txn) => !t.future && inScope(t);

  function apply(v: ScopeValue) {
    scope.set(v);
    sheetOpen = false;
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

  const periodTxns = $derived(m.txns.filter((t) => t.date >= lo && t.date <= hi && counted(t)));
  const tot = $derived(totals(periodTxns, val));
  const tree = $derived(categoryTree(m, periodTxns, val, flow));
  const flowTotal = $derived(tree.reduce((s, n) => s + Math.max(0, n.amount), 0));
  const maxNode = $derived(Math.max(1, ...tree.map((n) => n.amount)));

  const catFilter = $derived.by(() => {
    const s = selected;
    if (!s || s === '__other') return counted;
    return (t: Txn) => counted(t) && (t.category === s || t.category.startsWith(s + '.'));
  });
  const selectedName = $derived(selected && selected !== '__other' ? (m.categoryById.get(selected)?.name ?? null) : null);

  // Длина периода до сегодняшнего дня: для средних в день и в месяц.
  const days = $derived(Math.max(1, dayDiff(lo, hi) + 1));
  const months = $derived(days / 30.4375);
  const oneMonth = $derived(wholeMonths(scope.from, scope.to) === 1 ? scope.from.slice(0, 7) : null);

  // Столбики: месяцы периода; короткий период — на фоне 12 месяцев; больше трёх лет — по годам.
  const loMonth = $derived(lo.slice(0, 7));
  const hiMonth = $derived(hi.slice(0, 7));
  const byYears = $derived(monthsBetween(loMonth, hiMonth) + 1 > 36);
  const trend = $derived.by(() => {
    const pick = (p: { expense: number; income: number }) => (flow === 'expense' ? p.expense : p.income);
    if (byYears) {
      const out: { key: string; label: string; value: number }[] = [];
      for (let y = Number(lo.slice(0, 4)); y <= Number(hi.slice(0, 4)); y++) {
        const s = monthSeries(m, val, `${y}-12`, 12, catFilter);
        out.push({ key: String(y), label: String(y), value: s.reduce((a, p) => a + pick(p), 0) });
      }
      return out;
    }
    const n = Math.max(monthsBetween(loMonth, hiMonth) + 1, 12);
    return monthSeries(m, val, hiMonth, n, catFilter).map((p) => ({ key: p.month, label: formatMonthShort(p.month), value: pick(p) }));
  });
  const inRange = (key: string) =>
    key.length === 4 ? key >= lo.slice(0, 4) && key <= hi.slice(0, 4) : key >= loMonth && key <= hiMonth;

  // Среднее по столбикам периода без неполного текущего месяца (или года) и без месяцев до первой записи.
  const average = $derived.by(() => {
    const firstKey = byYears ? firstDate.slice(0, 4) : firstDate.slice(0, 7);
    const nowKey = byYears ? today.slice(0, 4) : thisMonth;
    let pool = trend.filter((t) => inRange(t.key) && t.key >= firstKey && t.key !== nowKey);
    if (!byYears && pool.length < 2) pool = trend.filter((t) => t.key < (oneMonth ?? hiMonth) && t.key >= firstKey).slice(-6);
    return pool.length ? pool.reduce((a, t) => a + t.value, 0) / pool.length : null;
  });

  // Один месяц сравнивается со средним за 6 месяцев до него, текущий — на тот же день месяца.
  const expenseAvg = $derived(oneMonth ? averageBefore(m, val, oneMonth, 6, counted) : null);
  const monthShare = $derived.by(() => {
    if (oneMonth !== thisMonth) return 1;
    const [y, mo] = thisMonth.split('-').map(Number);
    return Number(today.slice(8, 10)) / new Date(y, mo, 0).getDate();
  });
  const delta = $derived(expenseAvg ? (tot.expense - expenseAvg * monthShare) / (expenseAvg * monthShare) : null);
  const perDay = $derived(tot.expense / days);
  const perMonth = $derived(months >= 1.5 ? tot.expense / months : null);

  const tags = $derived(tagSums(m, periodTxns, val));
  const top = $derived(topExpenses(periodTxns, val, 5));

  // Капитал: по месяцам периода, если их хотя бы три, иначе за всё время.
  const worth = $derived.by(() => {
    if (!rates.data || !m.txns.length) return [];
    const start = monthsBetween(loMonth, hiMonth) >= 2 ? loMonth : firstDate.slice(0, 7);
    const end = monthsBetween(loMonth, hiMonth) >= 2 ? hiMonth : thisMonth;
    const list: string[] = [];
    for (let k = start; k <= end; k = shiftMonth(k, 1)) list.push(k);
    const off = new Set(excl.accounts);
    return netWorthSeries(m, (c, from, date) => rates.convert(c, from, cur, date), list, (id) => !off.has(id));
  });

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
    const s = new Set(open);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    open = s;
    selected = selected === id ? null : id;
  }

  // Переход к операциям с тем же периодом и счетами.
  function ops(params: Record<string, string | undefined>) {
    const accounts = excl.accounts.length ? m.accounts.filter((a) => !excl.accounts.includes(a.id)).map((a) => a.id).join(',') : undefined;
    router.go('/ops', { ...params, from: scope.from || undefined, to: scope.to || undefined, account: accounts });
  }

  function selectBar(key: string) {
    if (key.length === 4) apply({ ...scope.value, from: `${key}-01-01`, to: `${key}-12-31` });
    else apply({ ...scope.value, ...monthRange(key) });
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

  const pct = (v: number, total: number) => (total ? Math.round((v / total) * 100) : 0);
  // Крупные суммы без копеек, мелкие — с копейками, чтобы не превращались в «0 €».
  const money = (v: number) => formatMoney(v, cur, { cents: Math.abs(v) < 1000 ? 'always' : 'never' });
</script>

<Header title="Аналитика">
  {#snippet actions()}
    {#if app.snapshot}
      <button class="filter-btn" class:on={scopeChips.length > 0} onclick={() => (sheetOpen = true)} aria-label="Что считать">
        <Icon name="filter" size={20} />
        {#if scopeChips.length}<span class="badge">{scopeChips.length}</span>{/if}
      </button>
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
        {:else if perMonth !== null}
          <span class="td">≈ {formatMoney(perMonth, cur, { cents: 'never' })} в месяц</span>
        {:else}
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
      {flow === 'expense' ? 'Расходы' : 'Доходы'} по {byYears ? 'годам' : 'месяцам'}{selectedName ? ` · ${selectedName}` : ''}
    </div>
    <div class="card block">
      <Columns items={trend} currency={cur} selected={inRange} {average} onselect={selectBar} />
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
        <p class="sub muted">
          Сумма счетов{excl.accounts.length ? ' из выбранных' : ''}, включая долги мне и вложенное в брокера, по курсу НБУ на середину месяца. Оплаченное
          наперёд не входит.
        </p>
      </div>
    {/if}
  {/if}
</div>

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
