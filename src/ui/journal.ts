import type { App } from '../app';
import treasure from '../art/treasure.webp';
import type { ChronicleEntry } from '../game/chronicle';
import { ARTIFACTS } from '../data/heroes';
import { CREATURES } from '../data/creatures';
import { levelAt, STAT_NAMES, T_WATER, type MapObj } from '../game/types';
import { prizeLabel } from '../game/hunt';
import { completed, contracts, discoveries, objective, offers, type Contract } from '../game/expeditions';
import { beaconName } from '../game/beacons';
import { guardName } from '../game/warbands';
import { habitats, shrineRestriction } from '../game/sites';
import { SPELLS } from '../data/spells';
import { weekOf } from '../game/rules';
import { flood, pathTo } from '../game/path';
import { creaturePortrait } from '../render/portraits';
import { artifactIcon } from './artifacts';
import { buildingIcon, mineIcon, spellIcon, upgradeIcon } from './illustrations';
import { costHtml, dialog, h } from './dom';
import './journal.css';

import { MINE_NAMES } from '../game/atlas';

function siteInfo(o:MapObj, lower:boolean, app:App):[string,string] {
  switch(o.type) {
    case 'mine': return [MINE_NAMES[o.res!],mineIcon(o.res!)];
    case 'artifact': return [ARTIFACTS[o.artifact!].name,artifactIcon(o.artifact!)];
    case 'beacon': return [beaconName(o),upgradeIcon('leadership')];
    case 'statStone': return ['+1 '+STAT_NAMES[o.stat!],upgradeIcon(o.stat!)];
    case 'learnStone': return ['Learning Stone',upgradeIcon('wisdom')];
    case 'well': return ['Magic Well',spellIcon('heal')];
    case 'shrine': return [SPELLS[o.spell!].name,spellIcon(o.spell!)];
    case 'windmill': return lower ? ['Foundry',mineIcon('ore')] : ['Windmill',upgradeIcon('luck')];
    case 'habitat': return [habitats[o.creature!]+' · '+o.count,'<img src="'+creaturePortrait(o.creature!)+'" alt="">'];
    case 'monster': return [guardName(o),'<img src="'+creaturePortrait(o.creature!)+'" alt="">'];
    case 'market': return ['Marketplace',buildingIcon(app.game.human.faction,'market')];
    default: {
      const map=app.game.state.map;
      return [map.terrain[o.y*map.w+o.x]===T_WATER?'Floating Cargo':'Treasure Chest','<img alt="" src="'+treasure+'">'];
    }
  }
}

