import type { Cost, FactionId, ResId, Town } from '../game/types';
import { CREATURES, factionCreatures } from './creatures';

export interface BuildingDef {
  id: string;
  name: string;
  desc: string;
  cost: Cost;
  requires: string[];
  creature?: string;
  upgrade?: string;
  income?: number;
  growth?: number;
  guild?: number;
}

const DWELLING_NAMES: Record<FactionId, string[]> = {
  haven: ['Peasant Huts', 'Archery Range', 'Barracks', 'Griffin Tower', 'Monastery', 'Jousting Arena', 'Altar of Light'],
  inferno: ['Imp Crucible', 'Demon Gate', 'Kennels', 'Hall of Temptation', 'Hell Stables', 'Sacrificial Pit', 'Devil Spire'],
  sylvan: ['Faerie Spring', 'Ranger Lodge', 'Wolf Den', 'Sacred Grove', 'Sky Stables', 'Elderwood', 'Emerald Peak'],
  necropolis: ['Graveyard', 'Mausoleum', 'Haunted Chapel', 'Blood Keep', 'Crypt of Lore', 'Black Stables', 'Dragon Tomb'],
  academy: ['Workshop', 'Stone Perch', 'Foundry', 'Arcane Library', 'Wish Palace', 'Moon Garden', 'Storm Citadel'],
};

const RARE: Record<FactionId, [ResId, ResId]> = {
  haven: ['crystal', 'gems'],
  inferno: ['sulfur', 'mercury'],
  sylvan: ['crystal', 'mercury'],
  necropolis: ['mercury', 'sulfur'],
  academy: ['gems', 'crystal'],
};

const cache = new Map<FactionId, BuildingDef[]>();

/** City Hall remains after conquest. Older saves may only list the highest hall. */
export function downgradeCapitol(town: Town) {
  town.buildings = town.buildings.filter((id) => id !== 'hall4');
  if (!town.buildings.includes('hall3')) town.buildings.push('hall3');
}

/** Siege rules and the adventure-map silhouette use the highest completed defense. */
export function fortificationLevel(buildings: string[]) {
  return buildings.includes('castle') ? 3 : buildings.includes('citadel') ? 2 : buildings.includes('fort') ? 1 : 0;
}

