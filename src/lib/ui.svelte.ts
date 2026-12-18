// Состояние интерфейса: открытая форма операции, меню разделов и всплывающие сообщения.

import type { Txn } from './model';

export type NewType = 'expense' | 'income' | 'transfer';
export type EntryState = { kind: 'new'; type: NewType } | { kind: 'edit'; txn: Txn } | { kind: 'refund'; purchase: Txn };

class UI {
  entry = $state<EntryState | null>(null);
  toast = $state<string | null>(null);
  menu = $state(false);
  newAccount = $state(false);
  private timer: ReturnType<typeof setTimeout> | undefined;

  openNew(type: NewType = 'expense'): void {
    this.entry = { kind: 'new', type };
  }

  openEdit(txn: Txn): void {
    this.entry = { kind: 'edit', txn };
  }

  /** Новый возврат за покупку: форма заполнена по ней. */
  openRefund(purchase: Txn): void {
    this.entry = { kind: 'refund', purchase };
  }

  close(): void {
    this.entry = null;
  }

  flash(msg: string): void {
    this.toast = msg;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => (this.toast = null), 2600);
  }
}

export const ui = new UI();
