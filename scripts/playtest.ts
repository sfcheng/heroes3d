/** Deterministic campaign diagnostics. Drive the human seat with the same
 * planner as the rivals. These numbers measure AI progression, not human win rates.
 * npm run playtest -- [scenario id or all] [day limit] [hero index, 0 to 9 or all]
 */
import { HOLD_DAYS } from '../src/game/beacons';
import { Game } from '../src/game/game';
import { MAPS } from '../src/game/mapgen';
import { FACTIONS } from '../src/game/types';
import { aiTurn } from '../src/game/ai';
import { encodeSave, decodeSave } from '../src/game/saves';
import { HERO_DEFS } from '../src/data/heroes';

const [map = 'all', duration = '84', index = '0'] = process.argv.slice(2);
const limit = Number(duration);
const maps = MAPS.filter((m) => m.id === map || map === 'all');
if (!maps.length || !Number.isInteger(limit) || limit < 1 || !/^([0-9]|all)$/.test(index))
  throw Error('Expected map ID or all, positive days, and a hero index from 0 to 9 or all.');

for (const scenario of maps) {
  for (const faction of FACTIONS) {
    const roster = HERO_DEFS.filter((d) => d.faction === faction);
    for (const { id: heroId } of index === 'all' ? roster : [roster[Number(index)]]) {
      for (const difficulty of [0, 1, 2]) {
        const game = Game.create({ scenario, faction, heroId, difficulty });
        const s = game.state;
        let quiet = 0,
          longestIdle = 0,
          lastProgress = 1;
        const start = performance.now();
        const progress = () =>
          s.towns.map((t) => t.owner).join(',') +
          '|' +
          s.objects.length +
          '|' +
          s.heroes.map((h) => h.id + ':' + h.xp).join(',');
        let prior = progress();
        for (let d = 0; d < limit && s.winner === null; d++) {
          const key = () => s.heroes.map((h) => [h.id, h.x, h.y].join(',')).join(';');
          const before = key();
          await aiTurn(game, s.players[0]);
          if (s.winner === null) await game.endTurn();
          longestIdle = Math.max(longestIdle, (quiet = key() === before ? quiet + 1 : 0));
          const next = progress();
          if (next !== prior) lastProgress = s.day;
          prior = next;
          if (s.winner === null && (s.day % 7 === 0 || d === limit - 1)) {
            const decoded = decodeSave(encodeSave(s, null));
            if (!decoded || JSON.stringify(s) !== JSON.stringify(decoded.state))
              throw Error('Save round trip failed ' + [scenario.id, heroId, difficulty, s.day].join('/'));
          }
        }
        console.log(
          JSON.stringify({
            map: scenario.id,
            faction,
            heroId,
            difficulty,
            winner: s.winner,
            outcome: !game.human.alive ? 'elimination' : s.winner===null ? 'limit' :
              s.dominion?.owner===s.winner && s.dominion.days>=HOLD_DAYS ? 'dominion' : 'conquest',
            beacons:s.objects.filter(o=>o.type==='beacon').map(o=>o.owner),
            day: s.day,
            idle: longestIdle,
            quiet: s.day - lastProgress,
            battles: game.stats.battles,
            victories: game.stats.victories,
            captures: game.stats.captured,
            ms: Math.round(performance.now() - start),
          }),
        );
      }
    }
  }
}
