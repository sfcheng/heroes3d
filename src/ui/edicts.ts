import type { App } from '../app';
import { decree, edictLocked, planEdict, rareResource, STUDY_MANA, TRADE_GOLD } from '../game/edicts';
import { EDICTS, RES_NAMES, type Edict } from '../game/types';
import { h } from './dialog';
import { mineIcon, spellIcon } from './illustrations';
import { sfx } from './audio';
import './edicts.css';

export function royalCouncil(app:App, onChange?:()=>void) {
  const p = app.game.human, day = app.game.state.day;
  const locked = edictLocked(p,day);
  const rare = rareResource(day);
  const options: Record<Edict,[string,string,string,string]> = {
    works: ['Public Works', mineIcon('wood'), '+1 wood & ore', 'Gain 1 wood and 1 ore each morning.'],
    trade: ['Free Trade', mineIcon('gold'), '+'+TRADE_GOLD+' gold', 'Receive extra gold each morning.'],
    study: ['Meditation', spellIcon('heal'), '+'+STUDY_MANA+' mana / hero', 'Every hero restores additional mana up to their maximum.'],
    alchemy: ['Alchemy', mineIcon(rare), '+1 '+RES_NAMES[rare].toLowerCase(), 'Rotates daily through crystal, gems, sulfur and mercury.'],
  };
  const box = h('section','council');
  const state = h('small');
  state.setAttribute('aria-live','polite');
  const head = h('header','','Royal edicts');
  head.append(state);
  const cards = h('div','decrees');
  const sync = () => {
    state.textContent = locked ? 'Locked · Changes next week' :
      p.pendingEdict ? 'Planned · Change until dawn' : 'Daily bonus · One change per week';
    EDICTS.forEach((id,i) => cards.children[i].setAttribute('aria-pressed',String(decree(p)===id)));
  };
  for (const id of EDICTS) {
    const [name,art,value,detail] = options[id];
    const card = h('button','decree',art+'<span>'+name+'<small>'+value+'</small></span>');
    card.title = detail;
    card.setAttribute('aria-description',detail);
    card.disabled = locked;
    card.onclick = () => {
      if (id === decree(p) || !planEdict(p,day,id)) return;
      sfx('click');
      sync();
      onChange?.();
    };
    cards.append(card);
  }
  sync();
  box.append(head,cards);
  return box;
}
