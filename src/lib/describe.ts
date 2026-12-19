// Тексты коммитов. Пишутся так, чтобы история репозитория читалась без открытия diff.

import type { Row } from './csv';
import { formatDateShort } from './format';
import { categoryLabel, type Model } from './model';

function acc(m: Model, id: string): string {
  const a = m.accountById.get(id);
  return a ? `${a.name} ${a.currency}` : id;
}

function money(m: Model, amount: string, account: string): string {
  const cur = m.accountById.get(account)?.currency ?? '';
  return `${amount} ${cur}`.trim();
}

export function describeRow(m: Model, r: Row): string {
  const note = r.note ? `: ${r.note}` : '';
  switch (r.type) {
    case 'transfer':
      return `Перевод ${acc(m, r.account)} → ${acc(m, r.to_account)}, ${money(m, r.amount, r.account)} → ${money(m, r.to_amount, r.to_account)}${r.fee ? `, комиссия ${money(m, r.fee, r.account)}` : ''}${note}`;
    case 'income':
      return `Доход ${money(m, r.amount, r.account)}, ${acc(m, r.account)}, ${categoryLabel(m, r.category)}${note}`;
    case 'expense': {
      const kind = r.amount.startsWith('-') ? 'Расход' : 'Возврат';
      const p = r.refund_of ? m.txnById.get(r.refund_of) : undefined;
      const of = p ? ` (за «${p.note || categoryLabel(m, p.category)}» от ${formatDateShort(p.date)})` : '';
      const span = Number(r.months) > 1 ? `, на ${r.months} мес.` : '';
      return `${kind} ${money(m, r.amount, r.account)}, ${acc(m, r.account)}, ${categoryLabel(m, r.category)}${note}${of}${span}`;
    }
    default:
      return `${r.type} ${money(m, r.amount, r.account)}, ${acc(m, r.account)}${note}`;
  }
}
