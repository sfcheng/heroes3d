import type { App } from '../app';
import { artifactIcon } from './artifacts';
import { worn } from '../game/relics';
import { manageEquipment } from './equipment';
import { exchangeDialog } from './exchange';
import { heroLuck, heroMorale, heroStat, maxMana, maxMove, xpForLevel } from '../game/rules';
import { STAT_NAMES, type Hero } from '../game/types';
import { creaturePortrait, heroPortrait } from '../render/portraits';
import { CREATURES } from '../data/creatures';
import type { spoils } from '../game/warbands';
import { bindDetails, inspectCreature } from './dom';
import treasure from '../art/treasure.webp';
import { sfx } from './audio';
import { armyRow, dialog, h, movement, openModal } from './dom';
import { spellIcon, upgradeIcon } from './illustrations';
import { learnedSkill } from './levelUp';
import { openSpellbook } from './spellbook';

/** Hero sheet: stats, skills, artifacts, spells and army management. */
export function openHeroScreen(app: App, hero: Hero): Promise<void> {
  return new Promise((resolve) => {
    const p = app.game.state.players[hero.owner];
    const box = h('div', 'modal wide hero-screen');
    let picked = -1;
    const close = openModal(box);
    const done = () => {
      window.removeEventListener('keydown', onKey);
      close();
      app.refresh();
      resolve();
    };
    const onKey = (e: KeyboardEvent) => {
      if (box.parentElement?.nextElementSibling?.classList.contains('modal-back')) return;
      if (e.code === 'KeyB' && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey) openSpellbook(hero);
      if (e.code === 'Escape' || e.code === 'KeyH') done();
    };
    window.addEventListener('keydown', onKey);

    function render() {
      box.innerHTML = '';
      const next = xpForLevel(hero.level + 1), prev = xpForLevel(hero.level);
      const stat = (k: 'atk' | 'def' | 'sp' | 'kn') => {
        const total = heroStat(hero, k), bonus = total - hero[k];
        return `<div class="stat">${upgradeIcon(k)}<b>${total}</b><small>${STAT_NAMES[k]}${bonus ? ` (+${bonus})` : ''}</small></div>`;
      };
      const count = hero.spells.length;
      box.innerHTML = `
        <div class="modal-title">${hero.name}</div>
        <div class="hero-top">
          <img class="portrait" src="${heroPortrait(hero.defId, p.color)}" alt="">
          <div class="hero-summary">
            <div>Level ${hero.level} ${hero.cls}</div>
            <div class="meter"><b class="xp" style="width:${((hero.xp - prev) / (next - prev)) * 100}%"></b><span>Experience ${hero.xp} / ${next}</span></div>
            <div class="meter"><b class="mana" style="width:${(hero.mana / Math.max(1, maxMana(hero))) * 100}%"></b><span>Mana ${hero.mana} / ${maxMana(hero)}</span></div>
            <div class="meter"><b class="move" style="width:${(hero.move / maxMove(hero)) * 100}%"></b><span>Movement ${movement(hero.move)} / ${movement(maxMove(hero))}</span></div>
            <div class="minor">Morale ${heroMorale(hero) >= 0 ? '+' : ''}${heroMorale(hero)} · Luck ${heroLuck(hero) >= 0 ? '+' : ''}${heroLuck(hero)}</div>
          </div>
          <div class="stat-grid">${stat('atk')}${stat('def')}${stat('sp')}${stat('kn')}</div>
        </div>
        <div class="hero-cols">
          <div><h4>Skills</h4><div class="known-skills"></div></div>
          <div><h4>Magic</h4>
            <button class="hero-book" aria-haspopup="dialog" aria-keyshortcuts="B" title="Open spellbook (B)">
              ${spellIcon('book')}
              <span>Spellbook<small>${count} ${count === 1 ? 'spell' : 'spells'}</small></span>
            </button>
          </div>
          <div><h4>Artifacts</h4><div class="artifact-list"></div></div>
        </div>
        <h4>Army <small>click two slots to swap or merge them · Shift-click splits a stack in half</small></h4>`;
      const skills = box.querySelector('.known-skills')!;
      const artifacts = box.querySelector('.artifact-list')!;
      const gear=worn(hero);
      const manage=h('button','hero-book gear-link',artifactIcon(gear[0]??hero.artifacts[0]??'mail')+
        '<span>Equipment<small>'+gear.length+' worn · '+(hero.artifacts.length-gear.length)+' packed</small></span>');
      manage.onclick=async()=>{
        await manageEquipment(hero);
        render();
        box.querySelector<HTMLButtonElement>('.gear-link')?.focus({preventScroll:true});
      };
      artifacts.append(manage);
      const town=app.game.townAt(hero.x,hero.y);
      for(const friend of app.game.heroesOf(hero.owner)) {
        if(friend===hero) continue;
        const inTown=town && [app.game.visitingHero(town),app.game.townHero(town)].includes(friend);
        if(!inTown && !app.game.canMeet(hero,friend)) continue;
        const trade=h('button','btn small trade-link');
        trade.textContent='⇄ Trade · '+friend.name;
        trade.onclick=async()=>{
          await exchangeDialog(hero,friend,true);
          picked=-1;
          render();
          box.querySelector<HTMLButtonElement>('.trade-link')?.focus({preventScroll:true});
        };
        artifacts.append(trade);
      }
      for (const [id, rank] of Object.entries(hero.skills)) skills.append(learnedSkill(id, rank));
      if (!skills.childElementCount) skills.append(h('span', 'muted', 'None'));
      box.append(armyRow(hero.army, (i, e) => {
        const a = hero.army;
        if (e.shiftKey && a[i] && a[i]!.n > 1) {
          const free = a.findIndex((s) => !s);
          if (free >= 0) {
            const half = Math.floor(a[i]!.n / 2);
            a[i]!.n -= half;
            a[free] = { id: a[i]!.id, n: half };
          }
          picked = -1;
        } else if (picked < 0) {
          if (a[i]) picked = i;
        } else if (picked === i) picked = -1;
        else {
          const from = a[picked]!, to = a[i];
          if (to && to.id === from.id) {
            to.n += from.n;
            a[picked] = null;
          } else {
            a[i] = from;
            a[picked] = to;
          }
          picked = -1;
        }
        sfx('click');
        render();
      }, picked));
      const row = h('div', 'modal-buttons');
      const ok = h('button', 'btn primary', 'Close');
      ok.onclick = done;
      box.querySelector<HTMLButtonElement>('.hero-book')!.onclick = () => openSpellbook(hero);
      row.append(ok);
      box.append(row);
    }
    render();
  });
}


