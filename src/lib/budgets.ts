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
 * Average monthly spending over months by category, in the display currency, each amount also added to all its
 * parents. Taxes and the categories in skip don't count, as in spendByBudget.
 */
export function spendByCategory(m: Model, val: Val, months: string[], skip: Set<string> = new Set()): Map<string, number> {
  const set = new Set(months);
  const out = new Map<string, number>();
  for (const t of m.atxns) {
    if (t.type !== 'expense' || t.future || isTaxCategory(t.category) || skip.has(t.category) || !set.has(t.month)) continue;
    const v = val(t);
    if (v == null) continue;
    for (let c = m.categoryById.get(t.category); c; c = c.parentId ? m.categoryById.get(c.parentId) : undefined) {
      out.set(c.id, (out.get(c.id) ?? 0) - v / months.length);
    }
  }
  return out;
}
