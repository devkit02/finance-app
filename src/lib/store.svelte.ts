// App state: the snapshot of the repository files, the queue of unsent actions and sync.
// The snapshot and the queue live in IndexedDB, settings and the token in localStorage. All only on this device.

import { openDB } from 'idb';
import * as gh from './github';
import { assetCatchUp } from './asset';
import { localDate } from './format';
import { buildModel, isDataPath, type Files } from './model';
import { applyAll, applyOp, touchedIds, type NewOp, type Op } from './ops';

export interface Settings {
  token: string;
  owner: string;
  repo: string;
  branch: string;
  /** The currency analytics converts amounts to. */
  currency: string;
  /** Projection: income growth and expense inflation, % a year. null: as in projection.csv. */
  forecastGrowth?: number | null;
  forecastInflation?: number | null;
  /** Projection: broker accounts' return, % a year. null: as in projection.csv. */
  forecastReturn?: number | null;
}

export interface Snapshot {
  commit: string;
  tree: string;
  files: Record<string, { sha: string; text: string }>;
  /** Which set of files the app read when it downloaded the copy (DATA_FILES). */
  dataFiles?: number;
}

/** Goes up when the app starts reading new data files (isDataPath): then the copy is downloaded
 *  again even for the same commit, else a new file wouldn't appear until the next change in the repository. */
const DATA_FILES = 3;

export interface SyncError {
  kind: 'auth' | 'offline' | 'other';
  message: string;
}

const SETTINGS_KEY = 'finance.settings';
// The repository is entered in settings: its name is not in the public code. The branch is always main.
const DEFAULT_SETTINGS: Settings = { token: '', owner: '', repo: '', branch: 'main', currency: 'EUR' };

