import type { Cost, FactionId, ResId } from '../game/types';
import { factionCreatures } from './creatures';

export interface BuildingDef {
  id: string;
  name: string;
  desc: string;
  cost: Cost;
  requires: string[];
  creature?: string;
  income?: number;
  growth?: number;
  guild?: number;
}

const DWELLING_NAMES: Record<FactionId, string[]> = {
  haven: ['Peasant Huts', 'Archery Range', 'Barracks', 'Griffin Tower', 'Monastery', 'Jousting Arena', 'Altar of Light'],
  inferno: ['Imp Crucible', 'Demon Gate', 'Kennels', 'Hall of Temptation', 'Hell Stables', 'Sacrificial Pit', 'Devil Spire'],
};

const RARE: Record<FactionId, [ResId, ResId]> = {
  haven: ['crystal', 'gems'],
  inferno: ['sulfur', 'mercury'],
};

const cache = new Map<FactionId, BuildingDef[]>();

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
    { id: 'hall4', name: 'Capitol', desc: 'Earns 4000 gold per day.', cost: { gold: 10000 }, requires: ['hall3', 'citadel'], income: 4000 },
    { id: 'tavern', name: 'Tavern', desc: 'Lets you hire heroes.', cost: { gold: 500, wood: 5 }, requires: [] },
    { id: 'market', name: 'Marketplace', desc: 'Lets you trade resources.', cost: { gold: 500, wood: 5 }, requires: [] },
    { id: 'fort', name: 'Fort', desc: 'Fortifies the town. Needed for advanced dwellings.', cost: { gold: 2500, wood: 5, ore: 5 }, requires: [] },
    { id: 'citadel', name: 'Citadel', desc: 'Creature growth +50%.', cost: { gold: 5000, wood: 5, ore: 5 }, requires: ['fort'], growth: 1.5 },
    { id: 'castle', name: 'Castle', desc: 'Creature growth +100%.', cost: { gold: 5000, wood: 10, ore: 10 }, requires: ['citadel'], growth: 2 },
    { id: 'guild1', name: 'Mage Guild I', desc: 'Teaches level 1 spells and restores mana.', cost: { gold: 2000, wood: 5, ore: 5 }, requires: [], guild: 1 },
    { id: 'guild2', name: 'Mage Guild II', desc: 'Teaches level 2 spells.', cost: { gold: 1000, wood: 5, ore: 5, [r1]: 3, [r2]: 3 }, requires: ['guild1'], guild: 2 },
    { id: 'guild3', name: 'Mage Guild III', desc: 'Teaches level 3 spells.', cost: { gold: 1000, wood: 5, ore: 5, [r1]: 5, [r2]: 5 }, requires: ['guild2'], guild: 3 },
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

export const HERO_COST = 2500;
