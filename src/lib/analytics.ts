// Расчёты для аналитики. Суммы уже пересчитаны в валюту показа функцией val.
// Расходы — строки expense (возвраты уменьшают траты категории), доходы — income.
// Переводы и начальные остатки в доходы и расходы не входят.

import { monthRange, periodLabel } from './filter';
import { addDays, dateFromIso, formatMonthShort, localDate, monthKey, shiftMonth } from './format';
import { isLeaf, type Model, type Txn } from './model';

// ---- Период: любые две даты включительно; пустые границы — всё время ----

/** Разница в днях: b − a. */
export function dayDiff(a: string, b: string): number {
  return Math.round((dateFromIso(b).getTime() - dateFromIso(a).getTime()) / 86_400_000);
}

/** Разница в месяцах между ключами «2026-12». */
export function monthsBetween(a: string, b: string): number {
  const [ya, ma] = a.split('-').map(Number);
  const [yb, mb] = b.split('-').map(Number);
  return (yb - ya) * 12 + (mb - ma);
}

/** Сколько целых месяцев в периоде, если он начинается первого числа и кончается последним днём месяца. */
export function wholeMonths(from: string, to: string): number | null {
  if (!from || !to || from.slice(8) !== '01' || monthRange(to.slice(0, 7)).to !== to) return null;
  return monthsBetween(from.slice(0, 7), to.slice(0, 7)) + 1;
}

/** Соседний период той же длины: целыми месяцами, если период из целых месяцев, иначе днями. */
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

/** Готовые периоды. 3, 6 и 12 месяцев — целые месяцы до текущего: неполный месяц не занижает среднее. */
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
 *  Оплаченное наперёд не входит: эти деньги уже потрачены. Долги мне, вложения и имущество входят.
 *  Архивный счёт забыт после последней операции по нему: остаток, который на нём остался, не считается. */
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
      bal.set(t.account, (bal.get(t.account) ?? 0) + t.amount);
      if (t.toAccount) bal.set(t.toAccount, (bal.get(t.toAccount) ?? 0) + t.toAmount);
    }
    let sum = 0;
    for (const [id, cents] of bal) {
      const a = m.accountById.get(id);
      if (!a || !cents || a.kind === 'prepaid' || !include(id)) continue;
      if (a.archived && (last.get(id) ?? '') <= end) continue;
      sum += convert(cents, a.currency, month + '-15') ?? 0;
    }
    out.push({ month, value: sum });
  }
  return out;
}

export function leafCategories(m: Model, type: 'expense' | 'income') {
  return m.categories.filter((c) => c.type === type && !c.archived && isLeaf(c));
}
