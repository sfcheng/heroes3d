import { CREATURES } from '../data/creatures';
import { SKILL_LEVELS } from '../data/heroes';
import { maxSpellLevel, SPELL_LIST, SPELLS } from '../data/spells';
import type { Hero } from './types';
import { hash } from '../core/noise';
import type { GenResult } from './mapgen';
import { tilePassable } from './path';
import { D_TREE, T_PORT, T_ROAD, T_STAIRS, T_WATER, type MapObj } from './types';

export const habitats: Record<string, string> = {
  archer: 'Ranger camp',
  wolf: 'Wolf den',
  sprite: 'Sprite grove',
  griffin: 'Griffin aerie',
  golem: 'Golem workshop',
};
export const doorLabel = (door: MapObj) =>
  door.doorMode === 'both' ? '↔ Two-way' : door.doorMode === 'exit' ? '⇥ Exit only' : '→ One-way';

export function habitatGrowth(id: string) {
  return Math.max(1, Math.ceil(CREATURES[id].growth * 0.6));
}

export function shrineRestriction(hero:Hero,id:string) {
  if(hero.spells.includes(id)) return 'Already known';
  const level=SPELLS[id].level;
  if(level>maxSpellLevel(hero.skills.spellWisdom)) return 'Requires '+SKILL_LEVELS[level-2]+' Wisdom';
  return '';
}

/** Use the generated geography without advancing the campaign RNG. Reserve
 * open ground beside each town and leave waterways, roads and choke points free. */
