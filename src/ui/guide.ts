import { BOAT_COST } from '../game/rules';
import { ABILITY_TEXT } from '../data/creatures';
import { buildingIcon, mineIcon, spellIcon, upgradeIcon } from './illustrations';
import { dialog, h } from './dialog';
import './guide.css';
import { runes } from './runes';
import { FLANK } from '../game/combat';

const pages = {
  Adventure: [
    [upgradeIcon('luck'), 'Equipment', 'Click an artifact or drag it onto its matching diamond. Only worn items grant bonuses. Meet a friendly hero to trade or swap gear.', 'H'],
    [spellIcon('fly'), 'Strategic map', 'Zoom with the wheel, drag to pan and filter explored sites. Locate moves the camera. Plan route sets a destination without moving.', 'G'],
    [upgradeIcon('luck'), 'Journal', 'Choose a weekly contract to show known sites. Click a site to preview a route. Under History, click an event to locate it without changing your route.', 'J'],
    [upgradeIcon('leadership'), 'Royal edicts', 'Open Kingdom to choose a daily bonus. Public Works is active at the start. Change once per week and revise freely until dawn.', 'K'],
    [spellIcon('book'), 'Spell shrines', 'Look for a floating book. Hold right-click to inspect its spell. Each hero can learn it for free. Find discovered shrines under Growth in the Journal.', 'J'],
    [spellIcon('fly'), 'Adventure spells', 'Open the map spellbook, choose a spell and select a marked landing or town. Esc cancels.', 'B'],
    [upgradeIcon('spellWisdom'), 'Wisdom', 'Learn up to level II by default. Basic unlocks III, Advanced IV and Expert V. Wisdom is offered every third level while eligible.'],
    [
      upgradeIcon('leadership'),
      'Win the realm',
      'Eliminate every rival. Capture a town within seven days if you lose your last one.',
    ],
    [upgradeIcon('kn'), 'Dominion', 'Hold a majority of beacons for five dawns. Click a gem to view its beacon. Each pays 350 gold daily.'],
    [upgradeIcon('offense'), 'Warbands', 'Scout mixed guards at beacons, gold mines and artifacts. Win to claim gold or rescue troops.'],
    [
      upgradeIcon('logistics'),
      'Plan a route',
      'Click twice to travel. Click during movement to pause and retarget. Press M to resume. Roads cost less movement.',
      'M',
      'Space',
    ],
    [
      upgradeIcon('wisdom'),
      'Inspect',
      'Hold the right mouse button to scout an enemy or inspect a site, stack or upgrade. Shift + F10 keeps details open.',
    ],
    [upgradeIcon('logistics'), 'Replay', 'Watch enemy movement seen last turn. Press Esc to stop.', 'V'],
    [
      upgradeIcon('luck'),
      'Meet an ally',
      'Travel to a friendly hero to exchange troops. Use the portraits to switch heroes.',
      'N',
    ],
    [
      mineIcon('gold'),
      'End turn',
      'Rivals move, then your heroes recover movement and your kingdom collects income.',
      'E',
      'Enter',
    ],
  ],
  Towns: [
    [buildingIcon('haven', 'hall1'), 'Build', 'Open the main hall. Each town can build one structure per day.', 'T'],
    [buildingIcon('haven','market'), 'Caravans', 'Hire reinforcements at a town market and send them to another garrison. Check Kingdom for arrivals. Lost towns divert the caravan and full garrisons wait for space.'],
    [
      buildingIcon('haven', 'dwell1'),
      'Recruit',
      'Open a dwelling to recruit. Without a hero in town, troops join the garrison. Stock grows weekly.',
    ],
    [buildingIcon('haven', 'tavern'), 'Hire', 'Leave the gate open to welcome a hero from the tavern.'],
    [buildingIcon('haven','dwell2Plus'), 'Upgrade', 'Improve a dwelling, then use the gold chevrons on a town stack to pay the difference and upgrade troops.'],
    [
      buildingIcon('haven', 'guild1'),
      'Learn magic',
      'Visiting heroes learn spells and replenish mana. Guild IV teaches Town Portal. Guild V teaches Fly and Dimension Door.',
      'B',
    ],
    [
      buildingIcon('haven', 'market'),
      'Trade',
      'Exchange goods at the market. Check your daily income and forces in Kingdom.',
      'K',
    ],
  ],
  Battle: [
    [buildingIcon('haven','fort'), 'Siege', 'Select a wall to aim the next volley. Break the gate to enter or destroy a tower to stop its fire. Damaged sections still block movement.'],
    [
      upgradeIcon('leadership'),
      'Formation',
      'Select a stack, then a gold tile. Arrow keys adjust a focused stack. Large creatures occupy four tiles.',
    ],
    [
      upgradeIcon('offense'),
      'Strike',
      'Click an enemy to attack. Approach from different sides to choose your melee angle.',
    ],
    [upgradeIcon('offense'), 'Flank', `Strike from across an enemy held by an adjacent ally for +${FLANK}% melee damage. Your ally lights up in teal. Forecasts exclude luck.`],
    [runes.blade.icon, 'Blade', runes.blade.stat + '. ' + runes.blade.detail],
    [runes.ward.icon, 'Ward', runes.ward.stat + '. ' + runes.ward.detail],
    [runes.spring.icon, 'Spring', runes.spring.stat + '. ' + runes.spring.detail],
    [
      upgradeIcon('archery'),
      'Shoot',
      'Beyond six tiles ranged damage is halved unless the shooter has True aim.',
    ],
    [upgradeIcon('archery'), 'Piercing Shot', 'Royal Marksmen hit every enemy on the gold line with one bolt. Allies are safe. Large enemies are hit once.'],
    [spellIcon('book'), 'Cast', 'On your hero’s turn, choose a spell and its target. Escape cancels aiming.', 'S'],
    [upgradeIcon('offense'), 'Finish', 'Resolve the remaining battle instantly on your turn. Your actions and losses stand. Open the results breakdown to review damage and healing.'],
    [upgradeIcon('archery'), 'Attack close-ups', 'Use the camera beside Speed to cut directly to creature attacks. Your view returns after the last hit.'],
    [spellIcon('resurrect'), 'Seraph', ABILITY_TEXT.divineGrace, 'H'],
    [buildingIcon('haven', 'tavern'), 'Flee', 'Lose all troops. Rehire your hero with all skills at any friendly tavern.'],
    [mineIcon('gold'), 'Surrender', 'Pay half the surviving army’s gold cost. Return with those troops for free at any friendly tavern. Refuse an enemy offer to keep fighting.'],
    [
      upgradeIcon('defense'),
      'Wait or defend',
      'Wait once to act at the end of the round. Defend grants 30% more defense.',
      'W',
      'D',
    ],
    [
      upgradeIcon('luck'),
      'Auto combat',
      'Toggle automatic play. A quick battle preview costs nothing until you accept.',
      'A',
    ],
  ],
  Travel: [
    [buildingIcon('haven', 'market'), 'Roadside markets', 'Visit the striped stalls to exchange resources.'],
    [buildingIcon('haven', 'dwell2'), 'Habitats', 'Recruit with gold and resources. Stock is shared and grows weekly.'],
    [upgradeIcon('sorcery'), 'Dimension Doors', 'Blue ↔ goes both ways. Amber → goes one way. Click twice to enter.'],
    [
      mineIcon('wood'),
      'Launch',
      'Build at a harbor for ' +
        BOAT_COST.wood +
        ' wood and ' +
        BOAT_COST.gold.toLocaleString('en-US') +
        ' gold. Select open water to set sail.',
    ],
    [upgradeIcon('logistics'), 'Land', 'Choose an empty, walkable shore. Your boat stays moored beside it.'],
    [
      mineIcon('crystal'),
      'Underground',
      'Use violet passages to cross levels. Switch the map view without moving.',
      'U',
    ],
    [
      upgradeIcon('wisdom'),
      'Explore',
      'Pan with WASD, the arrow keys or middle drag. Zoom with the wheel. Right-drag to rotate.',
    ],
    [
      buildingIcon('haven', 'hall2'),
      'Town camera',
      'Drag to orbit, Shift-drag to pan and wheel or pinch to zoom. Reset the view with Home.',
    ],
  ],
  Keys: [
    [upgradeIcon('leadership'), 'Hero', 'Open hero sheet · Center camera · Next hero', 'H', 'C', 'N'],
    [upgradeIcon('logistics'), 'Route', 'Follow route · Cancel route', 'M', 'Backspace'],
    [upgradeIcon('logistics'), 'Enemy movement', 'Replay last turn · Stop replay', 'V', 'Esc'],
    [upgradeIcon('sorcery'), 'Rotate', 'Adventure map · Battlefield', 'Q / R', 'Q / E'],
    [
      buildingIcon('haven', 'hall3'),
      'Save',
      'Quick save on the map. Two earlier autosaves are kept when space allows.',
      'Ctrl / ⌘ + S',
    ],
    [spellIcon('book'), 'Menu', 'Save by name, download a file or load a game. Open this guide with ? or F1.', 'Esc'],
  ],
};
export type GuidePage = keyof typeof pages;

