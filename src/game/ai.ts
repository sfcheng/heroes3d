import { HERO_COST, HERO_LIMIT } from '../data/buildings';
import { pick } from '../core/util';
import { CREATURES } from '../data/creatures';
import type { Game } from './game';
import { flood, pathTo, type PathStep } from './path';
import { armyPower, heroPower, maxAffordable, maxMana, weekOf } from './rules';
import type { Hero, Player, Town } from './types';
import { monsterPower } from './warbands';

const BUILD_ORDER = [
  'dwell2', 'dwell3', 'hall2', 'dwell2Plus', 'fort', 'dwell4', 'market', 'guild1', 'hall3',
  'dwell1Plus', 'citadel', 'dwell5', 'dwell3Plus', 'dwell6', 'castle', 'dwell4Plus',
  'guild2', 'dwell7', 'hall4', 'dwell5Plus', 'guild3', 'dwell6Plus', 'dwell7Plus',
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

function pickTarget(g: Game, p: Player, h: Hero): Target | null {
  const s = g.state, w = s.map.w;
  const mine = heroPower(h);
  const fl = flood(s, h, (m) => mine < monsterPower(m) * 1.5);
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
  const nearest = (list: typeof own, x: number, y: number) => Math.min(...list.map((t) => Math.hypot(t.x - x, t.y - y)));
  const rivalTurf = (x: number, y: number) =>
    own.length > 0 && rivals.length > 0 && nearest(rivals, x, y) < nearest(own, x, y) * 0.75;

  for (const o of s.objects) {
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
      case 'chest': v = 1500; break;
      case 'artifact': v = 3000; break;
      case 'mine': v = o.owner === p.id ? 0 : o.res === 'gold' ? 8000 : 4000; break;
      case 'monster': v = o.escort ? 2400 : 1200; break;
      case 'statStone': v = h.visited.includes(o.id) ? 0 : 1500; break;
      case 'learnStone': v = h.visited.includes(o.id) ? 0 : 1500; break;
      case 'well': v = h.mana < maxMana(h) / 2 ? 400 : 0; break;
      case 'windmill': v = o.week === weekOf(s.day) ? 0 : 600; break;
      case 'habitat': v = Math.min(1950,g.wildLimit(h,o)*CREATURES[o.creature!].power); break;
    }
    consider(o.x, o.y, v);
  }
  for (const e of s.heroes) {
    if (e.owner === p.id || g.townAt(e.x, e.y)) continue;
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
    } else if (aggressive) {
      const visitor = g.heroAt(t.x, t.y);
      const guard = g.townHero(t);
      const defence = (guard ? heroPower(guard) : armyPower(t.garrison)) + (visitor ? heroPower(visitor) : 0);
      // A roaming army risks a closer fight as its seven-day deadline approaches.
      const margin = displaced ? Math.max(0.75, 1.2 - p.noTownDays * 0.08) : 1.3;
      if (mine > defence * margin) consider(t.x, t.y, displaced ? 100000 : 25000);
    }
  }
  return best;
}

export async function aiTurn(g: Game, p: Player): Promise<void> {
  const s = g.state;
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
      await g.moveHero(h, target.path, true);
      const town = g.townAt(h.x, h.y);
      if (town && town.owner === p.id && g.alive(h)) reinforce(g, town);
      if (h.move >= before) break;
    }
  }
  for (const t of g.townsOf(p.id)) reinforce(g, t);
}
