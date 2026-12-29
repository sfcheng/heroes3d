import { fortificationLevel, HERO_COST, HERO_LIMIT } from '../data/buildings';
import { townWatch } from './watch';
import { shrineRestriction } from './sites';
import { SPELLS } from '../data/spells';
import { fillCaravan, freight, sendCaravan } from './caravans';
import { objective, completed } from './expeditions';
import { pick } from '../core/util';
import { CREATURES } from '../data/creatures';
import type { Game } from './game';
import { flood, pathTo, type PathStep } from './path';
import { addToArmy, armyCount, armyPower, heroPower, maxAffordable, maxMana, weekOf } from './rules';
import { levelAt, type Hero, type Player, type Town } from './types';
import { monsterPower } from './warbands';
import { edictLocked, planEdict } from './edicts';

const BUILD_ORDER = [
  'dwell2', 'dwell3', 'hall2', 'dwell2Plus', 'fort', 'dwell4', 'market', 'guild1', 'hall3',
  'dwell1Plus', 'citadel', 'dwell5', 'dwell3Plus', 'dwell6', 'castle', 'dwell4Plus',
  'guild2', 'dwell7', 'hall4', 'dwell5Plus', 'guild3', 'dwell6Plus', 'guild4', 'dwell7Plus', 'guild5',
];

function runTown(g: Game, t: Town) {
  for (const id of BUILD_ORDER) {
    if (!g.buildError(t, id)) {
      g.build(t, id);
      break;
    }
  }
  reinforce(g, t);
}

function reinforce(g: Game, town: Town) {
  const hero = g.visitingHero(town) ?? g.townHero(town);
  if (hero) g.mergeGarrison(town, hero);
  const army = hero?.army ?? town.garrison;
  const basic = new Set<string>();
  for (const [slot, stack] of army.entries()) {
    if (!stack) continue;
    const quote = g.promotion(town, army, slot);
    if (quote && !g.promote(town, army, slot, quote.count)) basic.add(stack.id);
  }
  if (hero) g.recruitAll(town, basic);
}


interface Target {
  path: PathStep[];
  score: number;
}

/** Recruit through the normal town economy once field armies have moved out. */
export function secureGate(g:Game,t:Town) {
  if (g.visitingHero(t) || g.townHero(t)) return;
  const p = g.state.players[t.owner];
  const threats = townWatch(g.state,t);
  const risk = Math.max(0,...threats.map(heroPower));
  const fort = fortificationLevel(t.buildings);
  if (!risk && (!fort || p.res.gold < 4500 || g.state.day < 8)) return;
  // Keep money to replace the last hero and avoid draining the whole treasury on a lost siege.
  const reserve = !g.heroesOf(t.owner).length ? HERO_COST : risk ? 0 : 3500;
  let budget = Math.min(p.res.gold-reserve, risk ? Math.floor(p.res.gold*.65) : 750);
  const goal = risk ? Math.min(risk*.9, 9000) : 650;
  const orders = Object.keys(t.avail).map(id=>CREATURES[g.trainedRank(t,id)]);
  const weight = (c:typeof orders[number]) => c.power/(c.cost.gold || 1) * (c.shots ? 1.8 : 1);
  orders.sort((a,b)=>weight(b)-weight(a));
  for (const c of orders) {
    const missing = goal-armyPower(t.garrison);
    if (missing <= 0 || budget <= 0) break;
    const price = c.cost.gold || 1;
    const n = Math.min(Math.ceil(missing/c.power),Math.floor(budget/price));
    budget -= g.recruit(t,c.id,n)*price;
  }
}

/** When a town's recruits have been exhausted, leave a detachment from the
 * departing army. Small raiding parties should no longer trade empty gates. */
export function postGuard(g:Game,t:Town,h:Hero) {
  if (t.owner!==h.owner || g.townHero(t) || g.visitingHero(t)!==h || !g.alive(h)) return;
  const enemy = Math.max(0,...townWatch(g.state,t).map(heroPower));
  const power = armyPower(h.army);
  if (!enemy && (power<18000 || !fortificationLevel(t.buildings))) return;
  const desired = enemy ? Math.min(power*.25,Math.max(2000,enemy*.95)) : Math.min(power*.08,2500);
  let remaining = desired-armyPower(t.garrison);
  const order=h.army.map((stack,i)=>({stack,i})).filter(e=>e.stack)
    .sort((a,b)=>CREATURES[a.stack!.id].tier-CREATURES[b.stack!.id].tier);
  for (const {stack,i} of order) {
    if (!stack || remaining<=0) break;
    const unit=CREATURES[stack.id];
    if(unit.tier>5) continue;
    const n=Math.min(Math.floor(remaining/unit.power),stack.n,armyCount(h.army)-1);
    if(n<=0 || !addToArmy(t.garrison,unit.id,n)) continue;
    stack.n-=n;
    if(!stack.n) h.army[i]=null;
    remaining-=n*unit.power;
  }
}

