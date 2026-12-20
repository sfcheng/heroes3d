import { CREATURES, ABILITY_TEXT, promotionCost, type CreatureDef } from '../data/creatures';
import type { BuildingDef } from '../data/buildings';
import type { Game } from '../game/game';
import type { Army, Town } from '../game/types';
import { creaturePortrait } from '../render/portraits';
import { bindDetails, costHtml, creatureButton, dialog, h } from './dom';
import { buildingIcon, upgradeIcon } from './illustrations';
import './promotions.css';

function comparison(elite: CreatureDef) {
  const base = CREATURES[elite.baseId!];
  const body = h('div', 'promotion');
  const pair = h('div', 'rank-pair');
  for (const c of [base, elite]) {
    const item = h('div');
    item.append(creatureButton(c.id), h('b', '', c.name), h('small', '', costHtml(c.cost)));
    if (c === elite) pair.append(h('span', '', '→'));
    pair.append(item);
  }
  const stats = h('div', 'rank-stats');
  const damage = (c: CreatureDef) => (c.minDmg === c.maxDmg ? String(c.minDmg) : c.minDmg + '–' + c.maxDmg);
  const changes = [
    [upgradeIcon('atk') + 'Attack', base.attack, elite.attack],
    [upgradeIcon('def') + 'Defense', base.defense, elite.defense],
    ['Health', base.hp, elite.hp],
    ['Damage', damage(base), damage(elite)],
    ['Initiative', base.initiative, elite.initiative],
    elite.shots ? ['Shots', base.shots, elite.shots] : ['Speed', base.speed, elite.speed],
  ];
  for (const [label, old, next] of changes)
    stats.append(
      h('div', '', `<span>${label}</span><b>${old}</b>` + (old === next ? '' : ` → <strong>${next}</strong>`)),
    );
  body.append(pair, stats);
  for (const ability of elite.abilities.filter((id) => !base.abilities.includes(id)))
    body.append(h('div', 'new-trait', '✦ ' + ABILITY_TEXT[ability]));
  return body;
}

export function inspectRank(elite: CreatureDef) {
  const body = comparison(elite);
  body.append(h('div', 'rank-footer', 'Upgrade each &nbsp; ' + costHtml(promotionCost(elite))));
  return dialog<void>({
    title: 'Tier ' + elite.tier + ' · Elite',
    body,
    escape: undefined,
    buttons: [{ label: 'Close', value: undefined, primary: true }],
  });
}

export function inspectDwelling(b: BuildingDef, town: Town, game: Game, confirm = false) {
  const elite = CREATURES[b.upgrade!];
  const body = comparison(elite);
  const err = game.buildError(town, b.id);
  const price = costHtml(b.cost, game.human.res);
  body.append(
    h('div', 'rank-footer', buildingIcon(town.faction, b.id) + price + (err ? `<small>${err}</small>` : '')),
  );
  return dialog<boolean>({
    title: b.name,
    body,
    escape: false,
    buttons:
      confirm && !err
        ? [
            { label: 'Cancel', value: false },
            { label: 'Upgrade dwelling', value: true, primary: true },
          ]
        : [{ label: 'Close', value: false, primary: true }],
  });
}

export function infoControl(name: string, open: () => void) {
  const button = h('button', 'rank-info', 'i');
  button.setAttribute('aria-label', 'Inspect ' + name);
  button.onclick = open;
  return button;
}

export function rankSelector(base: CreatureDef, elite: CreatureDef, chosen: string, select: (id: string) => void) {
  const list = h('div', 'rank-selector');
  list.setAttribute('role', 'group');
  list.setAttribute('aria-label', 'Recruitment rank');
  for (const c of [base, elite]) {
    const button = creatureButton(c.id);
    button.setAttribute('aria-pressed', String(c.id === chosen));
    button.dataset.rank = c.id;
    button.onclick = () => select(c.id);
    if (c === elite) {
      button.append(h('i', 'rank-star', '✦'));
      bindDetails(button, () => inspectRank(elite));
    }
    list.append(button);
  }
  list.append(infoControl(elite.name, () => inspectRank(elite)));
  return list;
}

