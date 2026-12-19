// The transactions list filter. It lives in the address parameters (#/ops?account=…&category=…), so links
// from accounts and analytics open an already filtered list, and «Назад» returns the previous one.
// Several values of one field are comma-separated and combined with «or», different fields with «and».

import { addDays, currencySymbol, formatDateShort, formatMonth, localDate, parseUserAmount, shiftMonth } from './format';
import { categoryLabel, type FlowType, type Model, type Txn } from './model';

export const FLOW_TYPES: FlowType[] = ['expense', 'income', 'transfer'];

export interface Filter {
  types: FlowType[];
  accounts: string[];
  currencies: string[];
  categories: string[];
  tags: string[];
  /** Dates YYYY-MM-DD, inclusive; an empty string means no bound. */
  from: string;
  to: string;
  /** The absolute amount, as typed. */
  min: string;
  max: string;
  /** A substring of the description or «С кем». */
  q: string;
}

export function emptyFilter(): Filter {
  return { types: [], accounts: [], currencies: [], categories: [], tags: [], from: '', to: '', min: '', max: '', q: '' };
}

const list = (s: string | undefined) => (s ? s.split(',').filter(Boolean) : []);

/** Category id is c itself or one of its subcategories. */
export const inCategory = (id: string, c: string) => id === c || id.startsWith(c + '.');

/** Adds a category to the picked list: a group replaces its subcategories, a subcategory inside a picked group is not needed. */
export function addCategory(list: string[], id: string): string[] {
  if (list.some((c) => inCategory(id, c))) return list;
  return [...list.filter((c) => !inCategory(c, id)), id];
}

export function monthRange(month: string): { from: string; to: string } {
  return { from: month + '-01', to: addDays(shiftMonth(month, 1) + '-01', -1) };
}

/** An analytics period («2026-12» or «2026») as date bounds. */
function periodRange(key: string): { from: string; to: string } {
  if (/^\d{4}-\d{2}$/.test(key)) return monthRange(key);
  if (/^\d{4}$/.test(key)) return { from: key + '-01-01', to: key + '-12-31' };
  return { from: '', to: '' };
}

export function parseFilter(p: Record<string, string>): Filter {
  const range = periodRange(p.period ?? '');
  return {
    types: list(p.type).filter((t): t is FlowType => (FLOW_TYPES as string[]).includes(t)),
    accounts: list(p.account),
    currencies: list(p.cur),
    categories: list(p.category),
    tags: list(p.tag),
    from: p.from ?? range.from,
    to: p.to ?? range.to,
    min: p.min ?? '',
    max: p.max ?? '',
    q: p.q ?? '',
  };
}

export function filterParams(f: Filter): Record<string, string | undefined> {
  const join = (a: string[]) => (a.length ? a.join(',') : undefined);
  return {
    account: join(f.accounts),
    type: join(f.types),
    category: join(f.categories),
    cur: join(f.currencies),
    tag: join(f.tags),
    from: f.from || undefined,
    to: f.to || undefined,
    min: f.min.trim() || undefined,
    max: f.max.trim() || undefined,
    q: f.q.trim() || undefined,
  };
}

const norm = (s: string) => s.toLowerCase().replaceAll('ё', 'е');

/** Check a transaction. A transfer has two sides: account, currency and amount must match on one of them. */
export function matcher(m: Model, f: Filter): (t: Txn) => boolean {
  const types = new Set<string>(f.types);
  const accounts = new Set(f.accounts);
  const curs = new Set(f.currencies);
  const min = parseUserAmount(f.min);
  const max = parseUserAmount(f.max);
  const q = norm(f.q.trim());
  const currencyOf = (id: string) => m.accountById.get(id)?.currency ?? '';
  const sideOk = (acc: string, cents: number) => {
    if (accounts.size && !accounts.has(acc)) return false;
    if (curs.size && !curs.has(currencyOf(acc))) return false;
    const v = Math.abs(cents);
    return (min === null || v >= min) && (max === null || v <= max);
  };
  return (t) => {
    if (types.size && !types.has(t.type)) return false;
    if (f.from && t.date < f.from) return false;
    if (f.to && t.date > f.to) return false;
    if (f.categories.length && !f.categories.some((c) => inCategory(t.category, c))) return false;
    if (f.tags.length && !f.tags.some((x) => t.tags.includes(x))) return false;
    if (q && !norm(t.note + ' ' + t.counterparty).includes(q)) return false;
    return sideOk(t.account, t.amount) || (!!t.toAccount && sideOk(t.toAccount, t.toAmount));
  };
}

export function periodLabel(from: string, to: string): string {
  if (from && to) {
    const month = from.slice(0, 7);
    const mr = monthRange(month);
    if (from === mr.from && to === mr.to) return formatMonth(month);
    const year = from.slice(0, 4);
    if (from === year + '-01-01' && to === year + '-12-31') return year;
    if (from === to) return formatDateShort(from);
    return `${formatDateShort(from)} – ${formatDateShort(to)}`;
  }
  if (from) return 'с ' + formatDateShort(from);
  if (to) return 'по ' + formatDateShort(to);
  return '';
}

export interface FilterChip {
  key: string;
  label: string;
  type?: FlowType;
  /** The filter without this condition. */
  without: Filter;
}

export const TYPE_LABEL: Record<FlowType, string> = { expense: 'Расходы', income: 'Доходы', transfer: 'Переводы' };

export function filterChips(m: Model, f: Filter): FilterChip[] {
  const out: FilterChip[] = [];
  const drop = <K extends 'types' | 'accounts' | 'currencies' | 'categories' | 'tags'>(k: K, v: string): Filter => ({
    ...f,
    [k]: (f[k] as string[]).filter((x) => x !== v),
  });
  for (const t of f.types) out.push({ key: 't:' + t, label: TYPE_LABEL[t], type: t, without: drop('types', t) });
  for (const id of f.accounts) {
    const a = m.accountById.get(id);
    out.push({ key: 'a:' + id, label: a ? `${a.name} ${currencySymbol(a.currency)}` : id, without: drop('accounts', id) });
  }
  for (const c of f.currencies) out.push({ key: 'c:' + c, label: c, without: drop('currencies', c) });
  for (const id of f.categories) out.push({ key: 'k:' + id, label: categoryLabel(m, id), without: drop('categories', id) });
  for (const id of f.tags) out.push({ key: 'g:' + id, label: '#' + (m.tagById.get(id)?.name ?? id), without: drop('tags', id) });
  if (f.from || f.to) out.push({ key: 'period', label: periodLabel(f.from, f.to), without: { ...f, from: '', to: '' } });
  const min = f.min.trim();
  const max = f.max.trim();
  if (min || max) {
    const label = min && max ? `${min} – ${max}` : min ? `от ${min}` : `до ${max}`;
    out.push({ key: 'sum', label, without: { ...f, min: '', max: '' } });
  }
  if (f.q.trim()) out.push({ key: 'q', label: `«${f.q.trim()}»`, without: { ...f, q: '' } });
  return out;
}

/** Preset periods for a quick pick. */
export function periodPresets(): { label: string; from: string; to: string }[] {
  const today = localDate();
  const month = today.slice(0, 7);
  const year = Number(today.slice(0, 4));
  return [
    { label: 'Этот месяц', ...monthRange(month) },
    { label: 'Прошлый месяц', ...monthRange(shiftMonth(month, -1)) },
    { label: 'Этот год', from: `${year}-01-01`, to: `${year}-12-31` },
    { label: 'Прошлый год', from: `${year - 1}-01-01`, to: `${year - 1}-12-31` },
  ];
}