export function addAdventureSites(g: GenResult, seed: number) {
  const { map, towns, objects } = g,
    { w, terrain } = map;
  const limit = terrain.length;
  const land = (t: number) => t >= 0 && t < limit && tilePassable(map, t) && terrain[t] !== T_WATER;
  const reserved = new Set([...towns, ...(g.freeCities??[]), ...objects].map((o) => o.y * w + o.x));
  const guards = new Set<number>();
  const ring = [1, w + 1, w, w - 1, -1, -w - 1, -w, -w + 1];
  for (const o of objects) if (o.type === 'monster') for (const d of ring) guards.add(o.y * w + o.x + d);
  const near = (start: number, cleared=false) => {
    const occupied=cleared ? new Set(objects.filter(o=>o.type!=='monster').map(o=>o.y*w+o.x)) : reserved;
    const cost = new Int32Array(limit).fill(-1),
      queue = [start];
    cost[start] = 0;
    for (let i = 0; i < queue.length; i++) {
      const u = queue[i];
      for (const d of [-w, 1, w, -1]) {
        const v = u + d;
        if (!land(v) || cost[v] >= 0 || occupied.has(v) || (!cleared && guards.has(v)) || Math.abs((u % w) - (v % w)) > 1)
          continue;
        cost[v] = cost[u] + 1;
        queue.push(v);
      }
    }
    return cost;
  };
  const seats = towns.map((t) => near(t.y * w + t.x));
  const candidates: number[] = [];
  for (let t = w + 1; t < limit - w - 1; t++) {
    if (
      t % w === 0 ||
      t % w === w - 1 ||
      !land(t) ||
      reserved.has(t) ||
      guards.has(t) ||
      [T_PORT, T_STAIRS, T_ROAD].includes(terrain[t])
    )
      continue;
    if (ring.some((d) => [T_PORT, T_STAIRS].includes(terrain[t + d]))) continue;
    if (towns.some((p) => Math.hypot((t % w) - p.x, Math.floor(t / w) - p.y) < 3)) continue;
    candidates.push(t);
  }
  const locations: number[] = [];
  const gates: number[] = [];
  function pick(seat: number, range: number, door = false) {
    let best = -1,
      least = Infinity;
    for (const t of candidates) {
      if (reserved.has(t) || seats[seat][t] < 0) continue;
      // Removing a market or habitat tile must not split the ring of
      // neighbouring walkable cells into separate components.
      const free = ring.map((d) => land(t + d) && !reserved.has(t + d));
      if (free.filter(Boolean).length < 5 || (!door && free.filter((v, i) => v && !free[(i + 1) % 8]).length > 1))
        continue;
      const x = t % w,
        y = Math.floor(t / w),
        town = towns[seat];
      if (locations.some((j) => Math.hypot((j % w) - x, Math.floor(j / w) - y) < 3.3)) continue;
      const distance = Math.hypot(x - town.x, y - town.y);
      // Leave a clear sightline from the default camera, including at low pitch.
      const screen = [w, 2 * w, w - 1, w + 1, 2 * w - 1, 2 * w + 1].reduce(
        (sum, d, i) => sum + (map.decor[t + d] === D_TREE ? (i < 2 ? 10 : 3) : 0),
        0,
      );
      // Keep the gates away from the first day's town-to-town attack range.
      const gatePenalty = door
        ? Math.max(
            0,
            ...towns.map((p) => 11 - Math.hypot(x - p.x, y - p.y)),
            ...gates.map((j) => 8 - Math.hypot(x - (j % w), y - Math.floor(j / w))),
          ) * 3
        : 0;
      const score =
        screen +
        gatePenalty +
        Math.abs(distance - range) +
        0.16 * seats[seat][t] +
        hash(t, range) +
        2 * (8 - free.filter(Boolean).length) +
        (y < town.y - 2 && Math.abs(x - town.x) < 2 ? 6 : 0);
      if (score < least) {
        best = t;
        least = score;
      }
    }
    if (best < 0) return;
    locations.push(best);
    if (door) gates.push(best);
    reserved.add(best);
    return { x: best % w, y: Math.floor(best / w), tile: best };
  }
  const camps = ['archer', 'wolf', 'sprite'];
  const lairs = ['golem', 'griffin'];
  for (const [i] of towns.entries()) {
    const market = pick(i, 4.6);
    if (market) objects.push({ x: market.x, y: market.y, type: 'market' });
    for (const [k, distance] of [5.2, 11.5].entries()) {
      const p = pick(i, distance);
      if (!p) continue;
      const creature =
        k === 0
          ? camps[(i + Math.abs(seed)) % camps.length]
          : lairs[(i + Math.floor(Math.abs(seed) / camps.length)) % lairs.length];
      objects.push({ x: p.x, y: p.y, type: 'habitat', creature, count: habitatGrowth(creature) });
    }
  }
  for (const both of [true, false]) {
    const from = both || towns.length < 4 ? 0 : 3,
      to = both || towns.length < 3 ? 1 : 2;
    const range = Math.min(24, Math.round(w * 0.24));
    const a = pick(from, both ? range : range + 3, true),
      b = pick(to, both ? range : range + 5, true);
    if (!a || !b) continue;
    objects.push(
      { type: 'door', x: a.x, y: a.y, link: b.tile, doorMode: both ? 'both' : 'entrance' },
      { type: 'door', x: b.x, y: b.y, link: a.tile, doorMode: both ? 'both' : 'exit' },
    );
  }
  // One approachable lesson per seat. Leave more powerful spells in the
  // wilderness, away from roads and gates. Never consume campaign RNG.
  const lessons=SPELL_LIST.filter(s=>s.level<=2 && s.kind!=='travel' && s.id!=='arrow');
  const shrines:number[]=[];
  function shrine(tile:number,spell:string) {
    shrines.push(tile);
    reserved.add(tile);
    objects.push({type:'shrine',spell,x:tile%w,y:Math.floor(tile/w)});
  }
  for(const i of towns.keys()) {
    const site=pick(i,9);
    if(site) shrine(site.tile,lessons[(Math.abs(seed)+i)%lessons.length].id);
  }
  // Inland maps can have isolated patches of dry land without harbors.
  const inland=map.levels ? undefined : near(towns[0].y*w+towns[0].x,true);
  const remote=(level:number,layer:number,travel=false)=>{
    const pool=SPELL_LIST.filter(s=>s.level===level && (s.kind==='travel')===travel &&
      !objects.some(o=>o.type==='shrine' && o.spell===s.id));
    if(!pool.length) return;
    const spell=pool[Math.floor(hash(seed,level+(travel?10:0))*pool.length)];
    let best=-1,high=-Infinity;
    for(const t of candidates) {
      if(inland && inland[t]<0) continue;
      if(Math.floor(t/(w*w))!==layer || reserved.has(t) || ring.some(d=>!land(t+d)||reserved.has(t+d))) continue;
      const x=t%w,y=Math.floor(t/w);
      const distance=Math.min(...towns.map(p=>Math.hypot(p.x-x,p.y-y)),
        ...shrines.map(i=>Math.hypot(i%w-x,Math.floor(i/w)-y)));
      const score=Math.min(distance,w*.23)+hash(t,seed+level)*3;
      if(score>high) { high=score; best=t; }
    }
    if(best>=0) shrine(best,spell.id);
  };
  remote(3,0);
  remote(4,0);
  if(map.levels) {
    remote(1,0,true);
    remote(2,0,true);
  }
  if(map.levels===2) {
    remote(3,1);
    remote(4,1,true);
    remote(5,1);
    if(w>=128) remote(5,0,true);
  }
  return g;
}
