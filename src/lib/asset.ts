// An asset is an account with kind=asset. Its balance shows what my share is worth.
// Money for the purchase comes to it by transfers. Its value is set by events in assets.csv:
// price at purchase, loss at purchase, shares over time and estimates.
//
// The value drops in a step on the 1st of every month by the same percentage. The percentage is fitted so
// that the month of the last estimate comes out at the estimated amount. The app writes the loss of value
// as expenses from the asset account: at purchase, on the 1st of every month and when the share changes. After each
// such row the account balance equals share × value. These rows are recalculated from the estimate, not edited by hand.
// Rows are written only up to today: the row for a new month is added by the app itself once the month has begun
// (assetCatchUp), so there are no planned rows in the transactions.

import type { Row } from './csv';
import { centsToStr, dateFromIso, formatMoney, formatMonth, parseCents, shiftMonth } from './format';
import { newTxnId, type Account, type Model, type Txn } from './model';
import type { NewOp } from './ops';

export interface AssetPlan {
  account: Account;
  buyDate: string;
  /** The whole price at purchase, in cents of the account currency. */
  price: number;
  /** The part of the price lost right at purchase: 0.05 is 5%. */
  drop: number;
  /** Category of the loss of value rows. */
  category: string;
  /** All categories of the rows the app writes: losses, and gains when the share changes. */
  categories: Set<string>;
  /** Tags of the rows the app writes (the buy event's tags column). */
  tags: string[];
  /** A share change can have its own category: e.g. the gain on a buyout is income. */
  shares: { date: string; share: number; category: string; note: string }[];
  estimates: { date: string; value: number; note: string }[];
}

export interface AssetCurve {
  /** Value right after purchase, after the loss at purchase. */
  v1: number;
  /** Monthly value multiplier; null when there is no estimate. */
  q: number | null;
  /** The last month of the value curve shown ahead on the asset screen: the end of the year after the estimate. */
  horizon: string;
  estimate: { date: string; value: number } | null;
}

export type DerivedKind = 'buy' | 'drop' | 'month' | 'share';

export interface DerivedRow {
  kind: DerivedKind;
  category: string;
  date: string;
  time: string;
  amount: number;
  note: string;
}

/** The asset as described in assets.csv. null if there is no purchase there. */
export function assetPlan(m: Model, accountId: string): AssetPlan | null {
  const account = m.accountById.get(accountId);
  if (!account) return null;
  const ev = m.assetEvents.filter((e) => e.account === accountId).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const buy = ev.find((e) => e.event === 'buy');
  if (!buy || !buy.category) return null;
  const drop = ev.find((e) => e.event === 'drop');
  const shares = ev.filter((e) => e.event === 'share').map((e) => ({ date: e.date, share: Number(e.value), category: e.category || buy.category, note: e.note }));
  return {
    account,
    buyDate: buy.date,
    price: parseCents(buy.value),
    drop: drop ? Number(drop.value) || 0 : 0,
    category: buy.category,
    categories: new Set([buy.category, ...shares.map((e) => e.category)]),
    tags: buy.tags,
    shares,
    estimates: ev.filter((e) => e.event === 'estimate').map((e) => ({ date: e.date, value: parseCents(e.value), note: e.note })),
  };
}

export function monthIndex(plan: AssetPlan, date: string): number {
  const [y0, m0] = plan.buyDate.split('-').map(Number);
  const [y, mm] = date.split('-').map(Number);
  return (y - y0) * 12 + (mm - m0);
}

/** The value curve by the estimate. Without override, the last estimate in the file. */
export function assetCurve(plan: AssetPlan, override?: { date: string; value: number }): AssetCurve {
  const v1 = plan.price * (1 - plan.drop);
  const last = plan.estimates[plan.estimates.length - 1];
  const est = override ?? (last ? { date: last.date, value: last.value } : null);
  const n = est ? monthIndex(plan, est.date) : 0;
  const q = est && n >= 1 && est.value > 0 && v1 > 0 ? (est.value / v1) ** (1 / n) : null;
  const horizon = est ? `${Number(est.date.slice(0, 4)) + 1}-12` : plan.buyDate.slice(0, 7);
  return { v1, q, horizon, estimate: est };
}

/** The whole value after the n-th 1st of the month since purchase, in cents (fractional). */
export function valueAt(curve: AssetCurve, n: number): number {
  return n <= 0 || curve.q === null ? curve.v1 : curve.v1 * curve.q ** n;
}

/** The share on a date: before that day's events (strict) or after them. */
export function shareAt(plan: AssetPlan, date: string, strict = false): number {
  let s = 0;
  for (const e of plan.shares) if (strict ? e.date < date : e.date <= date) s = e.share;
  return s;
}

export function isDerived(plan: AssetPlan, t: Txn): boolean {
  return t.account === plan.account.id && (t.type === 'expense' || t.type === 'income') && plan.categories.has(t.category);
}

/** Rows that move money to and from the asset account: purchase, buyout, sale. */
export function ownRows(m: Model, plan: AssetPlan): { t: Txn; delta: number }[] {
  const id = plan.account.id;
  return m.txns
    .filter((t) => (t.account === id || t.toAccount === id) && !isDerived(plan, t))
    .map((t) => ({ t, delta: (t.account === id ? t.amount - t.fee : 0) + (t.toAccount === id ? t.toAmount : 0) }));
}

const pct = (s: number) => `${Math.round(s * 1000) / 10}%`;
const days = (a: string, b: string) => Math.abs(dateFromIso(a).getTime() - dateFromIso(b).getTime());

