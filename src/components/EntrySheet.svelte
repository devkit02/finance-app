<script lang="ts">
  // Ввод операции: сначала строка текста (можно диктовать микрофоном клавиатуры),
  // затем форма, заполненная из текста, которую нужно проверить и подтвердить.

  import { untrack } from 'svelte';
  import { localDate, localTime } from '../lib/format';
  import { parseSmart, type Draft } from '../lib/smart';
  import { app } from '../lib/store.svelte';
  import { ui, type EntryState } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';
  import Sheet from './Sheet.svelte';
  import TxnForm from './TxnForm.svelte';

  let { entry }: { entry: EntryState } = $props();

  const editTxn = untrack(() => (entry.kind === 'edit' ? entry.txn : undefined));
  let draft = $state<Draft | null>(null);
  let text = $state('');
  let picking = $state(false);
  let form = $state<ReturnType<typeof TxnForm>>();
  let input = $state<HTMLInputElement>();

  $effect(() => {
    if (!editTxn && !draft) input?.focus();
  });

  function emptyDraft(type: Draft['type']): Draft {
    const now = new Date();
    return {
      type,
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
      auto: new Set(),
      suggestions: [],
    };
  }

  function parse(e: Event) {
    e.preventDefault();
    if (!text.trim()) return;
    draft = parseSmart(app.model, text);
  }

  const title = $derived(editTxn ? 'Операция' : draft ? 'Проверьте' : 'Новая операция');
</script>

<Sheet {title} onclose={() => ui.close()}>
  {#if editTxn}
    <TxnForm bind:this={form} txn={editTxn} onpicking={(p) => (picking = p)} />
  {:else if draft}
    {#if !picking}
      <button class="source" onclick={() => (draft = null)}>
        <Icon name="edit" size={15} />
        <span>{text || 'Ввод вручную'}</span>
      </button>
    {/if}
    {#key draft}
      <TxnForm bind:this={form} {draft} onpicking={(p) => (picking = p)} />
    {/key}
  {:else}
    <form class="smart" onsubmit={parse}>
      <input
        bind:this={input}
        class="field"
        placeholder="Например: бильярд 20 евро моно"
        bind:value={text}
        enterkeyhint="go"
        autocomplete="off"
        autocapitalize="off" />
      <button class="btn primary" type="submit" disabled={!text.trim()} aria-label="Разобрать"><Icon name="arrow" size={20} /></button>
    </form>
    <p class="hint muted">
      Напишите или продиктуйте микрофоном клавиатуры: что, сколько, в какой валюте и с какого счёта. Приложение заполнит форму, а вы её проверите.
    </p>
    <div class="or muted">или вручную</div>
    <div class="types">
      <button class="type card" onclick={() => (draft = emptyDraft('expense'))}>Расход</button>
      <button class="type card" onclick={() => (draft = emptyDraft('income'))}>Доход</button>
      <button class="type card" onclick={() => (draft = emptyDraft('transfer'))}>Перевод</button>
    </div>
  {/if}

  {#snippet footer()}
    {#if (editTxn || draft) && !picking}
      <div class="actions">
        {#if editTxn}
          <button class="btn danger" onclick={() => form?.del()} aria-label="Удалить"><Icon name="trash" size={20} /></button>
        {/if}
        {#if editTxn?.type !== 'opening'}
          <button class="btn primary wide" onclick={() => form?.save()}>
            <Icon name="check" size={20} />{editTxn ? 'Сохранить' : 'Добавить'}
          </button>
        {/if}
      </div>
    {/if}
  {/snippet}
</Sheet>

<style>
  .smart {
    display: flex;
    gap: 8px;
  }
  .smart .field {
    flex: 1;
    background: var(--surface);
    min-height: 52px;
    font-size: 17px;
  }
  .smart .btn {
    width: 52px;
    height: 52px;
    padding: 0;
  }
  .hint {
    font-size: 14px;
    margin: 10px 2px 0;
  }
  .or {
    text-align: center;
    font-size: 13px;
    margin: 22px 0 10px;
  }
  .types {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
  }
  .type {
    height: 56px;
    font-weight: 650;
  }
  .type:active {
    transform: scale(0.97);
  }
  .source {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 10px 12px;
    margin-bottom: 14px;
    border-radius: 12px;
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 550;
    text-align: left;
  }
  .source span {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .actions {
    display: flex;
    gap: 10px;
  }
  .actions .danger {
    width: 56px;
    padding: 0;
  }
</style>
