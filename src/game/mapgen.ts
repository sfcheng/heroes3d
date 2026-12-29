import { clamp, lerp, MinHeap, pick, rnd, rndInt, shuffle, type Rng } from '../core/util';
import { BASE_CREATURES } from '../data/creatures';
import { ARTIFACT_LIST } from '../data/heroes';
import { voyageMap } from './voyages';
import { addAdventureSites } from './sites';
import {
  D_NONE, D_ROCK, D_STRUCT, D_TREE, T_DIRT, T_GRASS, T_MOUNTAIN, T_ROAD, T_SAND, T_WATER, T_SNOW, T_MARSH, T_ASH,
  type GameMap, type MapObj, type ResId, type StatId,
} from './types';

export type ObjSeed = Omit<MapObj, 'id'>;

/** Fixed geography for the selectable maps. Difficulty scales guards. */
export const MAPS = [
  { id: 'isle', name: 'Crown Isle', size: 48, seed: 123 },
  { id: 'river', name: 'Twin Fords', size: 48, seed: 247 },
  { id: 'pass', name: 'High Pass', size: 44, seed: 347 },
  { id: 'lake', name: 'Mirror Lake', size: 52, seed: 457 },
  { id: 'desert', name: 'Sunscar', size: 56, seed: 563 },
  { id: 'triad', name: 'Three Crowns', size: 64, seed: 643 },
  { id: 'basin', name: 'Kingsfall', size: 72, seed: 722 },
  { id: 'islands', name: 'Shattered Sea', size: 96, seed: 960, levels: 1 },
  { id: 'frost', name: 'Frostfire', size: 112, seed: 1123, levels: 2 },
  { id: 'hollow', name: 'Hollow Crown', size: 128, seed: 1287, levels: 2 },
  { id: 'corsair', name: 'Corsair Reach', size: 128, seed: 1803, levels: 2, underground: [2, 3] },
  { id: 'ember', name: 'Ember Strait', size: 128, seed: 2017, levels: 2, underground: [1, 2] },
  { id: 'sunken', name: 'Sunken Throne', size: 128, seed: 2351, levels: 2, underground: [0, 1] },
  { id: 'rift', name: 'Winter Rift', size: 64, seed: 3141, beacons: 3 },
  { id: 'caldera', name: 'Cinderwheel', size: 72, seed: 3981, beacons: 3 },
  { id: 'delta', name: 'The Five Reeds', size: 80, seed: 4813, beacons: 5 },
  { id: 'tideglass', name: 'Tideglass', size: 128, seed: 5213, levels: 2, underground: [1, 3], beacons: 5 },
  { id: 'meridian', name: 'Black Meridian', size: 128, seed: 6029, levels: 2, underground: [0, 3], beacons: 5 },
  { id: 'sapphire', name: 'Sapphire Expanse', size: 160, seed: 7031, levels: 2, underground: [1,2], frontier: true },
  { id: 'riftlands', name: 'Ashen Fjords', size: 144, seed: 8147, levels: 2, underground: [0,3], frontier: true },
] as const;
export type Scenario = typeof MAPS[number];

export interface GenResult {
  map: GameMap;
  towns: { x: number; y: number }[];
  freeCities?: { x:number; y:number; name:string; faction:import('./types').FactionId }[];
  objects: ObjSeed[];
}

const WATER = 0.35;
const MOUNT = 0.69;
const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Smooth value noise over the unit square with an n x n lattice. */
function lattice(r: Rng, n: number) {
  const a: number[] = [];
  for (let i = 0; i < (n + 1) * (n + 1); i++) a.push(rnd(r));
  const g = (i: number, j: number) => a[j * (n + 1) + i];
  return (u: number, v: number) => {
    const x = u * n, y = v * n;
    const x0 = Math.min(n - 1, Math.floor(x)), y0 = Math.min(n - 1, Math.floor(y));
    const fx = smooth(x - x0), fy = smooth(y - y0);
    return lerp(lerp(g(x0, y0), g(x0 + 1, y0), fx), lerp(g(x0, y0 + 1), g(x0 + 1, y0 + 1), fx), fy);
  };
}