export function showControls(initial: GuidePage = 'Adventure') {
  const guide = h('div', 'field-guide');
  const tabs = h('div', 'guide-tabs');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'How to play');
  const content = h('div', 'guide-page');
  content.setAttribute('role', 'tabpanel');
  content.id = 'guide-page';
  const keys = Object.keys(pages) as GuidePage[];
  const buttons = keys.map((key, i) => {
    const b = h('button', '', key);
    b.setAttribute('role', 'tab');
    b.id = 'guide-' + key;
    b.setAttribute('aria-controls', content.id);
    b.onclick = () => select(key);
    b.onkeydown = (e) => {
      const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
      if (!step) return;
      e.preventDefault();
      select(keys[(i + step + keys.length) % keys.length]);
    };
    tabs.append(b);
    return b;
  });
  function select(page: GuidePage) {
    buttons.forEach((button, i) => {
      const active = keys[i] === page;
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
      if (active) button.focus({ preventScroll: true });
    });
    content.setAttribute('aria-labelledby', 'guide-' + page);
    content.replaceChildren(
      ...pages[page].map(([icon, label, explanation, ...shortcuts]) => {
        const row = h('div', 'guide-row', icon);
        const details = h('div');
        const heading = h('div', '', '<strong>' + label + '</strong>');
        for (const key of shortcuts) heading.append(h('kbd', '', key));
        details.append(heading, h('span', '', explanation));
        row.append(details);
        return row;
      }),
    );
    content.scrollTop = 0;
  }
  guide.append(tabs, content);
  return dialog<void>({
    title: 'How to play',
    body: guide,
    escape: undefined,
    onOpen: () => select(initial),
    buttons: [{ label: 'Close', value: undefined, primary: true }],
  });
}
