<script lang="ts">
  // Прогноз капитала по projection.csv: куда придёт капитал через несколько лет, если жить, как сейчас.
  // Статьи, суммы и допущения — из данных; экран считает по ним капитал по месяцам и сравнивает статьи с фактом.

  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import ProjectionChart from '../components/ProjectionChart.svelte';
  import { netWorthSeries } from '../lib/analytics';
  import { colors } from '../lib/colors.svelte';
  import { formatDateShort, formatMoney, formatMonth, localDate, shiftMonth } from '../lib/format';
  import { isTaxCategory, topCategory } from '../lib/model';
  import {
    assetTracks,
    assetValueAtEnd,
    monthsBetween,
    nextDue,
    perMonth,
    project,
    readProjection,
    type ProjItem,
    type Rates,
  } from '../lib/projection';
  import { rates } from '../lib/rates.svelte';
  import { app } from '../lib/store.svelte';

  const m = $derived(app.model);
  const cur = $derived(app.settings.currency);
  const today = localDate();
  const thisMonth = today.slice(0, 7);

  const p = $derived(readProjection(m));
  // Статьи прогноза считаются по курсу дня сборки: тогда прогноз не меняется от того, когда его открыли.
  const conv = (cents: number, from: string) => (p ? (rates.convert(cents, from, cur, p.built) ?? 0) : 0);
  const tracks = $derived(assetTracks(m));

  // Рост доходов и инфляция расходов, % в год: по умолчанию из файла, на экране можно поменять (хранится на устройстве).
  const fileRate = (kind: 'income' | 'expense') => {
    const g = p?.items.find((i) => i.kind === kind)?.growth ?? 0;
    return Math.round(g * 1000) / 10;
  };
  const growthPct = $derived(app.settings.forecastGrowth ?? fileRate('income'));
  const inflationPct = $derived(app.settings.forecastInflation ?? fileRate('expense'));
  const rateSet = $derived<Rates>({ income: growthPct / 100, expense: inflationPct / 100 });
  const STEP = 0.5;
  function bump(key: 'forecastGrowth' | 'forecastInflation', current: number, dir: 1 | -1) {
    const v = Math.round((current + dir * STEP) * 10) / 10;
    app.saveSettings({ [key]: Math.max(-20, Math.min(50, v)) });
  }
  const changed = $derived(
    (app.settings.forecastGrowth != null && app.settings.forecastGrowth !== fileRate('income')) ||
      (app.settings.forecastInflation != null && app.settings.forecastInflation !== fileRate('expense')),
  );
  const pctText = (v: number) => `${v.toLocaleString('ru')}%`;

  // Факт: капитал на конец каждого месяца с первой записи.
  const actual = $derived.by(() => {
    if (!rates.data || !m.txns.length) return [];
    const list: string[] = [];
    for (let k = m.firstDate.slice(0, 7); k <= thisMonth; k = shiftMonth(k, 1)) list.push(k);
    return netWorthSeries(m, (c, from, date) => rates.convert(c, from, cur, date), list);
  });

  // Прогноз — с конца месяца перед сборкой: последнего полного месяца, по которому он собран.
  const start = $derived(p ? shiftMonth(p.built.slice(0, 7), -1) : '');
  const endYear = $derived(p ? Number(p.built.slice(0, 4)) + 5 : 0);
  const midYear = $derived(endYear - 2);
  const points = $derived.by(() => {
    if (!p || !rates.data) return [];
    const s = actual.find((a) => a.month === start);
    if (!s) return [];
    return project(p, tracks, conv, start, s.value, `${endYear}-12`, rateSet);
  });
  const at = (month: string) => points.find((x) => x.month === month);

  const chart = $derived.by(() => {
    if (!points.length || !actual.length) return null;
    const first = actual[0].month;
    const last = points[points.length - 1].month;
    const months: string[] = [];
    for (let k = first; k <= last; k = shiftMonth(k, 1)) months.push(k);
    const fact = new Map(actual.map((a) => [a.month, a.value]));
    const plan = new Map(points.map((x) => [x.month, x]));
    return {
      months,
      actual: months.map((k) => fact.get(k) ?? null),
      plan: months.map((k) => plan.get(k)?.value ?? null),
      flat: months.map((k) => plan.get(k)?.flat ?? null),
    };
  });

  // Месяц по прогнозу: редкие платежи — в среднем за месяц.
  const month = $derived.by(() => {
    if (!p) return null;
    const income = p.items.filter((i) => i.kind === 'income').reduce((s, i) => s + perMonth(i, conv), 0);
    const expense = p.items.filter((i) => i.kind === 'expense').reduce((s, i) => s + perMonth(i, conv), 0);
    // Имущество за первый год прогноза дешевеет в среднем на столько в месяц.
    const decline = tracks.map((t) => ({
      name: t.plan.account.name,
      amount:
        (conv(assetValueAtEnd(t, start), t.plan.account.currency) - conv(assetValueAtEnd(t, shiftMonth(start, 12)), t.plan.account.currency)) /
        12,
    }));
    const declineSum = decline.reduce((s, d) => s + d.amount, 0);
    return { income, expense, save: income - expense, decline, declineSum };
  });

  // Факт за последние 3 полных месяца: траты без налогов и без снижения стоимости имущества.
  const factMonths = [shiftMonth(thisMonth, -3), shiftMonth(thisMonth, -1)];
  const declineCats = $derived(new Set(tracks.flatMap((t) => [...t.plan.categories])));
  const fact = $derived.by(() => {
    const out = new Map<string, number>();
    let decline = 0;
    if (!rates.data) return { byTop: out, decline };
    for (const t of m.txns) {
      if (t.type !== 'expense' || t.future || t.month < factMonths[0] || t.month > factMonths[1] || isTaxCategory(t.category)) continue;
      const v = rates.convert(t.amount, m.accountById.get(t.account)?.currency ?? cur, cur, t.date);
      if (v == null) continue;
      if (declineCats.has(t.category)) {
        decline -= v / 3;
        continue;
      }
      const top = topCategory(m, t.category)?.id ?? t.category;
      out.set(top, (out.get(top) ?? 0) - v / 3);
    }
    return { byTop: out, decline };
  });

  interface Group {
    id: string;
    name: string;
    plan: number;
    fact: number;
    items: ProjItem[];
  }
  const groups = $derived.by(() => {
    if (!p) return { planned: [] as Group[], extra: [] as Group[] };
    const map = new Map<string, Group>();
    const group = (id: string) => {
      let g = map.get(id);
      if (!g) map.set(id, (g = { id, name: m.categoryById.get(id)?.name ?? id, plan: 0, fact: fact.byTop.get(id) ?? 0, items: [] }));
      return g;
    };
    for (const it of p.items) {
      if (it.kind !== 'expense') continue;
      const g = group(topCategory(m, it.category)?.id ?? it.category);
      g.plan += perMonth(it, conv);
      g.items.push(it);
    }
    const planned = [...map.values()].sort((a, b) => b.plan - a.plan);
    // Траты, которых нет в прогнозе: разовые, вроде переезда.
    const extra = [...fact.byTop]
      .filter(([id, v]) => !map.has(id) && Math.round(v / 100) > 0)
      .map(([id, v]) => ({ id, name: m.categoryById.get(id)?.name ?? id, plan: 0, fact: v, items: [] }))
      .sort((a, b) => b.fact - a.fact);
    return { planned, extra };
  });
  const factTotal = $derived([...fact.byTop.values()].reduce((s, v) => s + v, 0));

  const upcoming = $derived.by(() => {
    if (!p) return [];
    return p.items
      .map((it) => ({ it, date: nextDue(it, today) }))
      .filter((x): x is { it: ProjItem; date: string } => !!x.date && monthsBetween(thisMonth, x.date.slice(0, 7)) < 12)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  });

  let open = $state<Set<string>>(new Set());
  function toggle(id: string) {
    const s = new Set(open);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    open = s;
  }

  const money = (v: number, o = {}) => formatMoney(v, cur, { cents: 'never', ...o });
  const often = (it: ProjItem) =>
    it.every === 12 ? 'раз в год' : it.every === 6 ? 'раз в полгода' : `раз в ${it.every} мес.`;
  const native = (it: ProjItem) => formatMoney(it.amount, it.currency, { cents: 'never' });
  const approx = (it: ProjItem) => (it.currency !== cur ? ` ≈ ${money(conv(it.amount, it.currency))}` : '');
  // Под статьёй: как часто и сколько за раз, если не каждый месяц, и откуда цифра.
  const caption = (it: ProjItem) => (it.every > 1 ? `${often(it)} ${native(it)}${approx(it)}. ` : '') + it.source;
  const factLabel = `${formatMonth(factMonths[0], false).toLowerCase()} – ${formatMonth(factMonths[1]).toLowerCase()}`;
