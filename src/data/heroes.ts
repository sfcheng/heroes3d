import type { FactionId, StatId } from '../game/types';
import { factionCreatures } from './creatures';
import { SCHOOLS, SCHOOL_STEP, SPELL_LIST } from './spells';

export interface SkillDef {
  id: string;
  name: string;
  effect: string;
  step: number;
  unit: '%' | '';
  desc: string;
}

export const SKILL_LEVELS = ['', 'Basic', 'Advanced', 'Expert'];
export const MAX_SKILLS = 6;

const skills: SkillDef[] = [
  ...Object.entries(SCHOOLS).map(([id, element]): SkillDef => ({
    id, name: element + ' Magic', effect: element + ' Spellpower', step: SCHOOL_STEP, unit: '',
    desc: 'Strengthens ' + SPELL_LIST.filter(s => s.school === id).map(s => s.name).join(', ') + '.',
  })),
  { id: 'offense', name: 'Offense', effect: 'Melee damage', step: 10, unit: '%', desc: 'Your troops deal more damage in close combat.' },
  { id: 'archery', name: 'Archery', effect: 'Ranged damage', step: 12, unit: '%', desc: 'Your troops deal more damage with ranged attacks.' },
  { id: 'defense', name: 'Defense', effect: 'Damage taken', step: -8, unit: '%', desc: 'Your troops take less damage from melee and ranged attacks.' },
  { id: 'logistics', name: 'Logistics', effect: 'Daily movement', step: 10, unit: '%', desc: 'Your hero can travel farther each day.' },
  { id: 'leadership', name: 'Leadership', effect: 'Morale', step: 1, unit: '', desc: 'Each point adds a 10% chance of one immediate extra action. Bonus actions cannot trigger another.' },
  { id: 'luck', name: 'Luck', effect: 'Luck', step: 1, unit: '', desc: 'Each point gives troops a 10% chance to deal double damage.' },
  { id: 'sorcery', name: 'Sorcery', effect: 'Spell damage', step: 15, unit: '%', desc: 'Your hero deals more damage with single-target and area spells.' },
  { id: 'wisdom', name: 'Enlightenment', effect: 'Experience gained', step: 15, unit: '%', desc: 'Your hero earns more experience from battles and rewards.' },
  // The original "wisdom" key is Enlightenment in existing saves and hero templates.
  { id: 'spellWisdom', name: 'Wisdom', effect: 'Max spell level', step: 1, unit: '', desc: 'Learn higher-level battle and adventure spells at Mage Guilds. Basic unlocks III, Advanced IV and Expert V.' },
];
export const SKILL_LIST = skills;
export const SKILLS: Record<string, SkillDef> = Object.fromEntries(skills.map((s) => [s.id, s]));

export const SLOT_NAMES = {
  head:'Head', neck:'Neck', weapon:'Main hand', offhand:'Off hand',
  hands:'Hands', chest:'Chest', back:'Back', ring:'Finger', feet:'Feet', charm:'Belt',
} as const;
export type ArtifactSlot = keyof typeof SLOT_NAMES;
export interface ArtifactDef {
  slot: ArtifactSlot;
  id: string;
  name: string;
  desc: string;
  atk?: number;
  def?: number;
  sp?: number;
  kn?: number;
  move?: number;
  luck?: number;
  morale?: number;
}

const artifacts: ArtifactDef[] = [
  { id: 'sword', slot: 'weapon', name: 'Blade of Valor', desc: '+3 Attack', atk: 3 },
  { id: 'shield', slot: 'offhand', name: 'Aegis of the Bulwark', desc: '+3 Defense', def: 3 },
  { id: 'helm', slot: 'head', name: 'Crown of Insight', desc: '+2 Knowledge', kn: 2 },
  { id: 'wand', slot: 'weapon', name: 'Staff of Embers', desc: '+3 Spellpower', sp: 3 },
  { id: 'boots', slot: 'feet', name: 'Boots of the Wayfarer', desc: '+4 tiles of movement', move: 400 },
  { id: 'coin', slot: 'charm', name: "Gambler's Coin", desc: '+1 Luck', luck: 1 },
  { id: 'banner', slot: 'back', name: 'War Banner', desc: '+1 Morale', morale: 1 },
  { id: 'ring', slot: 'ring', name: 'Ring of Might', desc: '+1 Attack, +1 Defense', atk: 1, def: 1 },
  { id: 'amulet', slot: 'neck', name: 'Sage Amulet', desc: '+1 Spellpower, +1 Knowledge', sp: 1, kn: 1 },
  { id: 'gauntlets', slot: 'hands', name: 'Ogre Gauntlets', desc: '+2 Attack', atk: 2 },
  { id: 'mail', slot: 'chest', name: 'Dragonscale Mail', desc: '+4 Defense', def: 4 },
  { id: 'tome', slot: 'offhand', name: 'Tome of Storms', desc: '+2 Spellpower', sp: 2 },
];
export const ARTIFACT_LIST = artifacts;
export const ARTIFACTS: Record<string, ArtifactDef> = Object.fromEntries(artifacts.map((a) => [a.id, a]));

