<script lang="ts">
  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import { app } from '../lib/store.svelte';

  let token = $state(app.settings.token);
  let repo = $state(`${app.settings.owner}/${app.settings.repo}`);
  let branch = $state(app.settings.branch);
  let showToken = $state(false);

  const dirty = $derived(
    token !== app.settings.token || repo !== `${app.settings.owner}/${app.settings.repo}` || branch !== app.settings.branch,
  );

  async function save() {
    const [owner = '', name = ''] = repo.trim().split('/');
    const repoChanged = owner !== app.settings.owner || name !== app.settings.repo || branch.trim() !== app.settings.branch;
    app.saveSettings({ token: token.trim(), owner, repo: name, branch: branch.trim() || 'main' });
    if (repoChanged && app.snapshot) await app.resetLocal();
    else await app.sync();
  }

  async function reset() {
    const n = app.outbox.length;
    const msg = n
      ? `Неотправленных изменений: ${n}. Они пропадут. Скачать данные заново?`
      : 'Стереть копию на устройстве и скачать данные заново?';
    if (confirm(msg)) await app.resetLocal();
  }

  const lastSync = $derived(app.lastSync ? new Date(app.lastSync).toLocaleString('ru', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
  const version = __APP_VERSION__;
  const buildTime = new Date(__BUILD_TIME__).toLocaleString('ru', { dateStyle: 'medium', timeStyle: 'short' });
</script>

<Header title="Настройки" />

<div class="page">
  <div class="section-title">Репозиторий с данными</div>
  <div class="card group">
    <label class="item">
      <span class="label">Токен GitHub</span>
      <div class="token">
        <input
          class="field"
          type={showToken ? 'text' : 'password'}
          bind:value={token}
          placeholder="github_pat_…"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false" />
        <button class="eye" onclick={() => (showToken = !showToken)}>{showToken ? 'Скрыть' : 'Показать'}</button>
      </div>
    </label>
    <label class="item">
      <span class="label">Репозиторий</span>
      <input class="field" bind:value={repo} placeholder="owner/repo" autocapitalize="off" spellcheck="false" />
    </label>
    <label class="item">
      <span class="label">Ветка</span>
      <input class="field" bind:value={branch} placeholder="main" autocapitalize="off" spellcheck="false" />
    </label>
    <div class="item">
      <button class="btn primary wide" onclick={save} disabled={app.syncing}>
        {dirty ? 'Сохранить и проверить' : 'Проверить подключение'}
      </button>
    </div>
  </div>
  <p class="note muted">
    Токен хранится только на этом устройстве. На iPhone приложение с экрана «Домой» хранит данные отдельно от Safari,
    поэтому токен вводится уже в нём.
  </p>
  <details class="card help">
    <summary>Как получить токен</summary>
    <ol>
      <li>
        Откройте <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener"
          >Fine-grained token <Icon name="external" size={13} /></a
        >.
      </li>
      <li>Срок действия — какой удобно. Когда истечёт, приложение попросит новый.</li>
      <li>Repository access → Only select repositories → репозиторий с данными.</li>
      <li>Permissions → Repository permissions → Contents: Read and write.</li>
      <li>Generate token, скопируйте и вставьте сюда.</li>
    </ol>
  </details>

  <div class="section-title">Синхронизация</div>
  <div class="card group">
    <div class="kv">
      <span>Состояние</span>
      <span class="muted">
        {#if !app.configured}не подключено{:else if app.syncing}идёт…{:else if app.error}<span class="neg">{app.error.message}</span
          >{:else}всё отправлено{/if}
      </span>
    </div>
    <div class="kv"><span>Последняя синхронизация</span><span class="muted">{lastSync}</span></div>
    <div class="kv">
      <span>Версия данных</span><span class="muted num">{app.snapshot?.commit.slice(0, 7) ?? '—'}</span>
    </div>
    <div class="kv"><span>Операций</span><span class="muted num">{app.model.txns.length}</span></div>
  </div>

  {#if app.outbox.length}
    <div class="section-title">Не отправлено · {app.outbox.length}</div>
    <div class="card group">
      {#each app.outbox as op (op.opId)}
        <div class="kv op">
          <span class="msg">{op.message}</span>
          <button
            class="discard"
            aria-label="Отменить"
            onclick={() => confirm('Отменить это изменение? Оно не попадёт в репозиторий.') && app.discard(op.opId)}
            ><Icon name="x" size={16} /></button>
        </div>
      {/each}
    </div>
  {/if}

  {#if app.notices.length}
    <div class="section-title">Не удалось применить</div>
    <div class="card group">
      {#each app.notices as n, i (i)}
        <div class="kv op">
          <span class="msg">{n}</span>
          <button class="discard" aria-label="Скрыть" onclick={() => app.dismissNotice(i)}><Icon name="x" size={16} /></button>
        </div>
      {/each}
    </div>
  {/if}

  <div class="section-title">Аналитика</div>
  <div class="card group">
    <div class="kv">
      <span>Пересчитывать в</span>
      <div class="cur">
        {#each ['EUR', 'UAH', 'USD'] as c (c)}
          <button class="chip" class:on={app.settings.currency === c} onclick={() => app.saveSettings({ currency: c })}>{c}</button>
        {/each}
      </div>
    </div>
  </div>
  <p class="note muted">Суммы в других валютах пересчитываются по курсу НБУ на день операции.</p>

  <div class="section-title">Данные на устройстве</div>
  <div class="card group">
    <div class="item">
      <button class="btn wide" onclick={reset} disabled={!app.configured || app.syncing}>Скачать всё заново</button>
    </div>
  </div>

  <p class="foot muted">Финансы {version} · сборка {buildTime}</p>
</div>

<style>
  .page {
    max-width: 720px;
    margin: 0 auto;
    padding: 0 16px 24px;
  }
  .group {
    overflow: hidden;
  }
  .item {
    display: block;
    padding: 12px 14px;
    border-bottom: 1px solid var(--line);
  }
  .item:last-child {
    border-bottom: none;
  }
  .token {
    display: flex;
    gap: 8px;
  }
  .token .field {
    flex: 1;
    min-width: 0;
  }
  .eye {
    color: var(--accent);
    font-weight: 600;
    padding: 0 6px;
  }
  .note {
    font-size: 13px;
    margin: 8px 4px 0;
  }
  .help {
    margin-top: 12px;
    padding: 12px 16px;
    font-size: 15px;
  }
  .help summary {
    font-weight: 600;
    color: var(--accent);
    cursor: pointer;
  }
  .help ol {
    margin: 10px 0 4px;
    padding-left: 20px;
  }
  .help li {
    margin: 6px 0;
  }
  .help a {
    color: var(--accent);
  }
  .kv {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 13px 16px;
    border-bottom: 1px solid var(--line);
    font-size: 15px;
  }
  .kv:last-child {
    border-bottom: none;
  }
  .kv > span:last-child {
    text-align: right;
  }
  .op .msg {
    flex: 1;
    font-size: 14px;
    text-align: left !important;
  }
  .discard {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 50%;
    background: var(--surface-2);
    color: var(--text-2);
    flex: none;
  }
  .cur {
    display: flex;
    gap: 6px;
  }
  .foot {
    text-align: center;
    font-size: 12px;
    margin-top: 28px;
  }
</style>
