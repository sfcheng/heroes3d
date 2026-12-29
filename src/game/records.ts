import { HEROES } from '../data/heroes';
import type { GameState } from './types';
import { MAPS, type Scenario } from './mapgen';

export const campaignMap = (s: GameState) =>
  MAPS.find((m) => m.seed === s.seed && m.size === s.map.w && m.name === s.map.name);

const key = (map: Scenario, difficulty: number, seat=0) => 'hero3d-best-v1:' + map.id + ':' + difficulty + (seat ? ':seat'+seat : '');

/** Personal records are local to this browser, independent of the player's save slots. */
export function personalBest(map: Scenario, difficulty: number, seat=0) {
  try {
    const { day, hero } = JSON.parse(localStorage.getItem(key(map, difficulty,seat)) ?? '{}');
    if (Number.isSafeInteger(day) && day > 0 && typeof hero === 'string' && Object.hasOwn(HEROES, hero))
      return { day: day as number, hero: HEROES[hero] };
  } catch {
    /* Ignore unavailable storage and invalid records. */
  }
  return null;
}

export function recordVictory(s: GameState) {
  const map = campaignMap(s);
  if (!map || s.winner !== 0 || !s.usedHeroes[0]) return;
  const old = personalBest(map, s.difficulty, s.startingSeat);
  if (old && old.day <= s.day) return 'Best victory · Day ' + old.day;
  try {
    localStorage.setItem(key(map, s.difficulty, s.startingSeat), JSON.stringify({ day: s.day, hero: s.usedHeroes[0] }));
    const days = old && old.day - s.day;
    return days ? 'New best · ' + days + (days === 1 ? ' day faster' : ' days faster') : 'First victory';
  } catch {
    /* Victory does not depend on local storage being writable. */
  }
}
