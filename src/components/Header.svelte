<script lang="ts">
  import type { Snippet } from 'svelte';
  import { router } from '../lib/router.svelte';
  import Icon from './Icon.svelte';
  import SyncButton from './SyncButton.svelte';

  // back: where the back button leads when there is no screen of the app to go back to. A screen with a tab
  // has none.
  let { title, back, actions }: { title: string; back?: string; actions?: Snippet } = $props();
</script>

<header>
  <div class="row">
    {#if back}
      <a
        class="back"
        href={back}
        aria-label="Назад"
        onclick={(e) => {
          e.preventDefault();
          router.back(back);
        }}><Icon name="left" size={26} /></a>
    {/if}
    <h1>{title}</h1>
    <div class="actions">
      {@render actions?.()}
      <SyncButton />
    </div>
  </div>
</header>

<style>
  header {
    position: sticky;
    top: 0;
    z-index: 10;
    padding: calc(var(--safe-top) + 10px) 16px 10px;
    background: color-mix(in srgb, var(--bg) 82%, transparent);
    backdrop-filter: saturate(180%) blur(18px);
    -webkit-backdrop-filter: saturate(180%) blur(18px);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: 720px;
    margin: 0 auto;
    min-height: 44px;
  }
  h1 {
    flex: 1;
    margin: 0;
    font-size: 30px;
    font-weight: 750;
    letter-spacing: -0.02em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .back {
    display: grid;
    place-items: center;
    width: 36px;
    height: 40px;
    margin-left: -10px;
    color: var(--accent);
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 10px;
  }
</style>
