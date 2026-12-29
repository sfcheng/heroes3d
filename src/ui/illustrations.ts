import { STAT_NAMES, type FactionId, type ResId, type Town } from '../game/types';
import './illustrations.css';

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
  'offense',
  'archery',
  'defense',
  'logistics',
  'leadership',
  'luck',
  'sorcery',
  'wisdom',
  'atk',
  'def',
  'sp',
  'kn',
];
const elements = ['fireMagic', 'waterMagic', 'airMagic', 'earthMagic'];
export const upgradeIcon = (id: string) => {
  if (id === 'spellWisdom') return tile('upgrade-art spell-art', spells.indexOf('book'), 4, 3);
  const school = elements.indexOf(id);
  return school >= 0 ? tile('upgrade-art element-art', school, 2, 2) : tile('upgrade-art', upgrades.indexOf(id), 4, 3);
};
export const heroStats = (values: number[]) =>
  (['atk', 'def', 'sp', 'kn'] as const)
    .map(
      (id, i) =>
        `<span title="${STAT_NAMES[id]}" aria-label="${STAT_NAMES[id]} ${values[i]}">${upgradeIcon(id)}${values[i]}</span>`,
    )
    .join('');
const mines: ResId[] = ['wood', 'ore', 'gold', 'mercury', 'sulfur', 'crystal', 'gems'];
export const mineIcon = (id: ResId) => tile('mine-art', mines.indexOf(id), 4, 2);
const travel = ['summonBoat', 'townPortal', 'dimensionDoor', 'fly', 'waterWalk'];
const mastery = ['sunburst','tide','chain','fault'];
export const spellIcon = (id: string) => mastery.includes(id)
  ? tile('spell-art element-art ' + id, mastery.indexOf(id), 2, 2)
  : travel.includes(id)
  ? tile('spell-art travel-art', travel.indexOf(id), 3, 2)
  : tile('spell-art', spells.indexOf(id), 4, 3);
export const buildingIcon = (faction: FactionId, id: string): string => {
  // Keep the faction tower from the fixed atlas and distinguish its upper ranks.
  if (id === 'guild4' || id === 'guild5')
    return buildingIcon(faction, 'guild3').replace('structure-art', 'structure-art ' + id);
  if (id.endsWith('Plus')) return buildingIcon(faction,id.slice(0,-4)).replace('structure-art','structure-art elite-site');
  if (faction === 'haven' || faction === 'inferno')
    return tile('structure-art ' + faction, structures.indexOf(id), 5, 4);
  if (id.startsWith('dwell')) return tile('structure-art dwelling ' + faction, 16 + Number(id.slice(5)), 5, 5);
  const first = { sylvan: 0, necropolis: 12, academy: 24 }[faction];
  return tile('structure-art civic ' + faction, first + structures.indexOf(id), 6, 6);
};

export function townIcon(town: Town) {
  const hall = ['hall4', 'hall3', 'hall2'].find((id) => town.buildings.includes(id)) ?? 'hall1';
  return buildingIcon(town.faction, hall);
}
