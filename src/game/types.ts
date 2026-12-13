import type { Rng } from '../core/util';

export type ResId = 'gold' | 'wood' | 'ore' | 'mercury' | 'sulfur' | 'crystal' | 'gems';
export const RES_IDS: ResId[] = ['gold', 'wood', 'ore', 'mercury', 'sulfur', 'crystal', 'gems'];
export const RES_NAMES: Record<ResId, string> = {
  gold: 'Gold',
  wood: 'Wood',
  ore: 'Ore',
  mercury: 'Mercury',
  sulfur: 'Sulfur',
  crystal: 'Crystal',
  gems: 'Gems',
};
export type Resources = Record<ResId, number>;
export type Cost = Partial<Record<ResId, number>>;

export type FactionId = 'haven' | 'inferno';
export type StatId = 'atk' | 'def' | 'sp' | 'kn';
export const STAT_NAMES: Record<StatId, string> = {
  atk: 'Attack',
  def: 'Defense',
  sp: 'Spellpower',
  kn: 'Knowledge',
};

export interface Stack {
  id: string;
  n: number;
}
export type Army = (Stack | null)[];
export const ARMY_SLOTS = 7;

export interface Hero {
  id: number;
  defId: string;
  name: string;
  cls: string;
  faction: FactionId;
  owner: number;
  x: number;
  y: number;
  atk: number;
  def: number;
  sp: number;
  kn: number;
  level: number;
  xp: number;
  mana: number;
  /** Remaining movement points for today. */
  move: number;
  army: Army;
  spells: string[];
  skills: Record<string, number>;
  artifacts: string[];
  /** Ids of one-time map objects this hero has already used. */
  visited: number[];
}

export interface Town {
  id: number;
  name: string;
  faction: FactionId;
  owner: number;
  /** Entrance tile. The structure occupies the 3x2 tiles north of it. */
  x: number;
  y: number;
  buildings: string[];
  /** True when something was already built today. */
  built: boolean;
  avail: Record<string, number>;
  garrison: Army;
  /** Spells offered by each mage guild level. */
  spells: string[][];
}

export interface Player {
  id: number;
  name: string;
  color: number;
  faction: FactionId;
  ai: boolean;
  res: Resources;
  alive: boolean;
  explored: number[];
  /** Heroes that retreated from battle and can be rehired. */
  fled: Hero[];
  noTownDays: number;
  incomeMult: number;
}

export type ObjType =
  | 'resource'
  | 'chest'
  | 'mine'
  | 'monster'
  | 'artifact'
  | 'statStone'
  | 'learnStone'
  | 'well'
  | 'windmill';

export interface MapObj {
  id: number;
  type: ObjType;
  x: number;
  y: number;
  res?: ResId;
  amount?: number;
  owner?: number;
  creature?: string;
  count?: number;
  artifact?: string;
  stat?: StatId;
  week?: number;
}

export const T_GRASS = 0;
export const T_DIRT = 1;
export const T_SAND = 2;
export const T_WATER = 3;
export const T_ROAD = 4;
export const T_MOUNTAIN = 5;

export const D_NONE = 0;
export const D_TREE = 1;
export const D_ROCK = 2;
export const D_STRUCT = 3;

export interface GameMap {
  name?: string;
  w: number;
  h: number;
  terrain: number[];
  decor: number[];
  /** Height of each tile centre. */
  tileH: number[];
}

export interface GameState {
  version: number;
  seed: number;
  difficulty: number;
  rng: Rng;
  day: number;
  map: GameMap;
  players: Player[];
  heroes: Hero[];
  towns: Town[];
  objects: MapObj[];
  current: number;
  nextId: number;
  winner: number | null;
  usedHeroes: string[];
}

export const PLAYER_COLORS = [0x2f6fe0, 0xd03030, 0x209c57, 0xb34ed9];
export const NEUTRAL_COLOR = 0x9a9a9a;
