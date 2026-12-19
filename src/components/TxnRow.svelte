<script lang="ts">
  import { categoryIconSvg } from '../lib/categoryIcons';
  import { colors } from '../lib/colors.svelte';
  import { formatMonth, formatMonthSpan, formatMoney } from '../lib/format';
  import { refundedByCurrency, topCategory, type Model, type Txn } from '../lib/model';
  import Icon from './Icon.svelte';

  let {
    m,
    t,
    account,
    balance,
    onclick,
  }: { m: Model; t: Txn; account?: string; balance?: number; onclick: () => void } = $props();

  const acc = $derived(m.accountById.get(t.account));
  const toAcc = $derived(m.accountById.get(t.toAccount));
  const cat = $derived(m.categoryById.get(t.category));
  const top = $derived(topCategory(m, t.category));
  const isTransfer = $derived(t.type === 'transfer');

  // A refund without a description is named after its purchase.
  const purchase = $derived(t.refundOf && t.amount > 0 ? m.txnById.get(t.refundOf) : undefined);
  // A transfer's category is the category of its fee, not a name for it.
  const title = $derived(
    t.note ||
      (purchase ? 'Возврат: ' + (purchase.note || m.categoryById.get(purchase.category)?.name || '') : '') ||
      (isTransfer ? 'Перевод' : cat?.name) ||
      (t.type === 'opening' ? 'Начальный остаток' : ''),
  );

  const subtitle = $derived.by(() => {
    if (isTransfer) {
      const route = `${acc?.name ?? t.account} ${acc?.currency ?? ''} → ${toAcc?.name ?? t.toAccount} ${toAcc?.currency ?? ''}`;
      return t.fee ? `${route} · комиссия ${formatMoney(t.fee, acc?.currency ?? '')}` : route;
    }
    const parts: string[] = [];
    if ((t.note || purchase) && cat) parts.push(cat.name);
    if (!account) parts.push(acc ? `${acc.name} ${acc.currency}` : t.account);
    if (t.counterparty) parts.push(t.counterparty);
    // A payment over several months, or one for another month: analytics counts it in those months.
    if (t.span > 1) parts.push('за ' + formatMonthSpan(t.month, t.span, true));
    else if (t.month !== t.date.slice(0, 7)) parts.push('за ' + formatMonth(t.month, t.month.slice(0, 4) !== t.date.slice(0, 4)).toLowerCase());
    if (m.refunds.has(t.id)) {
      const back = [...refundedByCurrency(m, t)].map(([c, v]) => formatMoney(v, c));
      parts.push('вернули ' + back.join(' + '));
    }
    return parts.join(' · ');
  });

  // The amount as the selected account sees it (for a transfer: went out or came in).
  const shown = $derived.by(() => {
    if (isTransfer && account === t.toAccount) return { v: t.toAmount, cur: toAcc?.currency ?? '' };
    // From the sending account the fee went too.
    return { v: account === t.account ? t.amount - t.fee : t.amount, cur: acc?.currency ?? '' };
  });
  const amountClass = $derived(
    isTransfer && !account ? 'muted' : shown.v > 0 && t.type !== 'opening' ? 'pos' : '',
  );
  const color = $derived(colors.of(top?.id));
  // The category's icon, else its parent's. Without an icon, the first letter of the parent category.
  const icon = $derived.by(() => {
    for (let c = cat; c; c = c.parentId ? m.categoryById.get(c.parentId) : undefined) {
      const svg = c.icon ? categoryIconSvg(c.icon) : '';
      if (svg) return svg;
    }
    return '';
  });
</script>

<button class="row" {onclick}>
  <span class="avatar" style:--c={isTransfer || t.type === 'opening' ? 'var(--text-3)' : color}>
    {#if isTransfer}<Icon name="swap" size={18} />{:else if t.type === 'opening'}<Icon name="star" size={18} />{:else if icon}<svg
        class="cicon"
        viewBox="0 0 24 24"
        width="20"
        height="20"
        fill="none"
        stroke="currentColor"
        stroke-width="1.9"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true">{@html icon}</svg
      >{:else}{(top?.name ?? '?')[0]}{/if}
  </span>
  <span class="main">
    <span class="title">{title}</span>
    <span class="sub">{subtitle}</span>
  </span>
  <span class="right">
    <span class="amount num {amountClass}">
      {#if t.pending}<span class="pend" title="Не отправлено"><Icon name="clock" size={13} /></span>{/if}
      {formatMoney(isTransfer && !account ? Math.abs(shown.v) : shown.v, shown.cur, { plus: !(isTransfer && !account) })}
    </span>
    {#if isTransfer && !account && acc?.currency !== toAcc?.currency}
      <span class="sub num">{formatMoney(t.toAmount, toAcc?.currency ?? '')}</span>
    {:else if balance !== undefined}
      <span class="sub num">{formatMoney(balance, shown.cur)}</span>
    {/if}
  </span>
</button>

<style>
  .row {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    padding: 10px 14px;
    text-align: left;
    background: var(--surface);
  }
  .row:active {
    background: var(--surface-2);
  }
  .avatar {
    flex: none;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--c) 20%, var(--surface));
    color: var(--text);
    font-weight: 700;
    font-size: 16px;
    box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--c) 55%, transparent);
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
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .right {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    flex: none;
  }
  .amount {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-weight: 650;
    white-space: nowrap;
  }
  .amount.muted {
    color: var(--text-2);
  }
  .pend {
    display: inline-grid;
    color: var(--warn);
  }
</style>