async function upgradeStack(g: Game, town: Town, army: Army, slot: number, owner: string, refresh: () => void) {
  const quote = g.promotion(town, army, slot);
  if (!quote) return;
  const { elite, cost, count, max, wholeOnly } = quote;
  const body = comparison(elite);
  const title = 'Upgrade · ' + owner;
  if (!max) {
    const minimum = wholeOnly ? count : 1;
    body.append(
      h(
        'div',
        'rank-footer',
        (wholeOnly ? 'Full army · whole stack only' : 'Need gold') + ' ' + costHtml(cost, g.human.res, minimum),
      ),
    );
    return dialog<void>({
      title,
      body,
      escape: undefined,
      buttons: [{ label: 'Close', value: undefined, primary: true }],
    });
  }
  const slider = h('input');
  slider.type = 'range';
  slider.min = '1';
  slider.max = slider.value = String(max);
  slider.setAttribute('aria-label', 'Troops to upgrade');
  slider.disabled = wholeOnly || max === 1;
  const value = h('div', 'rank-footer');
  value.setAttribute('aria-live', 'polite');
  const update = () => {
    value.innerHTML = `<b>${slider.value} / ${count}</b> · ${costHtml(cost)} each · Total ${costHtml(cost, undefined, slider.valueAsNumber)}`;
  };
  slider.oninput = update;
  update();
  body.append(slider, value);
  if (wholeOnly) body.append(h('small', 'muted', 'Full army · whole stack only'));
  const ok = await dialog<boolean>({
    title,
    body,
    escape: false,
    buttons: [
      { label: 'Cancel', value: false },
      { label: 'Upgrade', value: true, primary: true },
    ],
  });
  if (ok && g.promote(town, army, slot, slider.valueAsNumber)) refresh();
}

/** Keep the portrait's transfer action separate from its upgrade button. */
export function addStackUpgrades(
  row: HTMLElement,
  g: Game,
  town: Town,
  army: Army,
  owner: string,
  refresh: () => void,
) {
  Array.from(row.children).forEach((portrait, slot) => {
    if (!army[slot]) return;
    const quote = g.promotion(town, army, slot);
    if (!quote) return;
    const { base, elite, cost, max } = quote;
    const holder = h('div', 'town-stack');
    const button = h(
      'button',
      'stack-upgrade' + (max ? '' : ' short'),
      '<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M2 12V7l8-5 8 5v5l-8-5zm0 7v-5l8-5 8 5v5l-8-5z"/></svg>',
    );
    button.title =
      `Upgrade ${base.plural} → ${elite.plural} · ${cost.gold} gold each` + (max ? '' : ' · Need gold');
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-haspopup', 'dialog');
    button.onclick = () => upgradeStack(g, town, army, slot, owner, refresh);
    bindDetails(button, () => inspectRank(elite));
    portrait.replaceWith(holder);
    holder.append(portrait, button);
  });
}

export function trainingRows(g: Game, town: Town, base: CreatureDef, refresh: () => void) {
  const gate = g.visitingHero(town),
    guard = g.townHero(town);
  const rows: HTMLElement[] = [];
  function training(army: Army, owner: string) {
    for (const [slot, stack] of army.entries()) {
      if (stack?.id !== base.id) continue;
      const quote = g.promotion(town, army, slot);
      if (!quote) continue;
      const { elite, cost, count, max, wholeOnly } = quote;
      const row = h('div', 'training-row');
      const faces = h(
        'button',
        'train-pair',
        `<img alt="" src="${creaturePortrait(base.id)}"> → <img alt="" src="${creaturePortrait(elite.id)}">`,
      );
      faces.setAttribute('aria-label', 'Upgrade ' + base.plural + ' · ' + owner);
      bindDetails(faces, () => inspectRank(elite));
      const button = h('button', 'btn small', 'Upgrade');
      button.disabled = !max;
      faces.onclick = button.onclick = () => upgradeStack(g, town, army, slot, owner, refresh);
      const text = h(
        'div',
        '',
        `<b>${owner}</b><small>${count} ${base.plural} · ${costHtml(cost, g.human.res, 1)} each</small>`,
      );
      if (!max)
        text.append(
          h('small', 'err', wholeOnly ? 'Full army · need ' + costHtml(cost, g.human.res, count) : 'Need gold'),
        );
      row.append(faces, text, button);
      rows.push(row);
    }
  }
  if (gate) training(gate.army, gate.name);
  training(guard?.army ?? town.garrison, guard?.name ?? 'Garrison');
  return rows;
}
