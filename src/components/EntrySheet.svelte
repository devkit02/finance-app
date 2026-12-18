<script lang="ts">
  // Ввод и правка операции вручную. Новая открывается с типом, выбранным на кнопке «+», тип меняется переключателем сверху.

  import { untrack } from 'svelte';
  import { ui, type EntryState } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';
  import Sheet from './Sheet.svelte';
  import TxnForm from './TxnForm.svelte';

  let { entry }: { entry: EntryState } = $props();

  const editTxn = untrack(() => (entry.kind === 'edit' ? entry.txn : undefined));
  const refundFor = untrack(() => (entry.kind === 'refund' ? entry.purchase : undefined));
  let picking = $state(false);
  let form = $state<ReturnType<typeof TxnForm>>();

  // Выбор категории открывается с начала, а не там, где была прокручена форма.
  let anchor = $state<HTMLElement>();
  $effect(() => {
    void picking;
    anchor?.parentElement?.scrollTo(0, 0);
  });
</script>

<Sheet title={editTxn ? 'Операция' : refundFor ? 'Возврат' : 'Новая операция'} onclose={() => ui.close()}>
  <div bind:this={anchor} hidden></div>
  <TxnForm
    bind:this={form}
    txn={editTxn}
    newType={entry.kind === 'new' ? entry.type : undefined}
    {refundFor}
    onpicking={(p) => (picking = p)} />

  {#snippet footer()}
    {#if !picking}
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
  .actions {
    display: flex;
    gap: 10px;
  }
  .actions .danger {
    width: 56px;
    padding: 0;
  }
</style>
