// Навигация через hash: #/ops?account=mono-eur. Работает на GitHub Pages без настроек сервера.

class Router {
  path = $state('/');
  params = $state<Record<string, string>>({});

  constructor() {
    this.read();
    window.addEventListener('hashchange', () => this.read());
  }

  private read(): void {
    const h = location.hash.slice(1) || '/';
    const [p, q = ''] = h.split('?');
    this.path = p || '/';
    this.params = Object.fromEntries(new URLSearchParams(q));
  }

  href(path: string, params: Record<string, string | undefined> = {}): string {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
    const s = q.toString();
    return '#' + path + (s ? '?' + s : '');
  }

  go(path: string, params: Record<string, string | undefined> = {}): void {
    location.hash = this.href(path, params);
  }
}

export const router = new Router();
