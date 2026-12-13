export interface SpellDef {
  id: string;
  name: string;
  level: number;
  mana: number;
  kind: 'damage' | 'area' | 'buff' | 'debuff' | 'heal';
  /** Damage / healing / duration = base + perSp * spellpower. */
  base: number;
  perSp: number;
  effect?: string;
  revive?: boolean;
  color: number;
  desc: string;
}

const list: SpellDef[] = [
  { id: 'arrow', name: 'Magic Arrow', level: 1, mana: 4, kind: 'damage', base: 20, perSp: 10, color: 0x9fd0ff, desc: 'Deals {v} damage to one enemy stack.' },
  { id: 'haste', name: 'Haste', level: 1, mana: 4, kind: 'buff', base: 3, perSp: 0.5, effect: 'haste', color: 0xffe066, desc: 'Raises the initiative of a friendly stack by 30% for {v} turns.' },
  { id: 'slow', name: 'Slow', level: 1, mana: 4, kind: 'debuff', base: 3, perSp: 0.5, effect: 'slow', color: 0x8899aa, desc: 'Lowers the initiative of an enemy stack by 30% for {v} turns.' },
  { id: 'bless', name: 'Divine Strength', level: 1, mana: 4, kind: 'buff', base: 3, perSp: 0.5, effect: 'bless', color: 0xfff2b0, desc: 'A friendly stack always deals maximum damage for {v} turns.' },
  { id: 'stoneskin', name: 'Stoneskin', level: 1, mana: 4, kind: 'buff', base: 3, perSp: 0.5, effect: 'stoneskin', color: 0xb8a078, desc: 'Raises the defense of a friendly stack for {v} turns.' },
  { id: 'curse', name: 'Weakness', level: 2, mana: 5, kind: 'debuff', base: 3, perSp: 0.5, effect: 'curse', color: 0x9050c0, desc: 'An enemy stack always deals minimum damage for {v} turns.' },
  { id: 'bolt', name: 'Lightning Bolt', level: 2, mana: 8, kind: 'damage', base: 35, perSp: 14, color: 0xcfe8ff, desc: 'Deals {v} damage to one enemy stack.' },
  { id: 'heal', name: 'Cure', level: 2, mana: 6, kind: 'heal', base: 25, perSp: 12, color: 0x7dff9a, desc: 'Restores {v} hit points to the top creature of a friendly stack.' },
  { id: 'fireball', name: 'Fireball', level: 3, mana: 12, kind: 'area', base: 25, perSp: 10, color: 0xff7a22, desc: 'Deals {v} damage to every stack in a 3x3 area.' },
  { id: 'resurrect', name: 'Resurrection', level: 3, mana: 14, kind: 'heal', base: 40, perSp: 18, revive: true, color: 0xfff0c0, desc: 'Restores {v} hit points to a friendly stack, raising the fallen.' },
  { id: 'meteor', name: 'Implosion', level: 3, mana: 18, kind: 'damage', base: 70, perSp: 22, color: 0xff4488, desc: 'Deals {v} damage to one enemy stack.' },
];

export const SPELL_LIST = list;
export const SPELLS: Record<string, SpellDef> = Object.fromEntries(list.map((s) => [s.id, s]));

export const spellValue = (s: SpellDef, sp: number) => Math.round(s.base + s.perSp * sp);
export const spellDesc = (s: SpellDef, sp: number) => s.desc.replace('{v}', String(spellValue(s, sp)));

export const EFFECT_NAMES: Record<string, string> = {
  haste: 'Haste',
  slow: 'Slow',
  bless: 'Divine Strength',
  stoneskin: 'Stoneskin',
  curse: 'Weakness',
};
