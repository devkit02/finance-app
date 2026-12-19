<script lang="ts">
  // Investment account screen: what it is worth by the last estimate, how much was put in, and the estimates.
  // An estimate is typed in dollars, as the broker shows it, and saved as an estimate row in assets.csv.
  // Its value in euros moves with the dollar rate; money put in or taken out after it is added as is.
  // Capital and the projection count the account by this value instead of the money put in.

  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import NoData from '../components/NoData.svelte';
  import { centsToStr, currencySymbol, formatDateShort, formatMoney, parseUserAmount } from '../lib/format';
  import { accountValue, lastEstimate } from '../lib/model';
  import { rates } from '../lib/rates.svelte';
  import { router } from '../lib/router.svelte';
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';

  let { id }: { id: string } = $props();

  // Brokers show the portfolio in dollars.
  const INPUT_CURRENCY = 'USD';

  const m = $derived(app.model);
  const acc = $derived(m.accountById.get(id));
  const cur = $derived(acc?.currency ?? app.settings.currency);
  const today = $derived(app.today);
  const invested = $derived(m.balances.get(id) ?? 0);
  const last = $derived(lastEstimate(m, id, today));
  const toCur = (date: string) => (c: number, from: string) => rates.convert(c, from, cur, date);
  const value = $derived(acc && last && rates.data ? accountValue(m, acc, invested, today, toCur(today)) : null);
  const gain = $derived(value != null ? value - invested : null);
  const money = (v: number, c = cur) => formatMoney(v, c, { cents: 'never' });

  let input = $state('');
  const typed = $derived(parseUserAmount(input));
  const typedValue = $derived(typed && rates.data ? rates.convert(typed, INPUT_CURRENCY, cur, today) : null);

  const history = $derived(
    [...(m.estimates.get(id) ?? [])].reverse().map((e) => ({ ...e, inCur: rates.data ? rates.convert(e.value, e.currency, cur, e.date) : null })),
  );

  function save() {
    if (!acc || !typed) return;
    app.enqueue({
      kind: 'estimate',
      message: `${acc.name}: оценка ${formatMoney(typed, INPUT_CURRENCY)} на ${today}`,
      row: { account: id, date: today, event: 'estimate', value: centsToStr(typed), currency: INPUT_CURRENCY, category: '', tags: '', note: '' },
    });
    input = '';
    ui.flash('Оценка сохранена');
  }
</script>

<Header title={acc?.name ?? 'Инвестиции'} back="#/capital" />

<div class="page">
  {#if !app.snapshot}
    <NoData />
  {:else if !acc}
    <p class="muted empty">Счёт не найден.</p>
  {:else}
    <div class="card sumcard">
      <span class="muted">{last ? 'Стоит сейчас' : 'Вложено'}</span>
      <span class="big num">{last ? (value != null ? '≈ ' + money(value) : '…') : money(invested)}</span>
      {#if last}
        <div class="rows">
          <div class="r"><span>Вложено</span><span class="num">{money(invested)}</span></div>
          {#if gain != null}
            <div class="r">
              <span>{gain >= 0 ? 'Прибыль' : 'Убыток'}</span>
              <span class="num" class:pos={gain > 0} class:neg={gain < 0}>
                {formatMoney(gain, cur, { cents: 'never', plus: true })}{invested > 0 ? ` · ${gain >= 0 ? '+' : '−'}${Math.round((Math.abs(gain) / invested) * 1000) / 10}%` : ''}
              </span>
            </div>
          {/if}
        </div>
        <p class="sub muted">
          По оценке {formatDateShort(last.date)}: {money(last.value, last.currency)} по сегодняшнему курсу{#if invested !== last.balance}, и {invested > last.balance ? 'вложено' : 'выведено'} после неё {money(Math.abs(invested - last.balance))}{/if}.
          Так счёт считается в капитале и прогнозе.
        </p>
      {:else}
        <p class="sub muted">Оценки ещё нет: в капитале и прогнозе счёт считается по вложенным деньгам.</p>
      {/if}
    </div>

    <div class="card est">
      <label class="label" for="estimate">Сколько стоит сейчас, в долларах</label>
      <div class="inrow">
        <input id="estimate" class="field num" inputmode="decimal" autocomplete="off" placeholder="0" bind:value={input} />
        <span class="sym">{currencySymbol(INPUT_CURRENCY)}</span>
      </div>
      {#if typed}
        <p class="sub">≈ {typedValue != null ? money(typedValue) : '…'} по курсу НБУ на сегодня.</p>
        <button class="btn primary save" onclick={save}><Icon name="check" size={20} />Сохранить оценку</button>
      {:else}
        <p class="sub muted">Стоимость портфеля, как её показывает брокер.</p>
      {/if}
    </div>

    {#if history.length}
      <div class="card list">
        <div class="lhead muted">Оценки</div>
        {#each history as e (e.date)}
          <div class="r">
            <span>{formatDateShort(e.date)}</span>
            <span class="num right">
              {money(e.value, e.currency)}
              {#if e.currency !== cur && e.inCur != null}<span class="muted"> ≈ {money(e.inCur)}</span>{/if}
              <span class="muted small">вложено {money(e.balance)}</span>
            </span>
          </div>
        {/each}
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
  .big {
    font-size: 34px;
    font-weight: 750;
    letter-spacing: -0.02em;
  }
  .rows {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 6px;
  }
  .r {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
  }
  .sub {
    font-size: 13.5px;
    margin: 10px 2px 0;
  }
  .est {
    padding: 14px;
    margin-bottom: 16px;
  }
  .label {
    display: block;
    margin: 0 2px 8px;
    font-size: 13px;
    font-weight: 600;
    color: var(--text-2);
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
  .save {
    width: 100%;
    margin-top: 12px;
  }
  .list {
    padding: 6px 16px 10px;
  }
  .lhead {
    font-size: 13px;
    font-weight: 600;
    padding: 6px 0;
  }
  .list .r {
    padding: 8px 0;
    border-top: 1px solid var(--line);
  }
  .right {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
  }
  .small {
    font-size: 12.5px;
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
