import { MinHeap } from '../core/util';
import { D_NONE, T_MOUNTAIN, T_ROAD, T_SAND, T_WATER, type GameMap, type GameState, type Hero, type MapObj } from './types';

export interface PathStep {
  x: number;
  y: number;
  /** Movement points this step costs. */
  cost: number;
  /** Cumulative cost from the hero's position. */
  total: number;
}

export interface Flood {
  cost: Float32Array;
  prev: Int32Array;
  w: number;
}

const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export const tilePassable = (m: GameMap, i: number) =>
  m.terrain[i] !== T_WATER && m.terrain[i] !== T_MOUNTAIN && m.decor[i] === D_NONE;

export const tileCost = (m: GameMap, i: number) =>
  m.terrain[i] === T_ROAD ? 70 : m.terrain[i] === T_SAND ? 130 : 100;

/**
 * Dijkstra flood from a hero's tile.
 *
 * Tiles holding objects, other heroes or town gates can be reached but not
 * walked through. Tiles next to a wandering monster can be entered (which
 * starts a fight) but not walked through either. `avoid` marks monsters the
 * mover refuses to go near at all.
 */
export function flood(s: GameState, hero: Hero, avoid?: (m: MapObj) => boolean, meetingTile = -1): Flood {
  const { w, h } = s.map;
  const n = w * h;
  const HARD = 2, TERMINAL = 1;
  const occ = new Uint8Array(n);
  const stop = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (!tilePassable(s.map, i)) occ[i] = HARD;
  const monster = new Uint8Array(n);
  for (const o of s.objects) occ[o.y * w + o.x] = TERMINAL;
  for (const o of s.objects) {
    if (o.type !== 'monster') continue;
    const shun = avoid ? avoid(o) : false;
    if (shun) occ[o.y * w + o.x] = 3;
    else monster[o.y * w + o.x] = 1;
    for (const [dx, dy] of DIRS8) {
      const x = o.x + dx, y = o.y + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const j = y * w + x;
      if (shun) {
        if (occ[j] !== HARD) occ[j] = 3; // soft block: keep away, but does not block corners
      } else stop[j] = 1;
    }
  }
  for (const t of s.towns) if (occ[t.y * w + t.x] !== 3) occ[t.y * w + t.x] = TERMINAL;
  for (const o of s.heroes) if (o !== hero && occ[o.y * w + o.x] !== 3) occ[o.y * w + o.x] = TERMINAL;

  const cost = new Float32Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const heap = new MinHeap();
  const start = hero.y * w + hero.x;
  cost[start] = 0;
  heap.push(start, 0);
  while (heap.size) {
    const u = heap.pop();
    if (u !== start && occ[u] === TERMINAL) continue;
    // From a tile next to a monster the only way forward is into the monster.
    const engaged = u !== start && stop[u] === 1;
    const ux = u % w, uy = (u / w) | 0;
    for (const [dx, dy] of DIRS8) {
      const vx = ux + dx, vy = uy + dy;
      if (vx < 0 || vy < 0 || vx >= w || vy >= h) continue;
      const v = vy * w + vx;
      if (occ[v] >= HARD || (engaged && !monster[v])) continue;
      if (dx && dy && (occ[uy * w + vx] === HARD || occ[vy * w + ux] === HARD)) continue;
      // A meeting ends on the approach square. The last marker identifies
      // the friend and costs no movement, including on a diagonal approach.
      const nc = cost[u] + (v === meetingTile ? 0 : tileCost(s.map, v) * (dx && dy ? 1.414 : 1));
      if (nc < cost[v]) {
        cost[v] = nc;
        prev[v] = u;
        heap.push(v, nc);
      }
    }
  }
  return { cost, prev, w };
}

export function pathTo(fl: Flood, tx: number, ty: number): PathStep[] | null {
  const target = ty * fl.w + tx;
  if (!isFinite(fl.cost[target]) || fl.prev[target] < 0) return null;
  const out: PathStep[] = [];
  for (let i = target; fl.prev[i] >= 0; i = fl.prev[i]) {
    out.push({ x: i % fl.w, y: (i / fl.w) | 0, cost: fl.cost[i] - fl.cost[fl.prev[i]], total: fl.cost[i] });
  }
  return out.reverse();
}

export function findPath(s: GameState, hero: Hero, tx: number, ty: number): PathStep[] | null {
  if (tx < 0 || ty < 0 || tx >= s.map.w || ty >= s.map.h) return null;
  const friend = s.heroes.some((h) => h !== hero && h.owner === hero.owner && h.x === tx && h.y === ty);
  return pathTo(flood(s, hero, undefined, friend ? ty * s.map.w + tx : -1), tx, ty);
}
