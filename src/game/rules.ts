import { CREATURES } from '../data/creatures';
import { ARTIFACTS, type ArtifactDef } from '../data/heroes';
import { fillSlots, setBonus, validEquipment, worn, type BonusKey } from './relics';
import { ARMY_SLOTS, type Army, type Cost, type Hero, type Resources, type StatId, RES_IDS } from './types';

export const emptyArmy = (): Army => new Array(ARMY_SLOTS).fill(null);
export const BOAT_COST = { wood: 10, gold: 1000 } as const;
export const armyCount = (a: Army) => a.reduce((s, x) => s + (x ? x.n : 0), 0);
export const armyPower = (a: Army) => a.reduce((s, x) => s + (x ? CREATURES[x.id].power * x.n : 0), 0);

/** Adds creatures to an army, merging with an existing stack when possible. */
export function addToArmy(a: Army, id: string, n: number): boolean {
  if (n <= 0) return true;
  const same = a.find((s) => s && s.id === id);
  if (same) {
    same.n += n;
    return true;
  }
  const free = a.findIndex((s) => !s);
  if (free < 0) return false;
  a[free] = { id, n };
  return true;
}

export function copyArmy(dst: Army, src: Army) {
  for (let i = 0; i < ARMY_SLOTS; i++) dst[i] = src[i] ? { ...src[i]! } : null;
}

/** Move or merge a stack, or swap two different stacks. Reject the whole
 * operation if it would leave a hero with no troops. */
export function transferTroops(from: Army, i: number, to: Army, j: number, count: number, allowEmpty = false): string | null {
  const source = from[i], target = to[j];
  if (!source || target === undefined || !Number.isInteger(count) || count < 1 || count > source.n)
    return 'Invalid transfer';
  if (from === to && i === j) return null;
  if (target && target.id !== source.id) {
    if (count !== source.n) return 'Swap whole stacks only';
    from[i] = target;
    to[j] = source;
    return null;
  }
  if (!allowEmpty && from !== to && count === armyCount(from)) return 'Each hero needs at least one troop';
  to[j] = { id: source.id, n: (target?.n ?? 0) + count };
  source.n -= count;
  if (!source.n) from[i] = null;
  return null;
}

export function artifactBonus(h: Hero, k: BonusKey): number {
  const gear=worn(h);
  let v = setBonus(gear,k);
  for (const id of gear) v += (ARTIFACTS[id] as ArtifactDef)[k] ?? 0;
  return v;
}

export const heroStat = (h: Hero, s: StatId) => h[s] + artifactBonus(h, s);

/** Moving a relic can lower capacity. Never refill mana or movement by passing it back. */
export function equipRelics(hero:Hero,items:string[],gear=fillSlots(items)) {
  if(!validEquipment(items,gear)) return false;
  const manaCap=maxMana(hero), moveCap=maxMove(hero);
  hero.artifacts = items.slice();
  hero.equipped = gear.slice();
  if (maxMana(hero)<manaCap) hero.mana = Math.min(hero.mana,maxMana(hero));
  if (maxMove(hero)<moveCap) hero.move = Math.min(hero.move,maxMove(hero));
  return true;
}
export const heroLuck = (h: Hero) => (h.skills.luck ?? 0) + artifactBonus(h, 'luck');
export const heroMorale = (h: Hero) => (h.skills.leadership ?? 0) + artifactBonus(h, 'morale');
export const maxMana = (h: Hero) => 10 * heroStat(h, 'kn');
export const earnedXp = (hero: Hero, base: number) => Math.round(base * (1 + 0.15 * (hero.skills.wisdom ?? 0)));

export function maxMove(h: Hero): number {
  let slowest = 8;
  let any = false;
  for (const s of h.army) {
    if (!s) continue;
    any = true;
    slowest = Math.min(slowest, CREATURES[s.id].speed);
  }
  const base = any ? 1400 + 60 * slowest : 1900;
  return Math.round(base * (1 + 0.1 * (h.skills.logistics ?? 0)) + artifactBonus(h, 'move'));
}

export const heroPower = (h: Hero) =>
  armyPower(h.army) * (1 + 0.04 * (heroStat(h, 'atk') + heroStat(h, 'def') + heroStat(h, 'sp')));

/** Total experience needed to reach a level. */
export const xpForLevel = (l: number) => 500 * (l - 1) * l;

export function canAfford(res: Resources, cost: Cost, times = 1): boolean {
  for (const k of RES_IDS) if ((cost[k] ?? 0) * times > res[k]) return false;
  return true;
}

export function pay(res: Resources, cost: Cost, times = 1) {
  for (const k of RES_IDS) res[k] -= (cost[k] ?? 0) * times;
}

export function maxAffordable(res: Resources, cost: Cost): number {
  let n = Infinity;
  for (const k of RES_IDS) {
    const c = cost[k] ?? 0;
    if (c > 0) n = Math.min(n, Math.floor(res[k] / c));
  }
  return n === Infinity ? 0 : n;
}

export function quantityWord(n: number): string {
  if (n < 5) return 'A few';
  if (n < 10) return 'Several';
  if (n < 20) return 'A pack of';
  if (n < 50) return 'Lots of';
  if (n < 100) return 'A horde of';
  if (n < 250) return 'A throng of';
  if (n < 500) return 'A swarm of';
  if (n < 1000) return 'Zounds of';
  return 'A legion of';
}

/** Only pass estimates to the scouting UI, including accessible labels and tooltips. */
export function scoutArmy(army: Army) {
  return army.flatMap(stack => stack && stack.n > 0
    ? [{ id: stack.id, quantity: quantityWord(stack.n) }]
    : []);
}

export function dateOf(day: number) {
  const d = day - 1;
  return { month: Math.floor(d / 28) + 1, week: Math.floor((d % 28) / 7) + 1, day: (d % 7) + 1 };
}

export const weekOf = (day: number) => Math.floor((day - 1) / 7);

/** Splits a wandering stack into several battle stacks, like neutral armies in the original games. */
export function splitStack(id: string, n: number): Army {
  const a = emptyArmy();
  const k = n >= 30 ? 4 : n >= 12 ? 3 : n >= 4 ? 2 : 1;
  let left = n;
  for (let i = 0; i < k; i++) {
    const part = Math.ceil(left / (k - i));
    a[i] = { id, n: part };
    left -= part;
  }
  return a;
}
