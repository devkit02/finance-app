<script lang="ts">
  // Entering and editing a transaction in a sheet. A new one opens as an expense with the keyboard for the amount,
  // the type is switched at the top. No account is preselected: it is always chosen explicitly.
  // Closing a form with unsaved input asks first.
  // A transfer can carry its fee (column fee): taken from the sending account on top of the amount, an expense
  // in the transfer's category. The category is guessed from the last such transfer between the same accounts.
  // A new expense or income can be split into categories (a dinner: my part and my partner's). Each part is a row
  // of its own with the same account, date, description and tags; the first one gets what is left of the total.
  // After a failed save attempt, the empty required fields are highlighted.
  // A refund opens from its purchase with the «Вернуть» button: account, category, tags and the rest of the amount come from the purchase.
  // An expense can be counted in another month or spread over several: the period and months columns.

  import { onMount, untrack } from 'svelte';
  import { colors } from '../lib/colors.svelte';
  import type { Row } from '../lib/csv';
  import { describeRow } from '../lib/describe';
  import { focusAmount } from '../lib/keyboard';
  import { centsToInput, centsToStr, currencySymbol, formatDateShort, formatMoney, formatMonth, formatMonthSpan, localDate, localTime, parseUserAmount, plural, shiftMonth } from '../lib/format';
  import { FEE_CATEGORY, categoryLabel, isLeaf, isPayroll, newTxnId, payrollMonth, refundedByCurrency, spanOf, topCategory, type Account, type FlowType, type Txn } from '../lib/model';
  import { app } from '../lib/store.svelte';
  import { ui, type EntryState } from '../lib/ui.svelte';
  import CategoryPicker from './CategoryPicker.svelte';
  import Icon from './Icon.svelte';
  import Sheet from './Sheet.svelte';
  import TypeMark from './TypeMark.svelte';

  let { entry }: { entry: EntryState } = $props();

  const m = $derived(app.model);

  // The form is created anew on every opening (App keeps it under {#key}): initial values are taken once.
  const txn = untrack(() => (entry.kind === 'edit' ? entry.txn : undefined));
  const refundFor = untrack(() => (entry.kind === 'refund' ? entry.purchase : undefined));
  const newType = untrack(() => (entry.kind === 'new' ? entry.type : 'expense'));
  const now = new Date();
  const blank = {
    type: newType,
    amount: '',
    flip: false,
    account: null as string | null,
    toAccount: null as string | null,
    toAmount: '',
    category: null as string | null,
    date: localDate(now),
    time: localTime(now),
    note: '',
    counterparty: '',
    tags: [] as string[],
    period: '',
    span: '',
    link: '',
    fee: '',
  };
  const init: typeof blank = untrack(() => {
    if (txn) {
      return {
        type: txn.type === 'opening' ? 'expense' : txn.type,
        amount: centsToInput(txn.amount),
        flip: txn.type === 'expense' ? txn.amount > 0 : txn.type === 'income' ? txn.amount < 0 : false,
        account: txn.account,
        toAccount: txn.toAccount || null,
        toAmount: txn.toAccount ? centsToInput(txn.toAmount) : '',
        category: txn.category || null,
        date: txn.date,
        time: txn.time,
        note: txn.note,
        counterparty: txn.counterparty,
        tags: [...txn.tags],
        period: txn.row.period ?? '',
        span: txn.row.months ?? '',
        link: txn.refundOf,
        fee: txn.fee ? centsToInput(txn.fee) : '',
      };
    }
    if (refundFor) {
      // The amount: how much is not refunded yet, in the purchase's currency.
      const cur = m.accountById.get(refundFor.account)?.currency ?? '';
      const left = -refundFor.amount - (refundedByCurrency(m, refundFor).get(cur) ?? 0);
      return {
        ...blank,
        amount: left > 0 ? centsToInput(left) : '',
        flip: true,
        account: refundFor.account,
        category: refundFor.category || null,
        tags: [...refundFor.tags],
        link: refundFor.id,
      };
    }
    return blank;
  });

  let type = $state<FlowType>(init.type);
  let amountStr = $state(init.amount);
  let flip = $state(init.flip);
  let account = $state<string | null>(init.account);
  let toAccount = $state<string | null>(init.toAccount);
  let toAmountStr = $state(init.toAmount);
  let feeStr = $state(init.fee);
  let category = $state<string | null>(init.category);
  let date = $state(init.date);
  let time = $state(init.time);
  let note = $state(init.note);
  let counterparty = $state(init.counterparty);
  let tags = $state<string[]>(init.tags);
  // The month the transaction is for; for a payment over several months, the first of them. Empty: by the payrollMonth rule;
  // written to the file only when it differs.
  let period = $state(init.period);
  // How many months the payment is for (the months column), as typed. Empty: one.
  let spanStr = $state(init.span);
  // The purchase this refunds: its id in the refund_of column. Written only while this is a refund (a positive expense).
  let link = $state(init.link);
  let tried = $state(false);
  let picking = $state(false);
  // Which category the picker sets: -1 is the main one, otherwise an extra part.
  let pickFor = $state(-1);
  let parts = $state<{ amount: string; category: string | null }[]>([]);
  let showMore = $state(!!(init.counterparty || init.tags.length));

  const amount = $derived(parseUserAmount(amountStr));
  const validDate = $derived(/^\d{4}-\d{2}-\d{2}$/.test(date));
  const isRefund = $derived(type === 'expense' && flip);
  const ruleMonth = $derived(validDate && type !== 'transfer' && category ? payrollMonth(date, type, category) : '');
  // The month when period is empty: by the salary rule, and the date's month while there is no category.
  const baseMonth = $derived(ruleMonth || (validDate ? date.slice(0, 7) : ''));
  const span = $derived(spanOf(spanStr));
  // A refund without its own period and months is spread over months like its purchase.
  const inherits = $derived(isRefund && !!link && !init.period && !init.span);
  // Another month or several months: for expenses other than taxes, which have their own month choice.
  const spreadable = $derived(type === 'expense' && !(category && isPayroll(type, category)) && !inherits);
  let spreadOpen = $state(!!init.period || spanOf(init.span) > 1);
  // The month choice: for salary and taxes, where the rule can be wrong (holiday pay in advance). And for income
  // whose month is already written in period: without the choice an edit would silently erase it.
  const pickMonth = $derived(!!ruleMonth && !!category && (isPayroll(type, category) || (!!init.period && !spreadable)));
  const monthChoices = $derived.by(() => {
    if (!validDate) return [];
    const own = date.slice(0, 7);
    const list = [shiftMonth(own, -1), own, shiftMonth(own, 1)];
    if (spreadable) list.push(shiftMonth(own, 2));
    if (period && !list.includes(period)) list.push(period);
    return list;
  });
  const chosenMonth = $derived(period || baseMonth);
  const SPANS = [1, 2, 3, 6, 12];
  let spanOther = $state(!SPANS.includes(spanOf(init.span)));
  const toAmount = $derived(parseUserAmount(toAmountStr));
  const fee = $derived(type === 'transfer' ? parseUserAmount(feeStr) : null);
  const acc = $derived(account ? m.accountById.get(account) : undefined);
  const toAcc = $derived(toAccount ? m.accountById.get(toAccount) : undefined);
  const sameCurrency = $derived(!acc || !toAcc || acc.currency === toAcc.currency);

  const purchase = $derived(link ? m.txnById.get(link) : undefined);
  // A purchase opened for editing: instead of the «Возврат» switch it has a «Вернуть» button and its list of refunds.
  const isPurchase = $derived(!!txn && txn.type === 'expense' && txn.amount < 0 && type === 'expense' && !flip);
  const ownRefunds = $derived(txn ? (m.refunds.get(txn.id) ?? []) : []);
  const txnTitle = (t: Txn) => t.note || categoryLabel(m, t.category);
  const txnMoney = (t: Txn) => formatMoney(t.amount, m.accountById.get(t.account)?.currency ?? '', { plus: true });

  function usable(a: Account, forTransfer: boolean, current: string | null) {
    if (a.id === current) return true;
    if (a.archived) return false;
    // Debts and assets change only by transfers: they have no income or expenses.
    return forTransfer || (a.kind !== 'debt' && a.kind !== 'asset');
  }
  const aside = (a: Account) => Number(a.kind === 'debt' || a.kind === 'asset');
  const accountsFor = (forTransfer: boolean, current: string | null) =>
    m.accounts.filter((a) => usable(a, forTransfer, current)).sort((a, b) => aside(a) - aside(b) || a.index - b.index);

  // When the type changes, the category must fit the type.
  function setType(t: FlowType) {
    if (t === type) return;
    const was = type;
    type = t;
    flip = false;
    const c = category ? m.categoryById.get(category) : undefined;
    // A transfer's category belongs to its fee.
    if (t === 'transfer' || was === 'transfer' || (c && c.type !== t)) category = null;
    parts = t === 'transfer' ? [] : parts.map((p) => ({ ...p, category: null }));
    if (t !== 'transfer' && (acc?.kind === 'debt' || acc?.kind === 'asset')) account = null;
  }

  const leafOk = (id: string | null) => {
    const c = id ? m.categoryById.get(id) : undefined;
    return !!c && isLeaf(c) && c.type === (type === 'transfer' ? 'expense' : type);
  };
  // The fee category of the last transfer with a fee between the same accounts; else investing next to a broker.
  const feeDefault = $derived.by(() => {
    for (let k = m.txns.length - 1; k >= 0; k--) {
      const t = m.txns[k];
      if (t.type === 'transfer' && t.fee && t.account === account && t.toAccount === toAccount && t.category) return t.category;
    }
    return acc?.kind === 'investment' || toAcc?.kind === 'investment' ? 'investing' : FEE_CATEGORY;
  });
  const feeCategory = $derived(category ?? feeDefault);
  const catOk = $derived(type === 'transfer' ? !fee || leafOk(feeCategory) : leafOk(category));

  const splittable = $derived(!txn && !refundFor && type !== 'transfer' && !flip);
  const partAmounts = $derived(parts.map((p) => parseUserAmount(p.amount)));
  // The first part: what is left of the total after the extra parts.
  const rest = $derived(amount ? amount - partAmounts.reduce((sum: number, v) => sum + (v ?? 0), 0) : null);
  const partOk = (k: number) => !!partAmounts[k] && leafOk(parts[k].category);

  const missing = $derived({
    amount: !amount,
    account: !account,
    toAccount: type === 'transfer' && (!toAccount || toAccount === account),
    toAmount: type === 'transfer' && !sameCurrency && !toAmount,
    fee: type === 'transfer' && feeStr.trim() !== '' && fee === null,
    category: !catOk,
    date: !validDate,
    time: !/^\d{2}:\d{2}$/.test(time),
    parts: parts.length > 0 && (!rest || rest <= 0 || parts.some((_, k) => !partOk(k))),
  });
  const valid = $derived(!Object.values(missing).some(Boolean));

  // Something was typed or picked that isn't saved yet.
  const dirty = $derived(
    type !== init.type ||
      amountStr !== init.amount ||
      flip !== init.flip ||
      account !== init.account ||
      toAccount !== init.toAccount ||
      toAmountStr !== init.toAmount ||
      feeStr !== init.fee ||
      category !== init.category ||
      date !== init.date ||
      time !== init.time ||
      note !== init.note ||
      counterparty !== init.counterparty ||
      tags.join(';') !== init.tags.join(';') ||
      period !== init.period ||
      spanStr !== init.span ||
      link !== init.link ||
      parts.length > 0,
  );
  const mayClose = () => !dirty || confirm('Закрыть без сохранения? Введённое пропадёт.');

  let amountEl = $state<HTMLInputElement>();
  onMount(() => {
    if (entry.kind !== 'new') return;
    // After the sheet has slid up: focusing a field still below the screen would make iOS scroll to it.
    const t = setTimeout(() => focusAmount(amountEl, (typed) => (amountStr = typed)), 280);
    return () => clearTimeout(t);
  });

  const rateText = $derived.by(() => {
    if (type !== 'transfer' || sameCurrency || !amount || !toAmount || !acc || !toAcc) return '';
    const r = toAmount / amount;
    return r >= 1
      ? `1 ${currencySymbol(acc.currency)} = ${r.toFixed(4).replace(/\.?0+$/, '')} ${currencySymbol(toAcc.currency)}`
      : `1 ${currencySymbol(toAcc.currency)} = ${(1 / r).toFixed(4).replace(/\.?0+$/, '')} ${currencySymbol(acc.currency)}`;
  });

  function buildRow(id: string, a = amount!, cat = category): Row {
    const signed = type === 'transfer' ? -a : type === 'expense' ? (flip ? a : -a) : flip ? -a : a;
    return {
      id,
      date,
      time,
      type,
      account: account!,
      amount: centsToStr(signed),
      category: type === 'transfer' ? (fee ? feeCategory : '') : cat!,
      to_account: type === 'transfer' ? toAccount! : '',
      to_amount: type === 'transfer' ? centsToStr(sameCurrency ? a : toAmount!) : '',
      fee: fee ? centsToStr(fee) : '',
      counterparty: counterparty.trim(),
      note: note.trim(),
      tags: tags.join(';'),
      period: (pickMonth || spreadable) && period && period !== baseMonth ? period : '',
      months: spreadable && span > 1 ? String(span) : '',
      refund_of: isRefund ? link : '',
    };
  }

  function submit() {
    if (!valid) {
      tried = true;
      ui.flash('Заполните подсвеченные поля');
      return;
    }
    if (txn) {
      const row = buildRow(txn.id);
      const changes: Row = {};
      for (const [k, v] of Object.entries(row)) if ((txn.row[k] ?? '') !== v) changes[k] = v;
      if (Object.keys(changes).length === 0) {
        ui.close();
        return;
      }
      app.enqueue({
        kind: 'edit',
        message: 'Правка: ' + describeRow(m, row),
        id: txn.id,
        changes,
      });
      ui.flash('Сохранено');
    } else if (parts.length) {
      const ids = new Set<string>();
      const id = () => {
        const v = newTxnId((x) => m.txnById.has(x) || ids.has(x));
        ids.add(v);
        return v;
      };
      const rows = [buildRow(id(), rest!, category), ...parts.map((p, k) => buildRow(id(), partAmounts[k]!, p.category))];
      app.enqueue({ kind: 'addMany', message: rows.map((r) => describeRow(m, r)).join(' + '), rows });
      ui.flash('Добавлено: ' + plural(rows.length, 'часть', 'части', 'частей'));
    } else {
      const row = buildRow(newTxnId((id) => m.txnById.has(id)));
      app.enqueue({ kind: 'add', message: describeRow(m, row), row });
      ui.flash('Добавлено');
    }
    ui.close();
  }

  function remove() {
    if (!txn) return;
    const orphans = ownRefunds.length ? ' Возвраты за неё останутся, но без связи с покупкой.' : '';
    if (!confirm('Удалить транзакцию? Её можно будет вернуть только из истории репозитория.' + orphans)) return;
    app.enqueue({
      kind: 'delete',
      message: 'Удаление: ' + describeRow(m, txn.row),
      id: txn.id,
    });
    ui.flash('Удалено');
    ui.close();
  }

  function toggleTag(id: string) {
    tags = tags.includes(id) ? tags.filter((t) => t !== id) : [...tags, id];
  }

  const visibleTags = $derived(m.tags.filter((t) => !t.archived || tags.includes(t.id)));
  const TYPES: [FlowType, string][] = [
    ['expense', 'Расход'],
    ['income', 'Доход'],
    ['transfer', 'Перевод'],
  ];
  // The amount's sign: minus means money went out, plus means it came in.
  const negative = $derived(type === 'expense' ? !flip : type === 'income' ? flip : true);