function pickCreature(r: Rng, budget: number) {
  const [lo, hi] = budget < 700 ? [1, 2] : budget < 2500 ? [2, 4] : budget < 6000 ? [3, 5] : budget < 9000 ? [4, 6] : [5, 7];
  return pick(r, BASE_CREATURES.filter((c) => c.tier >= lo && c.tier <= hi));
}

export function generateMap(r: Rng, diffMult: number, scenario?: Scenario): GenResult {
  const seed = r.s;
  if (scenario && 'levels' in scenario) return addAdventureSites(voyageMap(r, diffMult, scenario),seed);
  const size = scenario?.size ?? 48;
  for (let i = 0; i < 40; i++) {
    const g = attempt(r, diffMult, size, size, scenario?.id ?? 'isle');
    if (g) {
      if (scenario) g.map.name = scenario.name;
      return addAdventureSites(g,seed);
    }
  }
  throw new Error('Map generation failed');
}

function attempt(r: Rng, diffMult: number, W: number, H: number, layout: Scenario['id']): GenResult | null {
  const N = W * H;
  const I = (x: number, y: number) => y * W + x;
  const inb = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;

  const cx = W / 2, cy = H / 2;
  const beacons: { x: number; y: number }[] = [];
  const rift = (y: number) => cx + 4 * Math.sin((y - cy) / 6);
  const delta = (x: number, y: number) =>
    Math.min(Math.abs(x - cx - 5 * Math.sin((y-cy)/7)), Math.abs(y - cy + 5 * Math.sin((x-cx)/7)));
  const riverX = (y: number) => cx + 2.8 * Math.sin((y - cy) / 4.5);
  const ridgeY = (x: number) => cy + 2 * Math.sin((x - cx) / 5);
  // ---- elevation ----
  const n1 = lattice(r, 5), n2 = lattice(r, 11), n3 = lattice(r, 23), nf = lattice(r, 9), nd = lattice(r, 7);
  const elev = new Float32Array(N);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1), v = y / (H - 1);
      let e = 0.55 * n1(u, v) + 0.3 * n2(u, v) + 0.15 * n3(u, v);
      if (layout !== 'isle') e = 0.5 + (e - 0.5) * 0.72;
      if (layout === 'rift') {
        const bank = Math.abs(x-rift(y));
        if (bank < 3.8 + n3(u,v)*2) e = .76 + .14*n2(u,v);
        if (Math.abs(bank-14) < 2.6 && Math.abs(y-cy) > 9) e = .25;
      } else if (layout === 'caldera') {
        const radius = Math.hypot(x-cx,y-cy) + 4*(n2(u,v)-.5);
        if (radius < 8) e = .23;
        else if (radius < 13 || (radius > 23 && radius < 26 && nf(u,v) > .35)) e = .77 + n3(u,v)*.14;
      } else if (layout === 'delta') {
        const channel = delta(x,y);
        if (channel < 2.5 + 2*n2(u,v)) e = .23;
        else if (channel > 9 && nf(u,v) < .29) e = .75 + n2(u,v)*.13;
      } else if (layout === 'river') {
        const bank = Math.abs(x - riverX(y));
        if (bank < 2.1) e = 0.24;
        else if (bank < 3.1) e = 0.37;
      } else if (layout === 'pass') {
        const ridge = Math.abs(y - ridgeY(x));
        if (ridge < 2.6 + n2(u, v) * 2.5) e = 0.74 + 0.17 * n3(u, v);
      } else if (layout === 'lake') {
        const radius = Math.hypot(x - cx, y - cy) + 3 * (n2(u, v) - 0.5);
        if (radius < 10) e = 0.24;
        else if (radius < 11.2) e = 0.37;
      } else if (layout === 'triad') {
        // A ridge between each pair of castles, opening onto a central plain.
        const r = Math.hypot(x - cx, y - cy);
        const a = Math.atan2(y - cy, x - cx);
        if (r > 10 && Math.sin(3 * a) < -0.88 && n2(u, v) > 0.18) e = 0.74 + n3(u, v) * 0.15;
      } else if (layout === 'basin') {
        const r = Math.hypot(x - cx, y - cy) + 5 * (n2(u, v) - 0.5);
        if (r < 12) e = 0.24;
        else if (r < 14) e = 0.37;
        else if (Math.min(Math.abs(x - cx), Math.abs(y - cy)) < 2.6 && r > 20) e = 0.77 + 0.1 * n3(u, v);
      } else if (layout === 'desert') {
        // Two broken sandstone ridges flanking the central trade road.
        const ridge = Math.abs(Math.abs(x - y + 4 * Math.sin((x + y) / 6)) - 12);
        e = ridge < 2.8 && n2(u, v) > 0.28 ? 0.73 + 0.14 * n3(u, v) : 0.38 + (e - 0.35) * 0.7;
      }
      const d = Math.min(x, y, W - 1 - x, H - 1 - y);
      if (d < 6) e -= (1 - d / 6) * 0.6; // sink the borders so the land is an island
      elev[I(x, y)] = e;
    }
  }

  let towns = [{ x: 8, y: H - 8 }, { x: W - 9, y: 8 }];
  let pois = [{ x: 9, y: 9 }, { x: W - 10, y: H - 10 }];
  const pt = (x:number, y:number) => ({x,y});
  if (layout === 'rift') {
    towns = [pt(9,32),pt(54,32)];
    pois = [pt(10,10),pt(53,53)];
    for (const y of [12,32,52]) beacons.push(pt(Math.round(rift(y)),y));
  } else if (layout === 'caldera') {
    towns = [pt(11,51),pt(36,8),pt(61,51)];
    beacons.push(pt(20,26),pt(52,26),pt(36,55));
    pois = [pt(10,13),pt(61,13),pt(36,64)];
  } else if (layout === 'delta') {
    towns = [pt(11,68),pt(68,11),pt(11,11),pt(68,68)];
    beacons.push(pt(40,16),pt(40,40),pt(40,64),pt(16,40),pt(64,40));
    pois = [pt(25,25),pt(55,25),pt(55,55),pt(25,55)];
  } else if (layout === 'triad') {
    towns = [{ x: 11, y: H - 14 }, { x: cx, y: 9 }, { x: W - 12, y: H - 14 }];
    pois = [{ x: cx, y: H - 10 }, { x: 10, y: 18 }, { x: W - 11, y: 18 }];
  } else if (layout === 'basin') {
    towns = [{ x: 10, y: H - 11 }, { x: W - 11, y: 10 }, { x: 10, y: 10 }, { x: W - 11, y: H - 11 }];
    pois = [{ x: cx - 17, y: cy }, { x: cx, y: cy - 17 }, { x: cx + 17, y: cy }, { x: cx, y: cy + 17 }];
  } else if (layout === 'river' || layout === 'lake') {
    towns = [{ x: 8, y: cy }, { x: W - 9, y: cy }];
    if (layout === 'lake') pois = [{ x: cx, y: 9 }, { x: cx, y: H - 10 }];
  } else if (layout === 'pass') {
    towns = [{ x: 13, y: H - 8 }, { x: W - 14, y: 8 }];
  } else if (layout === 'desert') {
    towns = [{ x: 8, y: 8 }, { x: W - 9, y: H - 8 }];
    pois = [{ x: W - 10, y: 9 }, { x: 9, y: H - 10 }];
  }
  const clear = new Uint8Array(N);
  const flatten = (cx: number, cy: number, rad: number) => {
    for (let y = Math.floor(cy - rad - 2); y <= cy + rad + 2; y++) {
      for (let x = Math.floor(cx - rad - 2); x <= cx + rad + 2; x++) {
        if (!inb(x, y)) continue;
        const d = Math.hypot(x - cx, y - cy);
        if (d <= rad) {
          elev[I(x, y)] = 0.5;
          clear[I(x, y)] = 1;
        } else if (d <= rad + 2) {
          elev[I(x, y)] = lerp(0.5, elev[I(x, y)], (d - rad) / 2);
        }
      }
    }
  };
  for (const t of towns) flatten(t.x, t.y - 1, 4.5);
  for (const p of pois) flatten(p.x, p.y, 3);
  for (const p of beacons) flatten(p.x,p.y,4);

  // ---- terrain and decoration ----
  const terrain = new Array<number>(N).fill(T_GRASS);
  const decor = new Array<number>(N).fill(D_NONE);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = I(x, y), e = elev[i];
      const u = x / (W - 1), v = y / (H - 1);
      if (e < WATER) terrain[i] = T_WATER;
      else if (e > MOUNT) terrain[i] = T_MOUNTAIN;
      else {
        terrain[i] = layout === 'desert' ? (nd(u, v) > 0.39 ? T_SAND : T_DIRT)
          : e < WATER + 0.035 ? T_SAND : nd(u, v) > 0.63 ? T_DIRT : T_GRASS;
        if (layout === 'rift' && y < 38 + 16*(nd(u,v)-.5)) terrain[i] = T_SNOW;
        if (layout === 'caldera' && Math.hypot(x-cx,y-cy) < 20 + 10*nd(u,v)) terrain[i] = T_ASH;
        if (layout === 'delta' && delta(x,y) < 9 + 10*nd(u,v)) terrain[i] = T_MARSH;
        if (!clear[i]) {
          const forest = nf(u, v) > (layout === 'desert' ? 0.84 : 0.6) && rnd(r) < 0.85;
          if (forest || rnd(r) < 0.03) decor[i] = D_TREE;
          else if (rnd(r) < 0.012) decor[i] = D_ROCK;
        }
      }
    }
  }
  for (const t of towns) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -2; dy <= -1; dy++) {
        decor[I(t.x + dx, t.y + dy)] = D_STRUCT;
        terrain[I(t.x + dx, t.y + dy)] = T_DIRT;
      }
    }
  }

  // ---- roads ----
  const jit = new Float32Array(N);
  for (let i = 0; i < N; i++) jit[i] = rnd(r) * 0.8;
  const makeRoad = (i: number) => {
    terrain[i] = T_ROAD;
    decor[i] = D_NONE;
    elev[i] = clamp(elev[i], 0.42, 0.6);
  };
  const carve = (ax: number, ay: number, bx: number, by: number): number[] => {
    const cost = new Float32Array(N).fill(Infinity);
    const prev = new Int32Array(N).fill(-1);
    const heap = new MinHeap();
    const a = I(ax, ay), b = I(bx, by);
    cost[a] = 0;
    heap.push(a, 0);
    while (heap.size) {
      const u = heap.pop();
      if (u === b) break;
      const ux = u % W, uy = (u / W) | 0;
      for (const [dx, dy] of DIRS8) {
        const vx = ux + dx, vy = uy + dy;
        if (vx < 2 || vy < 2 || vx > W - 3 || vy > H - 3) continue;
        const v = I(vx, vy);
        if (decor[v] === D_STRUCT) continue;
        let c = 1 + jit[v];
        if (terrain[v] === T_ROAD) c = beacons.length ? .92 : .3;
        else if (terrain[v] === T_WATER) c += 8;
        else if (terrain[v] === T_MOUNTAIN) c += 10;
        else if (decor[v]) c += 1.5;
        if (dx && dy) c *= 1.42;
        const nc = cost[u] + c;
        if (nc < cost[v]) {
          cost[v] = nc;
          prev[v] = u;
          heap.push(v, nc);
        }
      }
    }
    const path: number[] = [];
    for (let c = b; c !== -1; c = prev[c]) path.push(c);
    path.reverse();
    for (let k = 0; k < path.length; k++) {
      makeRoad(path[k]);
      if (k > 0) {
        const px = path[k - 1] % W, qx = path[k] % W;
        const qy = (path[k] / W) | 0, py = (path[k - 1] / W) | 0;
        if (px !== qx && py !== qy) {
          // Both corners must be open for a diagonal step. Preserve castle walls.
          for (const corner of [I(px, qy), I(qx, py)]) {
            if (decor[corner] === D_STRUCT) continue;
            if (corner === I(px, qy) || decor[corner] || terrain[corner] === T_WATER || terrain[corner] === T_MOUNTAIN)
              makeRoad(corner);
          }
        }
      }
    }
    return path;
  };
  const route = (...points: { x: number; y: number }[]) => {
    const path: number[] = [];
    for (let j = 1; j < points.length; j++) {
      const a = points[j - 1], b = points[j];
      path.push(...carve(a.x, a.y, b.x, b.y).slice(j === 1 ? 0 : 1));
    }
    return path;
  };
  const [home, rival] = towns;
  const roads: number[][] = [];
  // Roads meet just south of the towers so a captured site never blocks a pass.
  const junctions = beacons.map(p => pt(p.x,p.y+1));
  if (layout === 'rift') {
    for (const p of junctions) roads.push(route(home, pt(20,p.y), p, pt(44,p.y), rival));
    route(pois[0], junctions[0]);
    route(pois[1], junctions[2]);
  } else if (layout === 'caldera') {
    towns.forEach((t,i) => {
      roads.push(route(t,junctions[i],towns[(i+1)%3]));
      route(junctions[i],pois[i]);
    });
    // The ash road inside the outer ring lets a defender change fronts.
    route(junctions[0],pt(36,19),junctions[1],pt(51,44),junctions[2],pt(21,44),junctions[0]);
  } else if (layout === 'delta') {
    const ring = [towns[2],rival,towns[3],home];
    [0,4,2,3].forEach((j,i) => {
      roads.push(route(ring[i],junctions[j],ring[(i+1)%4]));
      route(ring[i],pois[i],junctions[1]);
    });
  } else if (layout === 'triad') {
    for (const town of towns) roads.push(route(town, { x: cx, y: cy }));
    for (const p of pois) route({ x: cx, y: cy }, p);
  } else if (layout === 'basin') {
    const ring = [home, towns[2], rival, towns[3]];
    ring.forEach((town, i) => roads.push(route(town, pois[i], ring[(i + 1) % ring.length])));
  } else if (layout === 'river') {
    const ford = (y: number) => {
      const x = Math.round(riverX(y));
      return route(home, { x: x - 3, y }, { x: x + 3, y }, rival);
    };
    roads.push(ford(cy - 9), ford(cy + 9));
    route(home, pois[0]);
    route(rival, pois[1]);
  } else if (layout === 'lake') {
    roads.push(route(home, pois[0], rival), route(home, pois[1], rival));
  } else if (layout === 'pass') {
    roads.push(route(home, { x: cx, y: cy + 5 }, { x: cx, y: cy - 5 }, rival));
    route(rival, pois[0]);
    route(home, pois[1]);
  } else {
    const main = route(home, rival);
    roads.push(main);
    const mid = main[Math.floor(main.length / 2)];
    for (const p of pois) carve(mid % W, Math.floor(mid / W), p.x, p.y);
  }
  if (roads.some((road) => road.length < 10)) return null;

  // ---- heights ----
  const tileH = new Array<number>(N);
  for (let i = 0; i < N; i++) {
    const e = elev[i];
    const h =
      terrain[i] === T_WATER ? -0.45
      : terrain[i] === T_MOUNTAIN ? 0.8 + (e - MOUNT) * 9 + rnd(r) * 0.5
      : 0.08 + (e - WATER) * 0.9;
    tileH[i] = Math.round(h * 1000) / 1000;
  }

  // ---- reachability ----
  const solid = new Uint8Array(N); // tiles taken by non-monster objects
  const tpass = (i: number) => terrain[i] !== T_WATER && terrain[i] !== T_MOUNTAIN && decor[i] === D_NONE;
  const pass = (i: number) => tpass(i) && !solid[i];
  const flood = () => {
    const seen = new Uint8Array(N);
    const start = I(towns[0].x, towns[0].y);
    const queue = [start];
    seen[start] = 1;
    let count = 1;
    for (let q = 0; q < queue.length; q++) {
      const u = queue[q], ux = u % W, uy = (u / W) | 0;
      for (const [dx, dy] of DIRS8) {
        const vx = ux + dx, vy = uy + dy;
        if (!inb(vx, vy)) continue;
        const v = I(vx, vy);
        if (seen[v] || !pass(v)) continue;
        if (dx && dy && (!tpass(I(ux + dx, uy)) || !tpass(I(ux, uy + dy)))) continue;
        seen[v] = 1;
        count++;
        queue.push(v);
      }
    }
    return { seen, count };
  };
  let base = flood();
  if (towns.some((t) => !base.seen[I(t.x, t.y)]) || base.count < N * 0.36) return null;

  // ---- objects ----
  const objects: ObjSeed[] = [];
  const taken = new Uint8Array(N);
  const dist = (x: number, y: number, t: { x: number; y: number }) => Math.hypot(x - t.x, y - t.y);
  const dmin = (x: number, y: number) => Math.min(...towns.map((t) => dist(x, y, t)));
  const free = (x: number, y: number) => {
    if (!inb(x, y)) return false;
    const i = I(x, y);
    if (!base.seen[i] || taken[i] || terrain[i] === T_ROAD) return false;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (inb(x + dx, y + dy) && taken[I(x + dx, y + dy)]) return false;
      }
    }
    for (const t of towns) if (Math.max(Math.abs(x - t.x), Math.abs(y - t.y)) < 3) return false;
    return true;
  };
  /** Places an object, rejecting solid objects that would cut part of the map off. */
  const put = (o: ObjSeed, isSolid = true): boolean => {
    const i = I(o.x, o.y);
    if (isSolid) {
      solid[i] = 1;
      const f = flood();
      if (f.count !== base.count - 1) {
        solid[i] = 0;
        return false;
      }
      base = f;
    }
    taken[i] = 1;
    objects.push(o);
    return true;
  };
  const spot = (pred: (x: number, y: number) => boolean, tries = 800) => {
    for (let k = 0; k < tries; k++) {
      const x = rndInt(r, 2, W - 3), y = rndInt(r, 2, H - 3);
      if (free(x, y) && pred(x, y)) return { x, y };
    }
    return null;
  };
  const budgetAt = (x: number, y: number) => {
    const d = dmin(x, y);
    const b = d < 10 ? rndInt(r, 300, 600) : d < 18 ? rndInt(r, 900, 2200) : rndInt(r, 2500, 5000);
    return b * diffMult;
  };
  const monster = (x: number, y: number, budget: number): ObjSeed => {
    const c = pickCreature(r, budget);
    return { type: 'monster', x, y, creature: c.id, count: Math.max(1, Math.round(budget / c.power)) };
  };
  const guard = (ox: number, oy: number, budget: number) => {
    const opts: { x: number; y: number }[] = [];
    for (const [dx, dy] of DIRS8) {
      const x = ox + dx, y = oy + dy;
      if (inb(x, y) && pass(I(x, y)) && !taken[I(x, y)] && base.seen[I(x, y)]) opts.push({ x, y });
    }
    if (opts.length) {
      const p = pick(r, opts);
      put(monster(p.x, p.y, budget), false);
    }
  };
  const add = (o: ObjSeed | null, guardBudget = 0) => {
    if (o && put(o) && guardBudget > 0) guard(o.x, o.y, guardBudget);
  };
  const pile = (res: ResId): Partial<ObjSeed> => ({
    type: 'resource',
    res,
    amount: res === 'gold' ? rndInt(r, 5, 10) * 100 : res === 'wood' || res === 'ore' ? rndInt(r, 5, 10) : rndInt(r, 3, 6),
  });
  const at = (p: { x: number; y: number } | null, o: Partial<ObjSeed>): ObjSeed | null =>
    p ? ({ ...o, x: p.x, y: p.y } as ObjSeed) : null;

  for (const [beacon,p] of beacons.entries()) {
    if (!base.seen[I(p.x,p.y)] || !put({ ...p, type:'beacon', beacon, owner:-1 })) return null;
    const budget = beacon === 1 && layout !== 'caldera' ? 4100 : 2450;
    put(monster(p.x,p.y+1,budget*diffMult),false);
  }
  // Starting area of each town: basic mines and a few free pickups.
  for (const t of towns) {
    const near = () => spot((x, y) => dist(x, y, t) >= 3 && dist(x, y, t) <= 8);
    // Dominion openings guarantee both basic mines in the clear town basin.
    for (const res of ['wood','ore'] as const) {
      if (!beacons.length) add(at(near(), { type:'mine', res, owner:-1 }));
      else {
        const candidates = [];
        for (let x=t.x-4;x<=t.x+4;x++) for(let y=t.y-4;y<=t.y+4;y++)
          if (dist(x,y,t)<=4.4 && clear[I(x,y)] && free(x,y)) candidates.push({x,y});
        if (!shuffle(r,candidates).some(p => put({...p,type:'mine',res,owner:-1}))) return null;
      }
    }
    add(at(near(), pile('wood')));
    add(at(near(), pile('ore')));
    add(at(near(), pile('gold')));
    add(at(near(), { type: 'chest', amount: 1000 }));
  }

  // Remote corners: gold mines and artifacts behind strong guards.
  const arts = shuffle(r, ARTIFACT_LIST.map((a) => a.id));
  for (const p of pois) {
    const nearPoi = () => spot((x, y) => dist(x, y, p) <= 4.5);
    if (!beacons.length) add(at(nearPoi(), { type: 'mine', res: 'gold', owner: -1 }), rndInt(r, 5000, 7000) * diffMult);
    else {
      const candidates = [];
      for (let x=p.x-4;x<=p.x+4;x++) for(let y=p.y-4;y<=p.y+4;y++)
        if (dist(x,y,p)<=4.5 && free(x,y)) candidates.push({x,y});
      const chosen = shuffle(r,candidates).find(q => put({...q,type:'mine',res:'gold',owner:-1}));
      if (!chosen) return null;
      guard(chosen.x,chosen.y,rndInt(r,5000,7000)*diffMult);
    }
    add(at(nearPoi(), { type: 'artifact', artifact: arts.pop()! }), rndInt(r, 3500, 5000) * diffMult);
    add(at(nearPoi(), { type: 'chest', amount: 2000 }));
  }

  const wild = (minD = 7) => spot((x, y) => dmin(x, y) >= minD);
  const rare: ResId[] = ['crystal', 'gems', 'mercury', 'sulfur'];
  for (const res of towns.length > 2 ? rare.concat(rare) : rare) {
    for (let tries=0;tries<(beacons.length?20:1);tries++) {
      const p = wild(9);
      if (!p) continue;
      const budget = Math.max(1200 * diffMult, budgetAt(p.x, p.y));
      if (put({...p,type:'mine',res,owner:-1})) {
        guard(p.x,p.y,budget);
        break;
      }
    }
  }
  const resTypes: ResId[] = ['gold', 'gold', 'gold', 'wood', 'wood', 'ore', 'ore', 'mercury', 'sulfur', 'crystal', 'gems'];
  for (let k = 0; k < 14 * towns.length; k++) {
    const p = wild(6);
    add(at(p, pile(pick(r, resTypes))), p && rnd(r) < 0.3 ? budgetAt(p.x, p.y) : 0);
  }
  for (let k = 0; k < 5 * towns.length; k++) {
    const p = wild();
    add(at(p, { type: 'chest', amount: rndInt(r, 2, 4) * 500 }), p && rnd(r) < 0.5 ? budgetAt(p.x, p.y) : 0);
  }
  for (let k = 0; k < 6 && arts.length; k++) {
    const p = wild(10);
    add(at(p, { type: 'artifact', artifact: arts.pop()! }), p ? budgetAt(p.x, p.y) * 1.2 : 0);
  }
  const stats: StatId[] = ['atk', 'def', 'sp', 'kn', 'atk', 'def'];
  for (const stat of stats) add(at(wild(), { type: 'statStone', stat }));
  for (let k = 0; k < 3; k++) add(at(wild(), { type: 'learnStone' }));
  for (let k = 0; k < 2; k++) add(at(wild(), { type: 'well' }));
  for (let k = 0; k < 2; k++) add(at(wild(), { type: 'windmill', week: -1 }));

  // Guards on the main road and a few wandering stacks.
  const roadGuard = (road: number[], f: number, budget: number) => {
    const i = road[Math.floor(road.length * f)];
    const x = i % W, y = (i / W) | 0;
    if (!taken[i] && dmin(x, y) >= 8 && beacons.every(p => dist(x,y,p)>4)) put(monster(x, y, budget * diffMult), false);
  };
  for (const road of roads) {
    roadGuard(road, 0.33, 1800);
    roadGuard(road, 0.5, 3600);
    roadGuard(road, 0.67, 1800);
  }
  for (let k = 0; k < 3 * towns.length; k++) {
    const p = wild(9);
    if (p) put(monster(p.x, p.y, budgetAt(p.x, p.y)), false);
  }

  return { map: { w: W, h: H, terrain, decor, tileH }, towns, objects };
}
