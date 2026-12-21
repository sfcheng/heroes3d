import { ABILITY_TEXT, CREATURES } from '../data/creatures';
import { upgradeIcon } from './illustrations';
import { RES_IDS, RES_NAMES, type Army, type Cost, type ResId, type Resources } from '../game/types';
import { creaturePortrait } from '../render/portraits';

import { dialog, h, inspectOnHold } from './dialog';
export { confirmDialog, dialog, h, message, modalOpen, openModal, uiRoot } from './dialog';

export const resIcon = (id: ResId) => `<i class="res res-${id}" title="${RES_NAMES[id]}"></i>`;

// Display tenths without rounding a partial move up to a full tile.
export const movement = (points: number) => (points > 0 && points < 10 ? '<0.1' : String(Math.floor(points / 10) / 10));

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

export function bindDetails(button: HTMLButtonElement, inspect: () => void) {
  button.setAttribute('aria-keyshortcuts', 'Shift+F10');
  button.addEventListener('pointerdown', (event) => {
    if (event.button === 2) inspectOnHold(event, inspect);
  });
  button.onkeydown = (event) => {
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault();
      event.stopPropagation();
      inspect();
    }
  };
}

/** Show base values. Commander bonuses and temporary battle effects are not included. */
export function inspectCreature(id: string, starting?: string) {
  const c = CREATURES[id];
  const stats = [
    [upgradeIcon('atk') + 'Attack', c.attack],
    [upgradeIcon('def') + 'Defense', c.defense],
    ['Damage', c.minDmg === c.maxDmg ? c.minDmg : c.minDmg + '–' + c.maxDmg],
    ['Health', c.hp],
    ['Speed', c.speed],
    ['Initiative', c.initiative],
  ];
  const traits = [...new Set(c.abilities.filter((a) => a !== 'shooter').map((a) => ABILITY_TEXT[a] ?? a))];
  const body = h(
    'div',
    'creature-profile',
    `
    <header><img alt="" src="${creaturePortrait(id)}">
      <div><b>Tier ${c.tier}</b> · ${c.shots ? 'Ranged · ' + c.shots + ' shots' : 'Melee'}
      ${starting ? '<p>Starting army <b>' + starting + '</b></p>' : ''}
      ${c.growth ? '<p>Base growth <b>+' + c.growth + '</b> / week</p>' : ''}
      ${costHtml(c.cost)}</div>
    </header>
    <dl>${stats.map(([label, value]) => '<div><dt>' + label + '</dt><dd>' + value + '</dd></div>').join('')}</dl>
    ${traits.map((t) => '<p>✦ ' + t.replace(' - ', ' · ') + '</p>').join('')}`,
  );
  return dialog({
    title: c.name,
    body,
    escape: undefined,
    buttons: [{ label: 'Close', value: undefined, primary: true }],
  });
}

export function creatureButton(id: string, starting?: string) {
  const b = h(
    'button',
    'creature-button',
    `<img alt="" src="${creaturePortrait(id)}">${starting ? '<span>' + starting + '</span>' : ''}`,
  );
  const name = CREATURES[id].name;
  b.type = 'button';
  b.title = name;
  b.setAttribute('aria-label', name + (starting ? ' · Starting army ' + starting : ''));
  b.onclick = () => inspectCreature(id, starting);
  bindDetails(b, () => inspectCreature(id, starting));
  return b;
}

/** A row of seven army slots. `onClick` receives the slot index. */
export function armyRow(army: Army, onClick?: (i: number, e: MouseEvent) => void, selected = -1): HTMLElement {
  const row = h('div', 'army');
  army.forEach((s, i) => {
    const slot = h(
      'button',
      'slot' + (s ? '' : ' empty') + (i === selected ? ' selected' : '') + (onClick || s ? ' clickable' : ''),
    );
    slot.type = 'button';
    slot.disabled = !onClick && !s;
    slot.setAttribute('aria-label', s ? s.n + ' ' + CREATURES[s.id].plural : 'Empty slot');
    if (s) {
      slot.title = creatureTip(s.id);
      bindDetails(slot, () => inspectCreature(s.id));
      if (!onClick) slot.onclick = () => inspectCreature(s.id);
      slot.innerHTML = `<img src="${creaturePortrait(s.id)}" alt=""><span class="count">${s.n}</span>`;
    }
    if (onClick) slot.onclick = (e) => onClick(i, e);
    row.append(slot);
  });
  return row;
}

export const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
