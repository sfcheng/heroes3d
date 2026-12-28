import type { Game } from '../game/game';
import { tilePassable } from '../game/path';
import { armyCount } from '../game/rules';
import { T_WATER } from '../game/types';
import { battleCursor, cursor } from './combatCursors';

// Use the same hotspot and metal finishes as combat. Keep the action badge
// upright beside the pointer so its silhouette survives at native cursor size.
function badge(label: string, art: string) {
  return cursor(label, `<g transform="rotate(45)">
    ${art}
    <path d="M0 0 19 7 10 10 6 19Z"/>
    <path d="M3 3 13 7 8 8 6 13Z" fill="#fffde4" stroke="none"/>
  </g>`, 'pointer');
}

const horse = badge('Move', `
  <path d="M23 10Q36 5 42 20L37 18Q43 23 44 31L39 28 42 39 34 36 27 21Z" fill="#85441f"/>
  <path d="M26 11Q35 10 39 16M31 15Q38 19 40 25M35 23 39 33" stroke="#ffcc78" fill="none" stroke-width="1.6"/>
  <path fill="#fff5d9" d="M19 14 18 5Q22 6 24 10L30 3 29 12Q37 18 37 30L39 41Q26 38 16 42Q17 35 24 28L20 29 12 36Q8 39 4 32L6 28 14 19Q14 15 19 14Z"/>
  <path fill="#ab8871" stroke="none" d="M30 17Q36 26 35 37L21 39Q31 30 30 17M7 32 15 26 18 29 11 35Z"/>
  <path d="M16 18 26 12 21 24 12 33M9 26 15 32M21 24 33 31" stroke="#643214" stroke-width="2.8" fill="none"/>
  <path d="M16 18 26 12 21 24 12 33M9 26 15 32M21 24 33 31" stroke="#ffcb58" stroke-width="1.3" fill="none"/>
  <circle cx="21" cy="24" r="3.1" fill="#49cfff" stroke-width="1.6"/>
  <path d="M16 21 18 20M7 31 8 30" fill="none" stroke-width="2.4"/>`);

export const mapCursors = {
  move: horse,
  pickup: badge('Pick up', `
    <path d="M16 16 22 9H33L39 16 28 28Z" fill="#188aea"/>
    <path d="M17 16H38M22 10 25 16 28 27 32 16 33 10" stroke="#8fffff" stroke-width="1.5" fill="none"/>
    <path d="M16 16 22 10 25 16Z" fill="#fff" stroke="none"/>
    <path d="M38 1 39 5 43 6 39 7 38 11 37 7 33 6 37 5Z" fill="#fffee6" stroke-width="1"/>
    <path d="M13 30 8 24Q5 20 3 23L7 32 20 40H32L42 31 37 26 29 31 18 30Q12 24 10 27Z"/>
    <path d="M15 31 21 35 28 34" fill="none" stroke="#883b13" stroke-width="1.6"/>
    <path d="M27 39 39 27 43 32 32 43Z" fill="#94562f"/>`),
  claim: badge('Claim', `
    <path d="M9 41 16 34 23 33 27 36 34 36 39 41Z" fill="url(#steel)"/>
    <path d="M15 36 20 8 23 9 19 36Z"/>
    <path d="M22 9C30 3 33 15 43 9L38 18 41 26C32 30 29 19 19 25Z" fill="#1666bf"/>
    <path d="M23 12Q28 10 31 14T40 13" stroke="#7ce0ff" fill="none" stroke-width="1.7"/>
    <path d="M29 12 31 17 35 19 30 20 28 24 27 20 23 18 27 17Z" stroke-width=".7"/>
    <circle cx="22" cy="7" r="3.4"/>`),
  sail: badge('Sail', `
    <path d="M24 11V36Q17 35 14 29L18 28 7 22 6 35 10 32Q14 40 26 43 38 40 42 32L44 34 44 23 34 28 38 29Q35 35 28 36V11Z" fill="url(#steel)"/>
    <circle cx="26" cy="9" r="6"/><circle cx="26" cy="9" r="2.4" fill="#2776a2"/>
    <path d="M16 17H36V21H16Z"/>`),
  battle: battleCursor,
  market: badge('Trade', `
    <path d="M22 39H34L29 34V12H25V34L17 39Z"/>
    <path d="M13 14H41M14 15L7 28H21L14 15M39 15L32 28H46L39 15" stroke="#241525" fill="none" stroke-width="4"/>
    <path d="M13 14H41M14 15L7 28H21L14 15M39 15L32 28H46L39 15" stroke="#ffe382" fill="none" stroke-width="2"/>
    <path d="M5 27H23C22 37 6 37 5 27M30 27H48C47 37 31 37 30 27"/>
    <circle cx="27" cy="13" r="4.5" fill="#ff6044"/>`),
  habitat: badge('Recruit', `
    <path d="M19 11L30 8L41 11V25Q40 36 30 41Q19 36 19 25Z" fill="#246652"/>
    <path d="M28 16H32V22H38V26H32V33H28V26H22V22H28Z" fill="#f7ffda" stroke-width="1.2"/>
    <path d="M10 33L16 27L22 33L16 39Z" fill="#9eff96"/>`),
  door: badge('Dimension Door', `
    <ellipse cx="26" cy="24" rx="15" ry="19" fill="#114678"/>
    <ellipse cx="26" cy="24" rx="11" ry="15" fill="#281551" stroke="#61fbff" stroke-width="3"/>
    <path d="M7 21H26V15L38 24L26 33V27H7Z"/>`),
  guarded: battleCursor,
  visit: { css: 'pointer' },
  blocked: { css: 'not-allowed' },
  none: horse,
};

/** Match moveHero and interact, including interception on an empty approach tile. */
export function mapAction(game: Game, x: number, y: number): keyof typeof mapCursors {
  const { map } = game.state;
  const tile = y*map.w + x;
  if (!game.human.explored[tile]) return 'none';
  const hero = game.heroAt(x, y);
  if (hero) return hero.owner === game.human.id ? 'visit' : 'battle';
  const obj = game.objAt(x, y);
  if (!obj) {
    const town = game.townCovering(x, y);
    if (town) {
      if (town.owner === game.human.id) return 'visit';
      return game.visitingHero(town) || game.townHero(town) || armyCount(town.garrison) ? 'battle' : 'claim';
    }
    if (!tilePassable(map, tile)) return 'blocked';
  }
  if (obj?.type === 'monster') return 'battle';
  if (game.monsterNear(x, y)) return 'guarded';
  if (!obj) return map.terrain[tile] === T_WATER ? 'sail' : 'move';
  if (obj.type === 'mine' || obj.type === 'beacon') return obj.owner === game.human.id ? 'none' : 'claim';
  if (obj.type === 'market' || obj.type === 'habitat') return obj.type;
  if (obj.type === 'door') return obj.doorMode === 'exit' ? 'move' : 'door';
  if (obj.type === 'artifact' || obj.type === 'resource' || obj.type === 'chest') return 'pickup';
  return 'visit';
}
