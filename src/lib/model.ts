// Модель данных из CSV-файлов репозитория с данными. Формат описан в его README.
// Названия счетов, категорий и тегов приходят только из данных, в коде их нет.

import { readTable, type Row, type Table } from './csv';
import { addDays, parseCents, shiftMonth } from './format';

export type Files = Record<string, string>;

export const ACCOUNTS_PATH = 'accounts.csv';
export const CATEGORIES_PATH = 'categories.csv';
export const TAGS_PATH = 'tags.csv';
export const ASSETS_PATH = 'assets.csv';
export const PROJECTION_PATH = 'projection.csv';
export const BUDGETS_PATH = 'budgets.csv';
export const TXN_DIR = 'transactions/';
export const TXN_COLUMNS = [
  'id', 'date', 'time', 'type', 'account', 'amount', 'category',
  'to_account', 'to_amount', 'fee', 'counterparty', 'note', 'tags', 'period', 'months', 'refund_of',
];

export function isDataPath(path: string): boolean {
  return (
    path === ACCOUNTS_PATH ||
    path === CATEGORIES_PATH ||
    path === TAGS_PATH ||
    path === ASSETS_PATH ||
    path === PROJECTION_PATH ||
    path === BUDGETS_PATH ||
    isTxnPath(path)
  );
}

export function isTxnPath(path: string): boolean {
  return /^transactions\/\d{4}\.csv$/.test(path);
}

export function txnPath(date: string): string {
  return `${TXN_DIR}${date.slice(0, 4)}.csv`;
}

export type AccountKind = 'bank' | 'cash' | 'savings' | 'investment' | 'debt' | 'asset' | string;

/** Свободные деньги: банк, наличные, конверты. Только они входят во «Всего на счетах». */
export function isMoneyAccount(a: Account): boolean {
  return !isHolding(a) && a.kind !== 'debt';
}

/** The screen an account opens: its own for an asset or an investment account, else its transactions. */
export function accountRoute(a: Account): { path: string; params: Record<string, string> } {
  if (a.kind === 'asset') return { path: '/asset', params: { id: a.id } };
  if (a.kind === 'investment') return { path: '/invest', params: { id: a.id } };
  return { path: '/ops', params: { account: a.id } };
}

/** Вложения и имущество: брокерский счёт и вещи. В капитал входят, во «Всего на счетах» — нет. */
export function isHolding(a: Account): boolean {
  return a.kind === 'investment' || a.kind === 'asset';
}
export type TxnType = 'expense' | 'income' | 'transfer' | 'opening';
/** Расход, доход или перевод: то, что вводят руками. Начальный остаток ставится вместе с новым счётом. */
export type FlowType = Exclude<TxnType, 'opening'>;

export interface Account {
  id: string;
  name: string;
  currency: string;
  kind: AccountKind;
  archived: boolean;
  note: string;
  index: number;
}

/** Налоги с дохода: в аналитике и на капитале вычитаются из доходов, а не считаются тратами. В данных это расходы. */
export const TAX_CATEGORY = 'taxes';
export function isTaxCategory(id: string): boolean {
  return id === TAX_CATEGORY || id.startsWith(TAX_CATEGORY + '.');
}

export interface Category {
  id: string;
  name: string;
  type: 'expense' | 'income';
  archived: boolean;
  rule: string;
  /** Имя иконки из колонки icon, пусто — без иконки. */
  icon: string;
  parentId: string | null;
  children: string[];
  index: number;
}

export interface Tag {
  id: string;
  name: string;
  archived: boolean;
  description: string;
}

export interface Txn {
  id: string;
  date: string;
  time: string;
  type: TxnType;
  account: string;
  amount: number;
  category: string;
  toAccount: string;
  toAmount: number;
  /** Transfers only: the fee in the account's currency, ≥ 0. Taken from the account on top of amount and counted
   *  as an expense in category. */
  fee: number;
  counterparty: string;
  note: string;
  tags: string[];
  /** Id покупки, за которую этот возврат (колонка refund_of); пусто — не возврат за конкретную покупку. */
  refundOf: string;
  /** Месяц, за который операция («2026-10»): колонка period; у возврата за покупку — месяц покупки; иначе правило payrollMonth.
   *  У оплаты на несколько месяцев — первый из них. */
  month: string;
  /** На сколько месяцев операция, начиная с month: колонка months; у возврата за покупку — как у покупки; иначе 1. */
  span: number;
  /** Дата для аналитики: сама date, если она в month, иначе последний (или первый) день month. */
  adate: string;
  row: Row;
  /** Изменение ещё не отправлено в репозиторий. */
  pending: boolean;
  /** Дата позже сегодняшней: например, потеря стоимости имущества за будущий месяц. */
  future: boolean;
  /** Порядковый номер в общей хронологии. */
  seq: number;
}

