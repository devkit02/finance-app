<script lang="ts">
  import type { Snippet } from 'svelte';
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';

  let {
    title,
    onclose,
    children,
    footer,
    view,
  }: {
    title: string;
    onclose: () => void;
    children: Snippet;
    footer?: Snippet;
    /** Что сейчас показано в листе. При смене лист прокручивается к началу: выбор категории — не там, где была форма. */
    view?: unknown;
  } = $props();

  let body = $state<HTMLElement>();
  $effect(() => {
    void view;
    body?.scrollTo(0, 0);
  });

  onMount(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onclose();
    window.addEventListener('keydown', key);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', key);
    };
  });
</script>

<div class="overlay" role="presentation" onclick={onclose}></div>
<div class="sheet" role="dialog" aria-modal="true" aria-label={title}>
  <div class="head">
    <h2>{title}</h2>
    <button class="close" onclick={onclose} aria-label="Закрыть"><Icon name="x" size={20} /></button>
  </div>
  <div class="body" bind:this={body}>
    {@render children()}
  </div>
  {#if footer}
    <div class="foot">{@render footer()}</div>
  {/if}
</div>

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 40;
    background: rgba(0, 0, 0, 0.38);
    animation: fade 0.2s ease;
  }
  .sheet {
    position: fixed;
    z-index: 41;
    left: 0;
    right: 0;
    bottom: 0;
    max-width: 640px;
    margin: 0 auto;
    height: calc(100dvh - var(--safe-top) - 12px);
    display: flex;
    flex-direction: column;
    background: var(--bg);
    border-radius: 22px 22px 0 0;
    box-shadow: var(--shadow-lg);
    animation: up 0.28s cubic-bezier(0.2, 0.9, 0.3, 1);
  }
  .head {
    display: flex;
    align-items: center;
    padding: 16px 16px 8px 20px;
  }
  h2 {
    flex: 1;
    margin: 0;
    font-size: 20px;
    font-weight: 700;
  }
  .close {
    width: 32px;
    height: 32px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--surface-3);
    color: var(--text-2);
  }
  .body {
    flex: 1;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior: contain;
    padding: 8px 16px 16px;
  }
  .foot {
    padding: 10px 16px calc(var(--safe-bottom) + 12px);
    border-top: 1px solid var(--line);
    background: var(--bg);
  }
  @keyframes up {
    from {
      transform: translateY(100%);
    }
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
</style>
