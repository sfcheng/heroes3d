import type { Game, NewGameOpts } from '../game/game';
import { campaignMap, recordVictory } from '../game/records';
import { FACTION_NAMES, playerColorName } from '../game/types';
import { HOLD_DAYS } from '../game/beacons';
import { HEROES } from '../data/heroes';
import { heroPortrait } from '../render/portraits';
import { dialog, h } from './dom';
import './epilogue.css';

export function campaignTotals(g: Game) {
  const k = g.stats;
  const seen = g.human.explored;
  const explored = Math.round((100 * seen.reduce((n, tile) => n + tile, 0)) / seen.length);
  const stats = [
    ['Battles won', k.victories + ' / ' + k.battles],
    ['Towns taken', k.captured],
    ['Mines claimed', k.mines],
    ['Explored', explored + '%'],
    ['Recruited', k.recruited],
    ['Enemies slain', k.defeated],
    ['Troops lost', k.lost],
    ['Buildings', k.built],
  ] as const;
  const grid = h('dl', 'campaign-totals');
  for (const [label, n] of stats) {
    grid.append(h('div', '', `<dt>${label}</dt><dd>${n.toLocaleString()}</dd>`));
  }
  return grid;
}

export async function epilogue(game: Game): Promise<NewGameOpts | null> {
  const s = game.state,
    won = s.winner === 0;
  const map = campaignMap(s);
  const champion = HEROES[s.usedHeroes[0]];
  const faction = game.human.faction;
  const record = recordVictory(s);
  const title = won ? 'Victory' : 'Defeat';
  const reason = s.dominion?.days === HOLD_DAYS
    ? playerColorName(s.players[s.dominion.owner]) + ' held the beacons for ' + HOLD_DAYS + ' dawns'
    : won
    ? 'All rivals defeated'
    : game.human.noTownDays >= 7
      ? 'Seven days without a town'
      : 'No towns or heroes remaining';
  const body = h('section', 'epilogue' + (won ? '' : ' fallen'));
  const scene = h('div', 'epilogue-art');
  const caption = h('div', 'epilogue-caption');
  caption.append(h('h1', '', title), h('span', '', reason));
  scene.append(caption);
  const leader = h('div', 'epilogue-leader');
  if (champion) {
    const portrait = h('img');
    portrait.src = heroPortrait(champion.id, game.human.color);
    portrait.alt = champion.name;
    leader.append(portrait);
  }
  const location = h('strong');
  location.textContent = (map?.name ?? s.map.name ?? 'Campaign') + ' · Day ' + s.day;
  const info = h('div');
  info.append(
    location,
    h(
      'small',
      '',
      [FACTION_NAMES[faction], ['Easy', 'Normal', 'Hard'][s.difficulty], champion?.name].filter(Boolean).join(' · '),
    ),
  );
  leader.append(info);
  if (record) leader.append(h('b', '', '♛ ' + record));
  body.append(scene, leader, campaignTotals(game));
  if (game.stats.fromDay > 1) body.append(h('small', 'muted', 'Totals since day ' + game.stats.fromDay));
  const replay =
    map && champion?.faction === faction
      ? { scenario: map, heroId: champion.id, faction, difficulty: s.difficulty, startingSeat:s.startingSeat }
      : null;
  return dialog<NewGameOpts | null>({
    title,
    body,
    escape: null,
    buttons: [
      { label: 'Main menu', value: null, primary: true },
      ...(replay ? [{ label: 'Play again', value: replay }] : []),
    ],
  });
}
