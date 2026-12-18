<script lang="ts">
  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import { formatMoney, localDate } from '../lib/format';
  import { isHolding, isMoneyAccount, type Account } from '../lib/model';
  import { rates } from '../lib/rates.svelte';
  import { router } from '../lib/router.svelte';
  import { app } from '../lib/store.svelte';

  const m = $derived(app.model);
  const active = $derived(m.accounts.filter((a) => !a.archived));
  // «Всего» — только свободные деньги. Вложения и имущество, долги и оплаченное наперёд — отдельно.
  const regular = $derived(active.filter(isMoneyAccount));
  const assets = $derived(active.filter(isHolding));
  const debts = $derived(active.filter((a) => a.kind === 'debt'));
  const prepaid = $derived(active.filter((a) => a.kind === 'prepaid'));
  const archived = $derived(m.accounts.filter((a) => a.archived));
  const pendingAcc = $derived(new Set(m.txns.filter((t) => t.pending).flatMap((t) => [t.account, t.toAccount])));

  const cur = $derived(app.settings.currency);
  const total = $derived.by(() => {
    if (!rates.data) return null;
    const today = localDate();
    let sum = 0;
    for (const a of regular) sum += rates.convert(m.balances.get(a.id) ?? 0, a.currency, cur, today) ?? 0;
    return sum;
  });

  const KIND: Record<string, string> = {
    bank: 'Банк',
    cash: 'Наличные',
    savings: 'Конверт',
    investment: 'Инвестиции',
    debt: 'Долг',
    prepaid: 'Оплачено наперёд',
    asset: 'Имущество',
  };

  let showArchived = $state(false);

  // ---- Ручной порядок: перетаскивание за ручку ----
  let editing = $state(false);
  let orderRegular = $state<string[]>([]);
  let orderDebts = $state<string[]>([]);
  let orderPrepaid = $state<string[]>([]);
  let orderAssets = $state<string[]>([]);
  type ListKey = 'r' | 'a' | 'd' | 'p';
  let drag = $state<{ list: ListKey; id: string; dy: number } | null>(null);
  let startY = 0;
  const ROW_H = 60;

  function startEdit() {
    orderRegular = regular.map((a) => a.id);
    orderDebts = debts.map((a) => a.id);
    orderPrepaid = prepaid.map((a) => a.id);
    orderAssets = assets.map((a) => a.id);
    editing = true;
  }

  function finishEdit() {
    editing = false;
    const before = [...regular, ...assets, ...debts, ...prepaid].map((a) => a.id).join(',');
    const order = [...orderRegular, ...orderAssets, ...orderDebts, ...orderPrepaid];
    if (order.join(',') === before) return;
    app.enqueue({
      kind: 'reorderAccounts',
      opId: crypto.randomUUID(),
      createdAt: Date.now(),
      message: 'Порядок счетов',
      order,
    });
  }

  function down(e: PointerEvent, list: ListKey, id: string) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    startY = e.clientY;
    drag = { list, id, dy: 0 };
  }

  function move(e: PointerEvent) {
    if (!drag) return;
    const arr = { r: orderRegular, a: orderAssets, d: orderDebts, p: orderPrepaid }[drag.list];
    let dy = e.clientY - startY;
    let i = arr.indexOf(drag.id);
    while (dy > ROW_H / 2 && i < arr.length - 1) {
      [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]];
      i++;
      startY += ROW_H;
      dy -= ROW_H;
    }
    while (dy < -ROW_H / 2 && i > 0) {
      [arr[i], arr[i - 1]] = [arr[i - 1], arr[i]];
      i--;
      startY -= ROW_H;
      dy += ROW_H;
    }
    drag.dy = dy;
  }

  function up() {
    drag = null;
  }

  function debtText(a: Account, bal: number): string {
    if (bal === 0) return 'в расчёте';
    return bal > 0 ? 'должен мне' : 'я должен';
  }
</script>

