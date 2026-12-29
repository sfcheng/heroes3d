import type { App } from '../app';
import { battleSpeed } from '../core/preferences';
import { CREATURES, factionCreatures } from '../data/creatures';
import { SPELLS, spellDesc } from '../data/spells';
import { arenaBattle, armyRetained, champion, contender, dailyMatch, exhibition, grounds, modes, schools,
  type Champion, type Match } from '../game/arena';
import { FACTIONS, FACTION_NAMES, PLAYER_COLORS, terrainName } from '../game/types';
import { CombatScreen } from '../render/combatScreen';
import { creaturePortrait, heroPortrait } from '../render/portraits';
import { prepareSounds, sfx } from './audio';
import { armyRow, bindDetails, dialog, h, inspectCreature } from './dom';
import { buildingIcon, spellIcon } from './illustrations';
import { battleReport } from './battleReport';
import './arena.css';

const recordKey = 'valor.dailyDuel.v1';
function best(date:string) {
  try {
    const record = JSON.parse(localStorage.getItem(recordKey) ?? 'null');
    if (record?.date === date && Number.isInteger(record.score) && record.score>=0 && record.score<=100)
      return record.score as number;
  } catch { /* Records are optional. */ }
  return -1;
}

async function editTroops(side:Champion,i:number) {
  const base = factionCreatures(side.faction)[i];
  const draft = {...side.tiers[i]};
  const box = h('div','arena-edit');
  const options = h('div','rank-options');
  const cards = [base,CREATURES[base.upgradeId!]].map((unit,index)=>{
    const button = h('button','btn','<img alt="" src="'+creaturePortrait(unit.id)+'">'+unit.name);
    button.onclick=()=>{draft.elite=!!index; sync();};
    bindDetails(button,()=>inspectCreature(unit.id));
    options.append(button);
    return button;
  });
  const input = h('input');
  input.type='range';
  input.min=side.tiers.some((t,j)=>i!==j && t.n>0)?'0':'1';
  input.max=String(Math.max(10,Math.round(25000/base.power),draft.n));
  input.value=String(draft.n);
  input.setAttribute('aria-label','Stack size');
  const count = h('output');
  const step = (by:number) => {
    const b=h('button','btn',by<0?'−':'+');
    b.onclick=()=>{input.value=String(draft.n+by); sync();};
    return b;
  };
  const info = h('button','btn small','Unit details');
  info.onclick=()=>inspectCreature(draft.elite?base.upgradeId!:base.id);
  function sync() {
    draft.n=Number(input.value);
    count.textContent=draft.n ? '× '+draft.n : 'Empty';
    cards.forEach((b,j)=>b.setAttribute('aria-pressed',String(!!j===draft.elite)));
  }
  input.oninput=sync;
  sync();
  const controls = h('div','arena-size');
  controls.append(step(-1),input,step(1),count);
  box.append(options,controls,info);
  const apply=await dialog({title:'Tier '+base.tier,body:box,escape:false,
    buttons:[{label:'Cancel',value:false},{label:'Apply',value:true,primary:true}]});
  if (apply) side.tiers[i]=draft;
  return apply;
}

function selector<T extends string|number>(items:readonly T[],current:T,label:(item:T)=>string,choose:(item:T)=>void) {
  const group=h('div','arena-options');
  for(const v of items) {
    const b=h('button','btn small',label(v));
    b.setAttribute('aria-pressed',String(v===current));
    b.onclick=()=>choose(v);
    group.append(b);
  }
  return group;
}

