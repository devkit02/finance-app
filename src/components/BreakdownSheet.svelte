<script lang="ts">
  // What a category's amount in analytics is made of: the same parts that analytics counted.
  // A payment over several months appears as its part for the month, a refund in the purchase's month, amounts in the display currency.
  // Tapping a row opens the real transaction.

  import type { Val } from '../lib/analytics';
  import { formatDateShort, formatMoney, formatMonth, monthsBetween } from '../lib/format';
  import { categoryLabel, type Model, type Txn } from '../lib/model';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';
  import Sheet from './Sheet.svelte';

  let {
    m,
    title,
    period,
    txns,
    val,
    sign,
    currency,
    onall,
    onclose,
  }: {
    m: Model;
    title: string;
    period: string;
    /** Parts from Model.atxns that analytics counted in the category for the period. */
    txns: Txn[];
    val: Val;
    /** −1 for expenses: spending is shown positive, as in analytics. */
    sign: 1 | -1;
    currency: string;
    onall: () => void;
    onclose: () => void;
  } = $props();

  const rows = $derived(
    txns
      .map((t) => ({ t, v: (val(t) ?? 0) * sign, real: m.txnById.get(t.id) ?? t }))
      .sort((a, b) => b.v - a.v || (a.t.date < b.t.date ? 1 : -1)),
  );
  const total = $derived(rows.reduce((s, r) => s + r.v, 0));
  const money = (v: number) => formatMoney(v, currency, { cents: Math.abs(v) < 1000 ? 'always' : 'never' });

  const accName = (id: string) => {
    const a = m.accountById.get(id);
    return a ? `${a.name} ${a.currency}` : id;
  };
  // A transfer's fee is counted on its own: it is named after the transfer.
  const name = (t: Txn, real: Txn) =>
    real.type === 'transfer' ? 'Комиссия: ' + (real.note || `${accName(real.account)} → ${accName(real.toAccount)}`) : t.note || categoryLabel(m, t.category);

  function details(t: Txn, real: Txn): string {
    const parts = [formatDateShort(t.date)];
    const cur = m.accountById.get(t.account)?.currency ?? '';
    if (real.type === 'transfer') parts.push('перевод ' + formatMoney(-real.amount, cur));
    if (real.span > 1) {
      parts.push(`часть ${monthsBetween(real.month, t.month) + 1} из ${real.span}`);
      parts.push('всего ' + formatMoney(real.amount, cur));
    } else if (cur !== currency) parts.push(formatMoney(t.amount, cur));
    if (t.refundOf && t.amount > 0) {
      const p = m.txnById.get(t.refundOf);
      if (p) parts.push(`возврат за «${p.note || categoryLabel(m, p.category)}» от ${formatDateShort(p.date)}`);
    } else if (real.span === 1 && t.month !== t.date.slice(0, 7)) {
      parts.push('за ' + formatMonth(t.month, t.month.slice(0, 4) !== t.date.slice(0, 4)).toLowerCase());
    }
    return parts.join(' · ');
  }
</script>

<Sheet title={title} {onclose}>
  <p class="muted period">{period} · как посчитано в аналитике</p>
  <div class="list card">
    {#each rows as { t, v, real }, i (t.id + ':' + t.month + ':' + i)}
      <button class="row" onclick={() => ui.openEdit(real)}>
        <span class="main">
          <span class="title">{name(t, real)}</span>
          <span class="sub">{details(t, real)}</span>
        </span>
        <span class="num amount" class:pos={sign === -1 && v < 0}>{money(v)}</span>
      </button>
    {/each}
  </div>
  <div class="total">
    <span>Итого</span>
    <span class="num">{money(total)}</span>
  </div>

  {#snippet footer()}
    <button class="btn wide" onclick={onall}>
      Транзакции категории по датам <Icon name="right" size={18} />
    </button>
  {/snippet}
</Sheet>

<style>
  .period {
    margin: 0 4px 10px;
    font-size: 14px;
  }
  .list {
    overflow: hidden;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    padding: 10px 14px;
    text-align: left;
    background: var(--surface);
  }
  .row + .row {
    border-top: 1px solid var(--line);
  }
  .row:active {
    background: var(--surface-2);
  }
  .main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .title {
    font-weight: 550;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sub {
    font-size: 13px;
    color: var(--text-2);
  }
  .amount {
    flex: none;
    font-weight: 650;
    white-space: nowrap;
  }
  .pos {
    color: var(--pos);
  }
  .total {
    display: flex;
    justify-content: space-between;
    padding: 12px 18px 4px;
    font-weight: 700;
  }
  .wide {
    width: 100%;
  }
</style>
