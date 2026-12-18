<script lang="ts">
  // Новый счёт: строка в accounts.csv и, если задан, начальный остаток сегодняшним днём в 00:00.

  import { centsToStr, currencySymbol, localDate } from '../lib/format';
  import { newTxnId } from '../lib/model';
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';
  import Sheet from './Sheet.svelte';

  const m = $derived(app.model);

  const KINDS: [string, string][] = [
    ['bank', 'Банк'],
    ['cash', 'Наличные'],
    ['savings', 'Конверт'],
    ['investment', 'Инвестиции'],
    ['debt', 'Долг человека'],
  ];
  const currencies = $derived([...new Set(['EUR', 'UAH', 'USD', ...m.accounts.map((a) => a.currency)])]);

  let name = $state('');
  let kind = $state('bank');
  let currency = $state<string | null>(null);
  let balanceStr = $state('');
  let note = $state('');
  let tried = $state(false);

  // Остаток может быть с минусом: например, кредитка или мой долг человеку.
  const balance = $derived.by(() => {
    const t = balanceStr.replace(/[\s  ']/g, '').replace(',', '.').replace('−', '-');
    if (!t) return 0;
    if (!/^-?\d+(\.\d{0,2})?$/.test(t)) return null;
    const neg = t.startsWith('-');
    const [int, frac = ''] = t.replace('-', '').split('.');
    const c = Number(int) * 100 + Number((frac + '00').slice(0, 2));
    return neg ? -c : c;
  });

  const missing = $derived({ name: !name.trim(), currency: !currency, balance: balance === null });

  const TR: Record<string, string> = {
    а: 'a', б: 'b', в: 'v', г: 'g', ґ: 'g', д: 'd', е: 'e', ё: 'e', є: 'ye', ж: 'zh', з: 'z', и: 'i', і: 'i', ї: 'yi', й: 'y',
    к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch',
    ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  };

  /** Постоянный id в стиле остальных: название латиницей и валюта, «Моно EUR» → mono-eur. */
  function makeId(): string {
    const slug =
      [...name.trim().toLowerCase()]
        .map((ch) => TR[ch] ?? ch)
        .join('')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'account';
    const prefix = kind === 'debt' ? 'debt-' : '';
    const base = `${prefix}${slug}-${currency!.toLowerCase()}`;
    let id = base;
    for (let i = 2; m.accountById.has(id); i++) id = `${base}-${i}`;
    return id;
  }

  function save() {
    tried = true;
    if (Object.values(missing).some(Boolean)) return;
    const id = makeId();
    const today = localDate();
    const opening = balance
      ? {
          id: newTxnId((x) => m.txnById.has(x)),
          date: today,
          time: '00:00',
          type: 'opening',
          account: id,
          amount: centsToStr(balance),
          category: '',
          to_account: '',
          to_amount: '',
          counterparty: '',
          note: 'Начальный остаток',
          tags: '',
        }
      : undefined;
    app.enqueue({
      kind: 'addAccount',
      opId: crypto.randomUUID(),
      createdAt: Date.now(),
      message: `Новый счёт: ${name.trim()} ${currency}`,
      row: { id, name: name.trim(), currency: currency!, kind, status: 'active', note: note.trim() },
      opening,
    });
    ui.newAccount = false;
    ui.flash(`Счёт «${name.trim()}» добавлен`);
  }
</script>

<Sheet title="Новый счёт" onclose={() => (ui.newAccount = false)}>
  <div class="form">
    <label class="block" class:missing={tried && missing.name}>
      <span class="label">Название</span>
      <input class="field" bind:value={name} placeholder="Например, Revolut" autocomplete="off" />
    </label>

    <div class="block">
      <span class="label">Вид</span>
      <div class="chips">
        {#each KINDS as [k, label] (k)}
          <button class="chip" class:on={kind === k} onclick={() => (kind = k)}>{label}</button>
        {/each}
      </div>
    </div>

    <div class="block" class:missing={tried && missing.currency}>
      <span class="label">Валюта</span>
      <div class="chips">
        {#each currencies as c (c)}
          <button class="chip" class:on={currency === c} onclick={() => (currency = c)}>{c} <span class="sym">{currencySymbol(c)}</span></button>
        {/each}
      </div>
    </div>

    <label class="block" class:missing={tried && missing.balance}>
      <span class="label">{kind === 'debt' ? 'Сколько человек должен мне сейчас' : 'Сколько на счёте сейчас'}</span>
      <div class="inrow">
        <input class="field num" inputmode="decimal" bind:value={balanceStr} placeholder="0" autocomplete="off" />
        <span class="cur">{currency ? currencySymbol(currency) : ''}</span>
      </div>
      <span class="hint muted">Запишется начальным остатком сегодняшним днём. Минус — если должен я.</span>
    </label>

    <label class="block">
      <span class="label">Описание</span>
      <input class="field" bind:value={note} placeholder="Необязательно" autocomplete="off" />
    </label>
  </div>

  {#snippet footer()}
    <button class="btn primary wide" onclick={save}><Icon name="check" size={20} />Создать счёт</button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .block {
    display: flex;
    flex-direction: column;
    gap: 8px;
    border-radius: 14px;
    padding: 2px;
    margin: -2px;
    transition: background 0.2s ease;
  }
  .block.missing {
    background: var(--warn-soft);
    box-shadow: 0 0 0 1.5px var(--warn-line);
  }
  .block.missing .label {
    color: var(--warn);
  }
  .label {
    font-size: 13px;
    font-weight: 600;
    color: var(--text-2);
    margin: 0 2px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .chips .chip {
    background: var(--surface);
    box-shadow: var(--shadow);
  }
  .chips .chip.on {
    background: var(--accent);
    color: var(--on-accent);
  }
  .sym {
    opacity: 0.6;
  }
  .inrow {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .cur {
    font-size: 18px;
    font-weight: 600;
    color: var(--text-2);
    min-width: 14px;
  }
  .hint {
    font-size: 13px;
    margin: 0 2px;
  }
</style>
