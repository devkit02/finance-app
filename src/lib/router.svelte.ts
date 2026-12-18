// Навигация через hash: #/ops?account=mono-eur. Работает на GitHub Pages без настроек сервера.
// Без адреса открываются операции: чаще всего приложение открывают, чтобы записать расход.

const HOME = '/ops';

class Router {
  path = $state('/');
  params = $state<Record<string, string>>({});

  constructor() {
    this.read();
    window.addEventListener('hashchange', () => this.read());
  }

  private read(): void {
    const [p, q = ''] = location.hash.slice(1).split('?');
    this.path = p && p !== '/' ? p : HOME;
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
