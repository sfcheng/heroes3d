import type { Cost, FactionId } from '../game/types';

export interface WingSpec {
  type: 'feather' | 'bat';
  color: number;
  span: number;
}

export interface BipedSpec {
  kind: 'biped';
  scale: number;
  bulk?: number;
  body: number;
  legs?: number;
  skin: number;
  robe?: boolean;
  head?: 'bare' | 'helmet' | 'hood' | 'horns' | 'hat' | 'hair';
  headColor?: number;
  weapon?: 'sword' | 'spear' | 'bow' | 'staff' | 'pitchfork' | 'whip' | 'scythe' | 'lance';
  weaponColor?: number;
  shield?: number;
  wings?: WingSpec;
  tail?: boolean;
  halo?: boolean;
  glowEyes?: number;
  /** Extra armor, cape, and trim used by heroes. */
  ornate?: boolean;
  /** Individual headgear and facial details for named riders. */
  heroId?: string;
}

export interface QuadSpec {
  kind: 'quad';
  scale: number;
  body: number;
  head: 'horse' | 'wolf' | 'eagle' | 'dragon';
  accent?: number;
  armor?: number;
  wings?: WingSpec;
  flameMane?: boolean;
  glowEyes?: number;
  rider?: BipedSpec;
  banner?: number;
}

export type ModelSpec = BipedSpec | QuadSpec;

export interface CreatureDef {
  id: string;
  name: string;
  plural: string;
  faction: FactionId | 'neutral';
  tier: number;
  attack: number;
  defense: number;
  minDmg: number;
  maxDmg: number;
  hp: number;
  speed: number;
  initiative: number;
  shots: number;
  growth: number;
  cost: Cost;
  power: number;
  abilities: string[];
  model: ModelSpec;
}

export const ABILITY_TEXT: Record<string, string> = {
  flyer: 'Flyer - ignores obstacles and other units when moving',
  noRetaliation: 'No enemy retaliation',
  unlimitedRetaliation: 'Unlimited retaliation',
  noMeleePenalty: 'No melee penalty',
  largeShield: 'Large shield - ranged damage halved',
  jousting: 'Jousting - +5% damage per tile travelled',
  doubleStrike: 'Double strike',
  magicResist: 'Magic resistance 50%',
  breath: 'Fire breath - also hits the unit behind the target',
  shooter: 'Shooter',
};

const SKIN = 0xe0b090;