function loadSettings(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

const db = openDB('finance', 1, {
  upgrade(d) {
    d.createObjectStore('kv');
  },
});

async function idbGet<T>(key: string): Promise<T | undefined> {
  return (await db).get('kv', key);
}

async function idbSet(key: string, value: unknown): Promise<void> {
  await (await db).put('kv', value, key);
}

function texts(s: Snapshot | null): Files {
  const out: Files = {};
  if (s) for (const [p, f] of Object.entries(s.files)) out[p] = f.text;
  return out;
}

function describeError(e: unknown): SyncError {
  if (e instanceof gh.GitHubError) {
    if (e.status === 401) return { kind: 'auth', message: 'Токен не подходит или истёк. Введите новый в настройках.' };
    if (e.status === 403 && /rate limit/i.test(e.message))
      return { kind: 'other', message: 'GitHub временно ограничил запросы. Попробуйте позже.' };
    if (e.status === 403)
      return { kind: 'auth', message: 'Токену не хватает прав: нужен доступ Contents: Read and write к репозиторию с данными.' };
    if (e.status === 404)
      return { kind: 'auth', message: 'Репозиторий или ветка не найдены. Проверьте имя в настройках и доступ токена к репозиторию.' };
    return { kind: 'other', message: `GitHub ответил ${e.status}: ${e.message}` };
  }
  if (e instanceof gh.NetworkError) return { kind: 'offline', message: 'Нет связи с GitHub.' };
  return { kind: 'other', message: e instanceof Error ? e.message : String(e) };
}

class AppState {
  settings = $state<Settings>(loadSettings());
  snapshot = $state.raw<Snapshot | null>(null);
  outbox = $state.raw<Op[]>([]);
  ready = $state(false);
  syncing = $state(false);
  error = $state<SyncError | null>(null);
  notices = $state<string[]>([]);
  lastSync = $state<number | null>(Number(localStorage.getItem('finance.lastSync')) || null);
  /** Today's date: when it changes, transactions with future dates start counting in balances. */
  today = $state(localDate());

  files = $derived(applyAll(texts(this.snapshot), this.outbox));
  model = $derived(buildModel(this.files, touchedIds(this.outbox), this.today));
  configured = $derived(!!(this.settings.token && this.settings.owner && this.settings.repo && this.settings.branch));

  private again = false;
  private caughtUp = new Set<string>();
  private lastAttempt = 0;

  async init(): Promise<void> {
    const [snap, outbox] = await Promise.all([idbGet<Snapshot>('snapshot'), idbGet<Op[]>('outbox')]);
    this.snapshot = snap ?? null;
    this.outbox = outbox ?? [];
    this.ready = true;
    // The installed app's storage must not be evicted by the browser.
    navigator.storage?.persist?.().catch(() => {});
    window.addEventListener('online', () => this.sync());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      this.today = localDate();
      if (Date.now() - this.lastAttempt > 10_000) this.sync();
    });
    setInterval(() => (this.today = localDate()), 60_000);
    this.sync();
  }

  saveSettings(next: Partial<Settings>): void {
    this.settings = { ...this.settings, ...next };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
  }

  private get conf(): gh.RepoConf {
    const s = this.settings;
    return { token: s.token.trim(), owner: s.owner.trim(), repo: s.repo.trim(), branch: s.branch.trim() };
  }

  async enqueue(op: NewOp): Promise<void> {
    this.outbox = [...this.outbox, { ...op, opId: crypto.randomUUID(), createdAt: Date.now() }];
    await idbSet('outbox', this.outbox);
    void this.sync();
  }

  /** Drop an unsent action without sending it. */
  async discard(opId: string): Promise<void> {
    this.outbox = this.outbox.filter((o) => o.opId !== opId);
    await idbSet('outbox', this.outbox);
  }

  dismissNotice(i: number): void {
    this.notices = this.notices.filter((_, j) => j !== i);
  }

  async sync(): Promise<void> {
    if (!this.configured || !this.ready) return;
    if (this.syncing) {
      this.again = true;
      return;
    }
    this.syncing = true;
    this.lastAttempt = Date.now();
    try {
      do {
        this.again = false;
        const head = await gh.getHead(this.conf);
        if (head !== this.snapshot?.commit || this.snapshot?.dataFiles !== DATA_FILES) await this.pull(head);
        while (this.outbox.length) await this.pushOne(this.outbox[0]);
        // A new month has begun: the asset loss of value rows for it, written once the data is fresh.
        // Once a day per account at most, so a write that changes nothing can't loop.
        for (const op of assetCatchUp(this.model, this.today)) {
          const key = `${op.kind === 'asset' ? op.account : ''} ${this.today}`;
          if (this.caughtUp.has(key)) continue;
          this.caughtUp.add(key);
          this.outbox = [...this.outbox, { ...op, opId: crypto.randomUUID(), createdAt: Date.now() }];
          await idbSet('outbox', this.outbox);
          this.again = true;
        }
      } while (this.again);
      this.error = null;
      this.lastSync = Date.now();
      localStorage.setItem('finance.lastSync', String(this.lastSync));
    } catch (e) {
      this.error = describeError(e);
    } finally {
      this.syncing = false;
    }
  }

  /** Download the changed files of the head commit. */
  private async pull(head: string): Promise<void> {
    const conf = this.conf;
    const tree = await gh.getCommitTree(conf, head);
    const entries = (await gh.getTree(conf, tree)).filter((e) => e.type === 'blob' && isDataPath(e.path));
    const old = this.snapshot?.files ?? {};
    const files: Snapshot['files'] = {};
    await Promise.all(
      entries.map(async (e) => {
        files[e.path] = old[e.path]?.sha === e.sha ? old[e.path] : { sha: e.sha, text: await gh.getBlobText(conf, e.sha) };
      }),
    );
    this.snapshot = { commit: head, tree, files, dataFiles: DATA_FILES };
    await idbSet('snapshot', this.snapshot);
  }

  private async pushOne(op: Op): Promise<void> {
    const conf = this.conf;
    for (let attempt = 0; attempt < 5; attempt++) {
      const snap = this.snapshot!;
      const r = applyOp(texts(snap), op);
      if (r.status !== 'ok') {
        if (r.status === 'conflict') this.notices = [...this.notices, `Не отправлено «${op.message}»: ${r.reason}.`];
        await this.discard(op.opId);
        return;
      }
      const changed = r.changed.map((path) => ({ path, content: r.files[path] }));
      const tree = await gh.createTree(conf, snap.tree, changed);
      const commit = await gh.createCommit(conf, op.message, tree, snap.commit);
      try {
        await gh.updateRef(conf, commit);
      } catch (e) {
        // The branch moved while we prepared the commit: take the fresh version and apply the action again.
        if (e instanceof gh.GitHubError && (e.status === 422 || e.status === 409)) {
          await this.pull(await gh.getHead(conf));
          continue;
        }
        throw e;
      }
      const files = { ...snap.files };
      for (const f of changed) files[f.path] = { sha: await gh.blobSha(f.content), text: f.content };
      this.snapshot = { commit, tree, files, dataFiles: snap.dataFiles };
      await idbSet('snapshot', this.snapshot);
      await this.discard(op.opId);
      return;
    }
    throw new Error('Репозиторий всё время меняется, запись не прошла. Попробуйте ещё раз.');
  }

  /** Wipe the local copy and download everything again. Anything unsent is lost. */
  async resetLocal(): Promise<void> {
    this.snapshot = null;
    this.outbox = [];
    await Promise.all([idbSet('snapshot', null), idbSet('outbox', [])]);
    await this.sync();
  }
}

export const app = new AppState();
