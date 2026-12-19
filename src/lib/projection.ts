// Net worth projection. Income, inflation and the return on investments come from projection.csv in the data
// repository, expenses are the budgets from budgets.csv: the app only reads them and does the math.
//
// The projection starts from net worth at the end of the last full month. Every month income is added and
// the budgets are taken away (rare income in the month it is due), and assets lose value by their estimate
// in assets.csv. Other accounts neither grow nor fall.

import { assetCurve, assetPlan, monthIndex, shareAt, valueAt, type AssetCurve, type AssetPlan } from './asset';
import { monthsBetween, parseCents, shiftMonth } from './format';
import type { Model } from './model';

export interface ProjItem {
  kind: 'income' | 'expense';
  category: string;
  name: string;
  /** One payment, in cents of currency. */
  amount: number;
  currency: string;
  /** Every how many months the payment comes. */
  every: number;
  /** Date of the next payment for rare ones; empty for monthly ones. */
  next: string;
  /** Yearly growth of the amount: 0.05 is 5%. */
  growth: number;
  source: string;
}

export interface Projection {
  /** The projection's last month, YYYY-MM. */
  until: string;
  items: ProjItem[];
  /** Yearly return of the broker accounts: each month's savings go to them. */
  invest: number;
  /** How fast the budgets grow a year: 0.035 is 3.5%. */
  inflation: number;
}

export function readProjection(m: Model, today: string): Projection | null {
  let until = '';
  let invest = 0;
  let inflation = 0;
  const items: ProjItem[] = [];
  for (const r of m.projectionRows) {
    if (r.kind === 'until') until = r.next ?? '';
    else if (r.kind === 'invest') invest = (Number(r.growth) || 0) / 100;
    else if (r.kind === 'inflation') inflation = (Number(r.growth) || 0) / 100;
    else if (r.kind === 'income') {
      const every = Math.max(1, Math.round(Number(r.every) || 1));
      items.push({
        kind: 'income',
        category: r.category ?? '',
        name: r.name ?? '',
        amount: Math.abs(parseCents(r.amount ?? '')),
        currency: r.currency ?? '',
        every,
        next: every > 1 ? (r.next ?? '') : '',
        growth: (Number(r.growth) || 0) / 100,
        source: r.source ?? '',
      });
    }
  }
  for (const b of m.budgets) {
    items.push({
      kind: 'expense',
      category: b.category,
      name: m.categoryById.get(b.category)?.name ?? b.category,
      amount: b.amount,
      currency: b.currency,
      every: 1,
      next: '',
      growth: inflation,
      source: b.note,
    });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until) || until <= today || !items.length) return null;
  return { until: until.slice(0, 7), items, invest, inflation };
}

/** Whether an item is paid in month. A monthly one always; a rare one in month next and every every months after. */
export function isDue(item: ProjItem, month: string): boolean {
  if (item.every <= 1 || !item.next) return true;
  const d = monthsBetween(item.next.slice(0, 7), month);
  return d >= 0 && d % item.every === 0;
}

/** Yearly growth set on screen over the file: for all income and all expenses. null: as in the file. */
export interface Rates {
  income: number | null;
  expense: number | null;
}

/** An item's yearly growth, with what was set on screen. */
export function growthOf(item: ProjItem, r: Rates): number {
  const set = item.kind === 'income' ? r.income : r.expense;
  return set ?? item.growth;
}

/** Growth multiplier k months after the start. */
export function grown(growth: number, k: number): number {
  return (1 + growth) ** (k / 12);
}

/** An asset with an estimate: it loses value along its own curve. */
export interface AssetTrack {
  plan: AssetPlan;
  curve: AssetCurve;
}

export function assetTracks(m: Model): AssetTrack[] {
  const out: AssetTrack[] = [];
  for (const a of m.accounts) {
    if (a.kind !== 'asset' || a.archived) continue;
    const plan = assetPlan(m, a.id);
    if (!plan) continue;
    const curve = assetCurve(plan);
    if (curve.q !== null) out.push({ plan, curve });
  }
  return out;
}

/** The value of the share in an asset at the end of month, in cents of the account currency. */
export function assetValueAtEnd(t: AssetTrack, month: string): number {
  // The value changes on the 1st: by a month's end as many 1sts have passed as months since purchase.
  return shareAt(t.plan, month + '-31') * valueAt(t.curve, monthIndex(t.plan, month + '-01'));
}

export interface ProjPoint {
  month: string;
  /** Projected net worth at the month's end. */
  value: number;
  /** What the broker accounts brought in that month. */
  gain: number;
}

/**
 * Net worth by month from start (net worth startValue at its end) to end, inclusive.
 * A month's savings go to the broker accounts (investStart at the end of start), which grow by investRate a year;
 * the rest of the money stays as it is. conv converts an amount to the display currency.
 */
export function project(
  p: Projection,
  tracks: AssetTrack[],
  conv: (cents: number, currency: string) => number,
  start: string,
  startValue: number,
  end: string,
  r: Rates,
  investStart: number,
  investRate: number,
): ProjPoint[] {
  const assetsAt = (month: string) => tracks.reduce((s, t) => s + conv(assetValueAtEnd(t, month), t.plan.account.currency), 0);
  const assets0 = assetsAt(start);
  const out: ProjPoint[] = [{ month: start, value: startValue, gain: 0 }];
  const rest = startValue - assets0 - investStart;
  let invested = investStart;
  const monthly = (1 + investRate) ** (1 / 12) - 1;
  const n = monthsBetween(start, end);
  for (let k = 1; k <= n; k++) {
    const month = shiftMonth(start, k);
    const gain = invested * monthly;
    invested += gain;
    for (const it of p.items) {
      if (!isDue(it, month)) continue;
      const v = conv(it.amount, it.currency);
      const sign = it.kind === 'income' ? 1 : -1;
      invested += sign * v * grown(growthOf(it, r), k);
    }
    out.push({ month, value: rest + invested + assetsAt(month), gain });
  }
  return out;
}

/** An item's average amount per month, in the projection's first year. */
export function perMonth(item: ProjItem, conv: (cents: number, currency: string) => number): number {
  return conv(item.amount, item.currency) / item.every;
}