/** Which loss of value rows should exist for this curve, up to the curve's horizon or, with until, to that date. */
export function derivedRows(m: Model, plan: AssetPlan, curve: AssetCurve, until?: string): DerivedRow[] {
  const cur = plan.account.currency;
  const money = (c: number) => formatMoney(c, cur);
  const out: DerivedRow[] = [];
  const buyMonth = plan.buyDate.slice(0, 7);

  // Money that came to the account belongs to the share event closest by date: the purchase or a buyout.
  const own = ownRows(m, plan);
  const paid = plan.shares.map(() => 0);
  for (const { t, delta } of own) {
    let best = 0;
    plan.shares.forEach((e, i) => {
      if (days(t.date, e.date) < days(t.date, plan.shares[best].date)) best = i;
    });
    if (plan.shares.length) paid[best] += delta;
  }

  plan.shares.forEach((e, k) => {
    const prev = k ? plan.shares[k - 1].share : 0;
    const atBuy = e.date <= plan.buyDate;
    const v = atBuy ? plan.price : valueAt(curve, monthIndex(plan, e.date));
    const part = Math.round(e.share * v) - Math.round(prev * v);
    const amount = part - paid[k];
    if (!amount) return;
    out.push({
      kind: atBuy ? 'buy' : 'share',
      category: e.category,
      date: e.date,
      time: '23:58',
      amount,
      note: atBuy
        ? `Доля ${pct(e.share)} в цене покупки — ${money(part)}, вложено ${money(paid[k])}`
        : `Доля ${pct(prev)} → ${pct(e.share)}: по рынку ${money(part)}, заплачено ${money(paid[k])}`,
    });
  });

  const s0 = shareAt(plan, plan.buyDate);
  const dropAmount = Math.round(s0 * curve.v1) - Math.round(s0 * plan.price);
  if (dropAmount) {
    out.push({
      kind: 'drop',
      category: plan.category,
      date: plan.buyDate,
      time: '23:59',
      amount: dropAmount,
      note: `Потеря ${pct(plan.drop)} цены при покупке, доля ${pct(s0)}`,
    });
  }

  const last = monthIndex(plan, curve.horizon + '-01');
  for (let n = 1; n <= last; n++) {
    const date = shiftMonth(buyMonth, n) + '-01';
    const s = shareAt(plan, date, true);
    const amount = Math.round(s * valueAt(curve, n)) - Math.round(s * valueAt(curve, n - 1));
    if (!amount) continue;
    out.push({
      kind: 'month',
      category: plan.category,
      date,
      time: '00:00',
      amount,
      note: `Потеря стоимости за ${formatMonth(shiftMonth(buyMonth, n - 1)).toLowerCase()}, доля ${pct(s)}`,
    });
  }
  return out.filter((d) => !until || d.date <= until).sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : 1));
}

export interface DerivedDiff {
  rows: Row[];
  added: number;
  changed: number;
  removed: number;
}

/** Compare the needed rows with those in the data. Rows matching by date and time keep their id. */
export function diffDerived(m: Model, plan: AssetPlan, want: DerivedRow[]): DerivedDiff {
  const have = new Map<string, Txn>();
  let removed = 0;
  for (const t of m.txns) {
    if (!isDerived(plan, t)) continue;
    const key = t.date + ' ' + t.time;
    if (have.has(key)) removed++;
    else have.set(key, t);
  }
  const used = new Set<string>();
  let added = 0;
  let changed = 0;
  const tags = plan.tags.join(';');
  const rows = want.map((d) => {
    const old = have.get(d.date + ' ' + d.time);
    if (old) {
      have.delete(d.date + ' ' + d.time);
      if (old.amount !== d.amount || old.note !== d.note || old.category !== d.category || (old.row.tags ?? '') !== tags) changed++;
    } else added++;
    const id = old?.id ?? newTxnId((x) => m.txnById.has(x) || used.has(x));
    used.add(id);
    const row: Row = {
      id,
      date: d.date,
      time: d.time,
      type: m.categoryById.get(d.category)?.type ?? 'expense',
      account: plan.account.id,
      amount: centsToStr(d.amount),
      category: d.category,
      to_account: '',
      to_amount: '',
      note: d.note,
      tags,
    };
    return row;
  });
  removed += have.size;
  return { rows, added, changed, removed };
}

/**
 * The rows that became due since the last write: on the 1st of a month, the loss of value for the month before.
 * Only when adding them is all that is missing; a recalculation that would change or remove rows is left to
 * the asset screen, where it is shown and confirmed.
 */
export function assetCatchUp(m: Model, today: string): NewOp[] {
  const out: NewOp[] = [];
  for (const account of m.accounts) {
    if (account.kind !== 'asset' || account.archived) continue;
    const plan = assetPlan(m, account.id);
    if (!plan) continue;
    const curve = assetCurve(plan);
    if (!curve.estimate) continue;
    const d = diffDerived(m, plan, derivedRows(m, plan, curve, today));
    if (!d.added || d.changed || d.removed) continue;
    const notes = d.rows.filter((r) => !m.txnById.has(r.id)).map((r) => r.note.charAt(0).toLowerCase() + r.note.slice(1));
    out.push({
      kind: 'asset',
      message: `${account.name}: ${notes.join('; ')}`,
      account: account.id,
      categories: [...plan.categories],
      rows: d.rows,
    });
  }
  return out;
}
