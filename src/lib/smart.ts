// Разбор строки вроде «бильярд 20 евро» в черновик операции.
// Правило: лучше оставить поле пустым, чем заполнить неправильно. Категория подбирается
// по истории описаний и по правилам категорий, а заполняется, только если ответ однозначный.
// Счёт заполняется, только если он назван в тексте.

import { isLeaf, type Category, type Model } from './model';
import { addDays, localDate, localTime } from './format';

export interface Draft {
  type: 'expense' | 'income' | 'transfer';
  refund: boolean;
  amount: number | null;
  toAmount: number | null;
  account: string | null;
  toAccount: string | null;
  /** Валюта, названная в тексте: счета других валют форма приглушает. */
  currency: string | null;
  category: string | null;
  note: string;
  date: string;
  time: string;
  /** Какие поля заполнены из текста. */
  auto: Set<string>;
  /** Варианты категории, если однозначного ответа нет. */
  suggestions: string[];
}

const norm = (s: string) => s.toLowerCase().replaceAll('ё', 'е');

const CURRENCY_WORDS: [RegExp, string][] = [
  [/^(евро|eur|euro|€)$/, 'EUR'],
  [/^(грн|гривн\w*|гривен\w*|uah|₴)$/, 'UAH'],
  [/^(доллар\w*|бакс\w*|usd|\$)$/, 'USD'],
];

const STOP = new Set(['и', 'в', 'во', 'на', 'с', 'со', 'за', 'для', 'по', 'от', 'до', 'из', 'к', 'у', 'о', 'а', 'the']);
const TRANSFER_WORDS = /^(перевод\w*|перевел\w*|перекинул\w*|обмен\w*|обменял\w*|снял\w*|снятие)$/;
const REFUND_WORDS = /^(возврат\w*|вернул\w*|вернули|кешбек\w*|кэшбек\w*|кешбэк\w*|кэшбэк\w*)$/;
const INCOME_WORDS = /^(зарплат\w*|доход\w*|аванс\w*|подарили)$/;

function stem(w: string): string {
  return w.length > 5 ? w.slice(0, 5) : w;
}

function words(s: string): string[] {
  return norm(s).match(/[\p{L}\p{N}]+/gu) ?? [];
}

// ---- Индекс «слово → категории» по истории и правилам ----

interface Index {
  byStem: Map<string, Map<string, number>>;
}

const indexCache = new WeakMap<Model, Index>();

function ruleText(c: Category): string {
  // Предложения со ссылкой «…» говорят про другую категорию, их не берём.
  return c.rule
    .split(/[.;]/)
    .filter((s) => !s.includes('«'))
    .join(' ');
}

function buildIndex(m: Model): Index {
  const byStem = new Map<string, Map<string, number>>();
  const add = (w: string, cat: string, weight: number) => {
    if (STOP.has(w) || /^\d+$/.test(w)) return;
    const s = stem(w);
    let row = byStem.get(s);
    if (!row) byStem.set(s, (row = new Map()));
    row.set(cat, (row.get(cat) ?? 0) + weight);
  };
  const yearAgo = addDays(localDate(), -365);
  for (const t of m.txns) {
    if (!t.category || !t.note) continue;
    const c = m.categoryById.get(t.category);
    if (!c || c.archived || !isLeaf(c)) continue;
    const w = t.date >= yearAgo ? 2 : 1;
    for (const word of new Set(words(t.note))) add(word, t.category, w);
  }
  for (const c of m.categories) {
    if (c.archived || !isLeaf(c)) continue;
    for (const word of new Set(words(c.name + ' ' + ruleText(c)))) add(word, c.id, 3);
  }
  return { byStem };
}

function index(m: Model): Index {
  let ix = indexCache.get(m);
  if (!ix) indexCache.set(m, (ix = buildIndex(m)));
  return ix;
}

/** Категории по словам описания: [id, доля голосов] по убыванию. */
export function rankCategories(m: Model, text: string, type?: 'expense' | 'income'): { id: string; share: number; support: number }[] {
  const ix = index(m);
  const score = new Map<string, number>();
  const support = new Map<string, number>();
  for (const w of new Set(words(text))) {
    if (STOP.has(w)) continue;
    const row = ix.byStem.get(stem(w));
    if (!row) continue;
    let total = 0;
    for (const [cat, v] of row) if (!type || m.categoryById.get(cat)?.type === type) total += v;
    if (!total) continue;
    for (const [cat, v] of row) {
      if (type && m.categoryById.get(cat)?.type !== type) continue;
      score.set(cat, (score.get(cat) ?? 0) + v / total);
      support.set(cat, (support.get(cat) ?? 0) + v);
    }
  }
  const sum = [...score.values()].reduce((a, b) => a + b, 0);
  return [...score.entries()]
    .map(([id, s]) => ({ id, share: sum ? s / sum : 0, support: support.get(id) ?? 0 }))
    .sort((a, b) => b.share - a.share);
}

// ---- Разбор строки ----

interface Token {
  raw: string;
  w: string;
  used: boolean;
}

