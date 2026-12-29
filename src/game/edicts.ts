import { weekOf } from './rules';
import type { Edict, Player } from './types';

export const TRADE_GOLD = 250;
export const STUDY_MANA = 4;
export const rareResource = (day:number) => (['crystal','gems','sulfur','mercury'] as const)[(day-1)%4];
export const decree = (p:Player): Edict => p.pendingEdict ?? p.edict ?? 'works';
export const edictLocked = (p:Player, day:number) => p.edictWeek === weekOf(day);

// One change each calendar week. Planning is reversible until the player ends the day.
export function planEdict(p:Player, day:number, choice:Edict) {
  if (edictLocked(p,day)) return false;
  if (choice === (p.edict ?? 'works')) delete p.pendingEdict;
  else p.pendingEdict = choice;
  return true;
}
