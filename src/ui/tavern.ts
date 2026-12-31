import { HERO_LIMIT } from '../data/buildings';
import { HEROES } from '../data/heroes';
import { SPELLS, spellDesc } from '../data/spells';
import type { Game } from '../game/game';
import { heroStat } from '../game/rules';
import { FACTION_NAMES, STAT_NAMES, type Town } from '../game/types';
import { heroPortrait } from '../render/portraits';
import { artifactButton } from './artifacts';
import { packed, worn } from '../game/relics';
import { bindDetails, creatureButton, dialog, h, resIcon } from './dom';
import { heroStats, spellIcon, upgradeIcon } from './illustrations';
import { learnedSkill } from './levelUp';
import './tavern.css';

type Offer = ReturnType<Game['tavernOffers']>[number];
const stats = ['atk', 'def', 'sp', 'kn'] as const;

function offerCard(g: Game, town: Town, offer: Offer, error: string | null, hire: () => void) {
  const { hero, defId } = offer;
  const d = HEROES[defId];
  const portrait = heroPortrait(defId, g.human.color);
  const level = hero?.level ?? 1;
  const role = `${d.cls} · ${FACTION_NAMES[d.faction]}`;
  const values = hero ? stats.map((id) => heroStat(hero, id)) : d.stats;
  const skills = hero?.skills ?? { [d.skill]: 1 };

  const card = h('article', 'tavern-offer');
  card.dataset.faction = d.faction;
  card.setAttribute('aria-label', d.name);
  const face = h('button', 'tavern-portrait',
    `<img src="${portrait}" alt=""><span>Lv. ${level}</span><i aria-hidden="true">i</i>`);
  face.title = `Inspect ${d.name}`;
  face.setAttribute('aria-label', `${face.title}, level ${level}`);
  const inspect = () => {
    const profile = h('div', 'tavern-profile',
      `<div><img src="${portrait}" alt=""><div><b>Lv. ${level} · ${role}</b><p>${d.bio}</p></div></div>
       <div class="tavern-attributes">${stats.map((id, i) =>
         `<span>${upgradeIcon(id)}${STAT_NAMES[id]} <b>${values[i]}</b></span>`).join('')}</div>`);
    const list = h('div', 'tavern-skills');
    for (const [id, rank] of Object.entries(skills)) list.append(learnedSkill(id, rank));
    profile.append(list);
    for (const id of hero?.spells ?? d.spells) {
      const spell = SPELLS[id];
      profile.append(h('div', 'tavern-spell',
        `${spellIcon(id)}<span><b>${spell.name}</b> · ${spell.mana} mana<br>${spellDesc(spell, values[2], skills)}</span>`));
    }
    if (hero) {
      const gear=worn(hero);
      for(const id of gear) profile.append(artifactButton(id,gear));
      const bag=packed(hero.artifacts,gear);
      if(bag.length) profile.append(h('h4','','Backpack'));
      for(const id of bag) profile.append(artifactButton(id,gear,false));
    }
    void dialog<void>({ title: d.name, body: profile, escape: undefined,
      buttons: [{ label: 'Close', value: undefined, primary: true }] });
  };
  face.onclick = inspect;
  bindDetails(face, inspect);

  const identity = h('div', 'tavern-identity', `<strong>${d.name}</strong><span>${role}</span>`);
  identity.append(learnedSkill(d.skill, skills[d.skill]), h('div', 'tavern-stats', heroStats(values)));

  const cost = g.hireCost(hero);
  const returning = cost === 0;
  const army = h('div', 'tavern-army', returning ? '<span>Survivors</span>' : '<span>Starting army</span>');
  if (hero && returning) {
    for (const stack of hero.army) if (stack) army.append(creatureButton(stack.id, String(stack.n)));
  } else if (hero) {
    const { id, n } = g.returningStack(town);
    army.append(creatureButton(id, String(n)));
  } else {
    for (const [id, low, high] of d.army) {
      army.append(creatureButton(id, low === high ? String(low) : `${low}–${high}`));
    }
  }

  const action = returning ? 'Return' : hero ? 'Rehire' : 'Hire';
  const price = cost.toLocaleString('en-US');
  const button = h('button', 'tavern-hire', `${action}<span>${cost ? resIcon('gold') + price : 'Free'}</span>`);
  button.setAttribute('aria-label', `${action} ${d.name} for ${price} gold`);
  button.disabled = !!error;
  button.onclick = hire;
  card.append(face, identity, army, button);
  return card;
}

export function tavernPanel(g: Game, town: Town, title: HTMLElement, body: HTMLElement, hire: (offer: Offer) => void) {
  const count = g.heroesOf(town.owner).length;
  const capacity = h('div', 'tavern-capacity', `Heroes <strong>${count}/${HERO_LIMIT}</strong>`);
  title.insertBefore(capacity, title.lastElementChild);
  const offers = g.tavernOffers(town);
  const errors = offers.map(o => g.hireError(town, o.hero));
  const error = errors.find(Boolean);
  if (error || !offers.length) {
    const status = h('div', 'tavern-status', errors.includes(null) ? 'Not enough gold for paid hires' : error ?? 'No heroes available');
    status.setAttribute('role', 'status');
    body.append(status);
  }
  offers.forEach((offer, i) => body.append(offerCard(g, town, offer, errors[i], () => hire(offer))));
}
