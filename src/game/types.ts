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

export const FACTIONS = ['haven', 'inferno', 'sylvan', 'necropolis', 'academy'] as const;
export type FactionId = typeof FACTIONS[number];
export const FACTION_NAMES: Record<FactionId, string> = {
  haven: 'Haven', inferno: 'Inferno', sylvan: 'Sylvan', necropolis: 'Necropolis', academy: 'Academy',
};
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
  stationedAt?: number;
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
  /** Equipped subset of artifacts. Older campaigns infer the first item per slot. */
  equipped?: string[];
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
  /** Random combat spells at levels I–III. Travel spells are derived from the guild level. */
  spells: string[][];
}

export const EDICTS = ['works','trade','study','alchemy'] as const;
export type Edict = typeof EDICTS[number];

export interface Player {
  contracts?: Partial<Record<import('./expeditions').Contract, number>>;
  edict?: Edict;
  /** The last week when a new decree took effect at dawn. */
  edictWeek?: number;
  pendingEdict?: Edict;
  id: number;
  name: string;
  color: number;
  faction: FactionId;
  ai: boolean;
  res: Resources;
  alive: boolean;
  explored: number[];
  /** Awaiting tavern return. Fled heroes have no army, surrendered heroes keep their survivors. */
  fled: Hero[];
  noTownDays: number;
  incomeMult: number;
}

export type ObjType =
  | 'beacon'
  | 'resource'
  | 'chest'
  | 'mine'
  | 'monster'
  | 'artifact'
  | 'statStone'
  | 'learnStone'
  | 'shrine'
  | 'well'
  | 'market'
  | 'habitat'
  | 'door'
  | 'windmill';

export interface MapObj {
  /** A neutral warband's remaining companions. Empty when only the leader survives. */
  escort?: Stack[];
  beacon?: number;
  prize?: 1 | 2 | 3;
  spell?: string;
  id: number;
  type: ObjType;
  x: number;
  y: number;
  res?: ResId;
  amount?: number;
  owner?: number;
  creature?: string;
  count?: number;
  /** Paired door's tile index, including any layer offset. */
  link?: number;
  doorMode?: 'entrance' | 'exit' | 'both';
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
export const T_SNOW = 6;
export const T_MARSH = 7;
export const T_ASH = 8;
export const T_LAVA = 9;
export const T_CAVERN = 10;
export const T_PORT = 11;
export const T_STAIRS = 12;

export const terrainName = ['Grassland','Dirt','Desert','Sea','Road','Mountain','Snow','Marsh','Volcanic ash','Lava','Cavern','Harbor','Passage'];
export const terrainInk = ['#669540','#967345','#e6b762','#256c99','#daba81','#847966','#d9f1ff','#48847a',
  '#714442','#ff6020','#71648d','#ffd554','#cf87ff'];

export const D_NONE = 0;
export const D_TREE = 1;
export const D_ROCK = 2;
export const D_STRUCT = 3;

export interface GameMap {
  name?: string;
  /** Voyage maps store square levels consecutively in the tile arrays. Y includes the level offset. */
  levels?: 1 | 2;
  w: number;
  h: number;
  terrain: number[];
  decor: number[];
  /** Height of each tile centre. */
  tileH: number[];
}

export const levelAt = (m: GameMap, y: number) => m.levels === 2 && y >= m.w ? 1 : 0;
export const pairedY = (m: GameMap, y: number) => y + (levelAt(m,y) ? -m.w : m.w);

export interface CampaignStats {
  fromDay: number;
  battles: number;
  victories: number;
  defeated: number;
  lost: number;
  captured: number;
  mines: number;
  built: number;
  recruited: number;
}

/** One uninterrupted sighting, in map tile order. The hero may since have fallen. */
export interface EnemyTrail {
  heroId: number;
  defId: string;
  owner: number;
  tiles: number[];
}

export interface GameState {
  startingSeat?: number;
  chronicle?: import('./chronicle').ChronicleEntry[];
  caravans?: import('./caravans').Caravan[];
  dominion?: { owner: number; days: number };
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
  /** Water tiles occupied by moored boats. A hero at sea carries their own boat. */
  boats?: number[];
  current: number;
  nextId: number;
  winner: number | null;
  /** Human player's totals. Legacy saves start tracking on the day they resume. */
  stats?: CampaignStats;
  usedHeroes: string[];
  lastEnemyMoves?: EnemyTrail[];
}

export const PLAYER_COLORS = [0x2f6fe0, 0xd03030, 0x209c57, 0xb34ed9];
const PLAYER_COLOR_NAMES = ['Blue', 'Red', 'Green', 'Purple'];
export const playerColorName = (player: Player) =>
  PLAYER_COLOR_NAMES[PLAYER_COLORS.indexOf(player.color)] ?? PLAYER_COLOR_NAMES[player.id];
export const NEUTRAL_COLOR = 0x9a9a9a;
