import { SKILL_LEVELS, SKILLS } from '../data/heroes';
import type { LevelUp } from '../game/game';
import { heroStat } from '../game/rules';
import { PLAYER_COLORS, STAT_NAMES, type Hero, type StatId } from '../game/types';
import { heroPortrait } from '../render/portraits';
import { sfx } from './audio';
import { h, openModal } from './dom';
import { upgradeIcon } from './illustrations';
import './levelUp.css';

const statEffects: Record<StatId, string> = {
  atk: 'Raises your troops’ Attack and your hero’s strike damage.',
  def: 'Raises your troops’ Defense against melee and ranged attacks.',
  sp: 'Strengthens spells and extends the duration of enchantments.',
  kn: 'Adds 10 to your maximum mana.',
};

function details(
  source: HTMLElement,
  id: string,
  title: string,
  description: string,
  effect: string,
  value: string,
  previous?: string,
) {
  const panel = h(
    'dialog',
    'upgrade-details',
    `
    <button type="button" aria-label="Close details" autofocus>×</button>
    ${upgradeIcon(id)}<h3>${title}</h3>
    <div>${effect} ${previous === undefined ? '' : `<span>${previous} →</span>`} <strong>${value}</strong></div>
    <p>${description}</p>`,
  );
  panel.setAttribute('aria-label', title);
  panel.querySelector('button')!.onclick = () => panel.close();
  panel.onclick = (event) => {
    if (event.target !== panel) return;
    const { left, top, right, bottom } = panel.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) panel.close();
  };
  // The native dialog keeps focus and pointer input off the choice underneath it.
  panel.onkeydown = (event) => event.stopPropagation();
  panel.onclose = () => {
    panel.remove();
    source.focus({ preventScroll: true });
  };
  document.body.append(panel);
  panel.showModal();
}

function bindDetails(button: HTMLButtonElement, inspect: () => void) {
  button.setAttribute('aria-keyshortcuts', 'Shift+F10');
  button.oncontextmenu = (event) => {
    event.preventDefault();
    inspect();
  };
  button.onkeydown = (event) => {
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault();
      inspect();
    }
  };
}

function inspectSkill(button: HTMLButtonElement, id: string, rank: number, preview: boolean) {
  const skill = SKILLS[id];
  const bonus = (level: number) => `${skill.step > 0 && level ? '+' : ''}${skill.step * level}${skill.unit}`;
  details(
    button,
    id,
    `${SKILL_LEVELS[rank]} ${skill.name}`,
    skill.desc,
    skill.effect,
    bonus(rank),
    preview ? bonus(rank - 1) : undefined,
  );
}

export function learnedSkill(id: string, rank: number) {
  const button = h(
    'button',
    'known-skill',
    `${upgradeIcon(id)}<span>${SKILLS[id].name}<small>${SKILL_LEVELS[rank]}</small></span>`,
  );
  const inspect = () => inspectSkill(button, id, rank, false);
  bindDetails(button, inspect);
  button.onclick = inspect;
  return button;
}

export function levelUpDialog(hero: Hero, lu: LevelUp): Promise<string> {
  sfx('win');
  return new Promise((resolve) => {
    const box = h(
      'div',
      'modal level-up',
      `
      <h1>Level up</h1>
      <div class="level-hero">
        <img src="${heroPortrait(hero.defId, PLAYER_COLORS[hero.owner])}" alt="">
        <div><b>${hero.name}</b><span>Level ${lu.level}</span></div>
        <button class="stat-gain">${upgradeIcon(lu.stat)}<span>+1 <b>${STAT_NAMES[lu.stat]}</b></span></button>
      </div>
      <h4>Choose a skill</h4>
      <div class="skill-choices"></div>
      <footer><i aria-hidden="true"></i>Right-click for details</footer>`,
    );
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Level up');
    const close = openModal(box);
    const stat = box.querySelector<HTMLButtonElement>('.stat-gain')!;
    const inspectStat = () => {
      // grantXp has already applied the primary stat increase.
      const total = heroStat(hero, lu.stat);
      details(stat, lu.stat, STAT_NAMES[lu.stat], statEffects[lu.stat], 'Total', String(total), String(total - 1));
    };
    bindDetails(stat, inspectStat);
    stat.onclick = inspectStat;
    const choices = box.querySelector('.skill-choices')!;
    for (const id of lu.choices) {
      const rank = (hero.skills[id] ?? 0) + 1;
      const card = h('div', 'skill-card');
      const pips = [1, 2, 3].map((n) => `<i class="${n <= rank ? 'lit' : ''}"></i>`).join('');
      const button = h(
        'button',
        'skill-choice',
        `
        ${upgradeIcon(id)}<b>${SKILLS[id].name}</b>
        <span>${SKILL_LEVELS[rank]}</span><span class="rank-pips" aria-hidden="true">${pips}</span>`,
      );
      button.dataset.skill = id;
      const inspect = () => inspectSkill(button, id, rank, true);
      bindDetails(button, inspect);
      button.onclick = () => {
        close();
        resolve(id);
      };
      const info = h('button', 'skill-info', 'i');
      info.setAttribute('aria-label', `Inspect ${SKILLS[id].name}`);
      info.onclick = inspect;
      card.append(button, info);
      choices.append(card);
    }
    // Start with no default skill so holding Enter cannot spend a second level.
    box.tabIndex = -1;
    box.onkeydown = (event) => {
      if (event.key !== 'Tab') return;
      const buttons = Array.from(box.querySelectorAll('button')).filter((b) => b.offsetWidth);
      const current = buttons.findIndex((button) => button === document.activeElement);
      event.preventDefault();
      const next = event.shiftKey ? Math.max(0, current) - 1 : current + 1;
      buttons[(next + buttons.length) % buttons.length].focus();
    };
    box.focus();
  });
}
