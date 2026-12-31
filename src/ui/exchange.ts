import { CREATURES } from '../data/creatures';
import { armyCount, copyArmy, equipRelics, transferTroops } from '../game/rules';
import { ARTIFACTS, SLOT_NAMES } from '../data/heroes';
import { exchangeRelics, inSlot, piecesHeld, relicSets } from '../game/relics';
import { artifactIcon,showArtifact } from './artifacts';
import { PLAYER_COLORS, type Army, type Hero } from '../game/types';
import { creaturePortrait, heroPortrait } from '../render/portraits';
import { sfx } from './audio';
import { bindDetails, creatureTip, h, inspectCreature, openModal } from './dom';
import './exchange.css';

type Picked = { side: number; slot: number };

/** The two rows are drafts. Only confirming the exchange changes the heroes. */
export function exchangeDialog(hero: Hero, friend: Hero | { name: string; army: Army }, startWithArtifacts=false): Promise<void> {
  return new Promise((resolve) => {
    const heroes: (Hero | typeof friend)[] = [hero, friend];
    const armies = heroes.map((h) => structuredClone(h.army));
    const trade = 'defId' in friend ? exchangeRelics(hero,friend) : undefined;
    let picked: Picked | null = null;
    const box = h('div', 'modal exchange');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Exchange troops');
    const close = openModal(box);
    const rows = heroes.map((leader) =>
      h(
        'section',
        'exchange-row',
        `
      <header>${'defId' in leader
        ? `<img src="${heroPortrait(leader.defId, PLAYER_COLORS[leader.owner])}" alt="">
          <div><b>${leader.name}</b><small>Level ${leader.level} · ${leader.cls}</small></div>`
        : `<div><b>${leader.name}</b><small>Garrison</small></div>`}<span></span></header>
      <div class="army" role="group" aria-label="${leader.name}"></div>`,
      ),
    );
    const controls = h('div', 'exchange-controls');
    const hint = h('div', 'exchange-hint');
    hint.setAttribute('role', 'status');
    const range = h('input');
    range.type = 'range';
    range.min = '1';
    range.setAttribute('aria-label', 'Troops to transfer');
    const amount = h('input');
    amount.type = 'number';
    amount.min = '1';
    amount.setAttribute('aria-label', 'Troop count');
    const half = h('button', 'btn small', 'Half');
    const all = h('button', 'btn small', 'All');
    const adjust = h('div', 'exchange-amount');
    adjust.append(range, amount, half, all);
    controls.append(hint, adjust);
    const actions = h('div', 'modal-buttons');
    const cancel = h('button', 'btn', 'Cancel');
    const accept = h('button', 'btn primary', 'Confirm');
    accept.disabled = true;
    actions.append(cancel, accept);
    const title=h('div','modal-title','Exchange troops');
    box.append(title, rows[0], controls, rows[1], actions);
    const bags=rows.map(row=>{
      const bag=h('div','relic-bag');
      row.append(bag);
      bag.hidden=true;
      return bag;
    });
    const showBags=h('button','btn small','Artifacts');
    const showTroops=h('button','btn small','Troops');
    if(trade) {
      const tabs=h('div','exchange-tabs');
      tabs.append(showTroops,showBags);
      title.after(tabs);
      showBags.onclick=()=>switchTab(true);
      showTroops.onclick=()=>switchTab(false);
    }
    function switchTab(trading:boolean) {
      box.classList.toggle('trading',trading);
      select(null);
      showTroops.setAttribute('aria-pressed',String(!trading));
      showBags.setAttribute('aria-pressed',String(trading));
      title.textContent=trading?'Exchange artifacts':'Exchange troops';
      box.setAttribute('aria-label',title.textContent);
      rows.forEach((row,i)=>{
        row.querySelector<HTMLElement>('.army')!.hidden=trading;
        bags[i].hidden=!trading;
      });
      if(trading) drawBags();
      else render();
    }

    function drawBags() {
      if(!trade) return;
      hint.textContent='Click to give · Swap matching slots';
      trade.draft.forEach((items,side)=>{
        const bag=bags[side];
        const gear=trade.gear[side];
        bag.replaceChildren();
        rows[side].querySelector('header span')!.textContent=gear.length+' worn · '+(items.length-gear.length)+' packed';
        items.forEach((id,index)=>{
          const {name,slot:bodyPart}=ARTIFACTS[id];
          const equipped=gear.includes(id) && items.indexOf(id)===index;
          const other=inSlot(trade.gear[1-side],bodyPart);
          const slot=h('button','relic-transfer',artifactIcon(id));
          slot.append(h('small','',equipped?SLOT_NAMES[bodyPart]:'Backpack'));
          slot.title=name+' → '+heroes[1-side].name+' · '+(other?'Backpack':SLOT_NAMES[bodyPart]);
          slot.setAttribute('aria-label',slot.title);
          const inspect=()=>void showArtifact(id,undefined,gear,equipped);
          bindDetails(slot,inspect);
          const transfer=(swap:boolean)=>{
            if(!(swap?trade.swap(side,id):trade.give(side,index))) return;
            sfx('click');
            accept.disabled=false;
            drawBags();
            (bag.querySelector<HTMLButtonElement>('.relic-transfer')??showBags).focus({preventScroll:true});
          };
          slot.onclick=()=>transfer(false);
          const info=h('button','relic-info','i');
          info.setAttribute('aria-label','Inspect '+name);
          info.onclick=inspect;
          const group=h('div','bag-piece'+(equipped?' wearing':''));
          group.append(slot,info);
          if(equipped && other && other!==id) {
            const swap=h('button','btn small','⇄ Swap');
            swap.title=name+' ⇄ '+ARTIFACTS[other].name;
            swap.setAttribute('aria-label',swap.title);
            swap.onclick=()=>transfer(true);
            group.append(swap);
          }
          bag.append(group);
        });
        if (!items.length) bag.append(h('small','','No artifacts'));
        for(const set of relicSets) {
          const n=piecesHeld(gear,set);
          if(n>=2) bag.append(h('small','set-preview',set.name+' · '+set.pairLabel+(n===3?' · '+set.fullLabel:'')));
        }
      });
    }

    function setAmount(n: number) {
      range.value = String(n);
      amount.value = range.value;
    }
    range.oninput = () => setAmount(Number(range.value));
    amount.oninput = () => {
      if (amount.validity.valid && amount.value) range.value = amount.value;
    };
    half.onclick = () => setAmount(Math.floor(Number(range.max) / 2));
    all.onclick = () => setAmount(Number(range.max));

    const buttons = rows.map((row, side) =>
      armies[side].map((_, slot) => {
        const button = h('button', 'slot');
        bindDetails(button,()=>{
          const stack=armies[side][slot];
          if(stack) inspectCreature(stack.id);
        });
        row.querySelector('.army')!.append(button);
        button.onclick = (e) => {
          if (picked && picked.side !== side) move(side, slot);
          else if (picked?.side === side && picked.slot === slot) select(null);
          else if (armies[side][slot]) select({ side, slot }, e.shiftKey);
        };
        button.ondragstart = (e) => {
          if (picked?.side !== side || picked.slot !== slot) select({ side, slot }, e.shiftKey);
          e.dataTransfer!.setData('text/plain', 'troops');
          e.dataTransfer!.effectAllowed = 'move';
        };
        button.ondragover = (e) => {
          if (picked && picked.side !== side) e.preventDefault();
        };
        button.ondrop = (e) => {
          e.preventDefault();
          if (picked && picked.side !== side) move(side, slot);
        };
        return button;
      }),
    );

    function select(next: Picked | null, split = false) {
      picked = next;
      adjust.hidden = !picked;
      hint.classList.remove('err');
      if (picked) {
        const stack = armies[picked.side][picked.slot]!;
        range.max = amount.max = String(stack.n);
        setAmount(split ? Math.ceil(stack.n / 2) : stack.n);
        half.disabled = stack.n < 2;
        hint.textContent = `${CREATURES[stack.id].name} → Choose a slot for ${heroes[1 - picked.side].name}`;
      } else {
        hint.textContent = 'Select a stack or drag it to the other army';
      }
      buttons.forEach((row, side) =>
        row.forEach((button, i) => {
          const selected = picked?.side === side && picked.slot === i;
          button.classList.toggle('selected', selected);
          button.setAttribute('aria-pressed', String(selected));
          const destination = !!picked && picked.side !== side;
          button.classList.toggle('destination', destination);
          button.disabled = !armies[side][i] && !destination;
        }),
      );
    }

    function render() {
      rows.forEach((row, side) => {
        const total = armyCount(armies[side]);
        row.querySelector('header span')!.textContent = `${total} ${total === 1 ? 'troop' : 'troops'}`;
        buttons[side].forEach((button, i) => {
          const stack = armies[side][i];
          button.draggable = !!stack;
          button.title = stack ? creatureTip(stack.id) : 'Empty slot';
          button.setAttribute('aria-label', stack ? `${stack.n} ${CREATURES[stack.id].name}` : `Empty slot ${i + 1}`);
          button.innerHTML = stack
            ? `<img src="${creaturePortrait(stack.id)}" draggable="false" alt=""><span class="count">${stack.n}</span>`
            : '<span aria-hidden="true">+</span>';
        });
      });
      select(null);
    }

    function move(side: number, slot: number) {
      if (!picked) return;
      const error = transferTroops(armies[picked.side], picked.slot, armies[side], slot, Number(amount.value),
        !('defId' in heroes[picked.side]));
      if (error) {
        hint.classList.add('err');
        hint.textContent = error;
        return;
      }
      sfx('click');
      accept.disabled = false;
      render();
      buttons[side][slot].focus({ preventScroll: true });
    }

    function finish(save: boolean) {
      if (save) {
        heroes.forEach((leader, i) => copyArmy(leader.army, armies[i]));
        if(trade) heroes.forEach((leader,i)=>{
          if('defId' in leader) equipRelics(leader,trade.draft[i],trade.gear[i]);
        });
        sfx('pickup');
      }
      close();
      resolve();
    }
    accept.onclick = () => finish(true);
    cancel.onclick = () => finish(false);
    box.onkeydown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        finish(false);
      }
      if (event.key === 'Tab') {
        const focusable = Array.from(box.querySelectorAll<HTMLElement>('button:enabled,input:enabled')).filter(el=>el.offsetWidth);
        const first = focusable[0],
          last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    switchTab(!!trade && startWithArtifacts);
    (startWithArtifacts && trade ? showBags : box.querySelector<HTMLButtonElement>('button:enabled')!).focus();
  });
}