const list: CreatureDef[] = [
  // ---- Haven ----
  {
    id: 'peasant', name: 'Peasant', plural: 'Peasants', faction: 'haven', tier: 1,
    attack: 1, defense: 1, minDmg: 1, maxDmg: 1, hp: 3, speed: 4, initiative: 8, shots: 0,
    growth: 22, cost: { gold: 15 }, power: 40, abilities: [],
    model: { kind: 'biped', scale: 0.85, body: 0x8a6a3a, legs: 0x5a4630, skin: SKIN, head: 'hat', headColor: 0xc9a85a, weapon: 'pitchfork' },
  },
  {
    id: 'archer', name: 'Archer', plural: 'Archers', faction: 'haven', tier: 2,
    attack: 4, defense: 3, minDmg: 2, maxDmg: 4, hp: 7, speed: 4, initiative: 9, shots: 10,
    growth: 12, cost: { gold: 50 }, power: 140, abilities: [],
    model: { kind: 'biped', scale: 0.9, body: 0x3e7a3a, legs: 0x4a3a2a, skin: SKIN, head: 'hood', headColor: 0x2f5f2c, weapon: 'bow' },
  },
  {
    id: 'footman', name: 'Footman', plural: 'Footmen', faction: 'haven', tier: 3,
    attack: 5, defense: 8, minDmg: 2, maxDmg: 4, hp: 16, speed: 4, initiative: 8, shots: 0,
    growth: 10, cost: { gold: 85 }, power: 200, abilities: ['largeShield'],
    model: { kind: 'biped', scale: 1, body: 0xb8bcc4, legs: 0x7c8088, skin: SKIN, head: 'helmet', headColor: 0xc8ccd4, weapon: 'sword', shield: 0x2a4fb0 },
  },
  {
    id: 'griffin', name: 'Griffin', plural: 'Griffins', faction: 'haven', tier: 4,
    attack: 7, defense: 5, minDmg: 5, maxDmg: 10, hp: 30, speed: 7, initiative: 15, shots: 0,
    growth: 5, cost: { gold: 250 }, power: 520, abilities: ['flyer', 'unlimitedRetaliation'],
    model: { kind: 'quad', scale: 1.1, body: 0xc9973f, head: 'eagle', accent: 0xf2ecd8, wings: { type: 'feather', color: 0xe8dcc0, span: 1.0 } },
  },
  {
    id: 'priest', name: 'Priest', plural: 'Priests', faction: 'haven', tier: 5,
    attack: 12, defense: 12, minDmg: 9, maxDmg: 12, hp: 54, speed: 5, initiative: 10, shots: 7,
    growth: 3, cost: { gold: 600 }, power: 1080, abilities: ['noMeleePenalty'],
    model: { kind: 'biped', scale: 1.05, body: 0xf0ead8, skin: SKIN, robe: true, head: 'hood', headColor: 0xd9b84a, weapon: 'staff', weaponColor: 0xe2c044 },
  },
  {
    id: 'cavalier', name: 'Cavalier', plural: 'Cavaliers', faction: 'haven', tier: 6,
    attack: 23, defense: 21, minDmg: 20, maxDmg: 30, hp: 90, speed: 7, initiative: 11, shots: 0,
    growth: 2, cost: { gold: 1300 }, power: 2180, abilities: ['jousting'],
    model: {
      kind: 'quad', scale: 1.15, body: 0xd8d8de, head: 'horse', accent: 0x8a8a92, armor: 0x2a4fb0,
      rider: { kind: 'biped', scale: 0.85, body: 0xc0c4cc, legs: 0x8a8e96, skin: SKIN, head: 'helmet', headColor: 0xd0d4dc, weapon: 'lance', shield: 0x2a4fb0 },
    },
  },
  {
    id: 'angel', name: 'Angel', plural: 'Angels', faction: 'haven', tier: 7,
    attack: 27, defense: 27, minDmg: 45, maxDmg: 45, hp: 180, speed: 6, initiative: 11, shots: 0,
    growth: 1, cost: { gold: 2800, crystal: 1 }, power: 4860, abilities: ['flyer'],
    model: { kind: 'biped', scale: 1.45, body: 0xf4e9c0, legs: 0xe6d9a8, skin: SKIN, head: 'hair', headColor: 0xf0d878, weapon: 'sword', weaponColor: 0xfff2a0, wings: { type: 'feather', color: 0xffffff, span: 1.1 }, halo: true },
  },
  // ---- Inferno ----
  {
    id: 'imp', name: 'Imp', plural: 'Imps', faction: 'inferno', tier: 1,
    attack: 2, defense: 1, minDmg: 1, maxDmg: 2, hp: 4, speed: 5, initiative: 13, shots: 0,
    growth: 16, cost: { gold: 25 }, power: 65, abilities: [],
    model: { kind: 'biped', scale: 0.65, body: 0xc0392b, legs: 0x8e2a20, skin: 0xd04a3a, head: 'horns', wings: { type: 'bat', color: 0x5a1410, span: 0.55 }, tail: true },
  },
  {
    id: 'demon', name: 'Horned Demon', plural: 'Horned Demons', faction: 'inferno', tier: 2,
    attack: 1, defense: 3, minDmg: 1, maxDmg: 2, hp: 13, speed: 5, initiative: 7, shots: 0,
    growth: 15, cost: { gold: 40 }, power: 105, abilities: [],
    model: { kind: 'biped', scale: 1.05, bulk: 1.35, body: 0x8b2318, legs: 0x5a160f, skin: 0xa03020, head: 'horns', tail: true },
  },
  {
    id: 'hellhound', name: 'Hell Hound', plural: 'Hell Hounds', faction: 'inferno', tier: 3,
    attack: 4, defense: 3, minDmg: 3, maxDmg: 5, hp: 15, speed: 7, initiative: 13, shots: 0,
    growth: 7, cost: { gold: 110 }, power: 330, abilities: ['noRetaliation'],
    model: { kind: 'quad', scale: 0.9, body: 0x4a1a14, head: 'wolf', accent: 0x2a0c08, glowEyes: 0xff7a1a },
  },
  {
    id: 'succubus', name: 'Succubus', plural: 'Succubi', faction: 'inferno', tier: 4,
    attack: 6, defense: 6, minDmg: 6, maxDmg: 13, hp: 22, speed: 4, initiative: 10, shots: 6,
    growth: 5, cost: { gold: 240 }, power: 510, abilities: [],
    model: { kind: 'biped', scale: 1, bulk: 0.85, body: 0x9c1f3c, legs: 0xc87a6a, skin: 0xe09a8a, head: 'horns', weapon: 'whip', wings: { type: 'bat', color: 0x4a0f1e, span: 0.8 }, tail: true },
  },
  {
    id: 'charger', name: 'Nightmare', plural: 'Nightmares', faction: 'inferno', tier: 5,
    attack: 13, defense: 13, minDmg: 8, maxDmg: 16, hp: 55, speed: 7, initiative: 16, shots: 0,
    growth: 3, cost: { gold: 550 }, power: 1060, abilities: [],
    model: { kind: 'quad', scale: 1.15, body: 0x1c1418, head: 'horse', accent: 0xff6a00, flameMane: true, glowEyes: 0xff9a2a },
  },
  {
    id: 'pitfiend', name: 'Pit Fiend', plural: 'Pit Fiends', faction: 'inferno', tier: 6,
    attack: 21, defense: 21, minDmg: 17, maxDmg: 30, hp: 125, speed: 5, initiative: 8, shots: 0,
    growth: 2, cost: { gold: 1400 }, power: 2360, abilities: [],
    model: { kind: 'biped', scale: 1.35, bulk: 1.3, body: 0x3a2244, skin: 0x7a2a2a, robe: true, head: 'horns', weapon: 'sword', weaponColor: 0xff5522, glowEyes: 0xffcc33 },
  },
  {
    id: 'devil', name: 'Devil', plural: 'Devils', faction: 'inferno', tier: 7,
    attack: 28, defense: 26, minDmg: 40, maxDmg: 66, hp: 195, speed: 7, initiative: 11, shots: 0,
    growth: 1, cost: { gold: 2666, sulfur: 1 }, power: 4870, abilities: ['flyer'],
    model: { kind: 'biped', scale: 1.55, bulk: 1.25, body: 0x6a0f0f, legs: 0x3a0808, skin: 0x8a1a12, head: 'horns', weapon: 'scythe', weaponColor: 0x2a2a30, wings: { type: 'bat', color: 0x2a0606, span: 1.2 }, tail: true, glowEyes: 0xffdd33 },
  },
  // ---- Neutral ----
  {
    id: 'wolf', name: 'Wolf', plural: 'Wolves', faction: 'neutral', tier: 3,
    attack: 5, defense: 3, minDmg: 3, maxDmg: 5, hp: 22, speed: 7, initiative: 13, shots: 0,
    growth: 6, cost: { gold: 120 }, power: 300, abilities: ['doubleStrike'],
    model: { kind: 'quad', scale: 0.85, body: 0x8a8a90, head: 'wolf', accent: 0x5c5c62 },
  },
  {
    id: 'golem', name: 'Stone Golem', plural: 'Stone Golems', faction: 'neutral', tier: 4,
    attack: 7, defense: 10, minDmg: 6, maxDmg: 9, hp: 40, speed: 4, initiative: 7, shots: 0,
    growth: 4, cost: { gold: 300 }, power: 600, abilities: ['magicResist'],
    model: { kind: 'biped', scale: 1.2, bulk: 1.5, body: 0x7d7f85, legs: 0x6a6c72, skin: 0x8d8f95, head: 'bare', glowEyes: 0x66e0ff },
  },
  {
    id: 'dragon', name: 'Black Dragon', plural: 'Black Dragons', faction: 'neutral', tier: 7,
    attack: 30, defense: 30, minDmg: 45, maxDmg: 70, hp: 240, speed: 9, initiative: 10, shots: 0,
    growth: 1, cost: { gold: 4000, sulfur: 2 }, power: 6500, abilities: ['flyer', 'breath'],
    model: { kind: 'quad', scale: 1.6, body: 0x22222a, head: 'dragon', accent: 0x8a2be2, glowEyes: 0xff4040, wings: { type: 'bat', color: 0x33203f, span: 1.3 } },
  },
];

export const CREATURE_LIST = list;
export const CREATURES: Record<string, CreatureDef> = Object.fromEntries(list.map((c) => [c.id, c]));

export const factionCreatures = (f: FactionId) =>
  list.filter((c) => c.faction === f).sort((a, b) => a.tier - b.tier);
