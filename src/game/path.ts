import { MinHeap } from '../core/util';
import { BOAT_COST, canAfford } from './rules';
import { T_SNOW, T_MARSH, T_ASH, T_LAVA, T_PORT, T_STAIRS, levelAt, pairedY } from './types';
import { D_NONE, T_MOUNTAIN, T_ROAD, T_SAND, T_WATER, type GameMap, type GameState, type Hero, type MapObj } from './types';

export interface PathStep {
  x: number;
  y: number;
  /** Movement points this step costs. */
  cost: number;
  /** Cumulative cost from the hero's position. */
  total: number;
  /** This step traverses a Dimension Door, not the terrain between its ends. */
  door?: boolean;
}

export interface Flood {
  cost: Float32Array;
  prev: Int32Array;
  w: number;
  jumps?: Set<number>;
}
export const DOOR_COST = 100;

const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export const tilePassable = (m: GameMap, i: number) =>
  (m.terrain[i] !== T_WATER || (!!m.levels && i < m.w*m.w)) &&
  m.terrain[i] !== T_MOUNTAIN && m.terrain[i] !== T_LAVA && m.decor[i] === D_NONE;

export function tileCost(m: GameMap, i: number) {
  switch (m.terrain[i]) {
    case T_ROAD: return 70;
    case T_WATER: return 80;
    case T_SNOW: case T_ASH: return 120;
    case T_SAND: return 130;
    case T_MARSH: return 150;
    default: return 100;
  }
}

export const stepCost = (map: GameMap, to: number, diagonal: boolean) =>
  tileCost(map, to) * (diagonal ? 1.414 : 1);

/** The pier on each voyage map faces its east or west launch channel. */
export function berth(map: GameMap, dock: number) {
  if (!map.levels || map.terrain[dock] !== T_PORT) return -1;
  return map.terrain[dock+1] === T_WATER ? dock+1 : dock-1;
}

/** A dock uses its pier. Anywhere else, leave the boat in the last water tile. */
export function landingAllowed(s: GameState, from: number, to: number, occupied: boolean) {
  const t = s.map.terrain[to];
  return !occupied && t !== T_WATER && t !== T_STAIRS && tilePassable(s.map, to) &&
    !s.boats?.includes(from) && (t !== T_PORT || berth(s.map, to) === from);
}

/**
 * Dijkstra flood from a hero's tile.
 *
 * Tiles holding objects (except doors), other heroes or town gates can be reached but not
 * walked through. Tiles next to a wandering monster can be entered (which
 * starts a fight) but not walked through either. `avoid` marks monsters the
 * mover refuses to go near at all.
 */
export function flood(s: GameState, hero: Hero, avoid?: (m: MapObj) => boolean, meetingTile = -1, exploreDoors=false): Flood {
  return search(s, hero, avoid, meetingTile, -1, false, exploreDoors);
}

