// The queue keeps not copies of files but actions on rows by id. Before sending, an action
// is applied to the fresh version of the file, so other edits (by hand, by an AI, by a script) are not overwritten.
// Applying again is safe: adding an id that already exists, or deleting a missing
// row, changes nothing.

import { insertLine, removeRange, replaceRange, rowLine, type Row } from './csv';
import { ACCOUNTS_PATH, ASSETS_PATH, BUDGETS_PATH, TXN_COLUMNS, table, txnPath, txnPaths, type Files } from './model';

interface OpBase {
  opId: string;
  createdAt: number;
  /** Commit message. */
  message: string;
}

export type Op =
  | (OpBase & { kind: 'add'; row: Row })
  // Several new transactions in one commit: the parts of a split purchase.
  | (OpBase & { kind: 'addMany'; rows: Row[] })
  | (OpBase & { kind: 'edit'; id: string; changes: Row })
  | (OpBase & { kind: 'delete'; id: string })
  | (OpBase & { kind: 'reorderAccounts'; order: string[] })
  // A new account and its opening balance in one commit.
  | (OpBase & { kind: 'addAccount'; row: Row; opening?: Row })
  // An asset recalculation in one commit: loss of value rows are replaced as a whole, the estimate is written to assets.csv.
  | (OpBase & { kind: 'asset'; account: string; categories: string[]; rows: Row[]; estimate?: Row })
  // A market value estimate of an investment account: one row in assets.csv.
  | (OpBase & { kind: 'estimate'; row: Row })
  // A category's budget in budgets.csv: set (row) or removed (null).
  | (OpBase & { kind: 'budget'; category: string; row: Row | null })
  // Several budgets at once, in one commit: categories picked or dropped together.
  | (OpBase & { kind: 'budgets'; changes: { category: string; row: Row | null }[] });

/** An action as it is queued: the queue gives it an id and a time itself. */
export type NewOp = WithoutId<Op>;
type WithoutId<T> = T extends unknown ? Omit<T, 'opId' | 'createdAt'> : never;

export type ApplyResult =
  | { status: 'ok'; files: Files; changed: string[] }
  | { status: 'noop' }
  | { status: 'conflict'; reason: string };

function findTxn(files: Files, id: string): { path: string; start: number; end: number; values: Row } | null {
  for (const path of txnPaths(files)) {
    for (const r of table(path, files[path]).rows) {
      if (r.values.id === id) return { path, start: r.start, end: r.end, values: r.values };
    }
  }
  return null;
}

function headerFor(files: Files): string[] {
  for (const path of txnPaths(files).reverse()) {
    const h = table(path, files[path]).header;
    if (h.length) return h;
  }
  return TXN_COLUMNS;
}

const BUDGET_COLUMNS = ['category', 'amount', 'currency', 'note'];

/** Sets a category's row in budgets.csv, or removes it when row is null. */
function putBudget(text: string, category: string, row: Row | null): string {
  const t = table(BUDGETS_PATH, text);
  const same = t.rows.find((r) => r.values.category === category);
  if (!row) return same ? removeRange(text, same.start, same.end) : text;
  // The note says where the number came from; a new number keeps it unless the change brings its own.
  const line = rowLine(t.header.length ? t.header : BUDGET_COLUMNS, { ...(same?.values ?? {}), ...row });
  return same ? replaceRange(text, same.start, same.end, line) : insertLine(text, text.length, line);
}

/** Insert by date and time: after the last row that is not later than the new one. */
function insertSorted(text: string, path: string, header: string[], row: Row): string {
  if (!text) text = header.join(',') + '\n';
  const t = table(path, text);
  const key = row.date + ' ' + row.time;
  let offset = t.bodyStart;
  for (let i = t.rows.length - 1; i >= 0; i--) {
    const v = t.rows[i].values;
    if (v.date + ' ' + v.time <= key) {
      offset = t.rows[i].end;
      break;
    }
  }
  return insertLine(text, offset, rowLine(t.header.length ? t.header : header, row));
}

/** Writes an estimate row into assets.csv: replaces one of the same account and day, else goes after the account's last earlier row. */
function putEstimate(files: Files, e: Row): Files | null {
  const text = files[ASSETS_PATH];
  if (!text) return null;
  const t = table(ASSETS_PATH, text);
  const same = t.rows.find((r) => r.values.account === e.account && r.values.event === 'estimate' && r.values.date === e.date);
  const line = rowLine(t.header, e);
  let out: string;
  if (same) out = replaceRange(text, same.start, same.end, line);
  else {
    const last = [...t.rows].reverse().find((r) => r.values.account === e.account && r.values.date <= e.date);
    out = insertLine(text, last ? last.end : text.length, line);
  }
  return { ...files, [ASSETS_PATH]: out };
}

function finish(before: Files, after: Files): ApplyResult {
  const changed = Object.keys(after).filter((p) => after[p] !== before[p]);
  return changed.length ? { status: 'ok', files: after, changed } : { status: 'noop' };
}

