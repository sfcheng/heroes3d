export const SCHOOLS = { fireMagic: 'Fire', waterMagic: 'Water', airMagic: 'Air', earthMagic: 'Earth' } as const;
export type School = keyof typeof SCHOOLS;
export const SCHOOL_STEP = 2;
export const GUILD_RANKS = ['I', 'II', 'III', 'IV', 'V'] as const;
export const maxSpellLevel = (wisdomRank = 0) => 2 + wisdomRank;

export interface SpellDef {
  school: School;
  id: string;
  name: string;
  level: number;
  mana: number;
  kind: 'damage' | 'area' | 'buff' | 'debuff' | 'heal' | 'travel';
  /** Damage / healing / duration = base + perSp * spellpower. */
  base: number;
  perSp: number;
  effect?: string;
  revive?: boolean;
  color: number;
  desc: string;
}

const list: SpellDef[] = [
  { id: 'arrow', school: 'airMagic', name: 'Magic Arrow', level: 1, mana: 4, kind: 'damage', base: 20, perSp: 10, color: 0x9fd0ff, desc: 'Deals {v} damage to one enemy stack.' },
  { id: 'haste', school: 'airMagic', name: 'Haste', level: 1, mana: 4, kind: 'buff', base: 3, perSp: 0.5, effect: 'haste', color: 0xffe066, desc: 'Raises the initiative of a friendly stack by 30% for {v} turns.' },
  { id: 'slow', school: 'waterMagic', name: 'Slow', level: 1, mana: 4, kind: 'debuff', base: 3, perSp: 0.5, effect: 'slow', color: 0x8899aa, desc: 'Lowers the initiative of an enemy stack by 30% for {v} turns.' },
  { id: 'bless', school: 'fireMagic', name: 'Divine Strength', level: 1, mana: 4, kind: 'buff', base: 3, perSp: 0.5, effect: 'bless', color: 0xfff2b0, desc: 'A friendly stack always deals maximum damage for {v} turns.' },
  { id: 'stoneskin', school: 'earthMagic', name: 'Stoneskin', level: 1, mana: 4, kind: 'buff', base: 3, perSp: 0.5, effect: 'stoneskin', color: 0xb8a078, desc: 'Raises Defense by {def} for {v} turns.' },
  { id: 'curse', school: 'earthMagic', name: 'Weakness', level: 2, mana: 5, kind: 'debuff', base: 3, perSp: 0.5, effect: 'curse', color: 0x9050c0, desc: 'An enemy stack always deals minimum damage for {v} turns.' },
  { id: 'bolt', school: 'airMagic', name: 'Lightning Bolt', level: 2, mana: 8, kind: 'damage', base: 35, perSp: 14, color: 0xcfe8ff, desc: 'Deals {v} damage to one enemy stack.' },
  { id: 'heal', school: 'waterMagic', name: 'Cure', level: 2, mana: 6, kind: 'heal', base: 25, perSp: 12, color: 0x7dff9a, desc: 'Restores {v} hit points to the top creature of a friendly stack.' },
  { id: 'fireball', school: 'fireMagic', name: 'Fireball', level: 3, mana: 12, kind: 'area', base: 25, perSp: 10, color: 0xff7a22, desc: 'Deals {v} damage to every stack in a 3x3 area.' },
  { id: 'resurrect', school: 'waterMagic', name: 'Resurrection', level: 3, mana: 14, kind: 'heal', base: 40, perSp: 18, revive: true, color: 0xfff0c0, desc: 'Restores {v} hit points to a friendly stack, raising the fallen.' },
  { id: 'meteor', school: 'earthMagic', name: 'Implosion', level: 3, mana: 18, kind: 'damage', base: 70, perSp: 22, color: 0xff4488, desc: 'Deals {v} damage to one enemy stack.' },
  { id: 'chain', school: 'airMagic', name: 'Chain Lightning', level: 4, mana: 18, kind: 'damage', base: 50, perSp: 16, color: 0x81efff, desc: 'Deals {v} damage. Jumps to the nearest enemy within 4 tiles up to 3 times, losing 30% per jump.' },
  { id: 'fault', school: 'earthMagic', name: 'Fault Line', level: 4, mana: 16, kind: 'area', base: 42, perSp: 13, color: 0xffcf7a, desc: 'Deals {v} damage along a 5-tile column centered on the target. Can hit allies.' },
  { id: 'tide', school: 'waterMagic', name: 'Healing Tide', level: 5, mana: 22, kind: 'heal', revive: true, base: 26, perSp: 12, color: 0x51ffe6, desc: 'Restores up to {v} HP per stack to a living ally and adjacent allies. Raises lost creatures.' },
  { id: 'sunburst', school: 'fireMagic', name: 'Solar Crown', level: 5, mana: 24, kind: 'area', base: 60, perSp: 18, color: 0xffbd42, desc: 'Deals {v} damage within 2 tiles, including allies. The stack at the center is safe.' },
];