export interface HeroDef {
  id: string;
  name: string;
  cls: string;
  faction: FactionId;
  stats: [number, number, number, number];
  skill: string;
  spells: string[];
  army: [string, number, number][];
  /** Rider tunic colour and accent, used by the procedural model. */
  colors: [number, number];
  bio: string;
}

/** Chance weights for which primary stat rises on level-up. */
export const CLASS_WEIGHTS: Record<string, Record<StatId, number>> = {
  Knight: { atk: 30, def: 45, sp: 10, kn: 15 },
  Ranger: { atk: 35, def: 30, sp: 15, kn: 20 },
  Necromancer: { atk: 15, def: 25, sp: 40, kn: 20 },
  Wizard: { atk: 10, def: 15, sp: 35, kn: 40 },
  'Demon Lord': { atk: 45, def: 15, sp: 20, kn: 20 },
};

export const HERO_DEFS: HeroDef[] = [
  {
    id: 'aldric', name: 'Sir Aldric', cls: 'Knight', faction: 'haven', stats: [2, 2, 1, 1], skill: 'offense',
    spells: ['bless'], army: [['peasant', 24, 32], ['archer', 10, 14], ['footman', 6, 8]], colors: [0x2a4fb0, 0xd9b84a],
    bio: 'A veteran commander whose troops hit harder in melee.',
  },
  {
    id: 'isolde', name: 'Lady Isolde', cls: 'Knight', faction: 'haven', stats: [1, 3, 1, 1], skill: 'leadership',
    spells: ['stoneskin'], army: [['peasant', 24, 32], ['archer', 10, 14], ['footman', 6, 8]], colors: [0xb03a5a, 0xf0e0c0],
    bio: 'An inspiring leader. Her soldiers fight with high morale.',
  },
  {
    id: 'marcus', name: 'Brother Marcus', cls: 'Knight', faction: 'haven', stats: [1, 1, 2, 2], skill: 'sorcery',
    spells: ['arrow', 'bless'], army: [['peasant', 30, 40], ['archer', 12, 16], ['footman', 3, 5]], colors: [0xf0ead8, 0xd9b84a],
    bio: 'A battle-priest who favours the arcane over the sword.',
  },
  {
    id: 'elira', name: 'Dame Elira', cls: 'Knight', faction: 'haven', stats: [2, 1, 1, 2], skill: 'logistics',
    spells: ['haste'], army: [['peasant', 24, 32], ['archer', 10, 14], ['footman', 6, 8]], colors: [0x2f7a4a, 0xc8ccd4],
    bio: 'A tireless scout who covers more ground each day.',
  },
  {
    id: 'vorgath', name: 'Vorgath', cls: 'Demon Lord', faction: 'inferno', stats: [3, 1, 1, 1], skill: 'offense',
    spells: ['arrow'], army: [['imp', 14, 20], ['demon', 10, 14], ['hellhound', 3, 5]], colors: [0x6a0f0f, 0xff7a1a],
    bio: 'A brutal warlord of the burning wastes.',
  },
  {
    id: 'xhara', name: 'Xhara', cls: 'Demon Lord', faction: 'inferno', stats: [2, 1, 2, 1], skill: 'sorcery',
    spells: ['arrow', 'slow'], army: [['imp', 16, 22], ['demon', 10, 14], ['hellhound', 2, 4]], colors: [0x4a1a5a, 0xff4488],
    bio: 'A sorceress who bends hellfire to her will.',
  },
  {
    id: 'malzeth', name: 'Malzeth', cls: 'Demon Lord', faction: 'inferno', stats: [2, 2, 1, 1], skill: 'defense',
    spells: ['haste'], army: [['imp', 14, 20], ['demon', 12, 16], ['hellhound', 2, 4]], colors: [0x3a2a2a, 0xc0392b],
    bio: 'An iron-skinned gatekeeper of the abyss.',
  },
  {
    id: 'nyssa', name: 'Nyssa', cls: 'Demon Lord', faction: 'inferno', stats: [1, 1, 2, 2], skill: 'luck',
    spells: ['arrow', 'curse'], army: [['imp', 16, 22], ['demon', 10, 14], ['hellhound', 2, 4]], colors: [0x8a1a3a, 0xf0c060],
    bio: 'A trickster whom fortune seems to favour.',
  },
];

