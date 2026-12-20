import { CREATURES } from '../data/creatures';
import { scoutArmy } from '../game/rules';
import { FACTION_NAMES, playerColorName, type Hero, type Player } from '../game/types';
import { creaturePortrait, heroPortrait } from '../render/portraits';
import { bindDetails, h, hex, inspectCreature } from './dom';
import './scouting.css';

export function scoutingReport(hero: Hero, owner: Player, risk: string | null) {
  const report = h('div', 'scouting');
  report.style.setProperty('--banner', hex(owner.color));
  const header = h('header');
  const face = h('img');
  face.src = heroPortrait(hero.defId, owner.color);
  face.alt = '';
  const identity = h('div');
  const name = h('strong');
  name.textContent = hero.name;
  const rank = h('span');
  rank.textContent = `Lv. ${hero.level} · ${hero.cls}`;
  const player = h('small');
  player.textContent = `${playerColorName(owner)} · ${FACTION_NAMES[owner.faction]}`;
  identity.append(player, name, rank);
  header.append(face, identity);
  report.append(header);

  const summary = h('div', 'scout-summary', '<span>Enemy army</span>');
  if (risk) summary.append(h('span', '', '⚔ ' + risk + ' threat'));
  report.append(summary);
  for (const { id, quantity } of scoutArmy(hero.army)) {
    const creature = CREATURES[id];
    const row = h('button', 'scout-stack',
      `<img alt="" src="${creaturePortrait(id)}">
       <span>${quantity} <b>${creature.plural}</b></span><i aria-hidden="true">i</i>`);
    row.type = 'button';
    row.setAttribute('aria-haspopup', 'dialog');
    const inspect = () => void inspectCreature(id);
    bindDetails(row, inspect);
    row.onclick = inspect;
    report.append(row);
  }
  return report;
}