export const TRAVEL_SPELLS: SpellDef[] = ([
  { id: 'summonBoat', name: 'Summon Boat', school: 'waterMagic', level: 1, mana: 5, base: 12, perSp: 2,
    color: 0x69dbff, desc: 'Call an empty boat within {v} tiles to adjacent water.' },
  { id: 'townPortal', name: 'Town Portal', school: 'earthMagic', level: 4, mana: 15, base: 5, perSp: 0,
    color: 0x72ed96, desc: 'Return to a free friendly gate on either layer. Costs {v} movement.' },
  { id: 'dimensionDoor', name: 'Dimension Door', school: 'airMagic', level: 5, mana: 15, base: 6, perSp: .5,
    color: 0xc186ff, desc: 'Blink to clear explored land within {v} tiles. Costs 3 movement.' },
  { id: 'fly', name: 'Fly', school: 'airMagic', level: 5, mana: 12, base: 8, perSp: .5,
    color: 0xe0fbff, desc: 'Fly over obstacles to clear land within {v} tiles. 1 movement per tile.' },
  { id: 'waterWalk', name: 'Water Walk', school: 'waterMagic', level: 2, mana: 8, base: 6, perSp: .5,
    color: 0x64caff, desc: 'Cross up to {v} tiles straight to the opposite shore. ½ movement per tile.' },
] satisfies Omit<SpellDef, 'kind'>[]).map(s => ({ ...s, kind: 'travel' }));

export const SPELL_LIST = [...list, ...TRAVEL_SPELLS];
export const SPELLS: Record<string, SpellDef> = Object.fromEntries(SPELL_LIST.map((s) => [s.id, s]));

type Skills = Readonly<Record<string, number>>;
export const schoolBonus = (s: SpellDef, skills: Skills) => SCHOOL_STEP * (skills[s.school] ?? 0);
export const stoneDefense = (s: SpellDef, sp: number, skills: Skills) => 4 + sp + schoolBonus(s, skills);

export function spellValue(s: SpellDef, sp: number, skills: Skills = {}, resistant = false) {
  if (s.id === 'townPortal') return s.base - (skills.earthMagic ?? 0);
  const value = Math.round(s.base + s.perSp * (sp + schoolBonus(s, skills)));
  if (s.kind !== 'damage' && s.kind !== 'area') return value;
  return Math.round(value * (1 + .15 * (skills.sorcery ?? 0)) * (resistant ? .5 : 1));
}

export const spellDesc = (s: SpellDef, sp: number, skills: Skills = {}) =>
  s.desc.replace('{v}', String(spellValue(s, sp, skills))).replace('{def}', String(stoneDefense(s, sp, skills)));

export const EFFECT_NAMES: Record<string, string> = {
  haste: 'Haste',
  slow: 'Slow',
  bless: 'Divine Strength',
  stoneskin: 'Stoneskin',
  curse: 'Weakness',
};