function pickTarget(g: Game, p: Player, h: Hero): Target | null {
  const s = g.state, w = s.map.w;
  const mine = heroPower(h);
  const fl = flood(s, h, (m) => mine < monsterPower(m) * 1.5, -1, true);
  let best: Target | null = null;
  const consider = (x: number, y: number, value: number) => {
    const c = fl.cost[y * w + x];
    if (value <= 0 || !isFinite(c) || c <= 0) return;
    const score = value / (c + 300);
    if (best && score <= best.score) return;
    const path = pathTo(fl, x, y);
    if (path) best = { path, score };
  };

  // The AI builds up before it goes on the offensive: later on easier settings.
  // Until then it also keeps out of its rivals' home territory.
  const own = g.townsOf(p.id);
  const displaced = !own.length;
  const aggressive = displaced || s.day > [35, 24, 14][s.difficulty];
  const rivals = s.towns.filter((t) => t.owner >= 0 && t.owner !== p.id);
  // The underground is stored after the surface in the tile array. Project both
  // layers onto the same map for territorial influence, with a cost for changing levels.
  // Actual travel and attack scores still use the shortest legal route above.
  const nearest = (list: typeof own, x: number, y: number) => Math.min(...list.map(t =>
    s.map.levels===2 ? Math.hypot(t.x-x,t.y%w-y%w) + (levelAt(s.map,t.y)===levelAt(s.map,y) ? 0 : 18)
      : Math.hypot(t.x-x,t.y-y)));
  const rivalTurf = (x: number, y: number) =>
    own.length > 0 && rivals.length > 0 && nearest(rivals, x, y) < nearest(own, x, y) * 0.75;

  // Do not march a small raiding party into a much stronger visible army.
  // A displaced hero still has to race for a new town before the deadline.
  const dangers = displaced ? [] : s.heroes.filter(e=>e.owner!==p.id && e.stationedAt===undefined &&
    p.explored[e.y*w+e.x] && heroPower(e)>mine*1.4);
  for (const o of s.objects) {
    if (o.type!=='beacon' && dangers.some(e=>Math.hypot(e.x-o.x,e.y-o.y)<=6)) continue;
    if (o.type !== 'beacon' && !aggressive && rivalTurf(o.x, o.y)) continue;
    let v = 0;
    switch (o.type) {
      case 'beacon':
        if (o.owner !== p.id && !displaced) {
          // Break an opponent's hold first, even before open hostilities.
          v = s.dominion?.owner === o.owner ? 30000 : o.owner === -1 ? 8500 : 13000;
        }
        break;
      case 'resource': v = o.res === 'gold' ? o.amount! : 700; break;
      case 'chest': v = o.prize ? 4500 + 1000 * o.prize : 1500; break;
      case 'artifact': v = 3000; break;
      case 'mine': v = o.owner === p.id ? 0 : o.res === 'gold' ? 8000 : 4000; break;
      case 'monster': v = o.escort ? 2400 : 1200; break;
      case 'statStone': v = h.visited.includes(o.id) ? 0 : 1500; break;
      case 'learnStone': v = h.visited.includes(o.id) ? 0 : 1500; break;
      case 'shrine': v=shrineRestriction(h,o.spell!) ? 0 : 1400+600*SPELLS[o.spell!].level; break;
      case 'well': v = h.mana < maxMana(h) / 2 ? 400 : 0; break;
      case 'windmill': v = o.week === weekOf(s.day) ? 0 : 600; break;
      case 'habitat': v = Math.min(1950,g.wildLimit(h,o)*CREATURES[o.creature!].power); break;
    }
    const contract = objective(o,p);
    if (v && contract && !completed(s,p,contract)) v += 700;
    consider(o.x, o.y, v);
  }
  for (const e of s.heroes) {
    if (e.owner === p.id || e.stationedAt!==undefined || g.townAt(e.x, e.y)) continue;
    const contest = s.objects.some(o => o.type === 'beacon' && o.owner === p.id && Math.hypot(o.x-e.x,o.y-e.y) < 5);
    const invading = contest || nearest(own, e.x, e.y) <= (aggressive ? 16 : 6);
    // When a rival can retake a town next turn, intercept comparable
    // armies instead of endlessly passing them on the way to empty gates.
    const margin = aggressive && invading ? 1.05 : 1.25;
    if ((aggressive || invading) && mine > heroPower(e) * margin)
      consider(e.x, e.y, invading ? 36000 : 6000);
  }
  for (const t of s.towns) {
    if (t.owner === p.id) {
      if (g.heroAt(t.x, t.y)) continue;
      // Unpurchased weekly growth stays in the dwellings until a hero visits.
      let reinforcements = armyPower(t.garrison);
      for (const [base, count] of Object.entries(t.avail)) {
        const id = g.trainedRank(t,base);
        if (!h.army.some((stack) => !stack || stack.id === id)) continue;
        const c = CREATURES[id];
        reinforcements += Math.min(count, maxAffordable(p.res, c.cost)) * c.power;
      }
      if (reinforcements > armyPower(h.army) * 0.25) consider(t.x, t.y, 8000);
    } else if (aggressive || t.owner<0) {
      const visitor = g.heroAt(t.x, t.y);
      const guard = g.townHero(t);
      const defence = ((guard ? heroPower(guard) : armyPower(t.garrison)) + (visitor ? heroPower(visitor) : 0))
        * (1 + .09 * fortificationLevel(t.buildings));
      // A roaming army risks a closer fight as its seven-day deadline approaches.
      const margin = displaced ? Math.max(0.75, 1.2 - p.noTownDays * 0.08) : 1.3;
      if (mine > defence * margin) consider(t.x, t.y, displaced ? 100000 : 25000);
    }
  }
  return best;
}