</script>

{#snippet accountChips(current: string | null, set: (id: string) => void, forTransfer: boolean, exclude: string | null)}
  <div class="chips">
    {#each accountsFor(forTransfer, current) as a (a.id)}
      {#if a.id !== exclude}
        <button class="chip" class:on={a.id === current} onclick={() => set(a.id)}>
          {a.name}
          <span class="sym">{currencySymbol(a.currency)}</span>
        </button>
      {/if}
    {/each}
  </div>
{/snippet}

{#snippet categoryButton(id: string | null, k: number)}
  <button
    class="field picker-btn"
    onclick={() => {
      pickFor = k;
      picking = true;
    }}>
    {#if id && m.categoryById.get(id)}
      <span class="sw" style:background={colors.of(topCategory(m, id)?.id)}></span>
      <span>{categoryLabel(m, id)}</span>
    {:else}
      <span class="muted">Выберите категорию</span>
    {/if}
    <span class="chev"><Icon name="right" size={18} /></span>
  </button>
{/snippet}

<Sheet title={txn ? 'Транзакция' : refundFor ? 'Возврат' : 'Новая транзакция'} onclose={() => ui.close()} view={picking} guard={mayClose}>
  {#if picking}
    <CategoryPicker
      {m}
      type={type === 'income' ? 'income' : 'expense'}
      selected={pickFor < 0 ? category : (parts[pickFor]?.category ?? null)}
      onpick={(id) => {
        if (pickFor < 0) category = id;
        else parts[pickFor].category = id;
        picking = false;
      }}
      onback={() => (picking = false)} />
  {:else}
    <div class="form">
      {#if txn?.type === 'opening'}
        <p class="muted">Это начальный остаток счёта. Его можно удалить, а менять лучше прямо в файле.</p>
      {:else}
        <div class="seg" role="tablist">
          {#each TYPES as [k, label] (k)}
            <button role="tab" aria-selected={type === k} class:on={type === k} class={k} onclick={() => setType(k)}>
              <TypeMark type={k} size={24} muted={type !== k} />{label}
            </button>
          {/each}
        </div>

        <div class="amount-box" class:missing={tried && missing.amount}>
          {#if type === 'transfer'}
            <span class="sign transfer"><Icon name="swap" size={26} stroke={2.4} /></span>
          {:else}
            <span class="sign" class:neg={negative} class:pos={!negative}>{negative ? '−' : '+'}</span>
          {/if}
          <input class="amount num" inputmode="decimal" placeholder="0" bind:value={amountStr} bind:this={amountEl} aria-label="Сумма" />
          <span class="cur">{acc ? currencySymbol(acc.currency) : ''}</span>
        </div>
        {#if isPurchase && txn}
          <div class="flip-row">
            <button class="chip" onclick={() => ui.openRefund(txn)}>
              <Icon name="undo" size={16} /> Вернуть
            </button>
            <span class="hint muted">Записать деньги, которые вернули за эту покупку</span>
          </div>
          {#if ownRefunds.length}
            <div class="block">
              <span class="label">Возвраты</span>
              <div class="links">
                {#each ownRefunds as r (r.id)}
                  <button class="link-row" onclick={() => ui.openEdit(r)}>
                    <span>{formatDateShort(r.date)} · {m.accountById.get(r.account)?.name ?? r.account}</span>
                    <span class="num pos">{txnMoney(r)}</span>
                  </button>
                {/each}
              </div>
            </div>
          {/if}
        {:else if type === 'expense'}
          <div class="flip-row">
            <button class="chip" class:on={flip} onclick={() => (flip = !flip)}>
              <Icon name="undo" size={16} /> Возврат
            </button>
            <span class="hint muted">
              {flip && !link ? 'Деньги вернулись: кешбек, чья-то доля, продажа вещи. Возврат за одну покупку — кнопкой «Вернуть» в ней' : ''}
            </span>
          </div>
          {#if isRefund && link}
            <div class="block">
              <span class="label">Возврат за</span>
              <div class="links">
                <div class="link-row">
                  {#if purchase}
                    <span class="link-main">
                      <span class="link-title">{txnTitle(purchase)}</span>
                      <span class="hint muted">{formatDateShort(purchase.date)} · {txnMoney(purchase)}</span>
                    </span>
                  {:else}
                    <span class="muted">Покупка не найдена: её удалили</span>
                  {/if}
                  <button class="unlink" onclick={() => (link = '')} aria-label="Отвязать от покупки"><Icon name="x" size={18} /></button>
                </div>
              </div>
              {#if inherits && purchase && validDate && purchase.span > 1}
                <span class="hint muted">В аналитике делится, как покупка: {formatMonthSpan(purchase.month, purchase.span)}. На счёте деньги — в день даты.</span>
              {:else if inherits && purchase && validDate && purchase.month !== date.slice(0, 7)}
                <span class="hint muted">В аналитике считается за {formatMonth(purchase.month, purchase.month.slice(0, 4) !== date.slice(0, 4)).toLowerCase()} — месяц покупки. На счёте деньги — в день даты.</span>
              {/if}
            </div>
          {/if}
        {:else if type === 'income' && flip}
          <div class="flip-row">
            <button class="chip on" onclick={() => (flip = false)}>Минус</button>
          </div>
        {/if}

        <div class="block" class:missing={tried && missing.account}>
          <span class="label">{type === 'transfer' ? 'Откуда' : 'Счёт'}</span>
          {@render accountChips(account, (id) => (account = id), type === 'transfer', null)}
        </div>

        {#if type === 'transfer'}
          <div class="block" class:missing={tried && missing.toAccount}>
            <span class="label">Куда</span>
            {@render accountChips(toAccount, (id) => (toAccount = id), true, account)}
          </div>
          {#if !sameCurrency}
            <div class="block" class:missing={tried && missing.toAmount}>
              <span class="label">Зачислено, {toAcc ? currencySymbol(toAcc.currency) : ''}</span>
              <input class="field num" inputmode="decimal" placeholder="0" bind:value={toAmountStr} />
              {#if rateText}<span class="hint muted">Курс: {rateText}</span>{/if}
            </div>
          {/if}
          <div class="block" class:missing={tried && (missing.fee || missing.category)}>
            <span class="label">Комиссия{acc ? ', ' + currencySymbol(acc.currency) : ''}</span>
            <div class="part">
              <input class="field num" inputmode="decimal" placeholder="0" bind:value={feeStr} aria-label="Комиссия" />
              {#if fee}{@render categoryButton(feeCategory, -1)}{/if}
            </div>
            {#if fee}
              <span class="hint muted">
                Спишется с «{acc?.name ?? 'счёта'}» вдобавок к сумме перевода и будет расходом в этой категории.
              </span>
            {/if}
          </div>
        {:else}
          <div class="block" class:missing={tried && (missing.category || missing.parts)}>
            <span class="label">{parts.length ? 'Категории' : 'Категория'}</span>
            {#if parts.length}
              <div class="part">
                <span class="field num rest" class:bad={!!rest && rest <= 0}>{rest ? centsToInput(rest) : '—'}</span>
                {@render categoryButton(category, -1)}
                <span></span>
              </div>
              {#each parts as p, k (k)}
                <div class="part">
                  <input class="field num" inputmode="decimal" placeholder="0" bind:value={p.amount} aria-label="Сумма части {k + 2}" />
                  {@render categoryButton(p.category, k)}
                  <button class="unlink" onclick={() => parts.splice(k, 1)} aria-label="Убрать часть"><Icon name="x" size={18} /></button>
                </div>
              {/each}
              <span class="hint muted">
                Первая часть — остаток от суммы сверху. Каждая часть запишется отдельной транзакцией с тем же счётом, датой, описанием и тегами.
              </span>
            {:else}
              {@render categoryButton(category, -1)}
            {/if}
            {#if splittable}
              <button class="more" onclick={() => parts.push({ amount: '', category: null })}>
                {parts.length ? 'Ещё часть' : 'Разделить на несколько категорий'} <Icon name="plus" size={16} />
              </button>
            {/if}
          </div>
        {/if}

        <div class="block">
          <span class="label">Описание</span>
          <input class="field" placeholder="Что это было" bind:value={note} enterkeyhint="done" />
        </div>

        <div class="row2">
          <div class="block" class:missing={tried && missing.date}>
            <span class="label">Дата</span>
            <input class="field" type="date" bind:value={date} />
          </div>
          <div class="block" class:missing={tried && missing.time}>
            <span class="label">Время</span>
            <input class="field" type="time" bind:value={time} />
          </div>
        </div>

        {#snippet monthChips()}
          <div class="chips">
            {#each monthChoices as k (k)}
              <button class="chip" class:on={chosenMonth === k} onclick={() => (period = k === baseMonth ? '' : k)}>
                {formatMonth(k, k.slice(0, 4) !== date.slice(0, 4))}
              </button>
            {/each}
          </div>
        {/snippet}

        {#if pickMonth}
          <div class="block">
            <span class="label">За какой месяц</span>
            {@render monthChips()}
            <span class="hint muted">В аналитике и на капитале транзакция считается в этом месяце. На счёте деньги — в день даты.</span>
          </div>
        {:else if spreadable && spreadOpen && validDate}
          <div class="block">
            <span class="label">На сколько месяцев</span>
            <div class="chips">
              {#each SPANS as n (n)}
                <button
                  class="chip"
                  class:on={!spanOther && span === n}
                  onclick={() => {
                    spanOther = false;
                    spanStr = n === 1 ? '' : String(n);
                  }}>{n === 1 ? 'Один' : n}</button>
              {/each}
              {#if spanOther}
                <input class="field num narrow" inputmode="numeric" placeholder="Месяцев" bind:value={spanStr} aria-label="Сколько месяцев" />
              {:else}
                <button class="chip" onclick={() => (spanOther = true)}>Другое</button>
              {/if}
            </div>
          </div>
          <div class="block">
            <span class="label">{span > 1 ? 'С какого месяца' : 'За какой месяц'}</span>
            {@render monthChips()}
            <span class="hint muted">
              {#if span > 1}
                В аналитике, на капитале и в прогнозе — {amount ? 'по ' + formatMoney(Math.round(amount / span), acc?.currency ?? '') + ' в месяц, ' : ''}{formatMonthSpan(chosenMonth, span)}.
                В списке и на счёте — вся сумма в день даты.
              {:else}
                В аналитике, на капитале и в прогнозе расход считается в этом месяце. На счёте деньги — в день даты.
              {/if}
            </span>
          </div>
        {:else if spreadable && validDate}
          <button class="more" onclick={() => (spreadOpen = true)}>За другой месяц или за несколько <Icon name="down" size={16} /></button>
        {/if}

        {#if showMore}
          <div class="block">
            <span class="label">С кем</span>
            <input class="field" placeholder="Человек, магазин, работодатель" bind:value={counterparty} />
          </div>
          {#if visibleTags.length}
            <div class="block">
              <span class="label">Теги</span>
              <div class="chips">
                {#each visibleTags as t (t.id)}
                  <button class="chip" class:on={tags.includes(t.id)} onclick={() => toggleTag(t.id)}>#{t.name}</button>
                {/each}
              </div>
            </div>
          {/if}
        {:else}
          <button class="more" onclick={() => (showMore = true)}>С кем, теги <Icon name="down" size={16} /></button>
        {/if}

        {#if txn?.pending}
          <p class="muted small">Изменения этой транзакции ещё не отправлены.</p>
        {/if}
      {/if}
    </div>
  {/if}

  {#snippet footer()}
    {#if !picking}
      <div class="actions">
        {#if txn}
          <button class="btn danger" onclick={remove} aria-label="Удалить"><Icon name="trash" size={20} /></button>
        {/if}
        {#if txn?.type !== 'opening'}
          <button class="btn primary wide" onclick={submit}>
            <Icon name="check" size={20} />{txn ? 'Сохранить' : 'Добавить'}
          </button>
        {/if}
      </div>
    {/if}
  {/snippet}
</Sheet>

<style>
  .actions {
    display: flex;
    gap: 10px;
  }
  .actions .danger {
    width: 56px;
    padding: 0;
  }
  .form {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .seg {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    padding: 3px;
    border-radius: 12px;
    background: var(--surface-3);
  }
  .seg button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    height: 42px;
    border-radius: 9px;
    font-weight: 600;
    font-size: 15px;
    color: var(--text-2);
  }
  .seg button.on {
    background: var(--surface);
    color: var(--text);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
  }
  .seg button.on.expense {
    color: var(--neg);
  }
  .seg button.on.income {
    color: var(--pos);
  }
  .seg button.on.transfer {
    color: var(--accent);
  }
  .amount-box {
    position: relative;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 10px 16px;
    border-radius: var(--radius);
    background: var(--surface);
    border: 1.5px solid transparent;
  }
  .sign {
    display: grid;
    place-items: center;
    font-size: 38px;
    font-weight: 700;
    line-height: 1;
    color: var(--text-2);
    min-width: 24px;
  }
  .sign.neg {
    color: var(--neg);
  }
  .sign.pos {
    color: var(--pos);
  }
  .sign.transfer {
    color: var(--accent);
  }
  .amount {
    flex: 1;
    min-width: 0;
    border: none;
    outline: none;
    background: none;
    font-size: 40px;
    font-weight: 700;
    letter-spacing: -0.02em;
    padding: 0;
  }
  .amount-box .cur {
    font-size: 28px;
    font-weight: 600;
    color: var(--text-2);
  }
  .flip-row {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: -4px;
  }
  .hint {
    font-size: 13px;
  }
  .block {
    display: flex;
    flex-direction: column;
    border-radius: 14px;
    padding: 2px;
    margin: -2px;
    transition: background 0.2s ease;
  }
  .block.missing,
  .amount-box.missing {
    background: var(--warn-soft);
    box-shadow: 0 0 0 1.5px var(--warn-line);
  }
  .block.missing .label {
    color: var(--warn);
  }
  .label {
    display: flex;
    align-items: center;
    gap: 6px;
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
  .small {
    font-size: 13px;
    margin: 0;
  }
  .picker-btn {
    display: flex;
    align-items: center;
    gap: 10px;
    text-align: left;
    background: var(--surface);
  }
  .picker-btn .chev {
    margin-left: auto;
    color: var(--text-3);
    display: grid;
  }
  .sw {
    width: 10px;
    height: 10px;
    border-radius: 3px;
    flex: none;
  }
  .field {
    background: var(--surface);
  }
  .row2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .row2 .field {
    min-width: 0;
    -webkit-appearance: none;
    appearance: none;
  }
  .links {
    border-radius: 14px;
    background: var(--surface);
    overflow: hidden;
  }
  .link-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
    min-height: 48px;
    padding: 8px 8px 8px 14px;
    text-align: left;
  }
  button.link-row {
    padding-right: 14px;
  }
  .link-row + .link-row {
    border-top: 1px solid var(--line);
  }
  .link-main {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .link-title {
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .part {
    display: grid;
    grid-template-columns: 92px 1fr 36px;
    gap: 8px;
    align-items: center;
  }
  .part + .part {
    margin-top: 8px;
  }
  .rest {
    display: flex;
    align-items: center;
    color: var(--text-2);
  }
  .rest.bad {
    color: var(--neg);
  }
  .unlink {
    display: grid;
    place-items: center;
    flex: none;
    width: 36px;
    height: 36px;
    border-radius: 18px;
    color: var(--text-2);
  }
  .narrow {
    width: 110px;
    min-height: 36px;
    padding: 6px 12px;
  }
  .more {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    align-self: flex-start;
    color: var(--accent);
    font-weight: 600;
    padding: 4px 2px;
  }
</style>