export function applyOp(files: Files, op: Op): ApplyResult {
  switch (op.kind) {
    case 'add': {
      if (findTxn(files, op.row.id)) return { status: 'noop' };
      const path = txnPath(op.row.date);
      const out = { ...files, [path]: insertSorted(files[path] ?? '', path, headerFor(files), op.row) };
      return finish(files, out);
    }
    case 'addMany': {
      let cur = files;
      for (const row of op.rows) {
        const r = applyOp(cur, { opId: op.opId, createdAt: op.createdAt, message: op.message, kind: 'add', row });
        if (r.status === 'ok') cur = r.files;
      }
      return finish(files, cur);
    }
    case 'edit': {
      const found = findTxn(files, op.id);
      if (!found) return { status: 'conflict', reason: 'транзакция уже удалена в репозитории' };
      const merged: Row = { ...found.values, ...op.changes, id: op.id };
      const header = table(found.path, files[found.path]).header;
      const newPath = txnPath(merged.date);
      const moved = merged.date !== found.values.date || merged.time !== found.values.time;
      if (!moved) {
        const text = replaceRange(files[found.path], found.start, found.end, rowLine(header, merged));
        return finish(files, { ...files, [found.path]: text });
      }
      const out = { ...files, [found.path]: removeRange(files[found.path], found.start, found.end) };
      out[newPath] = insertSorted(out[newPath] ?? '', newPath, header, merged);
      return finish(files, out);
    }
    case 'delete': {
      const found = findTxn(files, op.id);
      if (!found) return { status: 'noop' };
      return finish(files, { ...files, [found.path]: removeRange(files[found.path], found.start, found.end) });
    }
    case 'reorderAccounts': {
      const text = files[ACCOUNTS_PATH];
      if (!text) return { status: 'conflict', reason: 'нет accounts.csv' };
      const t = table(ACCOUNTS_PATH, text);
      const rank = new Map(op.order.map((id, i) => [id, i]));
      const rows = t.rows.map((r, i) => ({ r, key: rank.has(r.values.id) ? rank.get(r.values.id)! : op.order.length + i }));
      rows.sort((a, b) => a.key - b.key);
      let out = text.slice(0, t.bodyStart);
      if (out && !out.endsWith('\n')) out += '\n';
      for (const { r } of rows) {
        const line = text.slice(r.start, r.end);
        out += line.endsWith('\n') ? line : line + '\n';
      }
      return finish(files, { ...files, [ACCOUNTS_PATH]: out });
    }
    case 'addAccount': {
      const text = files[ACCOUNTS_PATH];
      if (!text) return { status: 'conflict', reason: 'нет accounts.csv' };
      const t = table(ACCOUNTS_PATH, text);
      if (t.rows.some((r) => r.values.id === op.row.id)) return { status: 'noop' };
      // A new account goes after the last active one, before the archived ones.
      const lastActive = [...t.rows].reverse().find((r) => r.values.status !== 'archived');
      let cur: Files = { ...files, [ACCOUNTS_PATH]: insertLine(text, lastActive ? lastActive.end : t.bodyStart, rowLine(t.header, op.row)) };
      if (op.opening) {
        const r = applyOp(cur, { opId: op.opId, createdAt: op.createdAt, message: op.message, kind: 'add', row: op.opening });
        if (r.status === 'ok') cur = r.files;
      }
      return finish(files, cur);
    }
    case 'budget':
    case 'budgets': {
      const changes = op.kind === 'budget' ? [{ category: op.category, row: op.row }] : op.changes;
      let text = files[BUDGETS_PATH] || BUDGET_COLUMNS.join(',') + '\n';
      for (const c of changes) text = putBudget(text, c.category, c.row);
      return finish(files, { ...files, [BUDGETS_PATH]: text });
    }
    case 'estimate': {
      const out = putEstimate(files, op.row);
      return out ? finish(files, out) : { status: 'conflict', reason: 'нет assets.csv' };
    }
    case 'asset': {
      let cur = files;
      if (op.estimate) {
        const out = putEstimate(cur, op.estimate);
        if (!out) return { status: 'conflict', reason: 'нет assets.csv' };
        cur = out;
      }
      const keep = new Set(op.rows.map((r) => r.id));
      // Early versions kept one category in the category field.
      const cats = new Set(op.categories ?? [(op as unknown as { category: string }).category]);
      const stale: string[] = [];
      for (const path of txnPaths(cur)) {
        for (const { values: v } of table(path, cur[path]).rows) {
          if (v.account === op.account && (v.type === 'expense' || v.type === 'income') && cats.has(v.category) && !keep.has(v.id)) stale.push(v.id);
        }
      }
      const step = (sub: Op) => {
        const r = applyOp(cur, sub);
        if (r.status === 'ok') cur = r.files;
      };
      const base = { opId: op.opId, createdAt: op.createdAt, message: op.message };
      for (const id of stale) step({ ...base, kind: 'delete', id });
      for (const row of op.rows) {
        step(findTxn(cur, row.id) ? { ...base, kind: 'edit', id: row.id, changes: row } : { ...base, kind: 'add', row });
      }
      return finish(files, cur);
    }
  }
}

/** Apply the queue to a snapshot for display. Conflicting and empty actions are skipped. */
export function applyAll(files: Files, ops: Op[]): Files {
  let cur = files;
  for (const op of ops) {
    const r = applyOp(cur, op);
    if (r.status === 'ok') cur = r.files;
  }
  return cur;
}

export function touchedIds(ops: Op[]): Set<string> {
  const s = new Set<string>();
  for (const op of ops) {
    if (op.kind === 'add') s.add(op.row.id);
    else if (op.kind === 'addMany') for (const r of op.rows) s.add(r.id);
    else if (op.kind === 'edit') s.add(op.id);
    else if (op.kind === 'asset') for (const r of op.rows) s.add(r.id);
    else if (op.kind === 'addAccount' && op.opening) s.add(op.opening.id);
  }
  return s;
}