function matchAccounts(m: Model, tokens: Token[], currency: string | null): string[] {
  const found: { id: string; pos: number }[] = [];
  const active = m.accounts.filter((a) => !a.archived && a.kind !== 'debt');
  const byName = new Map<string, typeof active>();
  for (const a of active) {
    const k = norm(a.name);
    byName.set(k, [...(byName.get(k) ?? []), a]);
  }
  for (const [name, accs] of byName) {
    const nameWords = words(name);
    if (!nameWords.length) continue;
    // Каждое слово названия должно встретиться в тексте подряд, с поправкой на окончание.
    for (let i = 0; i + nameWords.length <= tokens.length; i++) {
      const ok = nameWords.every((nw, j) => {
        const t = tokens[i + j];
        if (t.used) return false;
        const base = nw.length > 4 ? nw.slice(0, nw.length - 2) : nw.length > 3 ? nw.slice(0, nw.length - 1) : nw;
        return t.w.startsWith(base) && t.w.length <= nw.length + 3;
      });
      if (!ok) continue;
      let pick = accs;
      if (accs.length > 1 && currency) pick = accs.filter((a) => a.currency === currency);
      if (pick.length === 1) {
        for (let j = 0; j < nameWords.length; j++) tokens[i + j].used = true;
        found.push({ id: pick[0].id, pos: i });
      }
      break;
    }
  }
  return found.sort((a, b) => a.pos - b.pos).map((f) => f.id);
}

export function parseSmart(m: Model, input: string): Draft {
  const auto = new Set<string>();
  const now = new Date();
  const d: Draft = {
    type: 'expense',
    refund: false,
    amount: null,
    toAmount: null,
    account: null,
    toAccount: null,
    currency: null,
    category: null,
    note: '',
    date: localDate(now),
    time: localTime(now),
    auto,
    suggestions: [],
  };

  // Числа: «20», «20,5», «1 200», «€20», «20€».
  const amounts: number[] = [];
  const currencies: string[] = [];
  let text = input.replace(/(\d)[\s  ](?=\d{3}(?!\d))/g, '$1');
  text = text.replace(/([€$₴])/g, ' $1 ');
  const tokens: Token[] = (text.match(/\d+(?:[.,]\d{1,2})?|[€$₴]|[\p{L}\p{N}]+/gu) ?? []).map((raw) => ({ raw, w: norm(raw), used: false }));

  for (const t of tokens) {
    if (/^\d+(?:[.,]\d{1,2})?$/.test(t.w)) {
      const [i, f = ''] = t.w.replace(',', '.').split('.');
      amounts.push(Number(i) * 100 + Number((f + '00').slice(0, 2)));
      t.used = true;
      continue;
    }
    for (const [re, cur] of CURRENCY_WORDS) {
      if (re.test(t.w)) {
        currencies.push(cur);
        t.used = true;
      }
    }
    if (t.w === 'вчера') {
      d.date = addDays(d.date, -1);
      auto.add('date');
      t.used = true;
    } else if (t.w === 'позавчера') {
      d.date = addDays(d.date, -2);
      auto.add('date');
      t.used = true;
    } else if (t.w === 'сегодня') t.used = true;
  }

  let explicitType = false;
  for (const t of tokens) {
    if (t.used) continue;
    if (TRANSFER_WORDS.test(t.w)) {
      d.type = 'transfer';
      explicitType = true;
      t.used = true;
    } else if (REFUND_WORDS.test(t.w)) {
      d.refund = true;
      auto.add('refund');
      if (/^(возврат|вернул)/.test(t.w)) t.used = true;
    } else if (INCOME_WORDS.test(t.w) && d.type !== 'transfer') {
      d.type = 'income';
      explicitType = true;
    }
  }

  const accs = matchAccounts(m, tokens, currencies[0] ?? null);
  if (accs.length >= 2) {
    d.type = 'transfer';
    explicitType = true;
  }

  if (amounts.length) {
    d.amount = amounts[0];
    auto.add('amount');
  }
  if (d.type === 'transfer') {
    if (accs[0]) (d.account = accs[0]), auto.add('account');
    if (accs[1]) (d.toAccount = accs[1]), auto.add('toAccount');
    if (amounts.length >= 2) (d.toAmount = amounts[1]), auto.add('toAmount');
  } else if (accs[0]) {
    d.account = accs[0];
    auto.add('account');
  }

  // Если валюта названа, а счёт выбран с другой валютой, счёт не берём.
  const cur = currencies[0];
  d.currency = cur ?? null;
  if (cur && d.account && m.accountById.get(d.account)?.currency !== cur) {
    d.account = null;
    auto.delete('account');
  }

  const rest = tokens.filter((t) => !t.used);
  const noteRaw = rest.map((t) => t.raw).join(' ');
  d.note = noteRaw ? noteRaw[0].toUpperCase() + noteRaw.slice(1) : '';
  if (d.note) auto.add('note');

  if (d.type !== 'transfer') {
    const ranked = rankCategories(m, noteRaw, explicitType ? d.type : undefined).filter((r) => {
      const c = m.categoryById.get(r.id);
      return c && !c.archived && isLeaf(c);
    });
    const best = ranked[0];
    if (best && best.share >= 0.7 && best.support >= 2) {
      d.category = best.id;
      auto.add('category');
      const c = m.categoryById.get(best.id)!;
      if (!explicitType) d.type = c.type;
    }
    d.suggestions = ranked.slice(0, 4).map((r) => r.id);
  }
  return d;
}
