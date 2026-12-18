// Прогноз капитала по projection.csv из репозитория с данными. Файл собирает Claude по операциям,
// приложение только читает его и считает: все суммы, проценты и допущения — в данных, не здесь.
//
// Прогноз начинается с капитала на конец месяца перед сборкой. Каждый месяц прибавляются доходы и вычитаются
// расходы этого месяца (ежемесячные — каждый месяц, редкие — в месяц платежа), а имущество дешевеет по своей
// оценке из assets.csv. Остальные счета не растут и не падают.

import { assetCurve, assetPlan, monthIndex, shareAt, valueAt, type AssetCurve, type AssetPlan } from './asset';
import { parseCents, shiftMonth } from './format';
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
  built: string;
  items: ProjItem[];
  assumptions: string[];
}

export function readProjection(m: Model): Projection | null {
  let built = '';
  const items: ProjItem[] = [];
  const assumptions: string[] = [];
  for (const r of m.projectionRows) {
    if (r.kind === 'built') built = r.next ?? '';
    else if (r.kind === 'assumption') {
      if (r.name) assumptions.push(r.name);
    } else if (r.kind === 'income' || r.kind === 'expense') {
      const every = Math.max(1, Math.round(Number(r.every) || 1));
      items.push({
        kind: r.kind,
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
  if (!/^\d{4}-\d{2}-\d{2}$/.test(built) || !items.length) return null;
  return { built, items, assumptions };
}

/** Сколько месяцев от a до b («2026-11» → «2027-02» = 3). */
export function monthsBetween(a: string, b: string): number {
  const [ya, ma] = a.split('-').map(Number);
  const [yb, mb] = b.split('-').map(Number);
  return (yb - ya) * 12 + (mb - ma);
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
  /** То же, если зарплата и другие доходы не растут. */
  flat: number;
}

/**
 * Капитал по месяцам от start (капитал startValue на его конец) до end включительно.
 * conv переводит сумму в валюту показа.
 */
export function project(
  p: Projection,
  tracks: AssetTrack[],
  conv: (cents: number, currency: string) => number,
  start: string,
  startValue: number,
  end: string,
  r: Rates,
): ProjPoint[] {
  const assetsAt = (month: string) => tracks.reduce((s, t) => s + conv(assetValueAtEnd(t, month), t.plan.account.currency), 0);
  const assets0 = assetsAt(start);
  const out: ProjPoint[] = [{ month: start, value: startValue, flat: startValue }];
  let cash = startValue - assets0;
  let flatCash = cash;
  const n = monthsBetween(start, end);
  for (let k = 1; k <= n; k++) {
    const month = shiftMonth(start, k);
    for (const it of p.items) {
      if (!isDue(it, month)) continue;
      const v = conv(it.amount, it.currency);
      const sign = it.kind === 'income' ? 1 : -1;
      const g = growthOf(it, r);
      cash += sign * v * grown(g, k);
      flatCash += sign * v * grown(it.kind === 'income' ? 0 : g, k);
    }
    const assets = assetsAt(month);
    out.push({ month, value: cash + assets, flat: flatCash + assets });
  }
  return out;
}

/** Сумма статьи в среднем за месяц, в первый год прогноза. */
export function perMonth(item: ProjItem, conv: (cents: number, currency: string) => number): number {
  return conv(item.amount, item.currency) / item.every;
}

/** Ближайший платёж редкой статьи в день today или позже. */
export function nextDue(item: ProjItem, today: string): string | null {
  if (item.every <= 1 || !/^\d{4}-\d{2}-\d{2}$/.test(item.next)) return null;
  let d = item.next;
  while (d < today) d = shiftMonth(d.slice(0, 7), item.every) + d.slice(7);
  return d;
}
