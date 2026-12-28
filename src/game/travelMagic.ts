import { SPELLS, spellValue } from '../data/spells';
import { VISION, type Game } from './game';
import { tilePassable } from './path';
import { heroStat } from './rules';
import { levelAt, T_WATER, type Hero, type Town } from './types';

export interface Landing {
  x: number;
  y: number;
  cost: number;
  town?: Town;
  boat?: number;
}

export function travelTargets(g: Game, h: Hero, id: string): Landing[] {
  const s = g.state, m = s.map, w = m.w, spell = SPELLS[id];
  if (spell?.kind !== 'travel' || !g.alive(h) || h.stationedAt !== undefined ||
      s.current !== h.owner || s.winner !== null || !h.spells.includes(id) || h.mana < spell.mana) return [];
  const value = spellValue(spell, heroStat(h, 'sp'), h.skills);
  const sea = m.terrain[h.y*w+h.x] === T_WATER;
  if (id === 'townPortal') {
    if (h.move < value * 100) return [];
    return g.townsOf(h.owner).filter(t => !g.heroAt(t.x,t.y))
      .map(town => ({ town, x: town.x, y: town.y, cost: value * 100 }));
  }
  const summon = id === 'summonBoat';
  if (sea && id !== 'dimensionDoor') return [];
  const explored = s.players[h.owner].explored;
  let boat: number | undefined;
  if (summon) {
    if (!m.levels || levelAt(m,h.y)) return [];
    let nearest = Infinity;
    for (const tile of s.boats ?? []) {
      const x = tile % w, y = Math.floor(tile/w);
      const distance = Math.hypot(x-h.x,y-h.y);
      if (explored[tile] && distance <= value && distance < nearest && !g.heroAt(x,y)) {
        nearest = distance;
        boat = tile;
      }
    }
    if (boat === undefined || g.nearbyBoat(h)) return [];
  }
  const radius = summon ? 1 : Math.floor(value);
  const targets: Landing[] = [];
  for (let y = Math.max(0,h.y-radius); y <= Math.min(m.h-1,h.y+radius); y++) {
    if (levelAt(m,y) !== levelAt(m,h.y)) continue;
    for (let x = Math.max(0,h.x-radius); x <= Math.min(w-1,h.x+radius); x++) {
      const tile = y*w+x, dx = x-h.x, dy = y-h.y, distance = Math.hypot(dx,dy);
      if (!distance || distance > radius || !explored[tile] || !tilePassable(m,tile) ||
          g.heroAt(x,y) || g.objAt(x,y) || g.townAt(x,y)) continue;
      if (summon) {
        if (m.terrain[tile] === T_WATER && !s.boats?.includes(tile)) targets.push({x,y,cost:0,boat});
        continue;
      }
      if (m.terrain[tile] === T_WATER || g.monsterNear(x,y)) continue;
      const cost = id === 'dimensionDoor' ? 300 : Math.ceil(distance * (id === 'fly' ? 100 : 50));
      if (cost > h.move) continue;
      if (id === 'waterWalk') {
        // A single uninterrupted crossing. Never put a walking hero into a boat state.
        const steps = Math.max(Math.abs(dx),Math.abs(dy));
        if (steps < 2) continue;
        let clear = true;
        for (let i = 1; i < steps; i++) {
          const tx = h.x + Math.round(dx*i/steps), ty = h.y + Math.round(dy*i/steps);
          const at = ty*w+tx;
          if (m.terrain[at] !== T_WATER || g.heroAt(tx,ty) || s.boats?.includes(at)) {
            clear = false;
            break;
          }
        }
        if (!clear) continue;
      }
      targets.push({x,y,cost});
    }
  }
  return targets;
}

/** Check again on confirmation. Previews and cancelled casts never spend resources. */
export function castTravel(g: Game, h: Hero, id: string, x: number, y: number): Landing | undefined {
  const target = travelTargets(g,h,id).find(t => t.x === x && t.y === y);
  if (!target) return;
  const s = g.state, { w, terrain } = s.map;
  h.mana -= SPELLS[id].mana;
  h.move -= target.cost;
  if (target.boat !== undefined) {
    s.boats![s.boats!.indexOf(target.boat)] = y*w+x;
    return target;
  }
  const from = h.y*w+h.x;
  if (terrain[from] === T_WATER) (s.boats ??= []).push(from);
  h.x = x;
  h.y = y;
  g.reveal(h.owner,x,y,VISION);
  if (target.town) g.learnSpells(h,target.town);
  return target;
}