export async function openJournal(app:App) {
  const g = app.game, s = g.state, p = g.human, hero = app.hero;
  const field = hero && flood(s,hero);
  const entries = discoveries(s,p).filter(o=>!(o.type==='monster' && !objective(o,p)) &&
    o.owner !== p.id && !hero?.visited.includes(o.id) &&
    !(o.type==='shrine' && hero?.spells.includes(o.spell!)) &&
    !(o.type==='windmill' && o.week===weekOf(s.day))).map(o=>{
    const path = field && pathTo(field,o.x,o.y);
    const eta = hero && path ? g.journey(hero,path).days : undefined;
    const cost = path ? path[path.length-1].total : Infinity;
    const lower = !!levelAt(s.map,o.y);
    const guard = g.monsterNear(o.x,o.y);
    const guarded = o.type === 'monster' || !!(guard && p.explored[guard.y*s.map.w+guard.x]);
    return {o,eta,cost,lower,guarded};
  }).sort((a,b)=>a.cost-b.cost || a.o.id-b.o.id);

  let select:(site:MapObj|ChronicleEntry)=>void;
  const box = h('div','journal');
  const head = h('header','','Weekly contracts');
  const days=7-(s.day-1)%7;
  head.append(h('small','','Auto-paid · '+days+(days===1?' day':' days')+' left'));
  const board = h('div','contracts');
  const tools = h('div','journal-tools');
  const results = h('div','discoveries');
  type Filter = Contract | 'All' | 'Recruit' | 'Services' | 'Growth' | 'History';
  const filters = new Map<Filter,HTMLButtonElement>();
  let active:Filter = 'All';
  const render = (filter:Filter) => {
    active = filter;
    for (const [id,b] of filters) b.setAttribute('aria-pressed',String(filter===id));
    results.replaceChildren();
    results.scrollTop=0;
    results.classList.toggle('history',filter==='History');
    if(filter==='History') {
      const icons:Record<ChronicleEntry['kind'],string>={
        victory:upgradeIcon('offense'),defeat:upgradeIcon('defense'),contract:upgradeIcon('luck'),
        loss:upgradeIcon('def'),claim:upgradeIcon('leadership'),delivery:upgradeIcon('logistics'),
        relic:artifactIcon('helm'),level:upgradeIcon('wisdom'),
      };
      for(const e of s.chronicle??[]) {
        const alert=e.kind==='loss'||e.kind==='defeat';
        const contract=e.kind==='contract' && contracts.find(id=>offers[id].name===e.title);
        const mine=(e.kind==='claim'||e.kind==='loss') && s.objects.find(o=>o.type==='mine' && o.x===e.x && o.y===e.y);
        const relic=e.kind==='relic' && Object.values(ARTIFACTS).find(a=>a.name===e.title);
        const image=contract ? art[contract] : mine ? mineIcon(mine.res!) : relic ? artifactIcon(relic.id) : icons[e.kind];
        const row=h('button','journal-row'+(alert?' setback':''),image);
        const info=h('span'), title=h('b'), detail=h('small');
        title.textContent=e.title;
        detail.textContent=e.detail;
        info.append(title,detail);
        const stamp=h('span','journal-eta','Day '+e.day);
        stamp.append(h('small','',levelAt(s.map,e.y)?'Underground →':'Surface →'));
        row.append(info,stamp);
        row.title='Locate on map';
        row.onclick=()=>select(e);
        results.append(row);
      }
      if(!results.children.length) results.append(h('p','muted','Major events will appear here.'));
      return;
    }
    const shown = entries.filter(({o})=>!o.prize && (filter==='All' || objective(o,p)===filter ||
      (filter==='Recruit' && o.type==='habitat') ||
      (filter==='Services' && ['market','well','windmill'].includes(o.type)) ||
      (filter==='Growth' && ['statStone','learnStone','chest','shrine'].includes(o.type))));
    for (const {o,eta,lower,guarded} of shown) {
      const [name,art] = siteInfo(o,lower,app);
      const layer = lower ? 'Underground' : 'Surface';
      const lesson=o.type==='shrine' ? ' · '+((hero && shrineRestriction(hero,o.spell!))||'Shrine') : '';
      const row = h('button','journal-row',art);
      const info = h('span');
      info.append(h('b','',name),h('small',guarded ? 'danger' : '',layer+lesson+(guarded ? ' · Guarded' : '')));
      const travel = eta===undefined ? 'Locate' : eta===0 ? 'Today' : eta===1 ? 'Tomorrow' : '+'+eta+' days';
      row.append(info,h('span','journal-eta',travel+' →'));
      row.title = hero ? 'Preview route for '+hero.name : 'Locate on map';
      row.onclick = () => select(o);
      results.append(row);
    }
    results.scrollTop = 0;
    if (!shown.length) results.append(h('p','muted','No known sites. Explore to discover more.'));
  };
  const art = {hunt:upgradeIcon('offense'),claim:mineIcon('ore'),relic:upgradeIcon('luck')};
  for (const id of contracts) {
    const offer = offers[id], done = completed(s,p,id);
    const card = h('button','contract'+(done?' complete':''),art[id]);
    const text = h('span');
    text.append(h('b','',offer.name),h('small','',offer.goal),
      h('span','',done?'✓ Paid':costHtml(offer.reward)));
    card.append(text);
    card.title = 'Show matching sites';
    card.onclick=()=>render(active===id?'All':id);
    filters.set(id,card);
    board.append(card);
  }
  for (const key of ['All','Recruit','Growth','Services','History'] as const) {
    const button = h('button','btn small',key);
    button.onclick=()=>render(key);
    filters.set(key,button);
    tools.append(button);
  }
  if (hero) tools.append(h('small','route-hint',hero.name+' · Route preview'));
  render('All');
  const prize=s.objects.find(o=>o.prize);
  if(prize?.prize) {
    const sea=s.map.terrain[prize.y*s.map.w+prize.x]===T_WATER;
    const region=sea?'At sea':levelAt(s.map,prize.y)?'Underground':'Surface';
    const row=h('button','journal-row race','<img alt="" src="'+treasure+'">');
    const info=h('span');
    info.append(h('b','','Treasure race '+prize.prize+'/3 · '+region),
      h('small','','First to arrive · '+prizeLabel[prize.prize]));
    row.append(info,h('span','journal-eta','Locate →'));
    row.onclick=()=>select(prize);
    box.append(row);
  }
  box.append(head,board,tools,results);
  const site = await dialog<MapObj|ChronicleEntry|undefined>({title:'Expedition journal',body:box,wide:true,
    escape:undefined,buttons:[{label:'Close',value:undefined,primary:true}],onOpen:done=>{select=done;}});
  if (site && 'kind' in site) app.locate(site.x,site.y);
  else if (site) app.previewSite(site);
}