/** A market value estimate of an investment account: an estimate row of assets.csv, usually in USD, with the
 *  account balance at the end of that day, that is what had been put in by then. */
export interface Estimate {
  date: string;
  value: number;
  currency: string;
  balance: number;
}

/** Строка assets.csv: событие, по которому считается стоимость имущества. */
export interface AssetEvent {
  account: string;
  date: string;
  event: string;
  value: string;
  /** Currency of value when it differs from the account's; empty means the account currency. */
  currency: string;
  category: string;
  /** For buy: tags the app puts on the rows it writes for this asset. */
  tags: string[];
  note: string;
}

export interface Model {
  accounts: Account[];
  accountById: Map<string, Account>;
  categories: Category[];
  categoryById: Map<string, Category>;
  tags: Tag[];
  tagById: Map<string, Tag>;
  /** Все транзакции от старых к новым: настоящие строки, по ним балансы и список транзакций. */
  txns: Txn[];
  /** Транзакции для аналитики, капитала и прогноза: оплата на несколько месяцев заменена частями,
   *  по одной на месяц, у каждой своя сумма, month и adate. Остальные — те же объекты, что в txns. */
  atxns: Txn[];
  txnById: Map<string, Txn>;
  /** Возвраты за покупку по её id, от старых к новым. */
  refunds: Map<string, Txn[]>;
  /** Балансы на сегодня: операции будущих дат не учитываются. */
  balances: Map<string, number>;
  txnHeader: string[];
  assetEvents: AssetEvent[];
  /** Market value estimates of investment accounts by account id, oldest first. */
  estimates: Map<string, Estimate[]>;
  /** Самая ранняя дата для аналитики (adate): зарплата может относиться к месяцу раньше первой записи. */
  firstDate: string;
  /** Строки projection.csv как есть; разбирает их lib/projection. */
  projectionRows: Row[];
  /** Monthly budgets from budgets.csv, in file order. */
  budgets: Budget[];
}

/** A monthly budget of an expense category (or of a parent with all its children). */
export interface Budget {
  category: string;
  /** Per month, cents of currency, ≥ 0. */
  amount: number;
  currency: string;
  note: string;
}

const tableCache = new Map<string, { text: string; table: Table }>();

/** Разбор файла с запоминанием: один и тот же текст не разбирается повторно. */
export function table(path: string, text: string): Table {
  const hit = tableCache.get(path);
  if (hit && hit.text === text) return hit.table;
  const t = readTable(text);
  tableCache.set(path, { text, table: t });
  return t;
}

export function txnPaths(files: Files): string[] {
  return Object.keys(files).filter(isTxnPath).sort();
}

