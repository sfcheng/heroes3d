import { levelAt, type GameState, type Town } from './types';

/** Sightings are proximity warnings, never a promise that an enemy can reach the gate. */
export function townWatch(s:GameState, town:Town) {
  const seen = s.players[town.owner]?.explored;
  if (!seen) return [];
  const layer = levelAt(s.map,town.y);
  const distance = (p:{x:number;y:number}) => Math.hypot(p.x-town.x,p.y-town.y);
  return s.heroes.filter(h => h.owner !== town.owner && h.stationedAt === undefined &&
    levelAt(s.map,h.y) === layer && seen[h.y*s.map.w+h.x] && distance(h) <= 10 &&
    !s.towns.some(t => t.x===h.x && t.y===h.y))
    .sort((a,b)=>distance(a)-distance(b));
}
