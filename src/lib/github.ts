// GitHub REST API client for the private data repository.
// Reads go through the Git Data API: branch → commit → tree → the blobs that changed.
// Writes are one commit per action: a new tree, a commit, moving the branch without force.
// If the branch has moved meanwhile, GitHub returns 422 and the action is applied to the fresh version again.

export interface RepoConf {
  token: string;
  owner: string;
  repo: string;
  branch: string;
}

export class GitHubError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** No answer from GitHub: no network, or the connection dropped. */
export class NetworkError extends Error {}

async function api<T>(conf: RepoConf, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${conf.token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  let res: Response;
  let text: string;
  try {
    res = await fetch(`https://api.github.com/repos/${conf.owner}/${conf.repo}${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: 'no-store',
    });
    text = await res.text();
  } catch (e) {
    throw new NetworkError(e instanceof Error ? e.message : String(e));
  }
  if (!res.ok) {
    let msg = res.statusText;
    try {
      msg = JSON.parse(text).message ?? msg;
    } catch {
      /* the response is not JSON */
    }
    throw new GitHubError(res.status, msg);
  }
  return JSON.parse(text) as T;
}

export async function getHead(conf: RepoConf): Promise<string> {
  const r = await api<{ object: { sha: string } }>(conf, `/git/ref/heads/${encodeURIComponent(conf.branch)}`);
  return r.object.sha;
}

export async function getCommitTree(conf: RepoConf, commit: string): Promise<string> {
  const r = await api<{ tree: { sha: string } }>(conf, `/git/commits/${commit}`);
  return r.tree.sha;
}

export interface TreeEntry {
  path: string;
  type: string;
  sha: string;
}

export async function getTree(conf: RepoConf, tree: string): Promise<TreeEntry[]> {
  const r = await api<{ tree: TreeEntry[]; truncated: boolean }>(conf, `/git/trees/${tree}?recursive=1`);
  // An incomplete list is dangerous: a file missing from it would be created anew over the real one on write.
  if (r.truncated) throw new Error('Репозиторий слишком большой: GitHub отдал не все файлы.');
  return r.tree;
}

export async function getBlobText(conf: RepoConf, sha: string): Promise<string> {
  const r = await api<{ content: string; encoding: string }>(conf, `/git/blobs/${sha}`);
  if (r.encoding !== 'base64') return r.content;
  const bin = atob(r.content.replace(/\s/g, ''));
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export async function createTree(conf: RepoConf, baseTree: string, files: { path: string; content: string }[]): Promise<string> {
  const r = await api<{ sha: string }>(conf, '/git/trees', {
    method: 'POST',
    body: {
      base_tree: baseTree,
      tree: files.map((f) => ({ path: f.path, mode: '100644', type: 'blob', content: f.content })),
    },
  });
  return r.sha;
}

export async function createCommit(conf: RepoConf, message: string, tree: string, parent: string): Promise<string> {
  const r = await api<{ sha: string }>(conf, '/git/commits', {
    method: 'POST',
    body: { message, tree, parents: [parent] },
  });
  return r.sha;
}

export async function updateRef(conf: RepoConf, sha: string): Promise<void> {
  await api(conf, `/git/refs/heads/${encodeURIComponent(conf.branch)}`, {
    method: 'PATCH',
    body: { sha, force: false },
  });
}

/** The git blob sha of a text: how we check which files changed without downloading them. */
export async function blobSha(text: string): Promise<string> {
  const body = new TextEncoder().encode(text);
  const head = new TextEncoder().encode(`blob ${body.length}\0`);
  const all = new Uint8Array(head.length + body.length);
  all.set(head);
  all.set(body, head.length);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-1', all));
  return Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('');
}