export function buildModel(files: Files, pendingIds: Set<string>, today: string): Model {
  const accounts: Account[] = [];
  if (files[ACCOUNTS_PATH]) {
    table(ACCOUNTS_PATH, files[ACCOUNTS_PATH]).rows.forEach(({ values: r }, index) => {
      accounts.push({
        id: r.id,
        name: r.name,
        currency: r.currency,
        kind: r.kind,
        archived: r.status === 'archived',
        note: r.note,
        index,
      });
    });
  }
  const categories: Category[] = [];
  const categoryById = new Map<string, Category>();
  if (files[CATEGORIES_PATH]) {
    table(CATEGORIES_PATH, files[CATEGORIES_PATH]).rows.forEach(({ values: r }, index) => {
      const dot = r.id.lastIndexOf('.');
      const c: Category = {
        id: r.id,
        name: r.name,
        type: r.type === 'income' ? 'income' : 'expense',
        archived: r.status === 'archived',
        rule: r.rule,
        icon: r.icon ?? '',
        parentId: dot > 0 ? r.id.slice(0, dot) : null,
        children: [],
        index,
      };
      categories.push(c);
      categoryById.set(c.id, c);
    });
    for (const c of categories) {
      if (c.parentId) categoryById.get(c.parentId)?.children.push(c.id);
    }
  }
  const tags: Tag[] = [];
  if (files[TAGS_PATH]) {
    for (const { values: r } of table(TAGS_PATH, files[TAGS_PATH]).rows) {
      tags.push({ id: r.id, name: r.name, archived: r.status === 'archived', description: r.description });
    }
  }

  const assetEvents: AssetEvent[] = [];
  if (files[ASSETS_PATH]) {
    for (const { values: r } of table(ASSETS_PATH, files[ASSETS_PATH]).rows) {
      assetEvents.push({
        account: r.account,
        date: r.date,
        event: r.event,
        value: r.value,
        currency: r.currency ?? '',
        category: r.category ?? '',
        tags: r.tags ? r.tags.split(';').filter(Boolean) : [],
        note: r.note ?? '',
      });
    }
  }

  const txns: Txn[] = [];
  let txnHeader = TXN_COLUMNS;
  for (const path of txnPaths(files)) {
    const t = table(path, files[path]);
    if (t.header.length) txnHeader = t.header;
    for (const { values: r } of t.rows) {
      txns.push({
        id: r.id,
        date: r.date,
        time: r.time,
        type: r.type as TxnType,
        account: r.account,
        amount: parseCents(r.amount),
        category: r.category,
        toAccount: r.to_account,
        toAmount: parseCents(r.to_amount),
        fee: r.type === 'transfer' ? Math.abs(parseCents(r.fee ?? '')) : 0,
        counterparty: r.counterparty,
        note: r.note,
        tags: r.tags ? r.tags.split(';').filter(Boolean) : [],
        refundOf: r.refund_of ?? '',
        month: '',
        span: 1,
        adate: '',
        row: r,
        pending: pendingIds.has(r.id),
        future: r.date > today,
        seq: 0,
      });
    }
  }
  // Файлы уже упорядочены, но сортировка страхует от ручных правок не по порядку.
  txns.sort((a, b) => (a.date === b.date ? (a.time < b.time ? -1 : a.time > b.time ? 1 : 0) : a.date < b.date ? -1 : 1));
  txns.forEach((t, i) => (t.seq = i));
  const txnById = new Map(txns.map((t) => [t.id, t]));
  const ownPeriod = (t: Txn) => /^\d{4}-\d{2}$/.test(t.row.period ?? '');
  const ownSpan = (t: Txn) => (t.type === 'expense' || t.type === 'income' ? spanOf(t.row.months) : 1);
  for (const t of txns) {
    t.month = ownPeriod(t) ? t.row.period : payrollMonth(t.date, t.type, t.category);
    t.span = ownSpan(t);
  }
  // Возврат за покупку считается в месяцах покупки: покупка как будто стоила меньше.
  // Свои period или months у возврата важнее.
  const refunds = new Map<string, Txn[]>();
  for (const t of txns) {
    const p = refundTarget(t, txnById);
    if (!p) continue;
    const list = refunds.get(p.id);
    if (list) list.push(t);
    else refunds.set(p.id, [t]);
    if (!ownPeriod(t) && !t.row.months) {
      t.month = p.month;
      t.span = p.span;
    }
  }
  let firstDate = '';
  const atxns: Txn[] = [];
  for (const t of txns) {
    t.adate = dateInMonth(t.date, t.month);
    if (!firstDate || t.adate < firstDate) firstDate = t.adate;
    if (t.fee) atxns.push(feePart(t));
    if (t.span === 1) atxns.push(t);
    else
      splitCents(t.amount, t.span).forEach((amount, k) => {
        const month = shiftMonth(t.month, k);
        atxns.push({ ...t, amount, month, adate: dateInMonth(t.date, month), span: 1 });
      });
  }

  const balances = new Map<string, number>();
  for (const a of accounts) balances.set(a.id, 0);
  for (const t of txns) {
    if (t.future) continue;
    balances.set(t.account, (balances.get(t.account) ?? 0) + t.amount - t.fee);
    if (t.toAccount) balances.set(t.toAccount, (balances.get(t.toAccount) ?? 0) + t.toAmount);
  }

  const estimates = new Map<string, Estimate[]>();
  for (const a of accounts) {
    if (a.kind !== 'investment') continue;
    const list = assetEvents
      .filter((e) => e.account === a.id && e.event === 'estimate' && e.value)
      .sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0))
      .map((e) => {
        let balance = 0;
        for (const t of txns) {
          if (t.date > e.date) break;
          if (t.account === a.id) balance += t.amount - t.fee;
          if (t.toAccount === a.id) balance += t.toAmount;
        }
        return { date: e.date, value: parseCents(e.value), currency: e.currency || a.currency, balance };
      });
    if (list.length) estimates.set(a.id, list);
  }

  return {
    accounts,
    accountById: new Map(accounts.map((a) => [a.id, a])),
    categories,
    categoryById,
    tags,
    tagById: new Map(tags.map((t) => [t.id, t])),
    txns,
    atxns,
    txnById,
    refunds,
    balances,
    txnHeader,
    assetEvents,
    estimates,
    firstDate,
    projectionRows: files[PROJECTION_PATH] ? table(PROJECTION_PATH, files[PROJECTION_PATH]).rows.map((r) => r.values) : [],
    budgets: files[BUDGETS_PATH]
      ? table(BUDGETS_PATH, files[BUDGETS_PATH])
          .rows.map(({ values: r }) => ({ category: r.category ?? '', amount: Math.abs(parseCents(r.amount ?? '')), currency: r.currency ?? '', note: r.note ?? '' }))
          .filter((b) => b.category && b.currency)
      : [],
  };
}

export const FEE_CATEGORY = 'fees';

