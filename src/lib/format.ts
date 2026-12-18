// Суммы храним в копейках (целые числа), в файлах они записаны строкой с двумя знаками.

export function parseCents(s: string): number {
  if (!s) return 0;
  const neg = s.startsWith('-');
  const t = neg || s.startsWith('+') ? s.slice(1) : s;
  const [int, frac = ''] = t.split('.');
  const c = Number(int) * 100 + Number((frac + '00').slice(0, 2));
  return neg ? -c : c;
}

export function centsToStr(c: number): string {
  const a = Math.abs(c);
  return (c < 0 ? '-' : '') + Math.floor(a / 100) + '.' + String(a % 100).padStart(2, '0');
}

/** Сумма, которую ввёл человек: «20», «20,5», «1 200.50». Возвращает копейки или null. */
export function parseUserAmount(s: string): number | null {
  const t = s.replace(/[\s  ']/g, '').replace(',', '.');
  if (!/^\d+(\.\d{0,2})?$/.test(t)) return null;
  const [int, frac = ''] = t.split('.');
  return Number(int) * 100 + Number((frac + '00').slice(0, 2));
}

/** То же, но с минусом впереди (обычным или «−»): остаток кредитки, долг. Пустая строка — null. */
export function parseSignedAmount(s: string): number | null {
  const t = s.trim();
  const neg = t.startsWith('-') || t.startsWith('−');
  const c = parseUserAmount(neg ? t.slice(1) : t);
  return c !== null && neg ? -c : c;
}

export function centsToInput(c: number): string {
  const a = Math.abs(c);
  const frac = a % 100;
  return String(Math.floor(a / 100)) + (frac ? '.' + String(frac).padStart(2, '0') : '');
}

const pluralRules = new Intl.PluralRules('ru');

/** Число со словом в нужной форме: plural(3, 'операция', 'операции', 'операций') → «3 операции». */
export function plural(n: number, one: string, few: string, many: string): string {
  const form = pluralRules.select(n);
  return `${n} ${form === 'one' ? one : form === 'few' ? few : many}`;
}

const SYMBOLS: Record<string, string> = { UAH: '₴', EUR: '€', USD: '$', GBP: '£', PLN: 'zł', CZK: 'Kč' };

export function currencySymbol(code: string): string {
  return SYMBOLS[code] ?? code;
}

const NNBSP = ' ';

function groupInt(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, NNBSP);
}

export interface MoneyOptions {
  /** Показывать «+» у положительных. */
  plus?: boolean;
  /** Убирать копейки: всегда или если их нет. */
  cents?: 'always' | 'auto' | 'never';
  symbol?: boolean;
}

export function formatMoney(c: number, currency: string, o: MoneyOptions = {}): string {
  const mode = o.cents ?? 'always';
  // Средние и прогнозы бывают в дробных копейках: сначала округляем до того, что будет видно.
  let a = Math.round(Math.abs(c));
  const whole = mode === 'never' || (mode === 'auto' && a % 100 === 0);
  if (whole) a = Math.round(a / 100) * 100;
  const s = whole ? groupInt(a / 100) : groupInt(Math.floor(a / 100)) + '.' + String(a % 100).padStart(2, '0');
  // Сумма, которая округлилась до нуля, — без знака: «0 €», а не «−0 €».
  const sign = a === 0 ? '' : c < 0 ? '−' : o.plus && c > 0 ? '+' : '';
  return sign + s + (o.symbol === false ? '' : ' ' + currencySymbol(currency));
}

// Даты и время — местные, как в README: берём часы устройства, без UTC.

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function localDate(d = new Date()): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function localTime(d = new Date()): string {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function dateFromIso(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s: string, days: number): string {
  const d = dateFromIso(s);
  d.setDate(d.getDate() + days);
  return localDate(d);
}

const dayFmt = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long' });
const dayYearFmt = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', year: 'numeric' });
const weekdayFmt = new Intl.DateTimeFormat('ru', { weekday: 'short' });
const monthFmt = new Intl.DateTimeFormat('ru', { month: 'long' });
const monthShortFmt = new Intl.DateTimeFormat('ru', { month: 'short' });

export function formatDay(s: string): string {
  const today = localDate();
  if (s === today) return 'Сегодня';
  if (s === addDays(today, -1)) return 'Вчера';
  const d = dateFromIso(s);
  const sameYear = s.slice(0, 4) === today.slice(0, 4);
  return (sameYear ? dayFmt : dayYearFmt).format(d).replace(' г.', '') + ', ' + weekdayFmt.format(d);
}

export function formatDateShort(s: string): string {
  const d = dateFromIso(s);
  const sameYear = s.slice(0, 4) === localDate().slice(0, 4);
  return (sameYear ? dayFmt : dayYearFmt).format(d).replace(' г.', '');
}

/** «Декабрь 2026» по ключу месяца «2026-12». */
export function formatMonth(key: string, withYear = true): string {
  const [y, m] = key.split('-').map(Number);
  const name = monthFmt.format(new Date(y, m - 1, 1));
  const cap = name[0].toUpperCase() + name.slice(1);
  return withYear ? `${cap} ${y}` : cap;
}

/** n месяцев с start: «ноябрь – декабрь 2026», «ноябрь 2026 – апрель 2027»; short — «нояб – дек 2026». */
export function formatMonthSpan(start: string, n: number, short = false): string {
  const end = shiftMonth(start, n - 1);
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  const f = (k: string, withYear: boolean) =>
    short ? formatMonthShort(k) + (withYear ? ' ' + k.slice(0, 4) : '') : formatMonth(k, withYear).toLowerCase();
  return `${f(start, !sameYear)} – ${f(end, true)}`;
}

export function formatMonthShort(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return monthShortFmt.format(new Date(y, m - 1, 1)).replace('.', '');
}

export function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

/** Сколько месяцев от a до b («2026-11» → «2027-02» = 3). */
export function monthsBetween(a: string, b: string): number {
  const [ya, ma] = a.split('-').map(Number);
  const [yb, mb] = b.split('-').map(Number);
  return (yb - ya) * 12 + (mb - ma);
}

/** Месяцы от from до to включительно. */
export function monthList(from: string, to: string): string[] {
  const out: string[] = [];
  for (let k = from; k <= to; k = shiftMonth(k, 1)) out.push(k);
  return out;
}