// Only full floods expose the complete cost field. Point queries can stop
// once Dijkstra settles the destination, even with zero-cost hero meetings.
function search(s: GameState, hero: Hero, avoid: ((m: MapObj) => boolean) | undefined, meetingTile: number, target: number, approach = false, exploreDoors=false): Flood {
  const { w, h } = s.map;
  // Human routes can preview the purchase. AI commanders should pick an
  // affordable route or another objective when a harbor has no ship.
  const canBuild = (target >= 0 && !s.players[hero.owner].ai) || canAfford(s.players[hero.owner].res, BOAT_COST);
  const n = w * h;
  const HARD = 2, TERMINAL = 1;
  const occ = new Uint8Array(n);
  const stop = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (!tilePassable(s.map, i)) occ[i] = HARD;
  const monster = new Uint8Array(n);
  const doors = new Set<number>();
  const links = new Map<number,number>();
  for (const o of s.objects) {
    const i = o.y*w+o.x;
    if (o.type !== 'door') {
      occ[i] = TERMINAL;
      continue;
    }
    doors.add(i);
    // Like a manual visit, an explorer may try a known entrance before seeing its exit.
    // Never plan a shortcut through an entrance still hidden by fog.
    const seen=s.players[hero.owner].explored;
    if (o.doorMode !== 'exit' && o.link !== undefined && seen[i] && (exploreDoors || seen[o.link])) {
      links.set(i,o.link);
    }
  }
  for (const o of s.objects) {
    if (o.type !== 'monster') continue;
    const shun = avoid ? avoid(o) : false;
    if (shun) occ[o.y * w + o.x] = 3;
    else monster[o.y * w + o.x] = 1;
    for (const [dx, dy] of DIRS8) {
      const x = o.x + dx, y = o.y + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const j = y * w + x;
      if (s.map.terrain[j] === T_WATER) continue;
      if (shun) {
        if (occ[j] !== HARD) occ[j] = 3; // soft block: keep away, but does not block corners
      } else stop[j] = 1;
    }
  }
  for (const t of s.towns) if (occ[t.y * w + t.x] !== 3) occ[t.y * w + t.x] = TERMINAL;
  for (const o of s.heroes) if (o.stationedAt === undefined && o !== hero && occ[o.y * w + o.x] !== 3) occ[o.y * w + o.x] = TERMINAL;

  const cost = new Float32Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const heap = new MinHeap();
  const start = hero.y * w + hero.x;
  if (target >= 0 && occ[target] >= HARD) return {cost, prev, w};
  const settled = new Uint8Array(n);
  const jumps = new Set<number>();
  cost[start] = 0;
  heap.push(start, 0);
  while (heap.size) {
    const u = heap.pop();
    if (u === target) break;
    if (settled[u]) continue;
    settled[u] = 1;
    if (u !== start && occ[u] === TERMINAL) continue;
    // From a tile next to a monster the only way forward is into the monster.
    const engaged = u !== start && stop[u] === 1;
    const ux = u % w, uy = (u / w) | 0;
    const exit = links.get(u);
    if (!engaged && exit !== undefined && !occ[exit] && !(approach && exit===target)) {
      const total = Math.fround(cost[u]+DOOR_COST);
      if (total < cost[exit]) {
        cost[exit] = total;
        prev[exit] = u;
        jumps.add(exit);
        heap.push(exit,total);
      }
    }
    if (!engaged && s.map.levels === 2 && s.map.terrain[u] === T_STAIRS) {
      const v = pairedY(s.map,uy)*w + ux;
      const nc = Math.fround(cost[u] + 100);
      if (occ[v] < HARD && nc < cost[v]) {
        cost[v] = nc;
        prev[v] = u;
        jumps.delete(v);
        heap.push(v, nc);
      }
    }
    for (const [dx, dy] of DIRS8) {
      const vx = ux + dx, vy = uy + dy;
      if (vx < 0 || vy < 0 || vx >= w || vy >= h) continue;
      const v = vy * w + vx;
      if (occ[v] >= HARD || (engaged && !monster[v])) continue;
      if (levelAt(s.map,uy) !== levelAt(s.map,vy)) continue;
      const sea = s.map.terrain[u] === T_WATER, water = s.map.terrain[v] === T_WATER;
      if (sea && !water && !landingAllowed(s, u, v, !!occ[v] || doors.has(v))) continue;
      if (!sea && water && (occ[v] || !(s.boats?.includes(v) || (canBuild && berth(s.map,u) === v)))) continue;
      if (dx && dy && (occ[uy * w + vx] === HARD || occ[vy * w + ux] === HARD)) continue;
      if (dx && dy && s.map.levels && sea === water) {
        if ((s.map.terrain[uy*w+vx] === T_WATER) !== sea || (s.map.terrain[vy*w+ux] === T_WATER) !== sea) continue;
      }
      // A meeting ends on the approach square. The last marker identifies
      // the friend and costs no movement, including on a diagonal approach.
      // Compare in the same precision as the cost array, or equal routes
      // can keep re-entering the heap when a diagonal rounds up.
      const nc = Math.fround(cost[u] + (v === meetingTile ? 0 : stepCost(s.map, v, !!(dx && dy))));
      if (nc < cost[v]) {
        cost[v] = nc;
        prev[v] = u;
        jumps.delete(v);
        heap.push(v, nc);
      }
    }
  }
  return { cost, prev, w, jumps };
}

export function pathTo(fl: Flood, tx: number, ty: number): PathStep[] | null {
  const target = ty * fl.w + tx;
  if (!isFinite(fl.cost[target]) || fl.prev[target] < 0) return null;
  const out: PathStep[] = [];
  for (let i = target; fl.prev[i] >= 0; i = fl.prev[i]) {
    const jump = fl.jumps?.has(i);
    out.push({ x: i % fl.w, y: (i / fl.w) | 0, cost: jump ? DOOR_COST : fl.cost[i] - fl.cost[fl.prev[i]], total: fl.cost[i],
      ...(jump ? { door:true } : {}) });
  }
  return out.reverse();
}

export function findPath(s: GameState, hero: Hero, tx: number, ty: number, approach = false): PathStep[] | null {
  if (tx < 0 || ty < 0 || tx >= s.map.w || ty >= s.map.h) return null;
  const friend = s.heroes.some((h) => h.stationedAt === undefined && h !== hero && h.owner === hero.owner && h.x === tx && h.y === ty);
  const target = ty * s.map.w + tx;
  return pathTo(search(s, hero, undefined, friend ? target : -1, target, approach), tx, ty);
}
