// On-screen keyboard: opening it right from the «+» tap, and keeping sheets above it.
//
// iOS opens the keyboard only for a focus() made inside the tap itself, but the form mounts a moment later.
// So the tap focuses a hidden decimal field at the top of the screen, and the form then moves the focus
// to its amount field: moving focus between fields keeps the keyboard open.
//
// iOS doesn't shrink the page for the keyboard: it covers the bottom and may pan the visible area up.
// trackViewport() writes the visible area into CSS variables, and sheets fit into it, so the keyboard
// slides in under the sheet's last row instead of pushing the whole app up.

let proxy: HTMLInputElement | undefined;

/** Call synchronously in a tap handler that opens a form with focusAmount(). */
export function primeKeyboard(): void {
  if (!proxy) {
    proxy = document.createElement('input');
    proxy.inputMode = 'decimal';
    proxy.setAttribute('aria-hidden', 'true');
    proxy.tabIndex = -1;
    // 16px or more, or iOS zooms in on focus; at the top, so nothing has to scroll to show it.
    proxy.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;border:0;padding:0';
    document.body.appendChild(proxy);
  }
  proxy.value = '';
  proxy.focus({ preventScroll: true });
}

/** Moves the focus to the amount field, keeping whatever was already typed into the hidden one. */
export function focusAmount(el: HTMLInputElement | undefined, set: (typed: string) => void): void {
  if (!el) return;
  const typed = proxy && document.activeElement === proxy ? proxy.value : '';
  if (typed) set(typed);
  el.focus({ preventScroll: true });
}

/** Keeps --vv-top and --vv-height on <html> equal to the visible area, and the kb class while the keyboard is up. */
export function trackViewport(): () => void {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  const root = document.documentElement;
  const update = () => {
    root.style.setProperty('--vv-top', `${vv.offsetTop}px`);
    root.style.setProperty('--vv-height', `${vv.height}px`);
    root.classList.toggle('kb', root.clientHeight - vv.height > 120);
  };
  update();
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
  return () => {
    vv.removeEventListener('resize', update);
    vv.removeEventListener('scroll', update);
  };
}
