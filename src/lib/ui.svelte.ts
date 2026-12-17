// Состояние интерфейса: открытая форма операции и всплывающие сообщения.

import type { Txn } from './model';

export type EntryState = { kind: 'new' } | { kind: 'edit'; txn: Txn };

class UI {
  entry = $state<EntryState | null>(null);
  toast = $state<string | null>(null);
  private timer: ReturnType<typeof setTimeout> | undefined;

  openNew(): void {
    this.entry = { kind: 'new' };
  }

  openEdit(txn: Txn): void {
    this.entry = { kind: 'edit', txn };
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