// Each starting profile spends six primary points. Roster order matches the portrait sheets.
const profiles: Record<string, HeroDef['stats']> = {
  offense: [3, 1, 1, 1], defense: [1, 3, 1, 1], archery: [2, 2, 1, 1],
  logistics: [2, 1, 1, 2], luck: [1, 2, 2, 1], leadership: [2, 1, 2, 1],
  sorcery: [1, 1, 2, 2], wisdom: [1, 1, 1, 3],
};
function roster(
  faction: FactionId, cls: string, colors: number[], accent: number,
  counts: [number, number][], entries: [string, string, string][],
) {
  const troops = factionCreatures(faction);
  entries.forEach(([name, skill, spells], i) => {
    HERO_DEFS.push({
      id: name.toLowerCase(), name, faction, cls, skill, stats: profiles[skill], spells: spells.split(' '),
      colors: [colors[i % colors.length], accent], bio: SKILLS[skill].desc,
      army: counts.map(([min, max], tier) => [troops[tier].id, min, max]),
    });
  });
}

roster('haven', 'Knight', [0x35578d, 0x783d59, 0x326456], 0xf7d481, [[24,32],[10,14],[6,8]], [
  ['Oswin','defense','stoneskin'], ['Brielle','luck','haste'], ['Rowan','archery','bless'],
  ['Samira','wisdom','arrow bless'], ['Galen','offense','haste'], ['Tessa','sorcery','arrow slow'],
]);
roster('inferno', 'Demon Lord', [0x88212a, 0x602954, 0x3b2935], 0xff952e, [[14,20],[10,14],[3,5]], [
  ['Rhaz','leadership','haste'], ['Velka','logistics','slow'], ['Karn','offense','bless'],
  ['Ilyra','archery','curse'], ['Azrek','wisdom','slow arrow'], ['Sereth','sorcery','arrow haste'],
]);
roster('sylvan', 'Ranger', [0x165b42, 0x667334, 0x31745b, 0x35502b], 0xe5be65, [[14,18],[9,12],[4,6]], [
  ['Aerin','archery','bless'], ['Orren','wisdom','slow stoneskin'], ['Naia','leadership','haste'],
  ['Finnian','logistics','haste'], ['Eira','sorcery','arrow slow'], ['Bram','offense','bless'],
  ['Liora','luck','stoneskin'], ['Talren','defense','slow'], ['Maelin','wisdom','arrow bless'],
  ['Sylas','archery','haste'],
]);
roster('necropolis', 'Necromancer', [0x452d60, 0x24344b, 0x713246, 0x292235], 0x79ffdc, [[20,26],[12,16],[5,7]], [
  ['Vesper','sorcery','arrow curse'], ['Mordren','wisdom','slow arrow'], ['Zora','luck','curse'],
  ['Lucan','offense','haste'], ['Veyla','logistics','slow'], ['Ossian','defense','stoneskin'],
  ['Carmine','leadership','curse'], ['Damar','archery','bless'], ['Neris','sorcery','slow arrow'],
  ['Varro','defense','haste'],
]);
roster('academy', 'Wizard', [0x193e82, 0x392f8c, 0x146474, 0x986027], 0xedd490, [[15,21],[10,14],[5,7]], [
  ['Farid','wisdom','arrow haste'], ['Zahra','sorcery','arrow slow'], ['Idris','wisdom','bless slow'],
  ['Amara','leadership','stoneskin'], ['Rafi','luck','haste'], ['Soraya','defense','stoneskin'],
  ['Tarek','offense','bless'], ['Pippa','archery','haste'], ['Azul','sorcery','arrow bless'],
  ['Mira','logistics','slow'],
]);

export const HEROES: Record<string, HeroDef> = Object.fromEntries(HERO_DEFS.map((h) => [h.id, h]));