/** The last estimate of an investment account on or before date. */
export function lastEstimate(m: Model, id: string, date: string): Estimate | undefined {
  const list = m.estimates.get(id);
  if (!list) return undefined;
  for (let k = list.length - 1; k >= 0; k--) if (list[k].date <= date) return list[k];
  return undefined;
}

/**
 * What an account is worth at date, given its balance then, converted by convert(cents, currency).
 * An investment account with an estimate: the last estimate plus the money moved in or out after it.
 * Any other account: its balance.
 */
export function accountValue(
  m: Model,
  a: Account,
  balance: number,
  date: string,
  convert: (cents: number, currency: string) => number | null,
): number | null {
  const est = lastEstimate(m, a.id, date);
  if (!est) return convert(balance, a.currency);
  const v = convert(est.value, est.currency);
  const moved = convert(balance - est.balance, a.currency);
  return v == null || moved == null ? null : v + moved;
}

/** The fee of a transfer as an expense for analytics: same id, so a tap opens the transfer. */
export function feePart(t: Txn): Txn {
  return { ...t, type: 'expense', amount: -t.fee, category: t.category || FEE_CATEGORY, toAccount: '', toAmount: 0, fee: 0, span: 1 };
}

/** Число месяцев из колонки months: целое от 2 до 120, иначе 1. */
export function spanOf(s: string | undefined): number {
  const n = Number(s);
  return Number.isInteger(n) && n > 1 && n <= 120 ? n : 1;
}

/** Сумма поровну на n частей в целых копейках: лишние копейки — в первые части. */
function splitCents(cents: number, n: number): number[] {
  const base = Math.trunc(cents / n);
  const rest = cents - base * n;
  return Array.from({ length: n }, (_, k) => base + (k < Math.abs(rest) ? Math.sign(rest) : 0));
}

/** Покупка, за которую этот возврат: только расход с плюсом за расход с минусом. Связь с чем-то другим не учитывается. */
function refundTarget(t: Txn, byId: Map<string, Txn>): Txn | undefined {
  if (!t.refundOf || t.type !== 'expense' || t.amount <= 0) return undefined;
  const p = byId.get(t.refundOf);
  return p && p.type === 'expense' && p.amount < 0 ? p : undefined;
}

/** Сколько вернули за покупку, по валютам счетов, куда пришли деньги. */
export function refundedByCurrency(m: Model, purchase: Txn): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of m.refunds.get(purchase.id) ?? []) {
    const cur = m.accountById.get(r.account)?.currency ?? '';
    out.set(cur, (out.get(cur) ?? 0) + r.amount);
  }
  return out;
}

/** Зарплата. Её, как и налоги, приложение считает за месяц, когда она заработана. */
export const SALARY_CATEGORY = 'salary';

/** Месяц, за который операция, если в period пусто. Зарплата и налоги, пришедшие до 15-го числа, —
 *  за прошлый месяц: основную часть зарплаты платят в начале следующего месяца, аванс — во второй половине своего. */
export function payrollMonth(date: string, type: string, category: string): string {
  const own = date.slice(0, 7);
  return isPayroll(type, category) && Number(date.slice(8, 10)) <= 15 ? shiftMonth(own, -1) : own;
}

/** Зарплата или налог: операция, у которой есть месяц «за который». */
export function isPayroll(type: string, category: string): boolean {
  return (
    (type === 'income' && (category === SALARY_CATEGORY || category.startsWith(SALARY_CATEGORY + '.'))) ||
    (type === 'expense' && isTaxCategory(category))
  );
}

/** date, если она в месяце month; иначе последний день month (month раньше) или первый (month позже). */
function dateInMonth(date: string, month: string): string {
  const own = date.slice(0, 7);
  if (own === month) return date;
  return own > month ? addDays(shiftMonth(month, 1) + '-01', -1) : month + '-01';
}

/** Конечные категории, куда можно записывать. */
export function isLeaf(c: Category): boolean {
  return c.children.length === 0;
}

/** Путь категории для показа: «Еда → Продукты». */
export function categoryLabel(m: Model, id: string, sep = ' → '): string {
  const c = m.categoryById.get(id);
  if (!c) return id;
  const p = c.parentId ? m.categoryById.get(c.parentId) : undefined;
  return p ? p.name + sep + c.name : c.name;
}

/** Верхняя категория (группа) для конечной. */
export function topCategory(m: Model, id: string): Category | undefined {
  let c = m.categoryById.get(id);
  while (c?.parentId) {
    const p = m.categoryById.get(c.parentId);
    if (!p) break;
    c = p;
  }
  return c;
}

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';

export function newTxnId(taken: (id: string) => boolean): string {
  for (;;) {
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    let id = '';
    for (const b of bytes) id += ID_ALPHABET[b & 31];
    if (!taken(id)) return id;
  }
}
