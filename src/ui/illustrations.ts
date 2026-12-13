import type { FactionId, ResId } from '../game/types';

// Fixed atlas order, independent of the order of hero spells and town upgrades.
const spells = [
  'arrow',
  'haste',
  'slow',
  'bless',
  'stoneskin',
  'curse',
  'bolt',
  'heal',
  'fireball',
  'resurrect',
  'meteor',
  'book',
];
const structures = [
  'hall1',
  'hall2',
  'hall3',
  'hall4',
  'tavern',
  'market',
  'fort',
  'citadel',
  'castle',
  'guild1',
  'guild2',
  'guild3',
  'dwell1',
  'dwell2',
  'dwell3',
  'dwell4',
  'dwell5',
  'dwell6',
  'dwell7',
];

function tile(cls: string, index: number, cols: number, rows: number) {
  const x = (100 * (index % cols)) / (cols - 1);
  const y = (100 * Math.floor(index / cols)) / (rows - 1);
  return `<i class="atlas-icon ${cls}" aria-hidden="true" style="--cell:${x}% ${y}%"></i>`;
}

const upgrades = [
  'offense', 'archery', 'defense', 'logistics',
  'leadership', 'luck', 'sorcery', 'wisdom',
  'atk', 'def', 'sp', 'kn',
];
export const upgradeIcon = (id: string) => tile('upgrade-art', upgrades.indexOf(id), 4, 3);
const mines: ResId[] = ['wood', 'ore', 'gold', 'mercury', 'sulfur', 'crystal', 'gems'];
export const mineIcon = (id: ResId) => tile('mine-art', mines.indexOf(id), 4, 2);
export const spellIcon = (id: string) => tile('spell-art', spells.indexOf(id), 4, 3);
export const buildingIcon = (faction: FactionId, id: string) =>
  tile('structure-art ' + faction, structures.indexOf(id), 5, 4);
