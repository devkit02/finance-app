// Навигация через hash: #/ops?account=mono-eur. Работает на GitHub Pages без настроек сервера.
// Без адреса открываются операции: чаще всего приложение открывают, чтобы записать расход.

const HOME = '/ops';

class Router {
  path = $state('/');
  params = $state<Record<string, string>>({});
  /** How many screens of this app are behind this one in the browser history: 0 when it was opened here. */
  index = $state(0);
  private started = false;

  constructor() {
    this.read();
    window.addEventListener('hashchange', () => this.read());
  }

  private read(): void {
    const [p, q = ''] = location.hash.slice(1).split('?');
    this.path = p && p !== '/' ? p : HOME;
    this.params = Object.fromEntries(new URLSearchParams(q));
    // Each history entry remembers its place, so going back finds it again.
    const i = (history.state as { i?: number } | null)?.i;
    if (i == null) {
      this.index = this.started ? this.index + 1 : 0;
      history.replaceState({ i: this.index }, '');
    } else this.index = i;
    this.started = true;
  }

  /** Back to the previous screen of the app, or to fallback when there is none: the app was opened here. */
  back(fallback: string): void {
    if (this.index > 0) history.back();
    else location.hash = fallback;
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
