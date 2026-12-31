import { ARTIFACT_LIST, ARTIFACTS, SLOT_NAMES, type ArtifactSlot } from '../data/heroes';
import { inSlot, packed, piecesHeld, relicSets, toggleArtifact, worn } from '../game/relics';
import { equipRelics, heroLuck, heroMorale, heroStat, maxMana, maxMove } from '../game/rules';
import { PLAYER_COLORS, STAT_NAMES, type Hero } from '../game/types';
import { heroPortrait } from '../render/portraits';
import { artifactIcon, showArtifact } from './artifacts';
import { bindDetails, dialog, h, movement } from './dom';
import { upgradeIcon } from './illustrations';
import { sfx } from './audio';
import armory from '../art/armory.webp';
import './equipment.css';

// Coordinates are percentages of the full figure, in left/right row order.
const mounts = {
  head:[49,4], neck:[53,16],
  back:[33,19], chest:[53,25],
  hands:[25,42], charm:[51,38],
  weapon:[24,51], offhand:[76,46],
  feet:[36,93], ring:[75,53],
} satisfies Record<ArtifactSlot,[number,number]>;
const slots=Object.keys(mounts) as ArtifactSlot[];

export async function manageEquipment(hero:Hero) {
  let gear=worn(hero).slice();
  const panel=h('div','loadout');
  const portrait=heroPortrait(hero.defId,PLAYER_COLORS[hero.owner]);
  let links:ResizeObserver|undefined;
  function render(focusId?:string) {
    links?.disconnect();
    const next={...hero,equipped:gear};
    const pack=packed(hero.artifacts,gear);
    const board=h('div','gear-board');
    const figure=h('div','gear-figure','<img alt="" draggable="false" src="'+armory+'">');
    const svgNS='http://www.w3.org/2000/svg';
    const lines=document.createElementNS(svgNS,'svg');
    lines.setAttribute('aria-hidden','true');
    board.append(figure,lines);
    const right=h('div','gear-summary');
    const profile=h('div','gear-profile','<img alt="" src="'+portrait+'">');
    const identity=h('div');
    const name=h('b');
    name.textContent=hero.name;
    identity.append(name,h('small','','Level '+hero.level+' · '+hero.cls));
    profile.append(identity,h('span','',gear.length+' / '+slots.length+' worn'));
    right.append(profile);
    const stats=h('div','gear-stats');
    for(const key of ['atk','def','sp','kn'] as const) {
      const current=heroStat(hero,key), value=heroStat(next,key);
      const change=current===value ? '' : '<small class="'+(value>current?'ok':'err')+'">'+(value>current?'+':'')+(value-current)+'</small>';
      stats.append(h('div','',upgradeIcon(key)+'<b>'+value+' '+change+'</b><span>'+STAT_NAMES[key]+'</span>'));
    }
    right.append(stats);
    const secondary=h('div','gear-extra');
    for(const [label,old,value] of [
      ['Mana',maxMana(hero),maxMana(next)],['Move',movement(maxMove(hero)),movement(maxMove(next))],
      ['Morale',heroMorale(hero),heroMorale(next)],['Luck',heroLuck(hero),heroLuck(next)],
    ]) secondary.append(h('span','',label+' <b>'+(old===value?value:old+' → '+value)+'</b>'));
    right.append(secondary);
    const bag=h('div','gear-pack');
    let focus:HTMLButtonElement|undefined;
    let dragging:string|undefined;
    const targets=new Map<ArtifactSlot,{tile:HTMLElement; pin:HTMLButtonElement; line:SVGPathElement}>();
    function light(selected?:ArtifactSlot) {
      for(const [slot,{tile,pin,line}] of targets) {
        for(const el of [tile,pin,line]) el.classList.toggle('lit',slot===selected);
      }
    }
    function change(id:string) {
      gear=toggleArtifact(gear,id);
      sfx('click');
      render(id);
    }
    function piece(slot:ArtifactSlot, id?:string, equipped=false, copies=1) {
      const available=inSlot(pack,slot);
      const placeholder=available??ARTIFACT_LIST.find(item=>item.slot===slot)!.id;
      const wrap=h('div','gear-piece'+(!id?' vacant':''));
      const button=h('button','gear-tile',artifactIcon(id??placeholder));
      button.append(h('span','',SLOT_NAMES[slot]));
      wrap.append(button);
      wrap.onmouseenter=()=>light(dragging?ARTIFACTS[dragging].slot:slot);
      wrap.addEventListener('focusin',()=>light(slot));
      wrap.onmouseleave=()=>{if(!dragging) light();};
      wrap.addEventListener('focusout',()=>light());
      if(!id) {
        button.disabled=!available;
        button.title=available?'Equip '+ARTIFACTS[available].name:SLOT_NAMES[slot]+' · Empty';
        if(available) button.onclick=()=>change(available);
        return wrap;
      }
      const item=ARTIFACTS[id], previous=inSlot(gear,slot);
      const duplicate=!equipped && previous===id;
      const action=equipped?'Unequip':duplicate?'Already equipped':previous?'Replace '+ARTIFACTS[previous].name:'Equip';
      button.title=item.name+' · '+item.desc+' · '+action;
      button.setAttribute('aria-label',button.title);
      if(copies>1) button.append(h('b','gear-count','×'+copies));
      const inspect=()=>void showArtifact(id,undefined,gear,equipped);
      bindDetails(button,inspect);
      const info=h('button','relic-info','i');
      info.setAttribute('aria-label','Inspect '+item.name);
      info.onclick=inspect;
      wrap.append(info);
      if(duplicate) {
        button.onclick=inspect;
        button.append(h('b','gear-spare','Spare'));
      } else {
        if(focusId===id) focus=button;
        button.onclick=()=>change(id);
        if(!equipped) {
          button.draggable=true;
          button.ondragstart=e=>{
            dragging=id;
            e.dataTransfer!.setData('text/plain',id);
            e.dataTransfer!.effectAllowed='move';
            light(slot);
          };
          button.ondragend=()=>{dragging=undefined; light();};
        }
      }
      return wrap;
    }
    for(const slot of slots) {
      const id=inSlot(gear,slot);
      const tile=piece(slot,id,true);
      const action=tile.querySelector('button')!;
      const pin=h('button','gear-pin'+(id?' filled':''));
      const [x,y]=mounts[slot];
      pin.style.left=x+'%';
      pin.style.top=y+'%';
      pin.title=action.title;
      pin.setAttribute('aria-label',SLOT_NAMES[slot]+' · '+action.title);
      pin.tabIndex=-1; // The adjacent labeled button is the keyboard target.
      pin.disabled=action.disabled;
      pin.onclick=()=>action.click();
      if(id) bindDetails(pin,()=>void showArtifact(id,undefined,gear));
      const line=document.createElementNS(svgNS,'path');
      line.classList.toggle('filled',!!id);
      targets.set(slot,{tile,pin,line});
      pin.onmouseenter=()=>light(dragging?ARTIFACTS[dragging].slot:slot);
      pin.onmouseleave=()=>{if(!dragging) light();};
      for(const target of [tile,pin]) {
        target.ondragover=e=>{
          if(dragging && ARTIFACTS[dragging].slot===slot) e.preventDefault();
        };
        target.ondrop=e=>{
          e.preventDefault();
          if(dragging && ARTIFACTS[dragging].slot===slot) change(dragging);
        };
      }
      lines.append(line);
      figure.append(pin);
      board.append(tile);
    }
    // Keep connectors attached as the board reflows and the figure scales.
    links=new ResizeObserver(()=>{
      const bounds=lines.getBoundingClientRect();
      for(const [slot,{tile,pin,line}] of targets) {
        const start=tile.getBoundingClientRect(), end=pin.getBoundingClientRect();
        const x=start.left+start.width/2-bounds.left, y=start.top+start.height/2-bounds.top;
        const px=end.left+end.width/2-bounds.left, py=end.top+end.height/2-bounds.top;
        if(slot==='charm') {
          // Take the belt guide above the off-hand marker.
          line.setAttribute('d',`M${x} ${y} H${x-42} L${x-62} ${py} H${px+7}`);
        } else {
          const bend=x+(px-x)*.58;
          const trim=7/Math.hypot(px-bend,py-y);
          line.setAttribute('d',`M${x} ${y} H${bend} L${px+(bend-px)*trim} ${py+(y-py)*trim}`);
        }
      }
    });
    links.observe(board);
    const copies=new Map<string,number>();
    for(const id of pack) copies.set(id,(copies.get(id)??0)+1);
    for(const [id,count] of copies) bag.append(piece(ARTIFACTS[id].slot,id,false,count));
    if(!pack.length) bag.append(h('small','muted','Empty'));
    right.append(h('h4','','Backpack · '+pack.length),bag);
    const sets=h('div','gear-sets');
    for(const set of relicSets) {
      const n=piecesHeld(gear,set);
      if(n<2) continue;
      const row=h('div','ok');
      row.append(h('b','',set.name+' '+n+'/3'),h('small','',set.pairLabel+(n===3?' · '+set.fullLabel:'')));
      sets.append(row);
    }
    right.append(sets);
    panel.replaceChildren(board,right,h('small','gear-hint','Click or drag to equip · Click worn gear to remove'));
    focus?.focus({preventScroll:true});
  }
  render();
  const accept=await dialog({title:'Equipment',wide:true,body:panel,escape:false,
    buttons:[{label:'Cancel',value:false},{label:'Confirm',value:true,primary:true}]});
  links?.disconnect();
  if(accept && equipRelics(hero,hero.artifacts,gear)) sfx('pickup');
}