export function buildingsFor(f: FactionId): BuildingDef[] {
  const hit = cache.get(f);
  if (hit) return hit;
  const [r1, r2] = RARE[f];
  const cr = factionCreatures(f);
  const dwellCost: Cost[] = [
    { gold: 300 },
    { gold: 1000, wood: 5 },
    { gold: 1500, ore: 5 },
    { gold: 2500, wood: 5, ore: 5 },
    { gold: 4000, ore: 5, [r1]: 3, [r2]: 3 },
    { gold: 6000, wood: 10, ore: 10, [r1]: 3 },
    { gold: 10000, wood: 10, ore: 10, [r1]: 8, [r2]: 8 },
  ];
  const dwellReq: string[][] = [
    [],
    ['dwell1'],
    ['dwell2'],
    ['dwell3', 'fort'],
    ['dwell3', 'guild1'],
    ['dwell4', 'citadel'],
    ['dwell5', 'dwell6'],
  ];
  const out: BuildingDef[] = [
    { id: 'hall1', name: 'Village Hall', desc: 'Earns 500 gold per day.', cost: { gold: 0 }, requires: [], income: 500 },
    { id: 'hall2', name: 'Town Hall', desc: 'Earns 1000 gold per day.', cost: { gold: 2500 }, requires: ['hall1', 'tavern'], income: 1000 },
    { id: 'hall3', name: 'City Hall', desc: 'Earns 2000 gold per day.', cost: { gold: 5000 }, requires: ['hall2', 'market', 'guild1'], income: 2000 },
    { id: 'hall4', name: 'Capitol', desc: '4,000 gold/day · One per player', cost: { gold: 10000 }, requires: ['hall3', 'citadel'], income: 4000 },
    { id: 'tavern', name: 'Tavern', desc: 'Lets you hire heroes.', cost: { gold: 500, wood: 5 }, requires: [] },
    { id: 'market', name: 'Marketplace', desc: 'Lets you trade resources.', cost: { gold: 500, wood: 5 }, requires: [] },
    { id: 'fort', name: 'Fort', desc: 'Stone walls and a gate.', cost: { gold: 2500, wood: 5, ore: 5 }, requires: [] },
    { id: 'citadel', name: 'Citadel', desc: 'Moat, guard tower, +50% growth.', cost: { gold: 5000, wood: 5, ore: 5 }, requires: ['fort'], growth: 1.5 },
    { id: 'castle', name: 'Castle', desc: 'Twin towers, +100% growth.', cost: { gold: 5000, wood: 10, ore: 10 }, requires: ['citadel'], growth: 2 },
    { id: 'guild1', name: 'Mage Guild I', desc: 'Teaches level 1 spells and restores mana.', cost: { gold: 2000, wood: 5, ore: 5 }, requires: [], guild: 1 },
    { id: 'guild2', name: 'Mage Guild II', desc: 'Teaches level 2 spells.', cost: { gold: 1000, wood: 5, ore: 5, [r1]: 3, [r2]: 3 }, requires: ['guild1'], guild: 2 },
    { id: 'guild3', name: 'Mage Guild III', desc: 'Teaches level 3 spells.', cost: { gold: 1000, wood: 5, ore: 5, [r1]: 5, [r2]: 5 }, requires: ['guild2'], guild: 3 },
    { id: 'guild4', name: 'Mage Guild IV', desc: 'Teaches Town Portal.', cost: { gold: 2000, wood: 5, ore: 5, [r1]: 7, [r2]: 7 }, requires: ['guild3'], guild: 4 },
    { id: 'guild5', name: 'Mage Guild V', desc: 'Teaches Fly and Dimension Door.', cost: { gold: 3000, wood: 5, ore: 5, [r1]: 9, [r2]: 9 }, requires: ['guild4'], guild: 5 },
  ];
  cr.forEach((c, i) => {
    out.push({
      id: `dwell${i + 1}`,
      name: DWELLING_NAMES[f][i],
      desc: `Lets you recruit ${c.plural} (+${c.growth} per week).`,
      cost: dwellCost[i],
      requires: dwellReq[i],
      creature: c.id,
    });
    const elite = CREATURES[c.upgradeId!];
    const cost: Cost = {gold: [500, 900, 1400, 2000, 3200, 4800, 7500][i]};
    if (i >= 1) cost[i % 2 ? 'wood' : 'ore'] = i < 4 ? 3 : 5;
    if (i >= 3) cost[r1] = i - 2;
    if (i >= 5) cost[r2] = i - 3;
    out.push({
      id: `dwell${c.tier}Plus`, name: elite.dwelling!, desc: elite.plural, cost,
      requires: [`dwell${c.tier}`], upgrade: elite.id,
    });
  });
  cache.set(f, out);
  return out;
}

export const buildingDef = (f: FactionId, id: string) => buildingsFor(f).find((b) => b.id === id)!;

/** Market prices: what one unit costs to buy and what it sells for. */
export const MARKET = {
  buy: { wood: 400, ore: 400, mercury: 800, sulfur: 800, crystal: 800, gems: 800 } as Record<string, number>,
  sell: { wood: 100, ore: 100, mercury: 200, sulfur: 200, crystal: 200, gems: 200 } as Record<string, number>,
};

/** Smallest whole lot at the existing prices, without intermediate gold. */
export function marketRate(from: ResId, to: ResId) {
  const bid = from === 'gold' ? 1 : MARKET.sell[from];
  const ask = to === 'gold' ? 1 : MARKET.buy[to];
  let a = ask, b = bid;
  while (b) [a, b] = [b, a % b];
  return { give: ask / a, receive: bid / a };
}

export const HERO_COST = 2500;
export const HERO_LIMIT = 6;
