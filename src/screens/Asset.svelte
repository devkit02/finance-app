<script lang="ts">
  // The asset screen: what the loss of value cost, the estimate, charts of value, money put in and monthly loss.
  // A new estimate recalculates all loss of value rows since purchase and saves them in one commit.

  import AssetChart from '../components/AssetChart.svelte';
  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import NoData from '../components/NoData.svelte';
  import { assetCurve, assetPlan, derivedRows, diffDerived, monthIndex, ownRows, valueAt } from '../lib/asset';
  import { centsToInput, centsToStr, currencySymbol, formatDateShort, formatMoney, formatMonthSpan, monthList, parseUserAmount, plural, shiftMonth } from '../lib/format';
  import { categoryLabel } from '../lib/model';
  import { rates } from '../lib/rates.svelte';
  import { router } from '../lib/router.svelte';
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';

  let { id }: { id: string } = $props();

  const m = $derived(app.model);
  const acc = $derived(m.accountById.get(id));
  const plan = $derived(assetPlan(m, id));
  const today = $derived(app.today);
  const saved = $derived(plan ? assetCurve(plan) : null);

  let input = $state('');
  let touched = $state(false);
  $effect(() => {
    if (!touched && saved?.estimate) input = centsToInput(saved.estimate.value);
  });
  const typed = $derived(parseUserAmount(input));
  const dirty = $derived(touched && !!typed && (saved?.estimate?.value !== typed || saved?.estimate?.date !== today));
  const tooEarly = $derived(!!plan && monthIndex(plan, today) < 1);
  const curve = $derived(plan && dirty && typed && !tooEarly ? assetCurve(plan, { date: today, value: typed }) : saved);

  const want = $derived(plan && curve ? derivedRows(m, plan, curve) : []);
  const savedDiff = $derived(
    plan && saved && !app.outbox.some((o) => o.kind === 'asset') ? diffDerived(m, plan, derivedRows(m, plan, saved, today)) : null,
  );
  // Without an estimate no rows were written yet: the first estimate writes them.
  const stale = $derived(!!saved?.estimate && !!savedDiff && savedDiff.added + savedDiff.changed + savedDiff.removed > 0);

  const own = $derived(plan ? ownRows(m, plan) : []);
  const nowN = $derived(plan ? monthIndex(plan, today) : 0);

  const facts = $derived.by(() => {
    if (!plan || !curve) return null;
    const past = want.filter((d) => d.date <= today);
    // The loss of value of my share: the loss at purchase, the steps on the 1st, and the difference between money put in
    // and the share of the purchase price: put in more, lost more.
    const market = past.filter((d) => d.kind === 'drop' || d.kind === 'month' || d.kind === 'buy').reduce((s, d) => s + d.amount, 0);
    // Gain or loss when the share changes: the difference between what was paid and the share's market value.
    const extras = past
      .filter((d) => d.kind === 'share')
      .map((d) => {
        const k = plan.shares.findIndex((e) => e.date === d.date);
        const when = k > 0 && plan.shares[k].share < plan.shares[k - 1].share ? 'продаже доли' : 'выкупе доли';
        return { key: d.date + d.time, label: (d.amount > 0 ? 'Выгода при ' : 'Потеря при ') + when, amount: d.amount };
      });
    const all = [market, ...extras.map((e) => e.amount)];
    const loss = -all.filter((a) => a < 0).reduce((s, a) => s + a, 0);
    const gain = all.filter((a) => a > 0).reduce((s, a) => s + a, 0);
    const next = want.find((d) => d.kind === 'month' && d.date > today);
    const yearly = curve.q === null ? null : 1 - curve.q ** 12;
    // How much the whole value loses in money in the first year and in the last year of the projection.
    const lastYear = curve.horizon.slice(0, 4);
    const k = monthIndex(plan, lastYear + '-01-01');
    const lossFirst = Math.round(valueAt(curve, 0) - valueAt(curve, 12));
    const lossLast = Math.round(valueAt(curve, k) - valueAt(curve, k + 12));
    return { market, extras, net: market + extras.reduce((s, e) => s + e.amount, 0), loss, gain, next, yearly, lossFirst, lossLast, lastYear };
  });

  const chart = $derived.by(() => {
    if (!plan || !curve) return null;
    const months = monthList(plan.buyDate.slice(0, 7), curve.horizon);
    const sorted = [...own].sort((a, b) => (a.t.date < b.t.date ? -1 : 1));
    let j = 0;
    let acc = 0;
    const invested = months.map((mo) => {
      while (j < sorted.length && sorted[j].t.date.slice(0, 7) <= mo) acc += sorted[j++].delta;
      return acc;
    });
    // Bars: the loss of the share's market value; a gain when the share changes is a separate mark.
    const loss = new Map<string, number>();
    const gain = new Map<string, number>();
    for (const d of want) {
      const k = d.date.slice(0, 7);
      if (d.kind === 'drop' || d.kind === 'month') loss.set(k, (loss.get(k) ?? 0) - d.amount);
      else if (d.amount > 0) gain.set(k, (gain.get(k) ?? 0) + d.amount);
    }
    return {
      months,
      price: plan.price,
      value: months.map((_, k) => Math.round(valueAt(curve, k))),
      invested,
      losses: months.map((mo) => loss.get(mo) ?? 0),
      gains: months.map((mo) => gain.get(mo) ?? 0),
      nowIndex: nowN,
    };
  });

  const cur = $derived(acc?.currency ?? 'EUR');
  const money = (c: number, o = {}) => formatMoney(c, cur, { cents: 'never', ...o });

  // What the asset costs: everything carrying its tags over the last 12 full months, counted the way
  // analytics counts it (payments for several months by their monthly parts). A yearly insurance bought
  // 12 months ago drops out and the renewed one comes in at its new price.
  const yearCost = $derived.by(() => {
    if (!plan || !plan.tags.length || !rates.data) return null;
    const to = shiftMonth(today.slice(0, 7), -1);
    const from = shiftMonth(to, -11);
    const by = new Map<string, number>();
    for (const t of m.atxns) {
      if ((t.type !== 'expense' && t.type !== 'income') || t.month < from || t.month > to) continue;
      if (!t.tags.some((x) => plan.tags.includes(x))) continue;
      const v = rates.convert(t.amount, m.accountById.get(t.account)?.currency ?? cur, cur, t.date);
      if (v != null) by.set(t.category, (by.get(t.category) ?? 0) - v);
    }
    const rows = [...by]
      .map(([cat, v]) => ({ cat, name: categoryLabel(m, cat), v: v / 12 }))
      .filter((r) => Math.round(r.v / 100))
      .sort((a, b) => b.v - a.v);
    return { span: formatMonthSpan(from, 12, true), rows, perMonth: rows.reduce((s, r) => s + r.v, 0) };
  });

  function save(useTyped: boolean) {
    if (!plan || !acc) return;
    const c = useTyped ? curve : saved;
    if (!c) return;
    const d = diffDerived(m, plan, derivedRows(m, plan, c, today));
    const estimate =
      useTyped && typed ? { account: id, date: today, event: 'estimate', value: centsToStr(typed), category: '', note: '' } : undefined;
    const what = estimate ? `оценка ${formatMoney(typed!, cur)} на ${today}` : 'пересчёт';
    app.enqueue({
      kind: 'asset',
      message: `${acc.name}: ${what}, строк снижения стоимости: ${d.rows.length}`,
      account: id,
      categories: [...plan.categories],
      rows: d.rows,
      estimate,
    });
    touched = false;
    ui.flash(`Пересчитано, строк изменено: ${d.added + d.changed + d.removed}`);
  }

  function cancel() {
    touched = false;
    if (saved?.estimate) input = centsToInput(saved.estimate.value);
  }
