// Имущество — счёт с kind=asset. Его баланс показывает, сколько стоит моя доля.
// Деньги на покупку приходят на него переводами. Стоимость задают события из assets.csv:
// цена при покупке, потеря при покупке, доли во времени и оценки.
//
// Стоимость падает ступенькой первого числа каждого месяца на один и тот же процент. Процент подобран так,
// чтобы к месяцу последней оценки получилась оценённая сумма. Потерю стоимости приложение записывает
// расходами со счёта имущества: при покупке, первого числа каждого месяца и при смене доли. После каждой
// такой строки баланс счёта равен доле × стоимости. Эти строки пересчитываются по оценке, руками их не правят.

import type { Row } from './csv';
import { centsToStr, dateFromIso, formatMoney, formatMonth, parseCents, shiftMonth } from './format';
import { newTxnId, type Account, type Model, type Txn } from './model';

export interface AssetPlan {
  account: Account;
  buyDate: string;
  /** Цена целиком при покупке, в копейках валюты счёта. */
  price: number;
  /** Часть цены, потерянная сразу при покупке: 0.05 — это 5%. */
  drop: number;
  /** Категория строк потери стоимости. */
  category: string;
  /** Все категории строк, которые ставит приложение: потери и выгода при смене доли. */
  categories: Set<string>;
  /** Tags of the rows the app writes (the buy event's tags column). */
  tags: string[];
  /** У смены доли может быть своя категория: например, выгода при выкупе — доход. */
  shares: { date: string; share: number; category: string; note: string }[];
  estimates: { date: string; value: number; note: string }[];
}

export interface AssetCurve {
  /** Стоимость сразу после покупки, с учётом потери при покупке. */
  v1: number;
  /** Множитель стоимости за месяц, null — оценки нет. */
  q: number | null;
  /** Последний месяц, до которого строки ставятся заранее. */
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

/** Описание имущества из assets.csv. null, если покупки там нет. */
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

/** Кривая стоимости по оценке. Без override берётся последняя оценка из файла. */
export function assetCurve(plan: AssetPlan, override?: { date: string; value: number }): AssetCurve {
  const v1 = plan.price * (1 - plan.drop);
  const last = plan.estimates[plan.estimates.length - 1];
  const est = override ?? (last ? { date: last.date, value: last.value } : null);
  const n = est ? monthIndex(plan, est.date) : 0;
  const q = est && n >= 1 && est.value > 0 && v1 > 0 ? (est.value / v1) ** (1 / n) : null;
  const horizon = est ? `${Number(est.date.slice(0, 4)) + 1}-12` : plan.buyDate.slice(0, 7);
  return { v1, q, horizon, estimate: est };
}

/** Стоимость целиком после n-го первого числа от покупки, в копейках (дробное). */
export function valueAt(curve: AssetCurve, n: number): number {
  return n <= 0 || curve.q === null ? curve.v1 : curve.v1 * curve.q ** n;
}

/** Доля на дату: до событий этого дня (strict) или после них. */
export function shareAt(plan: AssetPlan, date: string, strict = false): number {
  let s = 0;
  for (const e of plan.shares) if (strict ? e.date < date : e.date <= date) s = e.share;
  return s;
}

export function isDerived(plan: AssetPlan, t: Txn): boolean {
  return t.account === plan.account.id && (t.type === 'expense' || t.type === 'income') && plan.categories.has(t.category);
}

/** Строки, которые двигают деньги на счёт имущества и с него: покупка, выкуп, продажа. */
export function ownRows(m: Model, plan: AssetPlan): { t: Txn; delta: number }[] {
  const id = plan.account.id;
  return m.txns
    .filter((t) => (t.account === id || t.toAccount === id) && !isDerived(plan, t))
    .map((t) => ({ t, delta: (t.account === id ? t.amount - t.fee : 0) + (t.toAccount === id ? t.toAmount : 0) }));
}

const pct = (s: number) => `${Math.round(s * 1000) / 10}%`;
const days = (a: string, b: string) => Math.abs(dateFromIso(a).getTime() - dateFromIso(b).getTime());

/** Какие строки потери стоимости должны стоять при этой кривой. */
export function derivedRows(m: Model, plan: AssetPlan, curve: AssetCurve): DerivedRow[] {
  const cur = plan.account.currency;
  const money = (c: number) => formatMoney(c, cur);
  const out: DerivedRow[] = [];
  const buyMonth = plan.buyDate.slice(0, 7);

  // Деньги, пришедшие на счёт, относятся к ближайшему по дате событию доли: покупке или выкупу.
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
  return out.sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : 1));
}

export interface DerivedDiff {
  rows: Row[];
  added: number;
  changed: number;
  removed: number;
}

/** Сравнить нужные строки с теми, что лежат в данных. Совпавшие по дате и времени сохраняют свой id. */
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
      counterparty: old?.counterparty ?? '',
      note: d.note,
      tags,
    };
    return row;
  });
  removed += have.size;
  return { rows, added, changed, removed };
}
