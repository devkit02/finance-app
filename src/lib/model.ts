// The data model built from the CSV files of the data repository. The format is described in its README.
// Account, category and tag names come only from the data; the code has none of them.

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

/** Free money: bank, cash, envelopes. Only these count in «Всего на счетах». */
export function isMoneyAccount(a: Account): boolean {
  return !isHolding(a) && a.kind !== 'debt';
}

/** The screen an account opens: its own for an asset or an investment account, else its transactions. */
export function accountRoute(a: Account): { path: string; params: Record<string, string> } {
  if (a.kind === 'asset') return { path: '/asset', params: { id: a.id } };
  if (a.kind === 'investment') return { path: '/invest', params: { id: a.id } };
  return { path: '/ops', params: { account: a.id } };
}

/** Investments and assets: the broker account and things. They count in net worth, not in «Всего на счетах». */
export function isHolding(a: Account): boolean {
  return a.kind === 'investment' || a.kind === 'asset';
}
export type TxnType = 'expense' | 'income' | 'transfer' | 'opening';
/** Expense, income or transfer: what is entered by hand. An opening balance is set together with a new account. */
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

/** Taxes on income: analytics and capital subtract them from income rather than count them as spending. In the data they are expenses. */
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
  /** Icon name from the icon column; empty means no icon. */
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
  /** Id of the purchase this refunds (the refund_of column); empty when it is not a refund for a particular purchase. */
  refundOf: string;
  /** The month the transaction is for («2026-10»): the period column; for a refund, the purchase's month; else the payrollMonth rule.
   *  For a payment over several months, the first of them. */
  month: string;
  /** How many months the transaction covers, starting with month: the months column; for a refund, as its purchase; else 1. */
  span: number;
  /** The date for analytics: date itself if it falls in month, else month's last (or first) day. */
  adate: string;
  row: Row;
  /** The change is not sent to the repository yet. */
  pending: boolean;
  /** A date after today: e.g. an asset's loss of value for a future month. */
  future: boolean;
  /** Position in the overall chronology. */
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

/** A row of assets.csv: an event the asset's value is calculated from. */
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
  /** All transactions, oldest first: the real rows, used for balances and the transactions list. */
  txns: Txn[];
  /** Transactions for analytics, capital and the projection: a payment over several months is replaced by parts,
   *  one per month, each with its own amount, month and adate. The rest are the same objects as in txns. */
  atxns: Txn[];
  txnById: Map<string, Txn>;
  /** Refunds for a purchase by its id, oldest first. */
  refunds: Map<string, Txn[]>;
  /** Balances as of today: transactions with future dates don't count. */
  balances: Map<string, number>;
  txnHeader: string[];
  assetEvents: AssetEvent[];
  /** Market value estimates of investment accounts by account id, oldest first. */
  estimates: Map<string, Estimate[]>;
  /** The earliest date for analytics (adate): a salary can belong to a month before the first record. */
  firstDate: string;
  /** Rows of projection.csv as they are; lib/projection parses them. */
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

/** Parse a file with memoization: the same text is not parsed twice. */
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
  // The files are already in order, but sorting guards against manual edits out of order.
  txns.sort((a, b) => (a.date === b.date ? (a.time < b.time ? -1 : a.time > b.time ? 1 : 0) : a.date < b.date ? -1 : 1));
  txns.forEach((t, i) => (t.seq = i));
  const txnById = new Map(txns.map((t) => [t.id, t]));
  const ownPeriod = (t: Txn) => /^\d{4}-\d{2}$/.test(t.row.period ?? '');
  const ownSpan = (t: Txn) => (t.type === 'expense' || t.type === 'income' ? spanOf(t.row.months) : 1);
  for (const t of txns) {
    t.month = ownPeriod(t) ? t.row.period : payrollMonth(t.date, t.type, t.category);
    t.span = ownSpan(t);
  }
  // A refund counts in the purchase's months: as if the purchase had cost less.
  // A refund's own period or months take precedence.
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

/** The number of months from the months column: an integer from 2 to 120, else 1. */
export function spanOf(s: string | undefined): number {
  const n = Number(s);
  return Number.isInteger(n) && n > 1 && n <= 120 ? n : 1;
}

/** An amount split evenly into n parts in whole cents: the extra cents go to the first parts. */
function splitCents(cents: number, n: number): number[] {
  const base = Math.trunc(cents / n);
  const rest = cents - base * n;
  return Array.from({ length: n }, (_, k) => base + (k < Math.abs(rest) ? Math.sign(rest) : 0));
}

/** The purchase this refunds: only a positive expense for a negative one. A link to anything else is ignored. */
function refundTarget(t: Txn, byId: Map<string, Txn>): Txn | undefined {
  if (!t.refundOf || t.type !== 'expense' || t.amount <= 0) return undefined;
  const p = byId.get(t.refundOf);
  return p && p.type === 'expense' && p.amount < 0 ? p : undefined;
}

/** How much was refunded for a purchase, by the currencies of the accounts the money came to. */
export function refundedByCurrency(m: Model, purchase: Txn): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of m.refunds.get(purchase.id) ?? []) {
    const cur = m.accountById.get(r.account)?.currency ?? '';
    out.set(cur, (out.get(cur) ?? 0) + r.amount);
  }
  return out;
}

/** Salary. Like taxes, the app counts it for the month it was earned in. */
export const SALARY_CATEGORY = 'salary';

/** The month a transaction is for when period is empty. Salary and taxes that came before the 15th are
 *  for the previous month: the main part of the salary is paid early the next month, the advance in the second half of its own. */
export function payrollMonth(date: string, type: string, category: string): string {
  const own = date.slice(0, 7);
  return isPayroll(type, category) && Number(date.slice(8, 10)) <= 15 ? shiftMonth(own, -1) : own;
}

/** Salary or tax: a transaction that has a month it is «for». */
export function isPayroll(type: string, category: string): boolean {
  return (
    (type === 'income' && (category === SALARY_CATEGORY || category.startsWith(SALARY_CATEGORY + '.'))) ||
    (type === 'expense' && isTaxCategory(category))
  );
}

/** date if it falls in month; else month's last day (month is earlier) or first day (month is later). */
function dateInMonth(date: string, month: string): string {
  const own = date.slice(0, 7);
  if (own === month) return date;
  return own > month ? addDays(shiftMonth(month, 1) + '-01', -1) : month + '-01';
}

/** Leaf categories, the ones transactions can be recorded in. */
export function isLeaf(c: Category): boolean {
  return c.children.length === 0;
}

/** A category's path for display: «Еда → Продукты». */
export function categoryLabel(m: Model, id: string, sep = ' → '): string {
  const c = m.categoryById.get(id);
  if (!c) return id;
  const p = c.parentId ? m.categoryById.get(c.parentId) : undefined;
  return p ? p.name + sep + c.name : c.name;
}

/** The top category (group) of a leaf. */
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
