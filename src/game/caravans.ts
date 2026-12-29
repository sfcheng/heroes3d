import { CREATURES } from '../data/creatures';
import type { Game } from './game';
import { chronicle } from './chronicle';
import { addToArmy, armyCount, canAfford, maxAffordable, pay } from './rules';
import { levelAt, RES_IDS, type Cost, type GameState, type Stack, type Town } from './types';

export interface Caravan {
  owner:number;
  origin:number;
  destination:number;
  arrival:number;
  cargo:Stack[];
}

export function freight(s:GameState,from:Town,to:Town) {
  const w=s.map.w;
  const distance=Math.hypot(from.x-to.x,(from.y%w)-(to.y%w));
  const days=Math.max(1,Math.ceil(distance/30)) + Number(levelAt(s.map,from.y)!==levelAt(s.map,to.y));
  return {days,fee:150*days};
}

export function supplies(g:Game,origin:Town) {
  return g.weeklyGrowth(origin).map(({id})=>({
    base:id, id:g.trainedRank(origin,id), stock:origin.avail[id]??0,
  })).filter(t=>t.stock>0);
}

/** Quote a fresh recruitment from dwellings. Heroes and stationed units never enter the manifest. */
export function quoteCaravan(g:Game,from:Town,to:Town,order:readonly Stack[]) {
  const s=g.state;
  if (s.winner!==null || !s.towns.includes(from) || !s.towns.includes(to) || from===to ||
      from.owner!==s.current || to.owner!==s.current || !from.buildings.includes('market') ||
      !order.length || order.length>7) return;
  const available=supplies(g,from);
  const {fee,days}=freight(s,from,to);
  const cost:Cost={gold:fee};
  const used=new Set<string>();
  const space=structuredClone(g.townHero(to)?.army ?? to.garrison);
  let fits=true;
  for(const {id,n} of order) {
    const offer=available.find(t=>t.id===id);
    if (!offer || used.has(id) || !Number.isSafeInteger(n) || n<=0 || n>offer.stock) return;
    used.add(id);
    if(!addToArmy(space,id,n)) fits=false;
    for(const k of RES_IDS) {
      const price=CREATURES[id].cost[k];
      if(price) cost[k]=(cost[k]??0)+n*price;
    }
  }
  return {cost,fee,days,fits,affordable:canAfford(s.players[from.owner].res,cost)};
}

export function fillCaravan(g:Game,from:Town,to:Town,reserve=0) {
  const wallet={...g.state.players[from.owner].res};
  wallet.gold-=freight(g.state,from,to).fee+reserve;
  const order:Stack[]=[];
  for(const {id,stock} of supplies(g,from).reverse()) {
    const c=CREATURES[id];
    const n=Math.min(maxAffordable(wallet,c.cost),stock);
    if(n<=0) continue;
    const quote=quoteCaravan(g,from,to,[...order,{id,n}]);
    if(!quote?.fits) continue;
    order.push({id,n});
    pay(wallet,c.cost,n);
  }
  return order;
}

export function sendCaravan(g:Game,from:Town,to:Town,order:readonly Stack[]) {
  const quote=quoteCaravan(g,from,to,order);
  if(!quote?.affordable || !quote.fits) return;
  const s=g.state,owner=from.owner;
  pay(s.players[owner].res,quote.cost);
  for(const {id,n} of order) from.avail[CREATURES[id].baseId ?? id]-=n;
  if(g.isHuman(owner)) g.stats.recruited+=armyCount([...order]);
  const convoy:Caravan={origin:from.id,destination:to.id,owner,arrival:s.day+quote.days,
    cargo:order.map(({id,n})=>({id,n}))};
  (s.caravans??=[]).push(convoy);
  return convoy;
}

export function deliverCaravans(g:Game) {
  const s=g.state;
  if(!s.caravans) return;
  s.caravans=s.caravans.filter(c=>{
    if(!s.players[c.owner].alive) return false;
    if(c.arrival>s.day) return true;
    const town=s.towns.find(t=>t.id===c.destination)!;
    const announce=(text:string,t:Town)=>{
      if(g.isHuman(c.owner)) {
        g.hooks.toast?.(text,t.x,t.y);
        chronicle(s,'delivery',t,'Caravan',text);
      }
    };
    if(town.owner!==c.owner) {
      // Lost gates never give away paid troops. Return to the sender, or the nearest friendly gate.
      const home=g.townsOf(c.owner).sort((a,b)=>freight(s,town,a).days-freight(s,town,b).days);
      const next=home.find(t=>t.id===c.origin)??home[0];
      if(!next) return true;
      c.destination=next.id;
      c.arrival=s.day+freight(s,town,next).days;
      announce('Caravan diverted to '+next.name,next);
      return true;
    }
    const army=g.townHero(town)?.army??town.garrison;
    const before=armyCount(c.cargo);
    c.cargo=c.cargo.filter(stack=>!addToArmy(army,stack.id,stack.n));
    const delivered=before-armyCount(c.cargo);
    if(delivered) announce(town.name+' · +'+delivered+' reinforcements',town);
    if(c.cargo.length && c.arrival===s.day) announce(town.name+' · Clear garrison space',town);
    return !!c.cargo.length;
  });
}