{#snippet card(a: Account)}
  {@const bal = m.balances.get(a.id) ?? 0}
  <a class="acc card" href={a.kind === 'asset' ? router.href('/asset', { id: a.id }) : router.href('/ops', { account: a.id })}>
    <div class="top">
      <span class="name">{a.name}</span>
      <span class="cur">{a.currency}</span>
    </div>
    <div class="kind">
      {a.kind === 'debt' ? debtText(a, bal) : (KIND[a.kind] ?? a.kind)}
      {#if pendingAcc.has(a.id)}<span class="pend" title="Есть неотправленные изменения"><Icon name="clock" size={13} /></span>{/if}
    </div>
    <div class="bal num" class:neg={bal < 0}>{formatMoney(a.kind === 'debt' ? Math.abs(bal) : bal, a.currency)}</div>
  </a>
{/snippet}

{#snippet reorderList(ids: string[], list: ListKey)}
  <div class="reorder card">
    {#each ids as id (id)}
      {@const a = m.accountById.get(id)!}
      <div
        class="rrow"
        class:dragging={drag?.id === id}
        style:transform={drag?.id === id ? `translateY(${drag.dy}px)` : undefined}>
        <span class="rname">{a.name} <span class="muted">{a.currency}</span></span>
        <span class="num muted">{formatMoney(m.balances.get(a.id) ?? 0, a.currency)}</span>
        <button
          class="handle"
          aria-label="Перетащить"
          onpointerdown={(e) => down(e, list, id)}
          onpointermove={move}
          onpointerup={up}
          onpointercancel={up}><Icon name="grip" size={20} /></button>
      </div>
    {/each}
  </div>
{/snippet}

<Header title="Счета">
  {#snippet actions()}
    {#if app.snapshot}
      <button class="edit" onclick={() => (editing ? finishEdit() : startEdit())}>{editing ? 'Готово' : 'Порядок'}</button>
    {/if}
  {/snippet}
</Header>

<div class="page">
  {#if !app.configured}
    <div class="empty card">
      <h3>Подключите данные</h3>
      <p class="muted">Приложение читает и пишет операции в приватный репозиторий GitHub. Для этого нужен токен доступа.</p>
      <a class="btn primary" href="#/settings">Открыть настройки</a>
    </div>
  {:else if !app.snapshot}
    <div class="empty card">
      {#if app.error}
        <h3>Не удалось загрузить</h3>
        <p class="muted">{app.error.message}</p>
        <a class="btn" href="#/settings">Настройки</a>
      {:else}
        <h3>Загружаю данные…</h3>
      {/if}
    </div>
  {:else if editing}
    <p class="hint muted">Перетащите счета за ручку справа. Сверху — те, которыми пользуетесь чаще. Порядок сохранится в accounts.csv.</p>
    {@render reorderList(orderRegular, 'r')}
    {#if orderAssets.length}
      <div class="section-title">Вложения и имущество</div>
      {@render reorderList(orderAssets, 'a')}
    {/if}
    {#if orderDebts.length}
      <div class="section-title">Долги</div>
      {@render reorderList(orderDebts, 'd')}
    {/if}
    {#if orderPrepaid.length}
      <div class="section-title">Оплачено наперёд</div>
      {@render reorderList(orderPrepaid, 'p')}
    {/if}
  {:else}
    {#if total !== null}
      <div class="total">
        <span class="muted">Всего на счетах</span>
        <span class="sum num">≈ {formatMoney(total, cur, { cents: 'never' })}</span>
      </div>
    {/if}
    <div class="grid">
      {#each regular as a (a.id)}{@render card(a)}{/each}
    </div>
    {#if assets.length}
      <div class="section-title">Вложения и имущество</div>
      <div class="grid">
        {#each assets as a (a.id)}{@render card(a)}{/each}
      </div>
      <p class="hint muted sub">Не свободные деньги: брокерский счёт не для вывода, имущество — сколько стоит моя доля. Во «Всего» не входят, в капитал входят.</p>
    {/if}
    {#if debts.length}
      <div class="section-title">Долги</div>
      <div class="grid">
        {#each debts as a (a.id)}{@render card(a)}{/each}
      </div>
    {/if}
    {#if prepaid.length}
      <div class="section-title">Оплачено наперёд</div>
      <div class="grid">
        {#each prepaid as a (a.id)}{@render card(a)}{/each}
      </div>
      <p class="hint muted sub">Уже заплачено за будущие месяцы: в «Всего» и капитал не входит, каждый месяц отсюда списывается его часть.</p>
    {/if}
    {#if archived.length}
      <button class="more" onclick={() => (showArchived = !showArchived)}>
        Архив · {archived.length}
        <span class="chev" class:open={showArchived}><Icon name="down" size={16} /></span>
      </button>
      {#if showArchived}
        <div class="archived card">
          {#each archived as a (a.id)}
            {@const bal = m.balances.get(a.id) ?? 0}
            <a class="arow" href={router.href('/ops', { account: a.id })}>
              <span>{a.name} <span class="muted">{a.currency}</span></span>
              <span class="num" class:muted={bal === 0}>{formatMoney(bal, a.currency)}</span>
            </a>
          {/each}
        </div>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .page {
    max-width: 720px;
    margin: 0 auto;
    padding: 4px 16px 24px;
  }
  .edit {
    color: var(--accent);
    font-weight: 600;
    padding: 8px 4px;
  }
  .total {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    padding: 4px 4px 14px;
  }
  .sum {
    font-size: 20px;
    font-weight: 700;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 10px;
  }
  .acc {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 14px 14px 14px;
    color: inherit;
    text-decoration: none;
    min-height: 112px;
    transition: transform 0.12s ease;
  }
  .acc:active {
    transform: scale(0.97);
  }
  .top {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .name {
    flex: 1;
    font-weight: 650;
    font-size: 16px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .cur {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.04em;
    padding: 2px 6px;
    border-radius: 6px;
    background: var(--surface-2);
    color: var(--text-2);
  }
  .kind {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 13px;
    color: var(--text-2);
  }
  .pend {
    display: inline-grid;
    color: var(--warn);
  }
  .bal {
    margin-top: auto;
    font-size: 21px;
    font-weight: 700;
    letter-spacing: -0.01em;
    white-space: nowrap;
  }
  .more {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 24px 4px 8px;
    font-size: 13px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.02em;
    color: var(--text-2);
  }
  .chev {
    display: grid;
    transition: transform 0.2s ease;
  }
  .chev.open {
    transform: rotate(180deg);
  }
  .archived {
    overflow: hidden;
  }
  .arow {
    display: flex;
    justify-content: space-between;
    padding: 13px 16px;
    color: inherit;
    text-decoration: none;
    border-bottom: 1px solid var(--line);
  }
  .arow:last-child {
    border-bottom: none;
  }
  .hint {
    font-size: 14px;
    margin: 0 4px 12px;
  }
  .hint.sub {
    font-size: 13px;
    margin: 8px 4px 0;
  }
  .reorder {
    overflow: hidden;
  }
  .rrow {
    position: relative;
    display: flex;
    align-items: center;
    gap: 12px;
    height: 60px;
    padding: 0 6px 0 16px;
    background: var(--surface);
    border-bottom: 1px solid var(--line);
  }
  .rrow:last-child {
    border-bottom: none;
  }
  .rrow.dragging {
    z-index: 2;
    box-shadow: var(--shadow-lg);
    border-radius: 12px;
  }
  .rname {
    flex: 1;
    font-weight: 600;
  }
  .handle {
    display: grid;
    place-items: center;
    width: 44px;
    height: 52px;
    color: var(--text-3);
    touch-action: none;
    cursor: grab;
  }
  .empty {
    padding: 24px 20px;
    text-align: center;
  }
  .empty h3 {
    margin: 0 0 8px;
  }
  .empty p {
    margin: 0 0 16px;
  }
</style>
