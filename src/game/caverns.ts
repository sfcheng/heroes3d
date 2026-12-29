import { field, hash } from '../core/noise';
import { lerp } from '../core/util';
import { D_ROCK, T_CAVERN, T_LAVA, T_MOUNTAIN, T_WATER, type GameMap } from './types';

type Point = { x: number; y: number };
type XY = [number, number];

/** Carve in local coordinates. The dry spine of each gallery is reserved before
 * flooding the lower ground, so every stair remains connected on foot. */
export function carveCaverns(map: GameMap, shafts: Point[], outposts: Point[], layout: string) {
  const frost = layout === 'frost';
  const { w, terrain, decor, tileH } = map;
  const size = w * w;
  const voids = new Float32Array(size).fill(-10);
  const water = new Float32Array(size).fill(-10);
  const fire = new Float32Array(size).fill(-10);
  const route = new Uint8Array(size);
  const spurs = outposts.map((p) => ({ x: p.x, y: p.y + 3 }));
  const entrances = [shafts[2], spurs[0], shafts[1], spurs[1], shafts[3], spurs[2], shafts[0], spurs[3]];
  const doors = entrances.map(({ x, y }): XY => [x, y]);
  const at = (x: number, y: number): XY => [(x * w) / 100, (y * w) / 100];

  function carve(layer: Float32Array, [cx, cy]: XY, rx: number, ry: number, angle: number, reserve = 0) {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const span = Math.ceil(Math.max(rx, ry) + 2);
    for (let y = Math.max(2, Math.floor(cy) - span); y <= Math.min(w - 3, cy + span); y++) {
      for (let x = Math.max(2, Math.floor(cx) - span); x <= Math.min(w - 3, cx + span); x++) {
        const i = y * w + x,
          dx = x - cx,
          dy = y - cy;
        const d = Math.hypot((dx * c + dy * s) / rx, (dy * c - dx * s) / ry);
        layer[i] = Math.max(layer[i], (1 - d) * Math.min(rx, ry));
        if (reserve && dx * dx + dy * dy <= reserve * reserve) route[i] = 1;
      }
    }
  }

  // Vary both banks independently of the wandering centre line. The same
  // brush draws narrow seams in the stone and wider underground rivers.
  function run(layer: Float32Array, radius: number, ...points: XY[]) {
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1],
        [bx, by] = points[i];
      const length = Math.hypot(bx - ax, by - ay);
      const steps = Math.ceil(length * 1.6);
      for (let k = 0; k <= steps; k++) {
        const f = k / steps,
          x = lerp(ax, bx, f),
          y = lerp(ay, by, f);
        const bend = Math.sin(f * Math.PI) * Math.min(6, length * 0.31) * (field(x * 0.073, y * 0.083) - 0.5) * 2;
        const width = radius * (0.62 + 0.91 * field(y * 0.138 + 7, x * 0.091));
        carve(
          layer,
          [x + ((ay - by) * bend) / length, y + ((bx - ax) * bend) / length],
          width,
          width,
          0,
          layer === voids ? 1.32 : 0,
        );
      }
    }
  }

  const [nw, n, ne, e, se, s, sw, west] = doors;
  const tunnel = (...points: XY[]) => run(voids, 3.6, ...points);
  if (layout === 'sapphire' || layout === 'riftlands') {
    const a=at(33,33), b=at(67,33), c=at(67,67), d=at(33,67);
    tunnel(nw,a,n,b,ne);
    tunnel(ne,b,e,c,se);
    tunnel(se,c,s,d,sw);
    tunnel(sw,d,west,a,nw);
    for(const p of [a,b,c,d]) carve(voids,p,10,9,0);
    if(layout==='sapphire') {
      // Two causeways through a drowned basin, with shortcuts to the vault.
      carve(voids,at(50,50),31,25,.2);
      carve(water,at(50,50),26,20,.2);
      tunnel(a,at(44,49),at(50,50),at(59,55),c);
      tunnel(b,at(54,43),at(50,50),at(41,59),d);
      tunnel(nw,at(46,10),ne);
      tunnel(sw,at(55,90),se);
    } else {
      run(fire,5,at(12,45),at(40,55),at(65,46),at(91,53));
      tunnel(n,at(46,35),at(50,50),at(54,64),s);
      tunnel(a,at(46,35),b);
      tunnel(d,at(54,64),c);
      tunnel(west,at(12,32),nw);
      tunnel(e,at(89,72),se);
    }
  } else if (layout === 'tideglass') {
    // Two loops joined at the waist. Bypass the lake by sea or fight for its isthmus.
    tunnel(nw, at(26,11), n, at(75,15), ne, at(66,34), at(50,50), at(31,35), nw);
    tunnel(sw, at(27,91), s, at(72,92), se, at(64,64), at(50,50), at(32,66), sw);
    tunnel(west, at(18,37), nw);
    tunnel(west, at(19,70), sw);
    tunnel(e, at(85,37), ne);
    tunnel(e, at(86,72), se);
    carve(voids, at(50,50), 29, 12, -.11);
    carve(water, at(50,50), 24, 9, -.11);
    run(fire, 3, at(39,10), at(42,26), at(43,39), at(61,37));
    run(fire, 3, at(58,90), at(56,73), at(49,63), at(34,64));
  } else if (layout === 'meridian') {
    // Three crossings of a north-south fault. The two outer bridges lead to surface beacons.
    tunnel(nw, at(13,32), west, at(23,59), sw);
    tunnel(ne, at(77,39), e, at(87,69), se);
    tunnel(nw, at(38,28), n, at(65,21), ne);
    tunnel(sw, at(35,78), s, at(64,69), se);
    tunnel(west, at(37,48), at(50,50), at(64,53), e);
    tunnel(at(38,28), at(37,48), at(35,78));
    tunnel(at(65,21), at(64,53), at(64,69));
    run(voids, 8, at(50,9), at(53,36), at(48,60), at(50,91));
    run(fire, 5, at(50,9), at(53,36), at(48,60), at(50,91));
    carve(water, at(31,48), 6, 12, -.4);
    carve(water, at(70,52), 6, 12, -.4);
  } else if (layout === 'corsair') {
    // The dry smugglers' ring connects every island. Two shortcuts cross the inland lagoon.
    tunnel(nw, at(25,12), n, at(70,11), ne, at(91,33), e, at(75,62), se);
    tunnel(se, at(71,93), s, at(33,85), sw, at(13,69), west, at(11,37), nw);
    tunnel(west, at(27,43), at(50,50), at(69,37), e);
    tunnel(n, at(40,33), at(50,50), at(55,74), s);
    carve(voids, at(50,50), 23, 19, .3);
    carve(water, at(50,50), 18, 13, .3);
    run(fire, 3, at(12,30), at(35,29), at(51,17), at(82,35));
  } else if (layout === 'ember') {
    // North and south galleries meet across three bridges over a lava trench.
    tunnel(nw, at(28,36), n, at(67,25), ne, at(86,40), e);
    tunnel(sw, at(34,68), s, at(70,77), se, at(90,70), e);
    tunnel(nw, at(12,44), west, at(25,70), sw);
    tunnel(n, at(56,40), at(50,50), at(45,64), s);
    tunnel(west, at(36,59), at(50,50), at(63,42), e);
    run(voids, 9, at(11,52), at(32,48), at(56,52), at(84,51));
    run(fire, 5, at(9,49), at(32,48), at(56,52), at(88,51));
    run(water, 3, at(23,15), at(42,31), at(58,19), at(77,26));
  } else if (layout === 'sunken') {
    // Four spokes converge on the throne vault. The outer loops bypass its guards.
    tunnel(nw, at(37,29), at(50,50), at(70,64), se);
    tunnel(ne, at(61,33), at(50,50), at(33,67), sw);
    tunnel(nw, at(38,13), n, ne, at(88,40), e, at(70,64));
    tunnel(se, at(63,91), s, sw, at(13,63), west, at(37,29));
    tunnel(west, at(33,67), s);
    tunnel(e, at(61,33), n);
    carve(voids, at(50,50), 16, 16, 0);
    carve(water, at(44,50), 6, 12, -.2);
    carve(fire, at(57,50), 6, 13, .15);
  } else if (frost) {
    // Two long rifts, cut across by glacial meltwater in the north and a
    // braided volcanic trench beneath the southern continent.
    tunnel(nw, at(32, 14), n, at(64, 31), ne, at(88, 40), e);
    tunnel(e, at(73, 60), se, at(65, 76), s, at(36, 91), sw, at(12, 67), west, nw);
    tunnel(nw, at(34, 38), at(41, 58), at(33, 70), sw);
    tunnel(ne, at(61, 43), at(55, 60), at(65, 76));
    tunnel(west, at(34, 38), at(49, 46), at(61, 43), e);
    tunnel(at(41, 58), at(55, 60), at(73, 60));
    carve(voids, at(46, 46), 16, 8, 0.47);
    carve(voids, at(72, 65), 8, 14, -0.26);
    carve(voids, at(30, 24), 8, 13, 0.73);
    run(water, 3.7, at(7, 28), at(26, 33), at(52, 19), at(60, 34), at(90, 32));
    run(water, 2.1, at(64, 29), at(57, 41), at(42, 50), at(22, 49));
    run(fire, 3.1, at(14, 64), at(34, 61), at(45, 76), at(68, 64), at(84, 71));
    run(fire, 1.8, at(73, 88), at(67, 74), at(71, 51), at(52, 44));
  } else {
    // Hollow Crown encircles a flooded caldera. Two broken causeways cross
    // the lake. The western and eastern approaches fork into side grottoes.
    tunnel(nw, at(34, 26), n, at(59, 13), ne, at(73, 40), e);
    tunnel(e, at(87, 68), se, at(66, 85), s, at(38, 76), sw, at(21, 69), west, at(10, 37), nw);
    tunnel(at(34, 26), at(31, 46), at(41, 61), at(38, 76));
    tunnel(at(73, 40), at(61, 49), at(67, 63), at(66, 85));
    tunnel(west, at(31, 46), at(49, 40), at(61, 49), e);
    tunnel(n, at(49, 40), at(41, 61), at(56, 66), s);
    tunnel(at(56, 66), at(67, 63), at(87, 68));
    carve(voids, at(50, 51), 21, 16, -0.66);
    carve(voids, at(28, 65), 12, 6, -0.81);
    carve(voids, at(67, 25), 13, 6, 0.28);
    carve(water, at(50, 51), 15, 10, -0.66);
    run(water, 3.2, at(12, 61), at(25, 73), at(44, 57), at(55, 32), at(81, 27));
    run(water, 2.4, at(36, 57), at(43, 64), at(48, 80), at(55, 89));
    run(fire, 2.6, at(72, 94), at(77, 76), at(65, 60), at(82, 52), at(69, 35));
    run(fire, 1.9, at(7, 35), at(25, 24), at(30, 32), at(50, 18));
  }
  // Offset the basins so arrival is on a shelf above the shore. Stagger
  // the orientation, the side galleries and the size of the landing halls.
  doors.forEach(([x, y], i) => {
    const a = i * 2.39 + (frost ? 0.74 : 0.15);
    const hot = frost ? y > 0.56 * w : i === 2 || i === 4;
    carve(voids, [x, y], 8 + (i % 3), 5.6 + (i % 4), a, 2.35);
    const flank = x < w / 2 ? -1 : 1;
    carve(hot ? fire : water, [x + flank * (4.1 + (i % 2)), y - 1.2], 2.9, 4.9, a * 0.47);
    const arm: XY = [x - flank * (9 + (i % 5)), y + (y > w / 2 ? -9 : 9)];
    run(voids, 2.3, [x, y], arm);
    carve(voids, arm, 5.6, 3.7, a);
  });

  for (let y = 0; y < w; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        t = size + i;
      const grit = hash(x + 19, y);
      const fold = field(x * 0.094 + 0.054 * y, y * 0.152);
      const ledge = (field(x * 0.32, y * 0.32) - 0.5) * 1.9 + (fold - 0.5) * 2.6 + 0.45 * (grit - 0.5);
      const open = voids[i] + ledge;
      const floor = 0.08 + 0.25 * fold + 0.09 * (field(x * 0.31, y * 0.47) - 0.5);
      let kind = T_CAVERN,
        height = floor;
      if (!route[i]) {
        if (open < 0) {
          kind = T_MOUNTAIN;
          height = 0.78 + 0.74 * fold + 0.44 * grit + Math.min(0.64, -open * 0.29);
        } else if (water[i] + ledge * 0.55 > 0) {
          kind = T_WATER;
          height = -0.41 - 0.14 * fold;
        } else if (fire[i] + ledge * 0.47 > 0) {
          kind = T_LAVA;
          height = -0.052 + 0.06 * grit;
        } else if (grit < (open < 1.3 ? 0.24 : 0.052)) {
          decor[t] = D_ROCK;
        }
      }
      terrain[t] = kind;
      tileH[t] = Math.round(height * 100) / 100;
    }

  // Seal slivers isolated by water, pillars or a wall before placing rewards.
  const first = doors[0][0] + doors[0][1] * w;
  const seen = new Uint8Array(size);
  const queue = [first];
  seen[first] = 1;
  for (let k = 0; k < queue.length; k++) {
    for (const d of [-1, 1, -w, w]) {
      const j = queue[k] + d;
      if (!seen[j] && terrain[size + j] === T_CAVERN && !decor[size + j]) {
        seen[j] = 1;
        queue.push(j);
      }
    }
  }
  for (let i = 0; i < size; i++)
    if (!seen[i] && terrain[size + i] === T_CAVERN && !decor[size + i]) {
      terrain[size + i] = T_MOUNTAIN;
      tileH[size + i] = 1.1;
    }
}
