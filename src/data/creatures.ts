import type { Cost, FactionId } from '../game/types';
import { eliteCreatures } from './promotions';

export interface WingSpec {
  type: 'feather' | 'bat';
  color: number;
  span: number;
}

export interface BipedSpec {
  crest?: number;
  regalia?: string;
  kind: 'biped';
  scale: number;
  bulk?: number;
  body: number;
  legs?: number;
  skin: number;
  robe?: boolean;
  head?: 'bare' | 'helmet' | 'hood' | 'horns' | 'hat' | 'hair' | 'antlers' | 'boughs' | 'skull' | 'turban' | 'bald';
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
  crest?: number;
  kind: 'quad';
  scale: number;
  body: number;
  head: 'horse' | 'wolf' | 'eagle' | 'dragon' | 'tiger';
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
  upgradeId?: string;
  baseId?: string;
  dwelling?: string;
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

export const SERAPH_HEAL_HP = 100;

export const ABILITY_TEXT: Record<string, string> = {
  divineGrace: `Divine Grace · Heal or resurrect an allied stack once per battle · ${SERAPH_HEAL_HP} HP per living Seraph`,
  trueAim: 'True aim - no distance penalty',
  piercingShot: 'Piercing Shot · One bolt hits every enemy along the firing line. Allies are safe.',
  doubleShot: 'Double Shot · Fires twice at the same target if it survives. Uses one arrow per shot.',
  steadfast: 'Steadfast - take 15% less melee damage',
  fury: 'Fury - +25% damage below half starting strength',
  giantSlayer: 'Giant slayer - +20% damage against large creatures',
  piercing: 'Piercing - ignore 35% of defense',
  rend: 'Rend - +25% damage against wounded stacks',
  large: 'Large · 2×2',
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
    attack: 4, defense: 3, minDmg: 3, maxDmg: 5, hp: 10, speed: 4, initiative: 9, shots: 10,
    growth: 12, cost: { gold: 50 }, power: 190, abilities: [],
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
    growth: 5, cost: { gold: 250 }, power: 520, abilities: ['large', 'flyer', 'unlimitedRetaliation'],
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
    growth: 2, cost: { gold: 1300 }, power: 2180, abilities: ['large', 'jousting'],
    model: {
      kind: 'quad', scale: 1.15, body: 0xd8d8de, head: 'horse', accent: 0x8a8a92, armor: 0x2a4fb0,
      rider: { kind: 'biped', scale: 0.85, body: 0xc0c4cc, legs: 0x8a8e96, skin: SKIN, head: 'helmet', headColor: 0xd0d4dc, weapon: 'lance', shield: 0x2a4fb0 },
    },
  },
  {
    id: 'angel', name: 'Angel', plural: 'Angels', faction: 'haven', tier: 7,
    attack: 27, defense: 27, minDmg: 45, maxDmg: 45, hp: 180, speed: 6, initiative: 11, shots: 0,
    growth: 1, cost: { gold: 2800, crystal: 1 }, power: 4860, abilities: ['large', 'flyer'],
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
    growth: 3, cost: { gold: 550 }, power: 1060, abilities: ['large'],
    model: { kind: 'quad', scale: 1.15, body: 0x1c1418, head: 'horse', accent: 0xff6a00, flameMane: true, glowEyes: 0xff9a2a },
  },
  {
    id: 'pitfiend', name: 'Pit Fiend', plural: 'Pit Fiends', faction: 'inferno', tier: 6,
    attack: 21, defense: 21, minDmg: 17, maxDmg: 30, hp: 125, speed: 5, initiative: 8, shots: 0,
    growth: 2, cost: { gold: 1400 }, power: 2360, abilities: ['large'],
    model: { kind: 'biped', scale: 1.35, bulk: 1.3, body: 0x3a2244, skin: 0x7a2a2a, robe: true, head: 'horns', weapon: 'sword', weaponColor: 0xff5522, glowEyes: 0xffcc33 },
  },
  {
    id: 'devil', name: 'Devil', plural: 'Devils', faction: 'inferno', tier: 7,
    attack: 28, defense: 26, minDmg: 40, maxDmg: 66, hp: 195, speed: 7, initiative: 11, shots: 0,
    growth: 1, cost: { gold: 2666, sulfur: 1 }, power: 4870, abilities: ['large', 'flyer'],
    model: { kind: 'biped', scale: 1.55, bulk: 1.25, body: 0x6a0f0f, legs: 0x3a0808, skin: 0x8a1a12, head: 'horns', weapon: 'scythe', weaponColor: 0x2a2a30, wings: { type: 'bat', color: 0x2a0606, span: 1.2 }, tail: true, glowEyes: 0xffdd33 },
  },
  {
    id: 'sprite', name: 'Sprite', plural: 'Sprites', faction: 'sylvan', tier: 1,
    attack: 2, defense: 1, minDmg: 1, maxDmg: 2, hp: 4, speed: 6, initiative: 13, shots: 0,
    growth: 16, cost: { gold: 29 }, power: 70, abilities: ['flyer', 'noRetaliation'],
    model: { kind: 'biped', scale: .69, body: 0xf7c356, skin: 0xffe0b3, head: 'hair', wings: { type: 'feather', color: 0xffefb2, span: .85 }, headColor: 0xf99138 },
  },
  {
    id: 'longbow', name: 'Elven Archer', plural: 'Elven Archers', faction: 'sylvan', tier: 2,
    attack: 5, defense: 2, minDmg: 3, maxDmg: 5, hp: 8, speed: 5, initiative: 11, shots: 12,
    growth: 10, cost: { gold: 65 }, power: 260, abilities: ['doubleShot'],
    model: { kind: 'biped', scale: .95, body: 0x286044, skin: 0xebbe97, head: 'hood', weapon: 'bow', headColor: 0x104330 },
  },
  {
    id: 'timberwolf', name: 'Grove Wolf', plural: 'Grove Wolves', faction: 'sylvan', tier: 3,
    attack: 6, defense: 4, minDmg: 4, maxDmg: 6, hp: 16, speed: 7, initiative: 13, shots: 0,
    growth: 8, cost: { gold: 110 }, power: 265, abilities: [],
    model: { kind: 'quad', scale: .91, body: 0xb8bdb8, head: 'wolf', armor: 0x227559, accent: 0xf7ebd5 },
  },
  {
    id: 'druid', name: 'Druid', plural: 'Druids', faction: 'sylvan', tier: 4,
    attack: 8, defense: 7, minDmg: 5, maxDmg: 8, hp: 25, speed: 5, initiative: 10, shots: 7,
    growth: 5, cost: { gold: 280 }, power: 550, abilities: ['magicResist'],
    model: { kind: 'biped', scale: 1.08, body: 0x356437, skin: 0xc48b60, head: 'antlers', weapon: 'staff', robe: true, weaponColor: 0xffb824 },
  },
  {
    id: 'pegasus', name: 'Pegasus', plural: 'Pegasi', faction: 'sylvan', tier: 5,
    attack: 13, defense: 10, minDmg: 10, maxDmg: 14, hp: 49, speed: 9, initiative: 15, shots: 0,
    growth: 3, cost: { gold: 620 }, power: 1110, abilities: ['large', 'flyer'],
    model: { kind: 'quad', scale: 1.16, body: 0xf8f3ee, head: 'horse', armor: 0xd2a549, wings: { type: 'feather', color: 0xfffce8, span: 1.25 } },
  },
  {
    id: 'treant', name: 'Treant', plural: 'Treants', faction: 'sylvan', tier: 6,
    attack: 18, defense: 26, minDmg: 16, maxDmg: 25, hp: 138, speed: 4, initiative: 7, shots: 0,
    growth: 2, cost: { gold: 1350 }, power: 2240, abilities: ['large', 'unlimitedRetaliation'],
    model: { kind: 'biped', scale: 1.55, body: 0x6b4526, skin: 0x805833, head: 'boughs', bulk: 1.6, headColor: 0x437127, glowEyes: 0xffab2e },
  },
  {
    id: 'emerald', name: 'Emerald Dragon', plural: 'Emerald Dragons', faction: 'sylvan', tier: 7,
    attack: 27, defense: 25, minDmg: 39, maxDmg: 56, hp: 182, speed: 8, initiative: 12, shots: 0,
    growth: 1, cost: { gold: 3100, crystal: 1 }, power: 4980, abilities: ['large', 'flyer', 'breath'],
    model: { kind: 'quad', scale: 1.58, body: 0x13714c, head: 'dragon', accent: 0xffcf51, glowEyes: 0xffde55, wings: { type: 'bat', color: 0x379b57, span: 1.32 } },
  },
  {
    id: 'skeleton', name: 'Skeleton', plural: 'Skeletons', faction: 'necropolis', tier: 1,
    attack: 2, defense: 1, minDmg: 1, maxDmg: 2, hp: 4, speed: 5, initiative: 9, shots: 0,
    growth: 20, cost: { gold: 20 }, power: 54, abilities: [],
    model: { kind: 'biped', scale: .89, body: 0xb1a797, skin: 0xe4dbbc, head: 'skull', weapon: 'sword', bulk: .7, glowEyes: 0x76ffde },
  },
  {
    id: 'zombie', name: 'Zombie', plural: 'Zombies', faction: 'necropolis', tier: 2,
    attack: 2, defense: 4, minDmg: 2, maxDmg: 3, hp: 16, speed: 4, initiative: 7, shots: 0,
    growth: 14, cost: { gold: 45 }, power: 112, abilities: [],
    model: { kind: 'biped', scale: .96, body: 0x524742, skin: 0x889e78, head: 'bald', bulk: 1.22 },
  },
  {
    id: 'ghost', name: 'Ghost', plural: 'Ghosts', faction: 'necropolis', tier: 3,
    attack: 5, defense: 4, minDmg: 3, maxDmg: 6, hp: 12, speed: 7, initiative: 12, shots: 0,
    growth: 8, cost: { gold: 105 }, power: 245, abilities: ['flyer', 'magicResist'],
    model: { kind: 'biped', scale: .94, body: 0x85c4c8, skin: 0x39627e, head: 'hood', robe: true, glowEyes: 0xf0ffff, headColor: 0xa3ebde },
  },
  {
    id: 'vampire', name: 'Vampire', plural: 'Vampires', faction: 'necropolis', tier: 4,
    attack: 9, defense: 7, minDmg: 6, maxDmg: 10, hp: 30, speed: 7, initiative: 12, shots: 0,
    growth: 5, cost: { gold: 270 }, power: 555, abilities: ['noRetaliation'],
    model: { kind: 'biped', scale: 1.05, body: 0x751331, skin: 0xd7cacc, head: 'hair', weapon: 'sword', ornate: true, headColor: 0x211c27, glowEyes: 0xff3344 },
  },
  {
    id: 'lich', name: 'Lich', plural: 'Liches', faction: 'necropolis', tier: 5,
    attack: 14, defense: 11, minDmg: 10, maxDmg: 15, hp: 45, speed: 4, initiative: 10, shots: 8,
    growth: 3, cost: { gold: 615 }, power: 1120, abilities: [],
    model: { kind: 'biped', scale: 1.16, body: 0x482367, skin: 0xe7dfcc, head: 'hood', weapon: 'staff', robe: true, glowEyes: 0x65ffda, weaponColor: 0x70ffef },
  },
  {
    id: 'dreadknight', name: 'Dread Knight', plural: 'Dread Knights', faction: 'necropolis', tier: 6,
    attack: 22, defense: 22, minDmg: 18, maxDmg: 27, hp: 109, speed: 7, initiative: 10, shots: 0,
    growth: 2, cost: { gold: 1400 }, power: 2260, abilities: ['large', 'jousting'],
    model: { kind: 'quad', scale: 1.18, body: 0x312f3c, head: 'horse', armor: 0x524368, glowEyes: 0x64ffe8, rider: { kind: 'biped', body: 0x34254b, scale: 1, skin: 0xd9d4be, head: 'helmet', weapon: 'scythe', glowEyes: 0x7dffdc } },
  },
  {
    id: 'bonewyrm', name: 'Bone Dragon', plural: 'Bone Dragons', faction: 'necropolis', tier: 7,
    attack: 26, defense: 26, minDmg: 38, maxDmg: 52, hp: 193, speed: 7, initiative: 11, shots: 0,
    growth: 1, cost: { gold: 2900, mercury: 1 }, power: 4890, abilities: ['large', 'flyer', 'magicResist'],
    model: { kind: 'quad', scale: 1.55, body: 0xc2bdac, head: 'dragon', accent: 0x443451, glowEyes: 0x68ffe0, wings: { type: 'bat', color: 0x635b71, span: 1.28 } },
  },
  {
    id: 'gremlin', name: 'Gremlin', plural: 'Gremlins', faction: 'academy', tier: 1,
    attack: 2, defense: 1, minDmg: 1, maxDmg: 2, hp: 3, speed: 4, initiative: 8, shots: 6,
    growth: 17, cost: { gold: 29 }, power: 72, abilities: [],
    model: { kind: 'biped', scale: .68, body: 0x316685, skin: 0x85b481, head: 'hat', weapon: 'bow', headColor: 0xcf762c },
  },
  {
    id: 'gargoyle', name: 'Gargoyle', plural: 'Gargoyles', faction: 'academy', tier: 2,
    attack: 3, defense: 5, minDmg: 1, maxDmg: 3, hp: 12, speed: 7, initiative: 10, shots: 0,
    growth: 12, cost: { gold: 55 }, power: 130, abilities: ['flyer'],
    model: { kind: 'biped', scale: .89, body: 0x77798b, skin: 0x989bac, head: 'horns', wings: { type: 'bat', color: 0x54576a, span: 1 }, glowEyes: 0x66ccff },
  },
  {
    id: 'bronze', name: 'Bronze Golem', plural: 'Bronze Golems', faction: 'academy', tier: 3,
    attack: 5, defense: 8, minDmg: 3, maxDmg: 5, hp: 21, speed: 4, initiative: 7, shots: 0,
    growth: 8, cost: { gold: 110 }, power: 248, abilities: ['magicResist'],
    model: { kind: 'biped', scale: 1.07, body: 0xb86c34, skin: 0xd19351, head: 'bare', bulk: 1.5, glowEyes: 0x3ddbff, legs: 0x70452c },
  },
  {
    id: 'mage', name: 'Mage', plural: 'Mages', faction: 'academy', tier: 4,
    attack: 9, defense: 5, minDmg: 7, maxDmg: 10, hp: 23, speed: 4, initiative: 11, shots: 9,
    growth: 5, cost: { gold: 275 }, power: 550, abilities: [],
    model: { kind: 'biped', scale: 1.03, body: 0x27499c, skin: 0xb16e42, head: 'hat', weapon: 'staff', robe: true, weaponColor: 0x81deff },
  },
  {
    id: 'djinn', name: 'Djinn', plural: 'Djinn', faction: 'academy', tier: 5,
    attack: 14, defense: 11, minDmg: 12, maxDmg: 18, hp: 50, speed: 8, initiative: 13, shots: 0,
    growth: 3, cost: { gold: 625 }, power: 1110, abilities: ['flyer'],
    model: { kind: 'biped', scale: 1.29, body: 0x1c4a95, skin: 0x4aaef3, head: 'turban', weapon: 'sword', bulk: 1.22, glowEyes: 0x8affff, weaponColor: 0xffe069, legs: 0x6bc3ee },
  },
  {
    id: 'moonfang', name: 'Moon Tiger', plural: 'Moon Tigers', faction: 'academy', tier: 6,
    attack: 22, defense: 18, minDmg: 11, maxDmg: 16, hp: 100, speed: 8, initiative: 12, shots: 0,
    growth: 2, cost: { gold: 1350 }, power: 2250, abilities: ['large', 'doubleStrike'],
    model: { kind: 'quad', scale: 1.34, body: 0xece9df, head: 'tiger', accent: 0x343448, glowEyes: 0x4daeff },
  },
  {
    id: 'titan', name: 'Storm Titan', plural: 'Storm Titans', faction: 'academy', tier: 7,
    attack: 27, defense: 28, minDmg: 36, maxDmg: 51, hp: 180, speed: 6, initiative: 10, shots: 6,
    growth: 1, cost: { gold: 3200, gems: 1 }, power: 5100, abilities: ['large', 'noMeleePenalty'],
    model: { kind: 'biped', scale: 1.67, body: 0x274375, skin: 0x73a6cd, head: 'helmet', weapon: 'staff', bulk: 1.4, ornate: true, glowEyes: 0x83ecff, weaponColor: 0x95dfff, headColor: 0xdfae5e },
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
    growth: 1, cost: { gold: 4000, sulfur: 2 }, power: 6500, abilities: ['large', 'flyer', 'breath'],
    model: { kind: 'quad', scale: 1.6, body: 0x22222a, head: 'dragon', accent: 0x8a2be2, glowEyes: 0xff4040, wings: { type: 'bat', color: 0x33203f, span: 1.3 } },
  },
];

export const BASE_CREATURES = list;
export const CREATURE_LIST = [...list, ...eliteCreatures(list)];
export const CREATURES: Record<string, CreatureDef> = Object.fromEntries(CREATURE_LIST.map((c) => [c.id, c]));

/** Elite recruits have the same rare resource cost as their base rank. */
export const promotionCost = (elite: CreatureDef) => ({
  gold: elite.cost.gold! - CREATURES[elite.baseId!].cost.gold!,
});

export const factionCreatures = (f: FactionId) =>
  list.filter((c) => c.faction === f).sort((a, b) => a.tier - b.tier);