</script>

<Header title={acc?.name ?? 'Имущество'} back="#/capital" />

<div class="page">
  {#if !app.snapshot}
    <NoData />
  {:else if !acc || !plan}
    <div class="empty card">
      <h3>Нет описания</h3>
      <p class="muted">Стоимость имущества считается по событиям из assets.csv в репозитории с данными. Для этого счёта там нет покупки.</p>
    </div>
  {:else}
    {#if yearCost?.rows.length}
      <div class="card sumcard">
        <span class="muted">Во что обходится в месяц</span>
        <span class="sum num">{money(yearCost.perMonth)}</span>
        <div class="rows">
          {#each yearCost.rows as r (r.cat)}
            <div class="r"><span>{r.name}</span><span class="num">{money(r.v)}</span></div>
          {/each}
        </div>
        <p class="sub muted">
          В среднем за {yearCost.span}: всё с тегом {plan.tags.map((t) => '#' + (m.tagById.get(t)?.name ?? t)).join(', ')}, как в аналитике.
        </p>
      </div>
    {/if}
    {#if facts}
      <div class="card sumcard">
        <span class="muted">Во что обошлось снижение стоимости</span>
        <span class="sum num" class:neg={facts.net < 0} class:pos={facts.net > 0}>{money(facts.net, { plus: true })}</span>
        {#if facts.gain && facts.loss}
          <div class="meter" role="img" aria-label="Выгода покрыла {Math.round(Math.min(1, facts.gain / facts.loss) * 100)}% снижения стоимости">
            <span class="covered" style:width="{Math.min(1, facts.gain / facts.loss) * 100}%"></span>
          </div>
        {/if}
        <div class="rows">
          <div class="r"><span><i class="sw lossw"></i>Снижение стоимости моей доли</span><span class="num">{money(facts.market, { plus: true })}</span></div>
          {#each facts.extras as e (e.key)}
            <div class="r">
              <span><i class="sw" class:gainw={e.amount > 0} class:lossw={e.amount < 0}></i>{e.label}</span>
              <span class="num">{money(e.amount, { plus: true })}</span>
            </div>
          {/each}
        </div>
        {#if facts.gain && facts.loss}
          <p class="sub muted">Выгода покрыла {Math.round(Math.min(1, facts.gain / facts.loss) * 100)}% снижения стоимости.</p>
        {/if}
      </div>
    {/if}

    <div class="card est">
      <label class="label" for="estimate">Сколько стоит целиком сейчас</label>
      <div class="inrow">
        <input
          id="estimate"
          class="field num"
          inputmode="decimal"
          autocomplete="off"
          bind:value={input}
          oninput={() => (touched = true)} />
        <span class="sym">{currencySymbol(cur)}</span>
      </div>
      {#if tooEarly}
        <p class="sub warn">Оценку можно задать после первого числа месяца, следующего за покупкой.</p>
      {:else if dirty && facts}
        <p class="sub">
          {#if facts.next}{formatDateShort(facts.next.date)} спишется {money(-facts.next.amount)}.{/if}
          Все месяцы с покупки по сегодня пересчитаются.
        </p>
        <div class="btns">
          <button class="btn" onclick={cancel}>Отмена</button>
          <button class="btn primary" onclick={() => save(true)}><Icon name="check" size={20} />Сохранить</button>
        </div>
      {:else if saved?.estimate}
        <p class="sub muted">
          Оценка {formatDateShort(saved.estimate.date)}. По ней пересчитаны все месяцы с покупки. Строку за новый месяц
          приложение добавляет само первого числа, когда синхронизируется.
        </p>
      {:else}
        <p class="sub muted">Оценки ещё нет. Введите, за сколько можно продать сейчас.</p>
      {/if}
      {#if stale && !dirty}
        <div class="stale">
          <Icon name="alert" size={18} />
          <span>Строки снижения стоимости не совпадают с оценкой: {plural(savedDiff!.added + savedDiff!.changed + savedDiff!.removed, 'изменение', 'изменения', 'изменений')}.</span>
          <button class="btn primary" onclick={() => save(false)}>Пересчитать</button>
        </div>
      {/if}
    </div>

    {#if chart && chart.months.length > 1}
      <div class="card block">
        <AssetChart {...chart} currency={cur} />
        {#if facts?.yearly != null}
          <p class="sub muted cap">
            {#if plan.drop}При покупке стоимость сразу упала на {+(plan.drop * 100).toFixed(1)}%, дальше{:else}Стоимость{/if} падает на
            {(facts.yearly * 100).toFixed(1)}% в год: первого числа каждого месяца на один и тот же процент. Поэтому в деньгах каждый год
            теряется чуть меньше: за первый год {money(facts.lossFirst)}, за {facts.lastYear} — {money(facts.lossLast)}, и линия выглядит
            почти прямой. Столбики — снижение стоимости моей доли за месяц, зелёная отметка — выгода при смене доли.
          </p>
        {/if}
      </div>
    {/if}

    <a class="more" href={router.href('/ops', { account: id })}>Все транзакции счёта <Icon name="right" size={16} /></a>
  {/if}
</div>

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
    margin-bottom: 16px;
  }
  .meter {
    position: relative;
    height: 10px;
    margin: 8px 0 4px;
    border-radius: 5px;
    background: var(--s8);
    overflow: hidden;
  }
  .covered {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    background: var(--pos);
    border-left: 2px solid var(--surface);
  }
  .rows {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 6px;
    font-size: 14px;
  }
  .r {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }
  .sw {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 2px;
    margin-right: 7px;
    vertical-align: -1px;
  }
  .lossw {
    background: var(--s8);
  }
  .gainw {
    background: var(--pos);
  }
  .cap {
    margin-top: 12px;
    line-height: 1.45;
  }
  .sum {
    font-size: 34px;
    font-weight: 750;
    letter-spacing: -0.02em;
  }
  .est {
    padding: 14px;
  }
  .inrow {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .inrow .field {
    font-size: 20px;
    font-weight: 650;
  }
  .sym {
    font-size: 20px;
    font-weight: 650;
    color: var(--text-2);
  }
  .sub {
    font-size: 13.5px;
    margin: 10px 2px 0;
  }
  .warn {
    color: var(--warn);
  }
  .btns {
    display: grid;
    grid-template-columns: 1fr 2fr;
    gap: 10px;
    margin-top: 12px;
  }
  .stale {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 10px;
    margin-top: 12px;
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    background: var(--warn-soft);
    color: var(--warn);
    font-size: 14px;
  }
  .stale span {
    flex: 1;
    min-width: 180px;
  }
  .stale .btn {
    height: 40px;
  }
  .block {
    margin-top: 16px;
    padding: 14px 14px 12px;
  }
  .more {
    display: flex;
    align-items: center;
    gap: 4px;
    justify-content: center;
    margin-top: 16px;
    padding: 12px;
    color: var(--accent);
    font-weight: 600;
    text-decoration: none;
  }
  .empty {
    padding: 24px;
    text-align: center;
  }
</style>