/** Draw from a quiet market only when local recruitment could not cover a visible threat. */
export function supportFront(g: Game, p: Player, towns: Town[]) {
  if (towns.length<2 || p.res.gold<6000 || !g.heroesOf(p.id).length) return;
  const routes=g.state.caravans ?? [];
  const reserves=towns.filter(t=>t.buildings.includes('market') && !townWatch(g.state,t).length &&
    !g.visitingHero(t) && !routes.some(c=>c.owner===p.id && c.origin===t.id));
  for (const to of towns) {
    if (!reserves.length || routes.some(c=>c.owner===p.id && c.destination===to.id)) continue;
    const threat=Math.max(0,...townWatch(g.state,to).map(heroPower));
    const stationed=g.townHero(to);
    const guard=stationed ? heroPower(stationed) : armyPower(to.garrison);
    if (threat<=guard || g.visitingHero(to)) continue;
    reserves.sort((a,b)=>freight(g.state,a,to).days-freight(g.state,b,to).days);
    for(const from of reserves) {
      const order=fillCaravan(g,from,to,Math.max(4000,Math.ceil(p.res.gold*.6)));
      if (armyPower(order)<freight(g.state,from,to).fee*2) continue;
      if (sendCaravan(g,from,to,order)) return;
    }
  }
}

export async function aiTurn(g: Game, p: Player): Promise<void> {
  const s = g.state;
  if (!edictLocked(p,s.day) && !p.pendingEdict) {
    const lowMana = g.heroesOf(p.id).some(h => h.mana < maxMana(h) * .35 && h.spells.length >= 3);
    const r = p.res;
    planEdict(p,s.day, r.gold < 1800 ? 'trade' : Math.min(r.wood,r.ore) < 9 ? 'works' :
      lowMana ? 'study' : Math.min(r.crystal,r.mercury,r.sulfur,r.gems) < 3 ? 'alchemy' : 'trade');
  }
  for (const t of g.townsOf(p.id)) runTown(g, t);

  // Keep the first expansion on day 11, then budget for another hero each week.
  const count = g.heroesOf(p.id).length;
  const wantHero = count === 0 || (s.day > 10 + (count - 1) * 7 && p.res.gold > HERO_COST + 4000 * count);
  const returning = p.fled.find(h => g.hireCost(h) === 0);
  if (count < HERO_LIMIT && (wantHero || returning)) {
    for (const t of g.townsOf(p.id)) {
      const offers = g.tavernOffers(t);
      const priority = returning ?? offers[0]?.hero;
      if (offers.length && !g.hireError(t, priority)) {
        const hero = g.hire(t, priority ? { hero: priority, defId: priority.defId } : pick(s.rng, offers));
        if (hero && hero.x === t.x && hero.y === t.y) reinforce(g, t);
        break;
      }
    }
  }

  const heroes = g.activeHeroesOf(p.id).sort((a, b) => heroPower(b) - heroPower(a));
  for (const h of heroes) {
    for (let it = 0; it < 16; it++) {
      if (!g.alive(h) || s.winner !== null || h.move < 70) break;
      const before = h.move;
      const target = pickTarget(g, p, h);
      if (!target) break;
      const last = target.path[target.path.length-1];
      const gate = g.townAt(last.x,last.y);
      const assault = gate && gate.owner !== p.id;
      const home = g.townAt(h.x,h.y);
      // Hold a threatened gate unless we can intercept or take another town today.
      if (home?.owner===p.id && !s.dominion && (s.day+h.id)%3 !== 0 &&
        townWatch(s,home).some(e=>heroPower(e)>.55*heroPower(h))) {
        const engagement = assault || g.heroAt(last.x,last.y);
        if (!engagement || last.total>h.move) break;
      }
      if (home && target.path.length>1) postGuard(g,home,h);
      await g.moveHero(h, target.path, true);
      const town = g.townAt(h.x, h.y);
      if (town && town.owner === p.id && g.alive(h)) reinforce(g, town);
      if (assault && gate.owner===p.id) break;
      if (h.move >= before) break;
    }
  }
  const towns = g.townsOf(p.id);
  for (const t of towns) reinforce(g, t);
  if (s.winner === null) {
    towns.sort((a,b)=>townWatch(s,b).length-townWatch(s,a).length);
    for (const t of towns) secureGate(g,t);
    supportFront(g,p,towns);
  }
}
