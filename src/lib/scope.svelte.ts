// Что учитывает аналитика. Период держится до перезапуска приложения,
// исключённые счета и категории запоминаются на устройстве: разовую трату вроде переезда
// не нужно выключать заново при каждом открытии.

import { monthRange } from './filter';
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
  /** Границы периода включительно; пустые — всё время. */
  from: string;
  to: string;
  excludedAccounts: string[];
  /** Категории и группы, которые не входят в расчёты. */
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

/** Проходит ли операция по счетам и категориям (период проверяется отдельно). */
export function scopeMatcher(v: Pick<ScopeValue, 'excludedAccounts' | 'excludedCategories'>): (t: Txn) => boolean {
  const accounts = new Set(v.excludedAccounts);
  const cats = v.excludedCategories;
  return (t) =>
    !accounts.has(t.account) && !(t.category && cats.some((c) => t.category === c || t.category.startsWith(c + '.')));
}

/** Существующие в данных исключения: удалённые счета и категории не считаются. */
export function activeExclusions(m: Model, v: ScopeValue): { accounts: string[]; categories: string[] } {
  return {
    accounts: v.excludedAccounts.filter((id) => m.accountById.has(id)),
    categories: v.excludedCategories.filter((id) => m.categoryById.has(id)),
  };
}
