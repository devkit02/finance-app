// What analytics counts. The period lasts until the app restarts;
// excluded accounts and categories are remembered on the device: a one-off expense like the relocation
// needn't be switched off again on every opening.

import { inCategory, monthRange } from './filter';
import { localDate } from './format';
import type { Model, Txn } from './model';

const KEY = 'finance.analytics';

function load(): { accounts: string[]; categories: string[] } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return {
      accounts: Array.isArray(v.accounts) ? v.accounts : [],
      categories: Array.isArray(v.categories) ? v.categories : [],
    };
  } catch {
    return { accounts: [], categories: [] };
  }
}

export interface ScopeValue {
  /** Period bounds, inclusive; empty means all time. */
  from: string;
  to: string;
  excludedAccounts: string[];
  /** Categories and groups left out of the calculations. */
  excludedCategories: string[];
}

class Scope {
  from = $state(monthRange(localDate().slice(0, 7)).from);
  to = $state(monthRange(localDate().slice(0, 7)).to);
  excludedAccounts = $state<string[]>(load().accounts);
  excludedCategories = $state<string[]>(load().categories);

  get value(): ScopeValue {
    return {
      from: this.from,
      to: this.to,
      excludedAccounts: [...this.excludedAccounts],
      excludedCategories: [...this.excludedCategories],
    };
  }

  set(v: ScopeValue): void {
    this.from = v.from;
    this.to = v.to;
    this.excludedAccounts = v.excludedAccounts;
    this.excludedCategories = v.excludedCategories;
    localStorage.setItem(KEY, JSON.stringify({ accounts: v.excludedAccounts, categories: v.excludedCategories }));
  }
}

export const scope = new Scope();

/** Whether a transaction passes by accounts and categories (the period is checked separately). */
export function scopeMatcher(v: Pick<ScopeValue, 'excludedAccounts' | 'excludedCategories'>): (t: Txn) => boolean {
  const accounts = new Set(v.excludedAccounts);
  const cats = v.excludedCategories;
  return (t) => !accounts.has(t.account) && !(t.category && cats.some((c) => inCategory(t.category, c)));
}

/** Exclusions that exist in the data: deleted accounts and categories don't count. */
export function activeExclusions(m: Model, v: ScopeValue): { accounts: string[]; categories: string[] } {
  return {
    accounts: v.excludedAccounts.filter((id) => m.accountById.has(id)),
    categories: v.excludedCategories.filter((id) => m.categoryById.has(id)),
  };
}
