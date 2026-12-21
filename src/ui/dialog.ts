export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export const uiRoot = () => document.getElementById('ui')!;

let modals = 0;
export const modalOpen = () => modals > 0;

// Only details created synchronously by this press use the floating view.
let inspecting: PointerEvent | undefined;
let dismissInspection: (() => void) | undefined;

export function inspectOnHold(event: PointerEvent, inspect: () => void) {
  event.preventDefault();
  dismissInspection?.();
  inspecting = event;
  try {
    inspect();
  } finally {
    inspecting = undefined;
  }
}

export function showHeldDetails(panel: HTMLElement, onClose?: () => void) {
  const press = inspecting;
  if (!press) return false;
  inspecting = undefined;
  panel.classList.add('held-details');
  panel.inert = true;
  if (panel instanceof HTMLDialogElement) panel.open = true;
  document.body.append(panel);
  const { clientX: x, clientY: y } = press;
  const place = (p: number, size: number, limit: number) => {
    if (p + size + 24 <= limit) return p + 16;
    if (p >= size + 24) return p - size - 16;
    return Math.max(8, Math.min(limit - size - 8, p - size / 2));
  };
  panel.style.left = place(x, panel.offsetWidth, innerWidth) + 'px';
  panel.style.top = place(y, panel.offsetHeight, innerHeight) + 'px';

  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  const close = () => {
    controller.abort();
    panel.remove();
    dismissInspection = undefined;
    onClose?.();
  };
  dismissInspection = close;
  window.addEventListener('pointerup', e => { if (e.pointerId === press.pointerId) close(); }, options);
  window.addEventListener('mouseup', e => { if (e.button === 2) close(); }, options);
  window.addEventListener('pointercancel', close, options);
  window.addEventListener('blur', close, options);
  window.addEventListener('resize', close, options);
  document.addEventListener('visibilitychange', close, options);
  window.addEventListener('pointermove', e => {
    // Right-drag still rotates the camera.
    if (e.pointerId === press.pointerId && (!(e.buttons & 2) ||
        (press.target instanceof HTMLCanvasElement && Math.hypot(e.clientX - x, e.clientY - y) >= 6))) close();
  }, options);
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    }
  }, options);
  return true;
}

export interface DialogButton<T> {
  label: string;
  value: T;
  primary?: boolean;
  disabled?: boolean;
}

/** Shows a modal dialog and resolves with the value of the button that was pressed. */
export function dialog<T>(o: {
  title: string;
  body: string | HTMLElement;
  buttons: DialogButton<T>[];
  wide?: boolean;
  escape?: T;
  onOpen?: (finish: (value: T) => void) => void;
}): Promise<T> {
  return new Promise((resolve) => {
    const box = h('div', 'modal' + (o.wide ? ' wide' : ''));
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', o.title);
    box.append(h('div', 'modal-title', o.title));
    const body = h('div', 'modal-body');
    if (typeof o.body === 'string') body.innerHTML = o.body;
    else body.append(o.body);
    box.append(body);
    if ('escape' in o && showHeldDetails(box, () => resolve(o.escape as T))) return;
    const row = h('div', 'modal-buttons');
    const finish = (value: T) => {
      if (!box.isConnected) return;
      close();
      resolve(value);
    };
    let focus: HTMLElement | null = null;
    for (const b of o.buttons) {
      const btn = h('button', 'btn' + (b.primary ? ' primary' : ''), b.label);
      btn.disabled = !!b.disabled;
      btn.onclick = () => finish(b.value);
      row.append(btn);
      if (!btn.disabled && (b.primary || !focus)) focus = btn;
    }
    box.append(row);
    box.onkeydown = (e) => {
      if (e.key === 'Escape' && 'escape' in o) {
        e.stopPropagation();
        e.preventDefault();
        finish(o.escape as T);
      }
      if (e.key === 'Tab') {
        const items = [...box.querySelectorAll<HTMLElement>('button:enabled, input:enabled,summary')].filter(
          (b) => b.tabIndex >= 0 && b.offsetWidth,
        );
        const first = items[0],
          last = items[items.length - 1];
        if (e.target === (e.shiftKey ? first : last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
    };
    const close = openModal(box);
    focus?.focus();
    o.onOpen?.(finish);
  });
}

export const message = (title: string, text: string) =>
  dialog<void>({ title, body: text, buttons: [{ label: 'OK', value: undefined, primary: true }] });

export const confirmDialog = (title: string, text: string, yes = 'Yes', no = 'No') =>
  dialog<boolean>({
    title,
    body: text,
    buttons: [
      { label: yes, value: true, primary: true },
      { label: no, value: false },
    ],
  });

/** Opens a custom modal; call the returned function to close it. */
export function openModal(content: HTMLElement, cls = ''): () => void {
  const previous = document.activeElement;
  const background = [...uiRoot().children].filter((e): e is HTMLElement => e instanceof HTMLElement && !e.inert);
  for (const element of background) element.inert = true;
  const back = h('div', 'modal-back ' + cls);
  // Clicking static text must leave Escape inside the active dialog. A
  // backdrop click should also preserve the active control and its selection.
  if (!content.hasAttribute('tabindex')) content.tabIndex = -1;
  back.onmousedown = (event) => {
    if (event.target === back) event.preventDefault();
  };
  back.append(content);
  uiRoot().append(back);
  modals++;
  let open = true;
  return () => {
    if (!open) return;
    open = false;
    back.remove();
    modals--;
    for (const element of background) element.inert = false;
    if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
  };
}
