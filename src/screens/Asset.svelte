<script lang="ts">
  // Экран имущества: оценка, графики стоимости и вложенного, потеря стоимости по месяцам.
  // Новая оценка пересчитывает все строки потери стоимости с покупки и сохраняет их одним коммитом.

  import AssetChart from '../components/AssetChart.svelte';
  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import { assetCurve, assetPlan, derivedRows, diffDerived, monthIndex, ownRows, shareAt, valueAt } from '../lib/asset';
  import { centsToInput, centsToStr, currencySymbol, formatDateShort, formatMoney, formatMonth, parseUserAmount, shiftMonth } from '../lib/format';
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
  const savedDiff = $derived(plan && saved && !app.outbox.some((o) => o.kind === 'asset') ? diffDerived(m, plan, derivedRows(m, plan, saved)) : null);
  // Без оценки строки ещё не ставились: их запишет первая оценка.
  const stale = $derived(!!saved?.estimate && !!savedDiff && savedDiff.added + savedDiff.changed + savedDiff.removed > 0);

  const own = $derived(plan ? ownRows(m, plan) : []);
  const nowN = $derived(plan ? monthIndex(plan, today) : 0);

  const facts = $derived.by(() => {
    if (!plan || !curve) return null;
    const invested = own.filter((o) => o.t.date <= today).reduce((s, o) => s + o.delta, 0);
    const mine = invested + want.filter((d) => d.date <= today).reduce((s, d) => s + d.amount, 0);
    const next = want.find((d) => d.kind === 'month' && d.date > today);
    const yearly = curve.q === null ? null : 1 - curve.q ** 12;
    return { invested, mine, lost: invested - mine, whole: Math.round(valueAt(curve, nowN)), share: shareAt(plan, today), next, yearly };
  });

  const chart = $derived.by(() => {
    if (!plan || !curve) return null;
    const first = plan.buyDate.slice(0, 7);
    const months: string[] = [];
    for (let k = first; k <= curve.horizon; k = shiftMonth(k, 1)) months.push(k);
    const sorted = [...own].sort((a, b) => (a.t.date < b.t.date ? -1 : 1));
    let j = 0;
    let acc = 0;
    const invested = months.map((mo) => {
      while (j < sorted.length && sorted[j].t.date.slice(0, 7) <= mo) acc += sorted[j++].delta;
      return acc;
    });
    // Потери — столбики вверх, выгода (например, доля куплена дешевле рынка) — отдельной отметкой.
    const loss = new Map<string, number>();
    const gain = new Map<string, number>();
    for (const d of want) {
      const k = d.date.slice(0, 7);
      if (d.amount < 0) loss.set(k, (loss.get(k) ?? 0) - d.amount);
      else gain.set(k, (gain.get(k) ?? 0) + d.amount);
    }
    return {
      months,
      value: months.map((_, k) => Math.round(valueAt(curve, k))),
      invested,
      losses: months.map((mo) => loss.get(mo) ?? 0),
      gains: months.map((mo) => gain.get(mo) ?? 0),
      nowIndex: nowN,
    };
  });

  const events = $derived(want.filter((d) => d.kind !== 'month'));
  const cur = $derived(acc?.currency ?? 'EUR');
  const money = (c: number, o = {}) => formatMoney(c, cur, { cents: 'never', ...o });

  function save(useTyped: boolean) {
    if (!plan || !acc) return;
    const c = useTyped ? curve : saved;
    if (!c) return;
    const d = diffDerived(m, plan, derivedRows(m, plan, c));
    const estimate =
      useTyped && typed ? { account: id, date: today, event: 'estimate', value: centsToStr(typed), category: '', note: '' } : undefined;
    const what = estimate ? `оценка ${formatMoney(typed!, cur)} на ${today}` : 'пересчёт';
    app.enqueue({
      kind: 'asset',
      opId: crypto.randomUUID(),
      createdAt: Date.now(),
      message: `${acc.name}: ${what}, строк потери стоимости: ${d.rows.length}`,
      account: id,
      categories: [...plan.categories],
      rows: d.rows,
      estimate,
    });
    touched = false;
    ui.flash(`Пересчитано: изменено ${d.added + d.changed + d.removed} строк`);
  }

  function cancel() {
    touched = false;
    if (saved?.estimate) input = centsToInput(saved.estimate.value);
  }