</script>

<Header title="Прогноз" />

<div class="page">
  {#if !app.snapshot}
    <div class="empty card"><h3>Загружаю данные…</h3></div>
  {:else if !p}
    <div class="empty card">
      <h3>Прогноза пока нет</h3>
      <p class="muted">Его собирает Claude по вашим операциям в файл projection.csv в репозитории с данными. Попросите собрать прогноз.</p>
    </div>
  {:else if !rates.data}
    <p class="muted center">{rates.failed ? 'Не удалось загрузить курсы валют.' : 'Загружаю курсы валют…'}</p>
  {:else if !points.length || !month}
    <div class="empty card"><h3>Не с чего начать</h3><p class="muted">Нет капитала на конец месяца перед сборкой прогноза.</p></div>
  {:else}
    {@const end = points[points.length - 1]}
    {@const mid = at(`${midYear}-12`)}
    <div class="hero">
      <span class="muted">К концу {endYear} года</span>
      <span class="sum num">≈ {money(end.value)}</span>
      <span class="muted small">
        {mid ? `к концу ${midYear} — ${money(mid.value)} · ` : ''}без роста зарплаты — {money(end.flat)}
      </span>
    </div>

    <div class="card knobs">
      <div class="knob">
        <span>Рост зарплаты</span>
        <span class="step">
          <button onclick={() => bump('forecastGrowth', growthPct, -1)} aria-label="Меньше"><Icon name="minus" size={18} /></button>
          <span class="num val">{pctText(growthPct)}</span>
          <button onclick={() => bump('forecastGrowth', growthPct, 1)} aria-label="Больше"><Icon name="plus" size={18} /></button>
        </span>
      </div>
      <div class="knob">
        <span>Инфляция расходов</span>
        <span class="step">
          <button onclick={() => bump('forecastInflation', inflationPct, -1)} aria-label="Меньше"><Icon name="minus" size={18} /></button>
          <span class="num val">{pctText(inflationPct)}</span>
          <button onclick={() => bump('forecastInflation', inflationPct, 1)} aria-label="Больше"><Icon name="plus" size={18} /></button>
        </span>
      </div>
      <p class="sub muted">
        В год, в евро.{#if changed}
          <button class="link" onclick={() => app.saveSettings({ forecastGrowth: null, forecastInflation: null })}>
            Вернуть как в прогнозе: {pctText(fileRate('income'))} и {pctText(fileRate('expense'))}
          </button>{/if}
      </p>
    </div>

    {#if chart}
      <div class="card block">
        <ProjectionChart months={chart.months} actual={chart.actual} plan={chart.plan} flat={chart.flat} currency={cur} />
      </div>
    {/if}

    <div class="card list">
      <h3 class="ttl">Месяц по прогнозу</h3>
      <div class="row"><span>Доходы</span><span class="num pos">{money(month.income, { plus: true })}</span></div>
      <div class="row"><span>Расходы</span><span class="num">{money(-month.expense, { plus: true })}</span></div>
      <div class="row strong">
        <span>Откладываю {month.income ? `· ${Math.round((month.save / month.income) * 100)}%` : ''}</span>
        <span class="num" class:pos={month.save > 0} class:neg={month.save < 0}>{money(month.save, { plus: true })}</span>
      </div>
      {#each month.decline as d (d.name)}
        <div class="row"><span>{d.name} дешевеет <span class="muted">· не деньги</span></span><span class="num">{money(-d.amount, { plus: true })}</span></div>
      {/each}
      {#if month.decline.length}
        <div class="row strong">
          <span>Капитал растёт</span>
          <span class="num" class:pos={month.save - month.declineSum > 0}>{money(month.save - month.declineSum, { plus: true })}</span>
        </div>
      {/if}
      <p class="sub muted">Редкие платежи — в среднем за месяц. Зарплата и цены — в первый год прогноза, дальше растут на проценты выше.</p>
    </div>

    <div class="card list">
      <div class="head">
        <h3 class="ttl">Из чего расходы</h3>
        <span class="cols muted"><span>прогноз</span><span>факт</span></span>
      </div>
      {#each groups.planned as g (g.id)}
        <button class="row cat" onclick={() => toggle(g.id)}>
          <span class="cname"><i class="sw" style:background={colors.of(g.id)}></i>{g.name}</span>
          <span class="cols">
            <span class="num">{money(g.plan)}</span>
            <span class="num muted">{money(g.fact)}</span>
          </span>
          <span class="chev" class:open={open.has(g.id)}><Icon name="down" size={16} /></span>
        </button>
        {#if open.has(g.id)}
          {#each g.items as it (it.name)}
            <div class="item">
              <div class="iline">
                <span>{it.name}</span>
                <span class="num">{money(perMonth(it, conv))}</span>
              </div>
              <span class="muted small">{caption(it)}</span>
            </div>
          {/each}
        {/if}
      {/each}
      {#each month.decline as d (d.name)}
        <div class="row cat">
          <span class="cname"><i class="sw ghost"></i>{d.name} дешевеет</span>
          <span class="cols">
            <span class="num">{money(d.amount)}</span>
            <span class="num muted">{money(fact.decline)}</span>
          </span>
          <span class="chev"></span>
        </div>
      {/each}
      <div class="row cat total">
        <span class="cname">Всего деньгами</span>
        <span class="cols">
          <span class="num">{money(month.expense)}</span>
          <span class="num muted">{money(factTotal)}</span>
        </span>
        <span class="chev"></span>
      </div>
      {#if groups.extra.length}
        <p class="sub muted">
          Не в прогнозе, факт в месяц: {groups.extra.map((g) => `${g.name} ${money(g.fact)}`).join(', ')}.
        </p>
      {/if}
      <p class="sub muted">Факт — в среднем за месяц, {factLabel}.</p>
    </div>

    {#if upcoming.length}
      <div class="card list">
        <h3 class="ttl">Редкие платежи за год</h3>
        {#each upcoming as { it, date } (it.name)}
          <div class="row">
            <span><span class="muted date">{formatDateShort(date)}</span> {it.name}</span>
            <span class="num">{native(it)}<span class="muted">{approx(it)}</span></span>
          </div>
        {/each}
      </div>
    {/if}

    <div class="card list">
      <h3 class="ttl">На чём держится прогноз</h3>
      <ul class="assume">
        {#each p.assumptions as a (a)}<li>{a}</li>{/each}
      </ul>
      <p class="sub muted">Собран {formatDateShort(p.built)}. Пересобрать — попросить Claude.</p>
    </div>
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
  .small {
    font-size: 13px;
  }
  .block {
    padding: 14px 14px 12px;
    margin-bottom: 12px;
  }
  .knobs {
    padding: 6px 0 10px;
    margin-bottom: 12px;
  }
  .knob {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 6px 12px 6px 16px;
  }
  .step {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .step button {
    width: 36px;
    height: 36px;
    border-radius: 10px;
    display: grid;
    place-items: center;
    background: var(--surface-2);
    color: var(--text);
  }
  .val {
    min-width: 52px;
    text-align: center;
    font-weight: 650;
  }
  .link {
    color: var(--accent);
    font-size: inherit;
    padding: 0;
    margin-left: 4px;
  }
  .list {
    padding: 6px 0 10px;
    margin-bottom: 12px;
  }
  .ttl {
    margin: 8px 16px 6px;
    font-size: 15px;
    font-weight: 650;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-right: 38px;
  }
  .row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 10px 16px;
    color: var(--text);
    width: 100%;
    text-align: left;
  }
  .row + .row,
  .item + .row {
    border-top: 1px solid var(--line);
  }
  .strong {
    font-weight: 650;
  }
  .cat {
    padding-right: 12px;
  }
  .cname {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .cols {
    display: grid;
    grid-template-columns: 72px 64px;
    gap: 8px;
    text-align: right;
    font-size: 14px;
  }
  .head .cols {
    font-size: 12px;
  }
  .chev {
    width: 18px;
    display: grid;
    place-items: center;
    color: var(--text-3);
    transition: transform 0.15s;
  }
  .chev.open {
    transform: rotate(180deg);
  }
  .total {
    font-weight: 650;
  }
  .sw {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 3px;
    margin-right: 8px;
  }
  .sw.ghost {
    background: none;
    border: 1.5px dashed var(--text-3);
  }
  .item {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px 16px 8px 34px;
    background: var(--surface-2);
  }
  .iline {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    font-size: 14px;
  }
  .date {
    display: inline-block;
    min-width: 92px;
  }
  .sub {
    margin: 8px 16px 0;
    font-size: 12.5px;
  }
  .assume {
    margin: 0;
    padding: 0 16px 0 34px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 14px;
  }
  .pos {
    color: var(--pos);
  }
  .neg {
    color: var(--neg);
  }
  .empty {
    padding: 24px;
    text-align: center;
  }
  .center {
    text-align: center;
  }
</style>
