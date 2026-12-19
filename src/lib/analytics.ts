// Analytics calculations. Amounts are already converted to the display currency by val.
// Expenses are expense rows (refunds lower a category's spending), income is income rows.
// Taxes (isTaxCategory) are not spending: they are subtracted from income, which is shown net.
// A period picks transactions by adate: salary and taxes fall in the month they are for (Txn.month).
// Transactions come from Model.atxns, where a payment over several months is already split into monthly parts.
// Transfers and opening balances are neither income nor expenses.

import { monthRange, periodLabel } from './filter';
import { addDays, dateFromIso, formatMonthShort, localDate, monthsBetween, shiftMonth } from './format';
import { accountValue, isLeaf, isTaxCategory, type Model, type Txn } from './model';

// ---- Period: any two dates, inclusive; empty bounds mean all time ----

/** Difference in days: b − a. */
export function dayDiff(a: string, b: string): number {
  return Math.round((dateFromIso(b).getTime() - dateFromIso(a).getTime()) / 86_400_000);
}

/** How many whole months the period has, if it starts on the 1st and ends on a month's last day. */
export function wholeMonths(from: string, to: string): number | null {
  if (!from || !to || from.slice(8) !== '01' || monthRange(to.slice(0, 7)).to !== to) return null;
  return monthsBetween(from.slice(0, 7), to.slice(0, 7)) + 1;
}

/** The neighbouring period of the same length: in whole months if the period is whole months, else in days. */
export function shiftRange(from: string, to: string, dir: 1 | -1): { from: string; to: string } {
  const n = wholeMonths(from, to);
  if (n) return { from: shiftMonth(from.slice(0, 7), dir * n) + '-01', to: monthRange(shiftMonth(to.slice(0, 7), dir * n)).to };
  const len = dayDiff(from, to) + 1;
  return { from: addDays(from, dir * len), to: addDays(to, dir * len) };
}

export function rangeLabel(from: string, to: string): string {
  if (!from && !to) return 'Всё время';
  const n = wholeMonths(from, to);
  const oneYear = from.endsWith('-01-01') && to.endsWith('-12-31') && from.slice(0, 4) === to.slice(0, 4);
  if (n && n > 1 && !oneYear) {
    const f = (k: string) => `${formatMonthShort(k)} ${k.slice(0, 4)}`;
    return `${f(from.slice(0, 7))} – ${f(to.slice(0, 7))}`;
  }
  return periodLabel(from, to);
}

/** Preset periods. 3, 6 and 12 months are whole months before the current one: an unfinished month doesn't drag the average down. */
export function rangePresets(): { label: string; from: string; to: string }[] {
  const today = localDate();
  const month = today.slice(0, 7);
  const year = Number(today.slice(0, 4));
  const last = (n: number) => ({ from: shiftMonth(month, -n) + '-01', to: monthRange(shiftMonth(month, -1)).to });
  return [
    { label: 'Этот месяц', ...monthRange(month) },
    { label: 'Прошлый месяц', ...monthRange(shiftMonth(month, -1)) },
    { label: '3 месяца', ...last(3) },
    { label: '6 месяцев', ...last(6) },
    { label: '12 месяцев', ...last(12) },
    { label: 'Этот год', from: `${year}-01-01`, to: `${year}-12-31` },
    { label: 'Прошлый год', from: `${year - 1}-01-01`, to: `${year - 1}-12-31` },
    { label: 'Всё время', from: '', to: '' },
  ];
}

export type Val = (t: Txn) => number | null;

export interface Totals {
  /** Spending (positive), without taxes. */
  expense: number;
  /** Income after taxes. */
  income: number;
  /** Taxes (positive means paid), already subtracted from income. */
  taxes: number;
  /** Transactions without a conversion rate. */
  missing: number;
}

export function totals(txns: Txn[], val: Val): Totals {
  let expense = 0;
  let income = 0;
  let taxes = 0;
  let missing = 0;
  for (const t of txns) {
    if (t.type !== 'expense' && t.type !== 'income') continue;
    const v = val(t);
    if (v == null) {
      missing++;
      continue;
    }
    if (t.type === 'income') income += v;
    else if (isTaxCategory(t.category)) {
      income += v;
      taxes -= v;
    } else expense -= v;
  }
  return { expense, income, taxes, missing };
}

export interface CatNode {
  id: string;
  name: string;
  /** The amount (for expenses: spent, positive). */
  amount: number;
  children: CatNode[];
}

/** The category tree with amounts for the given transactions, largest first.
 *  Taxes are not in expenses but in income, as a negative row. */
