// Interface state: the open transaction form, new account sheet and toasts.

import type { FlowType, Txn } from './model';

export type EntryState = { kind: 'new'; type: FlowType } | { kind: 'edit'; txn: Txn } | { kind: 'refund'; purchase: Txn };

class UI {
  entry = $state<EntryState | null>(null);
  toast = $state<string | null>(null);
  newAccount = $state(false);
  private timer: ReturnType<typeof setTimeout> | undefined;

  openNew(type: FlowType = 'expense'): void {
    this.entry = { kind: 'new', type };
  }

  openEdit(txn: Txn): void {
    this.entry = { kind: 'edit', txn };
  }

  /** A new refund for a purchase: the form is filled from it. */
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
