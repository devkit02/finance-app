// Monthly budgets by category (budgets.csv). A budget on a parent category covers all its children;
// a transaction counts towards the closest budget up its category tree.

import { shiftMonth } from './format';
import { isTaxCategory, type Budget, type Model, type Txn } from './model';

const byCatCache = new WeakMap<Budget[], Map<string, Budget>>();

/** The budget a category's spending counts towards: its own, else the nearest parent's. */
export function budgetOf(m: Model, category: string): Budget | undefined {
  let byCat = byCatCache.get(m.budgets);
  if (!byCat) byCatCache.set(m.budgets, (byCat = new Map(m.budgets.map((b) => [b.category, b]))));
  for (let c = m.categoryById.get(category); c; c = c.parentId ? m.categoryById.get(c.parentId) : undefined) {
    const b = byCat.get(c.id);
    if (b) return b;
  }
  return byCat.get(category);
}

/** A converter of a transaction's amount into the display currency, or null when there is no rate. */
export type Val = (t: Txn) => number | null;

export interface BudgetSpend {
  /** Spent per month, by budget category, in the display currency: expenses are positive, refunds lower it. */
  byBudget: Map<string, number[]>;
  /** Spent in categories without a budget, by category, per month. */
  outside: Map<string, number[]>;
}

/**
 * What was spent in each of months (YYYY-MM, in order), by budget. Taxes don't count, and neither do the
 * categories in skip (an asset's loss of value: not money).
 */
export function spendByBudget(m: Model, val: Val, months: string[], skip: Set<string> = new Set()): BudgetSpend {
  const index = new Map(months.map((k, i) => [k, i]));
  const byBudget = new Map<string, number[]>();
  const outside = new Map<string, number[]>();
  const cache = new Map<string, string | null>();
  const budgetCat = (c: string) => {
    if (!cache.has(c)) cache.set(c, budgetOf(m, c)?.category ?? null);
    return cache.get(c)!;
  };
  for (const t of m.atxns) {
    if (t.type !== 'expense' || t.future || isTaxCategory(t.category) || skip.has(t.category)) continue;
    const i = index.get(t.month);
    if (i == null) continue;
    const v = val(t);
    if (v == null) continue;
    const b = budgetCat(t.category);
    const map = b ? byBudget : outside;
    const key = b ?? t.category;
    let arr = map.get(key);
    if (!arr) map.set(key, (arr = months.map(() => 0)));
    arr[i] -= v;
  }
  return { byBudget, outside };
}

/** The last n full months before month, oldest first. */
export function lastFullMonths(month: string, n: number): string[] {
  return Array.from({ length: n }, (_, k) => shiftMonth(month, k - n));
}

/**
 * How spending builds up through a month, by bucket: for each day of a month of `days` days, the share of the
 * month spent by its end, averaged over the given months (each stretched to `days`). Buckets come from pick;
 * null skips a transaction. A bucket with nothing spent in those months is missing from the result.
 */
export function monthShapes(m: Model, val: Val, months: string[], days: number, pick: (t: Txn) => string | null): Map<string, number[]> {
  const set = new Set(months);
  // bucket → month → spent per day of that month
  const raw = new Map<string, Map<string, number[]>>();
  for (const t of m.atxns) {
    if (t.type !== 'expense' || t.future || !set.has(t.month)) continue;
    const key = pick(t);
    if (key == null) continue;
    const v = val(t);
    if (v == null) continue;
    let byMonth = raw.get(key);
    if (!byMonth) raw.set(key, (byMonth = new Map()));
    let daily = byMonth.get(t.month);
    if (!daily) byMonth.set(t.month, (daily = new Array<number>(31).fill(0)));
    daily[Number(t.adate.slice(8, 10)) - 1] -= v;
  }
  const out = new Map<string, number[]>();
  for (const [key, byMonth] of raw) {
    const sum = new Array<number>(days).fill(0);
    let n = 0;
    for (const [month, daily] of byMonth) {
      const total = daily.reduce((s, v) => s + v, 0);
      if (total <= 0) continue;
      const len = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
      const cum: number[] = [];
      let c = 0;
      for (let d = 0; d < len; d++) cum.push((c += daily[d]));
      for (let d = 0; d < days; d++) {
        const dd = Math.min(len, Math.max(1, Math.round(((d + 1) * len) / days)));
        sum[d] += Math.max(0, Math.min(1, cum[dd - 1] / total));
      }
      n++;
    }
    if (n) out.set(key, sum.map((v) => v / n));
  }
  return out;
}
