<script lang="ts">
  // A sheet sliding up from the bottom. Closes with the cross, a tap outside, Escape or a swipe down:
  // by the header from anywhere, by the content when it is scrolled to the top.
  // It fits into the visible area (see keyboard.ts), so the on-screen keyboard comes up under its last row.

  import type { Snippet } from 'svelte';
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';

  let {
    title,
    onclose,
    children,
    footer,
    view,
    guard,
  }: {
    title: string;
    onclose: () => void;
    children: Snippet;
    footer?: Snippet;
    /** What the sheet shows now. When it changes the sheet scrolls to the top: a category list isn't where the form was. */
    view?: unknown;
    /** Asked before the user closes the sheet; false keeps it open. */
    guard?: () => boolean;
  } = $props();

  let body = $state<HTMLElement>();
  $effect(() => {
    void view;
    body?.scrollTo(0, 0);
  });

  // How far the sheet is pulled down, px. While dragging it follows the finger without a transition.
  let offset = $state(0);
  let dragging = $state(false);
  let leaving = $state(false);

  function dismiss() {
    if (leaving) return;
    if (guard && !guard()) {
      offset = 0;
      return;
    }
    leaving = true;
    setTimeout(onclose, 200);
  }

  let startY = 0;
  let lastY = 0;
  let lastT = 0;
  let speed = 0;
  function begin(y: number) {
    dragging = true;
    startY = y;
    lastY = y;
    lastT = performance.now();
    speed = 0;
  }
  function follow(y: number) {
    const now = performance.now();
    speed = (y - lastY) / Math.max(1, now - lastT);
    lastY = y;
    lastT = now;
    offset = Math.max(0, y - startY);
  }
  function release() {
    if (!dragging) return;
    dragging = false;
    // Far enough, or a quick flick.
    if (offset > 120 || (speed > 0.5 && offset > 24)) dismiss();
    else offset = 0;
  }

  function headDown(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('button')) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    begin(e.clientY);
  }

  onMount(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const key = (e: KeyboardEvent) => e.key === 'Escape' && dismiss();
    window.addEventListener('keydown', key);

    // Pulling the content down while it is at the top drags the sheet. Touch only: a mouse drags by the header.
    // touchmove must not be passive, so that the pull doesn't also bounce the content.
    const el = body!;
    let x0 = 0;
    let y0 = 0;
    let mode: 'idle' | 'drag' | 'scroll' = 'idle';
    const start = (e: TouchEvent) => {
      x0 = e.touches[0].clientX;
      y0 = e.touches[0].clientY;
      mode = 'idle';
    };
    const move = (e: TouchEvent) => {
      const { clientX: x, clientY: y } = e.touches[0];
      if (mode === 'idle') {
        if (Math.abs(y - y0) < 6) return;
        mode = y > y0 && Math.abs(y - y0) > Math.abs(x - x0) && el.scrollTop <= 0 ? 'drag' : 'scroll';
        if (mode === 'drag') begin(y);
      }
      if (mode === 'drag') {
        e.preventDefault();
        follow(y);
      }
    };
    const end = () => {
      if (mode === 'drag') release();
      mode = 'idle';
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);

    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', key);
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  });
</script>

<div class="overlay" class:leaving role="presentation" onclick={dismiss} style:opacity={leaving ? 0 : Math.max(0.2, 1 - offset / 500)}></div>
<div
  class="sheet"
  class:dragging
  class:leaving
  role="dialog"
  aria-modal="true"
  aria-label={title}
  style:transform={leaving ? 'translateY(100%)' : offset ? `translateY(${offset}px)` : undefined}>
  <div class="head" role="presentation" onpointerdown={headDown} onpointermove={(e) => dragging && follow(e.clientY)} onpointerup={release} onpointercancel={release}>
    <span class="grab" aria-hidden="true"></span>
    <h2>{title}</h2>
    <button class="close" onclick={dismiss} aria-label="Закрыть"><Icon name="x" size={20} /></button>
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
  .overlay.leaving {
    transition: opacity 0.2s ease;
  }
  .sheet {
    position: fixed;
    z-index: 41;
    left: 0;
    right: 0;
    /* Inside the visible area: with the keyboard up it ends right above the keyboard. */
    top: calc(var(--vv-top, 0px) + var(--safe-top) + 12px);
    height: calc(var(--vv-height, 100dvh) - var(--safe-top) - 12px);
    max-width: 640px;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    background: var(--bg);
    border-radius: 22px 22px 0 0;
    box-shadow: var(--shadow-lg);
    animation: up 0.28s cubic-bezier(0.2, 0.9, 0.3, 1);
    transition: transform 0.25s cubic-bezier(0.2, 0.9, 0.3, 1);
  }
  .sheet.dragging {
    transition: none;
  }
  .sheet.leaving {
    transition: transform 0.2s ease-in;
  }
  .head {
    position: relative;
    display: flex;
    align-items: center;
    padding: 16px 16px 8px 20px;
    touch-action: none;
    cursor: grab;
  }
  .grab {
    position: absolute;
    top: 6px;
    left: 50%;
    width: 36px;
    height: 5px;
    margin-left: -18px;
    border-radius: 3px;
    background: var(--line-strong);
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
  /* The keyboard covers the home indicator: no room for it is needed. */
  :global(html.kb) .foot {
    padding-bottom: 10px;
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
