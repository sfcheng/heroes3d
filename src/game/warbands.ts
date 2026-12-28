import { CREATURES, factionCreatures } from '../data/creatures';
import { emptyArmy, splitStack } from './rules';
import { FACTIONS, T_ASH, T_MARSH, T_SAND, T_SNOW, levelAt, type GameState, type Hero, type MapObj } from './types';

const companies = {
  haven: 'Gilded Lances', inferno: 'Cinder Legion', academy: 'Brass Covenant',
  sylvan: 'Thornwatch', necropolis: 'Pale Court',
};

export const guardName = (o: MapObj) => {
  const c = CREATURES[o.creature!];
  return o.escort && c.faction !== 'neutral' ? companies[c.faction] : c.plural;
};

export function monsterPower(o: MapObj) {
  return CREATURES[o.creature!].power * o.count! +
    (o.escort?.reduce((sum,t) => sum + CREATURES[t.id].power*t.n,0) ?? 0);
}

export function guardArmy(o: MapObj) {
  if (!o.escort) return splitStack(o.creature!,o.count!);
  const army = emptyArmy();
  army[0] = {id:o.creature!, n:o.count!};
  o.escort.forEach((t,i) => army[i+1] = {...t});
  return army;
}

// Replace selected single stacks using the original encounter budget.
// Do not advance the scenario RNG or replace the rare tier-seven encounters.
export function musterWarbands(s:GameState) {
  const prizes = s.objects.filter(o => o.type==='beacon' || o.type==='artifact' || (o.type==='mine' && o.res==='gold'));
  for (const o of s.objects) {
    if (o.type !== 'monster') continue;
    const prize = prizes.find(p => Math.max(Math.abs(p.x-o.x), Math.abs(p.y-o.y))===1);
    if (!prize) continue;
    const budget = monsterPower(o);
    if (prize.type !== 'beacon' && (budget<2000 || CREATURES[o.creature!].tier===7)) continue;
    const terrain = s.map.terrain[o.y*s.map.w+o.x];
    const faction = levelAt(s.map,o.y) ? 'necropolis' : terrain===T_ASH ? 'inferno' :
      terrain===T_MARSH ? 'sylvan' : terrain===T_SAND ? 'academy' : terrain===T_SNOW ? 'haven' :
      FACTIONS[Math.abs(s.seed+o.x*3+o.y*7)%FACTIONS.length];
    const ranks = factionCreatures(faction);
    const lead = ranks[budget>=4600 ? 5 : budget>=2600 ? 4 : 3];
    const support = ranks[2];
    const ranged = ranks.find(c => c.shots && c.tier<=2) ?? ranks[1];
    const n = Math.max(1, Math.round((budget-lead.power)*.46/support.power));
    o.creature = lead.id;
    o.count = 1;
    o.escort = [{id:support.id,n}, {id:ranged.id,n:Math.max(1,Math.round((budget-lead.power-n*support.power)/ranged.power))}];
  }
}

export function spoils(hero:Hero) {
  const unit = factionCreatures(hero.faction)[1];
  return { id:unit.id, n:Math.ceil(unit.growth*.6), gold:1000,
    room: hero.army.some(t => !t || t.id===unit.id) };
}
