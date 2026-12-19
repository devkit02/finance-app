// Top category colours: the eight palette colours go to the categories with the most spending
// of all time, the rest are grey. A colour sticks to its category, not to a place in a month's ranking.

import { topCategory } from './model';
import { rates } from './rates.svelte';
import { app } from './store.svelte';

class CategoryColors {
  map = $derived.by(() => {
    const m = app.model;
    const score = new Map<string, number>();
    for (const t of m.txns) {
      if (t.type !== 'expense' && t.type !== 'income') continue;
      const top = topCategory(m, t.category);
      if (!top) continue;
      const cur = m.accountById.get(t.account)?.currency ?? 'EUR';
      const v = rates.data ? (rates.convert(Math.abs(t.amount), cur, 'EUR', t.date) ?? 0) : 1;
      score.set(top.id, (score.get(top.id) ?? 0) + v);
    }
    const out = new Map<string, string>();
    for (const type of ['expense', 'income'] as const) {
      const ids = [...score.keys()].filter((id) => m.categoryById.get(id)?.type === type);
      ids.sort((a, b) => score.get(b)! - score.get(a)!);
      ids.slice(0, 8).forEach((id, i) => out.set(id, `var(--s${i + 1})`));
    }
    return out;
  });

  of(topId: string | undefined): string {
    return (topId && this.map.get(topId)) || 'var(--s-other)';
  }
}

export const colors = new CategoryColors();