function matchPanel(match:Match,locked:boolean,draw:()=>void) {
  const body=h('div','arena-match');
  for(const [owner,key] of (['blue','red'] as const).entries()) {
    const side=match[key], unit=contender(side,owner), hero=unit.hero!;
    const panel=h('section','arena-team '+key);
    const head=h('header','','<img alt="" src="'+heroPortrait(hero.defId,PLAYER_COLORS[owner])+'">');
    const title=h('div');
    title.append(h('small','',(owner?'Rival':'You')+' · '+FACTION_NAMES[side.faction]+' · '+side.kit),
      h('strong','',hero.name),h('span','','Attack '+hero.atk+'   ·   Defense '+hero.def+'   ·   Power '+hero.sp+'   ·   '+hero.mana+' mana'));
    head.append(title);
    panel.append(head);
    if(!locked) {
      const badges=selector(FACTIONS,side.faction,f=>buildingIcon(f,'hall4'),f=>{match[key]=champion(f,side.kit);draw();});
      FACTIONS.forEach((f,i)=>{
        const b=badges.children[i] as HTMLButtonElement;
        b.title=FACTION_NAMES[f];
        b.setAttribute('aria-label',FACTION_NAMES[f]);
      });
      panel.append(badges,selector(schools,side.kit,k=>k,k=>{match[key]=champion(side.faction,k);draw();}));
    }
    const troops=armyRow(unit.army,locked?undefined:async i=>{if(await editTroops(side,i))draw();});
    if (!locked) Array.from(troops.children).forEach((b,i)=>{
      if (!unit.army[i]) b.textContent='+';
      b.setAttribute('aria-label','Edit tier '+(i+1)+' · '+b.getAttribute('aria-label'));
    });
    const book=h('div','arena-spells');
    for(const id of hero.spells) {
      const s=SPELLS[id];
      const icon=h('button','',spellIcon(id));
      icon.title=s.name+' · '+s.mana+' mana';
      icon.setAttribute('aria-label',icon.title);
      const inspect=()=>void dialog({title:s.name,body:spellIcon(id)+' '+s.mana+' mana<p>'+spellDesc(s,hero.sp,hero.skills)+'</p>',
        escape:undefined,buttons:[{label:'Close',value:undefined}]});
      bindDetails(icon,inspect);
      icon.onclick=inspect;
      book.append(icon);
    }
    panel.append(troops,book);
    body.append(panel);
  }
  return body;
}

export async function playArena(app:App) {
  app.hud.show(false);
  const engine=app.engine, speed=engine.speed;
  const custom=exhibition();
  let daily=false;
  try {
    while(true) {
      const date=new Date().toISOString().slice(0,10);
      const today=dailyMatch(date);
      const body=h('div','arena-lobby');
      const draw=()=>{
        const focus = Array.from(body.querySelectorAll('button')).indexOf(document.activeElement as HTMLButtonElement);
        const record=best(date);
        const tabs=selector(['Custom','Daily duel'],daily?'Daily duel':'Custom',v=>v,v=>{daily=v!=='Custom';draw();});
        const match=daily?today:custom;
        body.replaceChildren(tabs,matchPanel(match,daily,draw));
        if (daily) {
          body.append(h('b','',date+' UTC · '+terrainName[match.terrain]+' · '+match.mode),
            h('small','',record < 0 ? 'Win with as much army power left as possible.' : 'Best victory · '+record+'% power retained'));
        } else {
          const settings=h('div','arena-ground');
          settings.append(selector(modes,custom.mode,v=>v,v=>{custom.mode=v;draw();}),
            selector(grounds,custom.terrain,t=>terrainName[t],t=>{custom.terrain=t;draw();}));
          body.append(settings,h('small','','Choose a preset, then click troop slots to customize. Changing presets resets that army.'));
        }
        if(focus>=0) body.querySelectorAll('button')[focus]?.focus({preventScroll:true});
      };
      draw();
      const start=await dialog({title:'Battle Arena',body,wide:true,escape:false,
        buttons:[{label:'Back',value:false},{label:'Fight',value:true,primary:true}]});
      if(!start) break;
      let again=true;
      while(again) {
        prepareSounds('battle');
        engine.speed=Number(battleSpeed.get());
        const {combat,side}=arenaBattle(daily?today:custom);
        const screen=new CombatScreen(engine,combat,side);
        const result=await screen.run(true);
        if(result.fled>=0) break;
        const won=result.winner===side, score=armyRetained(combat,side);
        const improved=daily && won && score>best(date);
        if(improved) {
          try { localStorage.setItem(recordKey,JSON.stringify({date,score})); } catch { /* Session only. */ }
        }
        sfx(won?'battleVictory':'lose');
        const report=h('div','arena-report');
        report.append(h('b','',(improved?'New best · ':'')+score+'% army power retained'));
        for(const i of [side,1-side]) {
          report.append(h('small','',combat.heroes[i]!.name+' · Survivors'),armyRow(result.armies[i]));
        }
        report.insertAdjacentHTML('beforeend',battleReport(screen.ledger,side,combat.roundNumber));
        again=await dialog({title:won?'Victory':'Defeat',body:report,wide:true,escape:false,
          buttons:[{label:'Arena',value:false,primary:won},{label:'Rematch',value:true,primary:!won}]});
      }
    }
  } finally {
    engine.speed=speed;
    engine.canvas.style.cursor='default';
    engine.renderer.clear();
  }
}