</script>

<Header title={acc?.name ?? 'Имущество'} />

<div class="page">
  {#if !app.snapshot}
    <div class="empty card"><h3>Загружаю данные…</h3></div>
  {:else if !acc || !plan}
    <div class="empty card">
      <h3>Нет описания</h3>
      <p class="muted">Стоимость имущества считается по событиям из assets.csv в репозитории с данными. Для этого счёта там нет покупки.</p>
    </div>
  {:else}
    {#if facts}
      <div class="hero">
        <span class="muted">Моя доля {Math.round(facts.share * 100)}% стоит</span>
        <span class="sum num">{money(facts.mine)}</span>
        <span class="muted">
          вложено {money(facts.invested)},
          {#if facts.lost >= 0}потеряно <span class="neg">{money(facts.lost)}</span>{:else}выгода <span class="pos">{money(-facts.lost)}</span>{/if}
        </span>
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
          С этой оценкой стоимость падает на {facts.yearly !== null ? (facts.yearly * 100).toFixed(1) : '—'}% в год.
          {#if facts.next}В {formatMonth(facts.next.date.slice(0, 7)).toLowerCase()} спишется {money(facts.next.amount)}.{/if}
          Все месяцы с покупки до конца {curve?.horizon.slice(0, 4)} года пересчитаются.
        </p>
        <div class="btns">
          <button class="btn" onclick={cancel}>Отмена</button>
          <button class="btn primary" onclick={() => save(true)}><Icon name="check" size={20} />Сохранить</button>
        </div>
      {:else if saved?.estimate}
        <p class="sub muted">
          Оценка {formatDateShort(saved.estimate.date)}.
          {#if facts?.yearly != null}Стоимость падает на {(facts.yearly * 100).toFixed(1)}% в год, ступенькой первого числа каждого месяца.{/if}
          Строки потери стоимости стоят до конца {saved.horizon.slice(0, 4)} года.
        </p>
      {:else}
        <p class="sub muted">Оценки ещё нет. Введите, за сколько можно продать сейчас.</p>
      {/if}
      {#if stale && !dirty}
        <div class="stale">
          <Icon name="alert" size={18} />
          <span>Строки потери стоимости не совпадают с оценкой: {savedDiff!.added + savedDiff!.changed + savedDiff!.removed} изменений.</span>
          <button class="btn primary" onclick={() => save(false)}>Пересчитать</button>
        </div>
      {/if}
    </div>

    {#if chart && chart.months.length > 1}
      <div class="card block">
        <AssetChart {...chart} currency={cur} />
      </div>
    {/if}

    <div class="section-title">События</div>
    <div class="card list">
      <div class="row">
        <div>
          <div>Покупка</div>
          <div class="muted small">{formatDateShort(plan.buyDate)} · цена целиком {money(plan.price)}</div>
        </div>
      </div>
      {#each events as e (e.date + e.time)}
        <div class="row">
          <div>
            <div>{e.kind === 'drop' ? 'Потеря при покупке' : e.kind === 'buy' ? 'Доля при покупке' : 'Смена доли'}</div>
            <div class="muted small">{formatDateShort(e.date)} · {e.note}</div>
          </div>
          <span class="num" class:neg={e.amount < 0} class:pos={e.amount > 0}>{money(e.amount, { plus: true })}</span>
        </div>
      {/each}
      {#each plan.estimates as e (e.date)}
        <div class="row">
          <div>
            <div>Оценка</div>
            <div class="muted small">{formatDateShort(e.date)}{e.note ? ' · ' + e.note : ''}</div>
          </div>
          <span class="num">{money(e.value)}</span>
        </div>
      {/each}
    </div>

    <a class="more" href={router.href('/ops', { account: id })}>Все операции счёта <Icon name="right" size={16} /></a>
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
  .list {
    padding: 4px 0;
  }
  .row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 11px 16px;
  }
  .row + .row {
    border-top: 1px solid var(--line);
  }
  .small {
    font-size: 13px;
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