function rewardChoice<T extends string>(title:string, gold:number, alternative:T, art:string, amount:number,
  label:string, unit?:string, available=true) {
  sfx('treasure');
  const body = h('div','prize-pair');
  const coin = h('button','prize',`<img alt="" src="${treasure}"><strong>+${gold}</strong>Gold`);
  const other = h('button','prize',`${art}<strong>+${amount}</strong>${label}`);
  other.disabled = !available;
  body.append(coin,other);
  if (unit) {
    const info = h('button','prize-info','i');
    info.setAttribute('aria-label','Inspect '+label);
    const inspect = () => void inspectCreature(unit);
    bindDetails(other,inspect);
    info.onclick=inspect;
    body.append(info);
    if (!available) other.append(h('small','err','Army full'));
  }
  return dialog<'gold'|T>({
    title, body, buttons:[], onOpen:finish=>{
      coin.onclick=()=>finish('gold');
      other.onclick=()=>finish(alternative);
      coin.focus();
    },
  });
}

export function chestDialog(hero: Hero, gold: number, xp: number) {
  return rewardChoice('Treasure · '+hero.name,gold,'xp',upgradeIcon('wisdom'),xp,'Experience');
}

export function spoilsDialog({id,n,gold,room}:ReturnType<typeof spoils>) {
  return rewardChoice('Warband defeated',gold,'rescue',`<img alt="" src="${creaturePortrait(id)}">`,n,CREATURES[id].plural,id,room);
}
