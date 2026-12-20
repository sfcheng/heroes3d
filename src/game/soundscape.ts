import { levelAt, T_WATER, type GameState, type Hero, type FactionId } from './types';

export type Loop = 'shoreline' | 'rigging' | 'excavation' | 'sawmill' | 'bazaar' | `theme-${FactionId}`;
export type Ambience = Map<Loop, { gain: number; pan: number }>;

/** Listen from the selected hero. Unknown locations and other layers stay silent. */
export function surroundings(state: GameState, hero: Hero): Ambience {
  const { map, players } = state,
    { x, y } = hero,
    { w, h, terrain } = map;
  const explored = players[hero.owner].explored;
  const mix: Ambience = new Map();
  const aboard = terrain[y * w + x] === T_WATER;
  if (aboard) mix.set('rigging', { gain: 1, pan: 0 });
  function add(key: Loop, tx: number, ty: number, radius: number) {
    if (!explored[ty * w + tx] || levelAt(map, y) !== levelAt(map, ty)) return;
    const dx = tx - x,
      d = Math.hypot(dx, ty - y);
    if (d >= radius) return;
    const gain = 1 - Math.max(0, d - 1) / (radius - 1);
    if (gain > (mix.get(key)?.gain ?? 0)) mix.set(key, { gain, pan: dx * 0.13 });
  }
  if (!aboard)
    for (let j = Math.max(0, y - 4); j <= Math.min(h - 1, y + 4); j++)
      for (let i = Math.max(0, x - 4); i <= Math.min(w - 1, x + 4); i++)
        if (terrain[j * w + i] === T_WATER) add('shoreline', i, j, 4.5);
  for (const o of state.objects) {
    if (o.type === 'market') add('bazaar', o.x, o.y, 4);
    if (o.type === 'mine') add(o.res === 'wood' ? 'sawmill' : 'excavation', o.x, o.y, 4);
  }
  return mix;
}
