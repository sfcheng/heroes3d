import { HERO_COST } from '../data/buildings';
import { CREATURES } from '../data/creatures';
import type { Game } from './game';
import { flood, pathTo, type PathStep } from './path';
import { armyPower, heroPower, maxAffordable, maxMana, weekOf } from './rules';
import type { Hero, MapObj, Player, Town } from './types';

const BUILD_ORDER = [
  'dwell2', 'dwell3', 'hall2', 'fort', 'dwell4', 'market', 'guild1', 'hall3',
  'citadel', 'dwell5', 'dwell6', 'castle', 'guild2', 'dwell7', 'hall4', 'guild3',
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
  const hero = g.visitingHero(town);
  if (!hero) return;
  g.recruitAll(town);
  g.mergeGarrison(town, hero);
}

const monsterPower = (m: MapObj) => CREATURES[m.creature!].power * m.count!;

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
  const aggressive = s.day > [35, 24, 14][s.difficulty];
  const own = g.townsOf(p.id);
  const rivals = s.towns.filter((t) => t.owner >= 0 && t.owner !== p.id);
  const nearest = (list: typeof own, x: number, y: number) => Math.min(...list.map((t) => Math.hypot(t.x - x, t.y - y)));
  const rivalTurf = (x: number, y: number) =>
    own.length > 0 && rivals.length > 0 && nearest(rivals, x, y) < nearest(own, x, y) * 0.75;

  for (const o of s.objects) {
    if (!aggressive && rivalTurf(o.x, o.y)) continue;
    let v = 0;
    switch (o.type) {
      case 'resource': v = o.res === 'gold' ? o.amount! : 700; break;
      case 'chest': v = 1500; break;
      case 'artifact': v = 3000; break;
      case 'mine': v = o.owner === p.id ? 0 : o.res === 'gold' ? 8000 : 4000; break;
      case 'monster': v = 1200; break;
      case 'statStone': v = h.visited.includes(o.id) ? 0 : 1500; break;
      case 'learnStone': v = h.visited.includes(o.id) ? 0 : 1500; break;
      case 'well': v = h.mana < maxMana(h) / 2 ? 400 : 0; break;
      case 'windmill': v = o.week === weekOf(s.day) ? 0 : 600; break;
    }
    consider(o.x, o.y, v);
  }
  for (const e of s.heroes) {
    if (!aggressive || e.owner === p.id || g.townAt(e.x, e.y)) continue;
    if (mine > heroPower(e) * 1.25) consider(e.x, e.y, 6000);
  }
  for (const t of s.towns) {
    if (t.owner === p.id) {
      if (g.heroAt(t.x, t.y)) continue;
      // Unpurchased weekly growth stays in the dwellings until a hero visits.
      let reinforcements = armyPower(t.garrison);
      for (const [id, count] of Object.entries(t.avail)) {
        if (!h.army.some((stack) => !stack || stack.id === id)) continue;
        const c = CREATURES[id];
        reinforcements += Math.min(count, maxAffordable(p.res, c.cost)) * c.power;
      }
      if (reinforcements > armyPower(h.army) * 0.25) consider(t.x, t.y, 8000);
    } else if (aggressive) {
      const visitor = g.heroAt(t.x, t.y);
      const defence = armyPower(t.garrison) + (visitor ? heroPower(visitor) : 0);
      if (mine > defence * 1.3) consider(t.x, t.y, 25000);
    }
  }
  return best;
}

export async function aiTurn(g: Game, p: Player): Promise<void> {
  const s = g.state;
  for (const t of g.townsOf(p.id)) runTown(g, t);

  // Replace a lost hero, or field a second one once the economy allows it.
  const count = g.heroesOf(p.id).length;
  const wantHero = count === 0 || (count < 2 && s.day > 10 && p.res.gold > HERO_COST + 4000);
  if (wantHero) {
    for (const t of g.townsOf(p.id)) {
      const offers = g.tavernOffers(p);
      if (offers.length && !g.hireError(t)) {
        const hero = g.hire(t, offers[0]);
        if (hero && hero.x === t.x && hero.y === t.y) reinforce(g, t);
        break;
      }
    }
  }

  const heroes = g.heroesOf(p.id).sort((a, b) => heroPower(b) - heroPower(a));
  for (const h of heroes) {
    for (let it = 0; it < 16; it++) {
      if (!g.alive(h) || s.winner !== null || h.move < 70) break;
      const before = h.move;
      const target = pickTarget(g, p, h);
      if (!target) break;
      await g.moveHero(h, target.path);
      const town = g.townAt(h.x, h.y);
      if (town && town.owner === p.id && g.alive(h)) reinforce(g, town);
      if (h.move >= before) break;
    }
  }
  for (const t of g.townsOf(p.id)) reinforce(g, t);
}
