<script lang="ts">
  // A card in place of the screen while there is no data: not connected, failed to load or still loading.

  import { app } from '../lib/store.svelte';
</script>

<div class="empty card">
  {#if !app.configured}
    <h3>Подключите данные</h3>
    <p class="muted">Приложение читает и пишет транзакции в приватный репозиторий GitHub. Для этого нужен токен доступа.</p>
    <a class="btn primary" href="#/settings">Открыть настройки</a>
  {:else if app.error}
    <h3>Не удалось загрузить</h3>
    <p class="muted">{app.error.message}</p>
    <a class="btn" href="#/settings">Настройки</a>
  {:else}
    <h3>Загружаю данные…</h3>
  {/if}
</div>

<style>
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
