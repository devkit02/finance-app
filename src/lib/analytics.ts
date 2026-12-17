// Расчёты для аналитики. Суммы уже пересчитаны в валюту показа функцией val.
// Расходы — строки expense (возвраты уменьшают траты категории), доходы — income.
// Переводы и начальные остатки в доходы и расходы не входят.

import { monthKey, shiftMonth } from './format';
import { isLeaf, type Model, type Txn } from './model';

export type PeriodKind = 'month' | 'year' | 'all';
export interface Period {
  kind: PeriodKind;
  /** «2026-12», «2026» или пусто для всего времени. */
  key: string;
}

export function inPeriod(date: string, p: Period): boolean {
  return p.kind === 'all' || date.startsWith(p.key);
}

export function shiftPeriod(p: Period, delta: number): Period {
  if (p.kind === 'month') return { kind: 'month', key: shiftMonth(p.key, delta) };
  if (p.kind === 'year') return { kind: 'year', key: String(Number(p.key) + delta) };
  return p;
}

export type Val = (t: Txn) => number | null;

export interface Totals {
  /** Траты (положительное число). */
  expense: number;
  income: number;
  /** Операций без курса пересчёта. */
  missing: number;
}

export function totals(txns: Txn[], val: Val): Totals {
  let expense = 0;
  let income = 0;
  let missing = 0;
  for (const t of txns) {
    if (t.type !== 'expense' && t.type !== 'income') continue;
    const v = val(t);
    if (v == null) {
      missing++;
      continue;
    }
    if (t.type === 'expense') expense -= v;
    else income += v;
  }
  return { expense, income, missing };
}

export interface CatNode {
  id: string;
  name: string;
  /** Сумма (для расходов — потрачено, положительное). */
  amount: number;
  children: CatNode[];
}

/** Дерево категорий с суммами за выбранные операции, по убыванию. */
export function categoryTree(m: Model, txns: Txn[], val: Val, type: 'expense' | 'income'): CatNode[] {
  const leaf = new Map<string, number>();
  for (const t of txns) {
    if (t.type !== type || !t.category) continue;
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
  expense: number;
  income: number;
}

/** Помесячные траты и доходы за count месяцев, заканчивая endMonth. */
export function monthSeries(m: Model, val: Val, endMonth: string, count: number, filter?: (t: Txn) => boolean): MonthPoint[] {
  const start = shiftMonth(endMonth, -(count - 1));
  const map = new Map<string, MonthPoint>();
  for (let i = 0; i < count; i++) {
    const k = shiftMonth(start, i);
    map.set(k, { month: k, expense: 0, income: 0 });
  }
  for (const t of m.txns) {
    if (t.type !== 'expense' && t.type !== 'income') continue;
    const p = map.get(monthKey(t.date));
    if (!p || (filter && !filter(t))) continue;
    const v = val(t);
    if (v == null) continue;
    if (t.type === 'expense') p.expense -= v;
    else p.income += v;
  }
  return [...map.values()];
}

/** Средние траты в месяц за n месяцев перед month (только месяцы, где были записи). */
export function averageBefore(m: Model, val: Val, month: string, n: number, filter?: (t: Txn) => boolean): number | null {
  const first = m.txns[0]?.date.slice(0, 7);
  const series = monthSeries(m, val, shiftMonth(month, -1), n, filter).filter((p) => !first || p.month >= first);
  if (!series.length) return null;
  return series.reduce((s, p) => s + p.expense, 0) / series.length;
}

export interface TagSum {
  id: string;
  name: string;
  amount: number;
  from: string;
  to: string;
  count: number;
}

/** Траты по тегам (поездкам) за выбранные операции. */
export function tagSums(m: Model, txns: Txn[], val: Val): TagSum[] {
  const map = new Map<string, TagSum>();
  for (const t of txns) {
    if (!t.tags.length || (t.type !== 'expense' && t.type !== 'income')) continue;
    const v = val(t);
    if (v == null) continue;
    for (const id of t.tags) {
      let s = map.get(id);
      if (!s) map.set(id, (s = { id, name: m.tagById.get(id)?.name ?? id, amount: 0, from: t.date, to: t.date, count: 0 }));
      s.amount += t.type === 'expense' ? -v : v;
      s.count++;
      if (t.date < s.from) s.from = t.date;
      if (t.date > s.to) s.to = t.date;
    }
  }
  return [...map.values()].sort((a, b) => (a.to < b.to ? 1 : -1));
}

/** Самые крупные траты периода. */
export function topExpenses(txns: Txn[], val: Val, n: number): { t: Txn; v: number }[] {
  return txns
    .filter((t) => t.type === 'expense')
    .map((t) => ({ t, v: -(val(t) ?? 0) }))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v)
    .slice(0, n);
}

/** Капитал по месяцам: сумма балансов на конец месяца по курсу того дня.
 *  Оплаченное наперёд не входит: эти деньги уже потрачены. Долги мне и вложенное в брокера входят. */
export function netWorthSeries(m: Model, convert: (cents: number, cur: string, date: string) => number | null, months: string[]): { month: string; value: number }[] {
  const bal = new Map<string, number>();
  const out: { month: string; value: number }[] = [];
  let i = 0;
  const txns = m.txns;
  for (const month of months) {
    const end = month + '-31';
    while (i < txns.length && txns[i].date <= end) {
      const t = txns[i++];
      if (t.future) continue;
      bal.set(t.account, (bal.get(t.account) ?? 0) + t.amount);
      if (t.toAccount) bal.set(t.toAccount, (bal.get(t.toAccount) ?? 0) + t.toAmount);
    }
    let sum = 0;
    for (const [id, cents] of bal) {
      const a = m.accountById.get(id);
      if (!a || !cents || a.kind === 'prepaid') continue;
      sum += convert(cents, a.currency, month + '-15') ?? 0;
    }
    out.push({ month, value: sum });
  }
  return out;
}

export function leafCategories(m: Model, type: 'expense' | 'income') {
  return m.categories.filter((c) => c.type === type && !c.archived && isLeaf(c));
}
