import type { FactionId, StatId } from '../game/types';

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
  { id: 'offense', name: 'Offense', effect: 'Melee damage', step: 10, unit: '%', desc: 'Your troops deal more damage in close combat.' },
  { id: 'archery', name: 'Archery', effect: 'Ranged damage', step: 12, unit: '%', desc: 'Your troops deal more damage with ranged attacks.' },
  { id: 'defense', name: 'Defense', effect: 'Damage taken', step: -8, unit: '%', desc: 'Your troops take less damage from melee and ranged attacks.' },
  { id: 'logistics', name: 'Logistics', effect: 'Daily movement', step: 10, unit: '%', desc: 'Your hero can travel farther each day.' },
  { id: 'leadership', name: 'Leadership', effect: 'Morale', step: 1, unit: '', desc: 'Each point gives troops a 10% chance to start halfway to their next turn.' },
  { id: 'luck', name: 'Luck', effect: 'Luck', step: 1, unit: '', desc: 'Each point gives troops a 10% chance to deal double damage.' },
  { id: 'sorcery', name: 'Sorcery', effect: 'Spell damage', step: 15, unit: '%', desc: 'Your hero deals more damage with single-target and area spells.' },
  { id: 'wisdom', name: 'Enlightenment', effect: 'Experience gained', step: 15, unit: '%', desc: 'Your hero earns more experience from battles and rewards.' },
];
export const SKILL_LIST = skills;
export const SKILLS: Record<string, SkillDef> = Object.fromEntries(skills.map((s) => [s.id, s]));

export interface ArtifactDef {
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
  { id: 'sword', name: 'Blade of Valor', desc: '+3 Attack', atk: 3 },
  { id: 'shield', name: 'Aegis of the Bulwark', desc: '+3 Defense', def: 3 },
  { id: 'helm', name: 'Crown of Insight', desc: '+2 Knowledge', kn: 2 },
  { id: 'wand', name: 'Staff of Embers', desc: '+3 Spellpower', sp: 3 },
  { id: 'boots', name: 'Boots of the Wayfarer', desc: '+4 tiles of movement', move: 400 },
  { id: 'coin', name: "Gambler's Coin", desc: '+1 Luck', luck: 1 },
  { id: 'banner', name: 'War Banner', desc: '+1 Morale', morale: 1 },
  { id: 'ring', name: 'Ring of Might', desc: '+1 Attack, +1 Defense', atk: 1, def: 1 },
  { id: 'amulet', name: 'Sage Amulet', desc: '+1 Spellpower, +1 Knowledge', sp: 1, kn: 1 },
  { id: 'gauntlets', name: 'Ogre Gauntlets', desc: '+2 Attack', atk: 2 },
  { id: 'mail', name: 'Dragonscale Mail', desc: '+4 Defense', def: 4 },
  { id: 'tome', name: 'Tome of Storms', desc: '+2 Spellpower', sp: 2 },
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

export const HEROES: Record<string, HeroDef> = Object.fromEntries(HERO_DEFS.map((h) => [h.id, h]));
