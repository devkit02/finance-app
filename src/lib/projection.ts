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
  /** Один платёж, в копейках валюты currency. */
  amount: number;
  currency: string;
  /** Раз в сколько месяцев платёж. */
  every: number;
  /** Дата следующего платежа у редких, пусто у ежемесячных. */
  next: string;
  /** Рост суммы за год: 0.05 — на 5%. */
  growth: number;
  source: string;
}

export interface Projection {
  /** Последний месяц прогноза, YYYY-MM. */
  until: string;
  items: ProjItem[];
  /** Доходность брокерских счетов за год: отложенное каждый месяц идёт на них. */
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

/** Платится ли статья в месяце month. Ежемесячная — всегда, редкая — в месяц next и через каждые every месяцев. */
export function isDue(item: ProjItem, month: string): boolean {
  if (item.every <= 1 || !item.next) return true;
  const d = monthsBetween(item.next.slice(0, 7), month);
  return d >= 0 && d % item.every === 0;
}

/** Рост за год, заданный на экране поверх файла: для всех доходов и для всех расходов. null — как в файле. */
export interface Rates {
  income: number | null;
  expense: number | null;
}

/** Рост статьи за год с учётом заданного на экране. */
export function growthOf(item: ProjItem, r: Rates): number {
  const set = item.kind === 'income' ? r.income : r.expense;
  return set ?? item.growth;
}

/** Множитель роста через k месяцев после старта. */
export function grown(growth: number, k: number): number {
  return (1 + growth) ** (k / 12);
}

/** Имущество с оценкой: оно дешевеет по своей кривой. */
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

/** Стоимость доли в имуществе на конец месяца month, в копейках валюты счёта. */
export function assetValueAtEnd(t: AssetTrack, month: string): number {
  // Стоимость меняется первого числа: на конец месяца прошло столько первых чисел, сколько месяцев с покупки.
  return shareAt(t.plan, month + '-31') * valueAt(t.curve, monthIndex(t.plan, month + '-01'));
}

export interface ProjPoint {
  month: string;
  /** Капитал по прогнозу на конец месяца. */
  value: number;
  /** Сколько за месяц принесли брокерские счета. */
  gain: number;
}

/**
 * Капитал по месяцам от start (капитал startValue на его конец) до end включительно.
 * Отложенное за месяц идёт на брокерские счета (investStart на конец start), они растут на investRate в год;
 * остальные деньги не меняются. conv переводит сумму в валюту показа.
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

/** Сумма статьи в среднем за месяц, в первый год прогноза. */
export function perMonth(item: ProjItem, conv: (cents: number, currency: string) => number): number {
  return conv(item.amount, item.currency) / item.every;
}
