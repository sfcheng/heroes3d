import { CREATURES } from '../data/creatures';
import { RES_IDS, RES_NAMES, type Army, type Cost, type ResId, type Resources } from '../game/types';
import { creaturePortrait } from '../render/portraits';

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export const uiRoot = () => document.getElementById('ui')!;

let modals = 0;
export const modalOpen = () => modals > 0;

export interface DialogButton<T> {
  label: string;
  value: T;
  primary?: boolean;
}

/** Shows a modal dialog and resolves with the value of the button that was pressed. */
export function dialog<T>(o: { title: string; body: string | HTMLElement; buttons: DialogButton<T>[]; wide?: boolean }): Promise<T> {
  return new Promise((resolve) => {
    const back = h('div', 'modal-back');
    const box = h('div', 'modal' + (o.wide ? ' wide' : ''));
    box.append(h('div', 'modal-title', o.title));
    const body = h('div', 'modal-body');
    if (typeof o.body === 'string') body.innerHTML = o.body;
    else body.append(o.body);
    box.append(body);
    const row = h('div', 'modal-buttons');
    let focus: HTMLElement | null = null;
    for (const b of o.buttons) {
      const btn = h('button', 'btn' + (b.primary ? ' primary' : ''), b.label);
      btn.onclick = () => {
        back.remove();
        modals--;
        resolve(b.value);
      };
      row.append(btn);
      if (b.primary || !focus) focus = btn;
    }
    box.append(row);
    back.append(box);
    uiRoot().append(back);
    modals++;
    focus?.focus();
  });
}

export const message = (title: string, text: string) =>
  dialog<void>({ title, body: text, buttons: [{ label: 'OK', value: undefined, primary: true }] });

export const confirmDialog = (title: string, text: string, yes = 'Yes', no = 'No') =>
  dialog<boolean>({ title, body: text, buttons: [{ label: yes, value: true, primary: true }, { label: no, value: false }] });

/** Opens a custom modal; call the returned function to close it. */
export function openModal(content: HTMLElement, cls = ''): () => void {
  const back = h('div', 'modal-back ' + cls);
  back.append(content);
  uiRoot().append(back);
  modals++;
  let open = true;
  return () => {
    if (!open) return;
    open = false;
    back.remove();
    modals--;
  };
}

export const resIcon = (id: ResId) => `<i class="res res-${id}" title="${RES_NAMES[id]}"></i>`;

export function costHtml(cost: Cost, have?: Resources, times = 1): string {
  const parts: string[] = [];
  for (const k of RES_IDS) {
    const v = (cost[k] ?? 0) * times;
    if (!v) continue;
    const short = have && have[k] < v;
    parts.push(`<span class="cost${short ? ' short' : ''}">${resIcon(k)}${v}</span>`);
  }
  return parts.join(' ') || '<span class="cost">Free</span>';
}

export function creatureTip(id: string): string {
  const c = CREATURES[id];
  return `${c.name} (tier ${c.tier})\nAttack ${c.attack}  Defense ${c.defense}\nDamage ${c.minDmg}-${c.maxDmg}  Hit points ${c.hp}\nSpeed ${c.speed}  Initiative ${c.initiative}${c.shots ? `\nShots ${c.shots}` : ''}`;
}

/** A row of seven army slots. `onClick` receives the slot index. */
export function armyRow(army: Army, onClick?: (i: number, e: MouseEvent) => void, selected = -1): HTMLElement {
  const row = h('div', 'army');
  army.forEach((s, i) => {
    const slot = h('div', 'slot' + (s ? '' : ' empty') + (i === selected ? ' selected' : '') + (onClick ? ' clickable' : ''));
    if (s) {
      slot.title = creatureTip(s.id);
      slot.innerHTML = `<img src="${creaturePortrait(s.id)}" alt=""><span class="count">${s.n}</span>`;
    }
    if (onClick) slot.onclick = (e) => onClick(i, e);
    row.append(slot);
  });
  return row;
}

export const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