export function categoryTree(m: Model, txns: Txn[], val: Val, type: 'expense' | 'income'): CatNode[] {
  const leaf = new Map<string, number>();
  for (const t of txns) {
    if (!t.category) continue;
    const tax = t.type === 'expense' && isTaxCategory(t.category);
    if (type === 'expense' ? t.type !== 'expense' || tax : t.type !== 'income' && !tax) continue;
    const v = val(t);
    if (v == null) continue;
    leaf.set(t.category, (leaf.get(t.category) ?? 0) + (type === 'expense' ? -v : v));
  }
  const tops = new Map<string, CatNode>();
  for (const [id, amount] of leaf) {
    const c = m.categoryById.get(id);
    const parentId = c?.parentId ?? null;
    if (parentId) {
      const p = m.categoryById.get(parentId);
      let node = tops.get(parentId);
      if (!node) tops.set(parentId, (node = { id: parentId, name: p?.name ?? parentId, amount: 0, children: [] }));
      node.children.push({ id, name: c?.name ?? id, amount, children: [] });
      node.amount += amount;
    } else {
      let node = tops.get(id);
      if (!node) tops.set(id, (node = { id, name: c?.name ?? id, amount: 0, children: [] }));
      node.amount += amount;
    }
  }
  const out = [...tops.values()].filter((n) => n.amount !== 0);
  for (const n of out) n.children.sort((a, b) => b.amount - a.amount);
  return out.sort((a, b) => b.amount - a.amount);
}

export interface MonthPoint {
  month: string;
  /** Spending without taxes. */
  expense: number;
  /** Income after taxes. */
  income: number;
}

/** Spending and income per month for count months, ending with endMonth. */
export function monthSeries(m: Model, val: Val, endMonth: string, count: number, filter?: (t: Txn) => boolean): MonthPoint[] {
  const start = shiftMonth(endMonth, -(count - 1));
  const map = new Map<string, MonthPoint>();
  for (let i = 0; i < count; i++) {
    const k = shiftMonth(start, i);
    map.set(k, { month: k, expense: 0, income: 0 });
  }
  for (const t of m.atxns) {
    if (t.type !== 'expense' && t.type !== 'income') continue;
    const p = map.get(t.month);
    if (!p || (filter && !filter(t))) continue;
    const v = val(t);
    if (v == null) continue;
    if (t.type === 'income' || isTaxCategory(t.category)) p.income += v;
    else p.expense -= v;
  }
  return [...map.values()];
}

/** Average monthly spending over the n months before month (only months with records). */
export function averageBefore(m: Model, val: Val, month: string, n: number, filter?: (t: Txn) => boolean): number | null {
  const first = m.firstDate.slice(0, 7);
  const series = monthSeries(m, val, shiftMonth(month, -1), n, filter).filter((p) => !first || p.month >= first);
  if (!series.length) return null;
  return series.reduce((s, p) => s + p.expense, 0) / series.length;
}

/** Net worth by month: the sum of balances at the month's end, at the rate of the 15th.
 *  Debts owed to me, investments and assets count; a broker account with an estimate counts by it (accountValue). A payment over several months lowers net worth on the day it is paid.
 *  An archived account is forgotten after its last transaction: whatever balance was left on it doesn't count. */
export function netWorthSeries(
  m: Model,
  convert: (cents: number, cur: string, date: string) => number | null,
  months: string[],
  include: (accountId: string) => boolean = () => true,
): { month: string; value: number }[] {
  const last = new Map<string, string>();
  for (const t of m.txns) {
    if (t.future) continue;
    last.set(t.account, t.date);
    if (t.toAccount) last.set(t.toAccount, t.date);
  }
  const bal = new Map<string, number>();
  const out: { month: string; value: number }[] = [];
  let i = 0;
  const txns = m.txns;
  for (const month of months) {
    const end = month + '-31';
    while (i < txns.length && txns[i].date <= end) {
      const t = txns[i++];
      if (t.future) continue;
      bal.set(t.account, (bal.get(t.account) ?? 0) + t.amount - t.fee);
      if (t.toAccount) bal.set(t.toAccount, (bal.get(t.toAccount) ?? 0) + t.toAmount);
    }
    let sum = 0;
    for (const [id, cents] of bal) {
      const a = m.accountById.get(id);
      if (!a || (!cents && !m.estimates.has(id)) || !include(id)) continue;
      if (a.archived && (last.get(id) ?? '') <= end) continue;
      sum += accountValue(m, a, cents, end, (c, cur) => convert(c, cur, month + '-15')) ?? 0;
    }
    out.push({ month, value: sum });
  }
  return out;
}

export function leafCategories(m: Model, type: 'expense' | 'income') {
  return m.categories.filter((c) => c.type === type && !c.archived && isLeaf(c));
}
