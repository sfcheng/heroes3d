import * as THREE from 'three';
import { streets } from './townGround';
import { fortificationLevel } from '../data/buildings';
import { plans } from './townPlans';
import { foliage, leaves } from './foliage';
import { exteriorMaterial } from './townMaterials';
import { balcony, lancet, lantern, medallion } from './townDetails';
import type { FactionId } from '../game/types';
import { bake, ball, box, cone, cyl, gem, havenExterior, mesh, oval, put, rock, sweep } from './models';

// Map and city views share architectural details, but the map model is a single
// closed compound with an entrance centered along its south edge.
type Realm = Exclude<FactionId, 'haven'>;
type Group = THREE.Group;
const pi = Math.PI,
  tau = pi * 2,
  sides = [-1, 1];
const stone = { tex: 'stone' } as const,
  metal = { tex: 'gold' } as const,
  tile = { tex: 'roof' } as const;
const wood = { tex: 'wood' } as const,
  iron = { tex: 'metal' } as const,
  plain = { tex: 'plain' } as const;
const gold = 0xeaba57,
  ivory = 0xffebcd,
  coal = 0x29202a,
  flame = 0xff5813,
  jade = 0x5dffdb;
const colors = {
  inferno: { wall: 0x54424a, trim: 0xc2692b, cap: 0x901e13, lamp: flame },
  sylvan: { wall: 0x916035, trim: 0xedd184, cap: 0x146347, lamp: 0xffdf70 },
  necropolis: { wall: 0x565267, trim: 0xaca7b6, cap: 0x311f4b, lamp: jade },
  academy: { wall: ivory, trim: gold, cap: 0x117797, lamp: 0x7df5ff },
};

function group(parent: Group, x = 0, y = 0, z = 0, scale = 1, yaw = 0) {
  const g = put(new THREE.Group(), x, y, z, 0, yaw);
  g.scale.setScalar(scale);
  parent.add(g);
  return g;
}
function ring(g: Group, y: number, r: number, width: number, color: number, tilt = pi / 2, yaw = 0) {
  g.add(put(mesh(new THREE.TorusGeometry(r, width, 6, 32), color, metal), 0, y, 0, tilt, yaw));
}
function radial(g: Group, count: number, radius: number, y: number, fn: (face: Group, i: number) => void) {
  for (let i = 0; i < count; i++) {
    const a = (tau * i) / count;
    fn(group(g, Math.sin(a) * radius, y, Math.cos(a) * radius, 1, a), i);
  }
}
function flag(g: Group, x: number, y: number, z: number, color: number) {
  g.add(put(cyl(0.022, 0.027, 0.87, gold, 7, metal), x, y + 0.43, z), put(gem(0.058, gold, metal), x, y + 0.91, z));
  for (let i = 0; i < 10; i++)
    g.add(
      put(
        box(0.075, 0.35 - i * 0.012, 0.034, color, { tex: 'cloth' }),
        x + 0.066 * i + 0.04,
        y + 0.64 - 0.007 * i,
        z + 0.064 * Math.sin(i * 0.68),
        0,
        -0.52 * Math.cos(i * 0.68),
      ),
    );
}
function portal(g: Group, f: Realm, z: number, scale = 1) {
  const p = group(g, 0, 0, z, scale);
  const { trim, lamp } = colors[f];
  const peak = f === 'necropolis' || f === 'inferno';
  p.add(
    put(box(0.7, 0.77, 0.1, 0x201621, wood), 0, 0.39),
    put(cyl(0.35, 0.35, 0.095, 0x201621, 20, wood), 0, 0.77, 0, pi / 2),
  );
  for (const s of sides) {
    p.add(
      put(box(0.13, 0.8, 0.18, trim, stone), s * 0.415, 0.4),
      put(box(0.2, 0.11, 0.23, trim, stone), s * 0.415, 0.8),
    );
    p.add(
      sweep(
        trim,
        'stone',
        [
          [s * 0.415, 0.79, 0],
          [s * 0.32, 1.07, 0],
          [0, peak ? 1.42 : 1.2, 0],
        ],
        0.085,
        0.083,
      ),
    );
    p.add(put(gem(0.079, lamp), s * 0.416, 0.64, 0.106));
    for (let i = 0; i < 4; i++) p.add(put(box(0.166, 0.042, 0.213, trim, stone), s * 0.415, 0.09 + 0.195 * i));
    lantern(p, s * 0.577, 0.78, 0, 0.52, lamp);
  }
  for (let i = -3; i <= 3; i++) {
    const h = 1.11 - 0.017 * i * i;
    p.add(put(box(0.032, h, 0.032, trim, iron), i * 0.087, h / 2, 0.059));
  }
  for (const y of [0.23, 0.63]) p.add(put(box(0.7, 0.053, 0.043, gold, metal), 0, y, 0.062));
  p.add(put(gem(0.096, lamp), 0, peak ? 1.35 : 1.19, 0.067));
}
function stairs(g: Group, f: Realm, width: number, front: number, n: number) {
  for (let i = 0; i < n; i++)
    g.add(put(box(width - 0.08 * i, 0.115, 0.55, colors[f].wall, stone), 0, 0.055 + i * 0.097, front - i * 0.16));
}
function orb(g: Group, y: number, radius: number, c: number) {
  const o = group(g, 0, y, 0, radius);
  o.add(ball(0.46, c, plain, 2));
  ring(o, 0, 0.81, 0.052, gold, 0.44, 0.82);
  ring(o, 0, 1, 0.046, gold, 1.28, -0.66);
  ring(o, 0, 1.07, 0.027, ivory, 0.1, -0.3);
}

// Fluted, open arcades and an onion dome with a stepped brass finial.
function pavilion(g: Group, r: number, h: number, shade = 0x117797) {
  const n = r > 0.7 ? 12 : 8;
  g.add(
    put(cyl(r * 0.75, r * 0.85, h, ivory, n, stone), 0, h / 2),
    put(cyl(r * 1.12, r * 1.19, 0.15, ivory, n, stone), 0, 0.08),
  );
  radial(g, n, r * 0.92, 0, (face, i) => {
    face.add(
      put(cyl(0.068 * r, 0.098 * r, h, ivory, 8, stone), 0, h / 2),
      put(cyl(0.12 * r, 0.09 * r, 0.14, gold, 8, metal), 0, h - 0.14),
      put(box((3.2 * r) / n, h * 0.58, 0.04, i % 3 ? 0x17516e : 0x2689a0, tile), 0, h * 0.51, -0.17 * r),
      put(box(0.045 * r, h * 0.54, 0.06, gold, metal), 0, h * 0.51, -0.14 * r),
    );
    if (r > 0.45) {
      const arch = group(face, 0, h - 0.12, 0.022);
      const dx = r * Math.sin(pi / n);
      arch.add(
        sweep(
          gold,
          'gold',
          [
            [-dx, -0.21 * r, 0],
            [-dx * 0.65, -0.07 * r, 0],
            [0, 0, 0],
            [dx * 0.65, -0.07 * r, 0],
            [dx, -0.21 * r, 0],
          ],
          0.043,
          0.043,
        ),
      );
      for (const y of [0.17, h - 0.35]) face.add(put(cyl(0.111 * r, 0.112 * r, 0.058, gold, 8, metal), 0, y));
    }
  });
  if (r > 0.82) balcony(g, h * 0.37, r * 1.16, ivory);
  const roof = group(g, 0, h, 0, r);
  roof.add(put(cyl(1.12, 1, 0.18, ivory, n, stone), 0, -0.03), put(cyl(1.14, 1.14, 0.08, gold, n, metal), 0, 0.084));
  roof.add(oval(shade, 'roof', 0, 0.55, 0, 0.96, 0.84, 0.96), put(cone(0.65, 0.79, shade, 20, tile), 0, 1.5));
  ring(roof, 0.49, 0.96, 0.047, gold);
  radial(roof, n, 0, 0, (p) =>
    p.add(
      sweep(
        gold,
        'gold',
        [
          [0, 0.13, 0.84],
          [0, 0.56, 0.96],
          [0, 1.08, 0.75],
          [0, 1.42, 0.4],
          [0, 1.82, 0],
        ],
        0.026,
        0.013,
      ),
    ),
  );
  roof.add(put(ball(0.13, gold, metal), 0, 1.83), put(cone(0.076, 0.39, gold, 8, metal), 0, 2.05));
}

function pinnacle(g: Group, r: number, h: number, roof = 0x372044) {
  g.add(put(cyl(0.8 * r, r, h, 0x514e62, 8, stone), 0, h / 2), put(cyl(1.11 * r, r, 0.18, 0x9b93a6, 8, stone), 0, h));
  radial(g, 8, 0.85 * r, 0, (p, i) => {
    p.add(
      put(box(0.22 * r, h * 0.38, 0.05, i % 2 ? jade : 0x22182f, plain), 0, h * 0.73),
      put(box(0.13 * r, h, 0.19 * r, 0x827e8c, stone), 0.29 * r, h / 2),
    );
  });
  g.add(put(cone(r * 1.19, r * 3.12, roof, 8, tile), 0, h + r * 1.56), put(gem(r * 0.14, jade), 0, h + r * 3.12));
  for (const s of sides) g.add(put(cone(0.24 * r, r * 1.5, 0x8a8297, 5, stone), s * 0.96 * r, h + 0.53 * r));
}
function chapel(g: Group, r: number, h: number) {
  g.add(put(box(2 * r, h, 1.6 * r, 0x554e67, stone), 0, h / 2));
  const roof = cyl(0.04, 1.63 * r, 1.22 * r, 0x342043, 4, tile);
  roof.geometry.rotateY(pi / 4).scale(1, 1, 0.84);
  g.add(put(roof, 0, h + 0.59 * r), put(box(2.2 * r, 0.14, 1.8 * r, 0x9b93a6, stone), 0, h));
  for (const side of sides) {
    for (let i = -1; i <= 1; i++) {
      const p = group(g, side * r, 0, i * 0.56 * r, 1, (side * pi) / 2);
      p.add(
        put(box(0.29 * r, h * 0.7, 0.07, 0x181426), 0, 0.54 * h),
        put(box(0.13 * r, h * 0.59, 0.09, jade, plain), 0, 0.54 * h),
        put(box(0.12 * r, h, 0.26 * r, 0x8b8298, stone), -0.25 * r, h / 2, 0.11 * r, -0.11),
      );
    }
    pinnacle(group(g, side * 0.94 * r, 0, 0.66 * r), r * 0.24, h + 0.16);
  }
  const glass = group(g, 0, h * 0.83, r * 0.82);
  for (const s of sides) {
    lancet(group(g, s * r * 0.61, h * 0.26, 0.802 * r), r * 0.276, h * 0.54, 0xa797a9, jade);
    lancet(group(g, s * r * 0.49, h * 0.22, -0.802 * r, 1, pi), r * 0.36, h * 0.61, 0x9c90a6, jade);
  }
  glass.add(put(cyl(0.29 * r, 0.29 * r, 0.05, jade, 16, plain), 0, 0, 0, pi / 2));
  ring(glass, 0, 0.31 * r, 0.055, 0xb4a2bd, 0);
  for (let i = 0; i < 4; i++) glass.add(put(box(0.035, 0.56 * r, 0.07, coal, iron), 0, 0, 0.023, 0, 0, (i * pi) / 4));
  portal(g, 'necropolis', r * 0.83, Math.min(0.96, h * 0.47));
}

function horns(g: Group, r: number, h: number) {
  for (const s of sides) {
    g.add(
      sweep(
        0x272031,
        'crag',
        [
          [s * r * 0.77, 0, 0],
          [s * r * 1.08, h * 0.38, 0.04],
          [s * r * 1.03, h * 0.8, 0],
          [s * r * 0.62, h, -0.08],
        ],
        0.23 * r,
        0.009,
      ),
    );
    g.add(
      sweep(
        flame,
        'plain',
        [
          [s * r * 0.76, 0.1, 0.215 * r],
          [s * r * 1.08, h * 0.38, 0.19 * r],
          [s * r * 1.03, h * 0.8, 0.05 * r],
        ],
        0.046 * r,
      ),
    );
  }
}
function forge(g: Group, r: number, h: number) {
  g.add(put(cyl(r * 0.73, r, h, 0x443340, 8, stone), 0, h / 2));
  for (const y of [0.12, 0.64, 0.94])
    g.add(put(cyl(r * (1.11 - y * 0.23), r * (1.11 - y * 0.23), 0.09, 0x8f4929, 8, iron), 0, h * y));
  radial(g, 8, 0.84 * r, 0, (p, i) => {
    p.add(
      put(box(r * 0.09, h * 0.54, 0.083, flame, plain), 0, h * 0.56, 0, -0.13),
      put(box(r * 0.17, h * 0.86, r * 0.25, coal, iron), 0.29 * r, h * 0.43, 0.04, -0.16),
    );
    p.add(put(cone(0.155 * r, (i % 2 ? 1.27 : 0.88) * r, coal, 5, iron), 0.12 * r, h + 0.25 * r, 0, 0.22));
    if (r > 0.5) {
      for (const s of sides) {
        p.add(put(box(0.064 * r, 0.64 * h, 0.09 * r, 0xb3622e, iron), s * 0.107 * r, 0.55 * h, -0.012 * r, -0.135));
        for (let j = 0; j < 3; j++)
          p.add(put(ball(0.043 * r, gold, metal, 0), s * 0.195 * r, h * (0.31 + 0.14 * j), r * (0.145 - 0.04 * j)));
      }
      p.add(put(box(0.36 * r, 0.06 * h, 0.132 * r, coal, iron), 0, 0.47 * h, 0.02 * r));
    }
  });
  g.add(put(cyl(0.7 * r, 0.82 * r, 0.13, 0xff6a10, 10, plain), 0, h));
  radial(g, 7, r * 0.27, h, (p, i) => {
    const rise = (0.43 + 0.22 * Math.sin(i * 4)) * r;
    p.add(
      sweep(
        i % 2 ? 0xff8b19 : flame,
        'plain',
        [
          [0, 0, 0],
          [r * 0.075, rise * 0.53, 0],
          [-0.06 * r, rise, r * 0.09],
        ],
        0.19 * r,
      ),
    );
  });
  g.add(put(cone(0.26 * r, 0.96 * r, 0xffbf35, 7, plain), 0, h + 0.43 * r));
}

// Buttress roots, angled limbs and layered crowns frame the occupied decks.
// Keep alpha-cut branches separate from the solid masonry batch. Collect
// branch tips after baking so nested platforms and map scale are respected.
function bakeTown(g: Group) {
  const mesh = bake(g);
  const tips: THREE.Matrix4[] = [];
  g.traverse((node) => {
    if (node.userData.branchTip) tips.push(node.matrixWorld);
  });
  if (tips.length) {
    const crowns = new THREE.InstancedMesh(foliage(1), leaves, tips.length);
    tips.forEach((matrix, i) => crowns.setMatrixAt(i, matrix));
    crowns.castShadow = crowns.receiveShadow = true;
    mesh.add(crowns);
  }
  return mesh;
}

function bower(g: Group, r: number, h: number, bloom = false) {
  const shades = bloom ? [0xf2a0ad, 0xffcad0, 0xc35d7c] : [0x62912d, 0x89a335, 0x296032];
  g.add(
    sweep(
      0x714023,
      'bark',
      [
        [0, 0, 0],
        [-0.1 * r, h * 0.43, 0],
        [0.11 * r, h * 0.73, -0.04],
        [0, h, -0.17 * r],
      ],
      r * 0.34,
      r * 0.13,
    ),
  );
  radial(g, 6, 0, 0, (p, i) => {
    p.add(
      sweep(
        0x734021,
        'bark',
        [
          [0, 0.42 * h, 0],
          [0, 0.18 * h, 0.29 * r],
          [0, 0.06, 0.88 * r],
        ],
        0.17 * r,
        0.035 * r,
      ),
    );
    const y = h * (0.88 + 0.16 * Math.sin(i * 7));
    p.add(
      sweep(
        0x674122,
        'bark',
        [
          [0, h * 0.42, 0],
          [0, h * 0.67, 0.48 * r],
          [0, y, 0.88 * r],
        ],
        0.17 * r,
        0.035 * r,
      ),
    );
    if (!bloom) {
      const tip = group(p, 0, y - 0.92 * r, 0.85 * r, 1.24 * r, i * 2.4);
      tip.scale.y = 0.96 * r;
      tip.userData.branchTip = true;
      return;
    }
    for (let k = 0; k < 12; k++) {
      const a = k * 2.4,
        x = Math.sin(a) * 0.47 * r,
        z = (0.89 + 0.47 * Math.cos(a)) * r;
      const leaf = put(
        ball(0.19 * r, shades[(k + i) % 3], { tex: 'feather' }, 0),
        x,
        y + 0.24 * r * Math.cos(2 * a),
        z,
        0,
        a,
        0.14,
      );
      leaf.scale.set(1.3, 0.6, 1);
      p.add(leaf);
    }
    for (let j = 0; j < 3; j++) {
      const crown = rock(r * (0.52 - 0.078 * j), shades[(i + j) % 3], i + j);
      crown.scale.set(1, 0.72, 1);
      p.add(put(crown, (j - 1) * r * 0.36, y + j * r * 0.17, r * (0.93 - 0.12 * j), 0, j));
    }
  });
  if (bloom) g.add(put(rock(0.79 * r, shades[1], 8), 0, h + 0.23 * r, -0.09 * r));
  else group(g, 0, h - 1.03 * r, -0.09 * r, 1.4 * r).userData.branchTip = true;
}
function lodge(g: Group, r: number, h: number) {
  g.add(
    put(cyl(r * 1.2, r * 0.79, 0.19, 0x704222, 12, wood), 0, 0.07),
    put(cyl(0.78 * r, 0.8 * r, h, 0x985f31, 12, wood), 0, h / 2),
  );
  if (r > 0.5) balcony(g, 0.15, r * 1.18, 0xb78342, true);
  radial(g, 10, 0.79 * r, 0, (p) => {
    p.add(
      put(box(0.24 * r, h * 0.51, 0.051, 0xffdb75, plain), 0, 0.52 * h),
      put(box(0.022 * r, h * 0.56, 0.022, 0x553522, wood), 0, 0.52 * h, 0.037),
      put(box(0.26 * r, 0.027, 0.022, 0x553522, wood), 0, 0.601 * h, 0.037),
      put(cyl(0.047, 0.067, h, 0xe8b466, 7, wood), r * 0.226, h / 2, 0.04),
    );
  });
  for (let i = 0; i < 3; i++) {
    const top = r * (0.84 - 0.34 * i),
      bottom = top + 0.46 * r;
    g.add(
      put(cyl(top, bottom, r * 0.43, i % 2 ? 0x22855b : 0x146348, 10, tile), 0, h + r * (0.15 + i * 0.38)),
      put(cyl(bottom, bottom, 0.043, gold, 10, metal), 0, h + r * (-0.048 + i * 0.38)),
    );
  }
  g.add(put(gem(0.118 * r, gold, metal), 0, h + r * 1.24));
  if (r > 0.49)
    radial(g, 10, 0, h, (p) =>
      p.add(
        sweep(
          0xd49e4c,
          'gold',
          [
            [0, 0.02 * r, 1.31 * r],
            [0, 0.49 * r, 0.84 * r],
            [0, r, 0.38 * r],
            [0, 1.31 * r, 0],
          ],
          0.028,
          0.013,
        ),
      ),
    );
}

// One recognizable seat of power per faction, with additional wings as it grows.
function seat(g: Group, f: Realm, tier: number) {
  const height = 2.5 + tier * 0.22;
  switch (f) {
    case 'inferno':
      for (let i = 0; i < 4; i++)
        g.add(put(cyl(1.79 - 0.16 * i, 1.96 - 0.16 * i, 0.33, i % 2 ? coal : 0x69312e, 8, stone), 0, i * 0.32 + 0.17));
      forge(group(g, 0, 1, -0.23), 1.28, height - 0.43);
      horns(group(g, 0, 0, 0.16), 1.67, height + 2.1);
      portal(g, f, 1.52, 1.3);
      for (const s of sides) {
        forge(group(g, s * 1.34, 0, 0.76), 0.43, 1.19 + 0.17 * tier);
        if (tier > 1) forge(group(g, s * 0.91, 0, -0.97), 0.49, height + 0.51);
      }
      break;
    case 'sylvan':
      bower(group(g, 0, 0, -0.64), 1.48, height + 1.77);
      lodge(group(g, 0, height - 0.97, 0.31), 1.03, 0.96);
      for (const s of sides) {
        const y = s > 0 ? 0.74 : 1.18;
        const house = group(g, 1.23 * s, y, 0.15);
        g.add(put(cyl(0.21, 0.41, y, 0x6c4225, 9, wood), s * 1.23, y / 2, 0.15));
        lodge(house, 0.57, 0.71);
        if (tier > 1) lodge(group(g, s * 0.88, height + 0.04, -0.28), 0.56, 0.67);
      }
      portal(g, f, 0.37, 1.12);
      break;
    case 'necropolis':
      chapel(g, 1.32, height - 0.21);
      pinnacle(group(g, 0, 0, -0.51), 0.69, height + 0.8);
      for (const s of sides) {
        pinnacle(group(g, s * 1.28, 0, -0.55), 0.42, height + 0.35);
        if (tier > 1) pinnacle(group(g, s * 1.78, 0, 0.14), 0.33, height - 0.25);
        g.add(
          sweep(
            0x91889f,
            'stone',
            [
              [s * 1.95, 0, 0.35],
              [s * 1.75, height * 0.49, 0.3],
              [s * 0.97, height * 0.89, 0.12],
            ],
            0.18,
            0.1,
          ),
        );
      }
      break;
    case 'academy':
      for (let i = 0; i < 3; i++)
        g.add(put(cyl(1.94 - 0.09 * i, 2.06 - 0.09 * i, 0.19, ivory, 12, stone), 0, 0.11 + 0.19 * i));
      pavilion(group(g, 0, 0.56, -0.27), 1.26, height - 0.54);
      for (const s of sides) {
        pavilion(group(g, s * 1.45, 0, -0.41), 0.4, height + 0.4);
        pavilion(group(g, s * 1.16, 0.3, 0.86), 0.59, 1.28);
        if (tier > 1) pavilion(group(g, s * 0.8, height - 0.52, -0.25), 0.43, 0.65, gold);
      }
      portal(group(g, 0, 0.42, 0), f, 1.09, 1.1);
      orb(g, height + 2.7, 0.45, 0x64ddff);
  }
}
function tower(g: Group, f: Realm, r: number, h: number) {
  if (f === 'academy') pavilion(g, r, h);
  if (f === 'necropolis') pinnacle(g, r, h);
  if (f === 'inferno') forge(g, r, h);
  if (f === 'sylvan') {
    g.add(put(cyl(0.43 * r, 0.68 * r, h, 0x684129, 9, wood), 0, h / 2));
    lodge(group(g, 0, h * 0.63), r, h * 0.37);
  }
}

function exterior(f: Realm, buildings: string[], color: number, tier: number) {
  const g = new THREE.Group();
  const hall = buildings.includes('hall4') ? 4 : buildings.includes('hall3') ? 3 : buildings.includes('hall2') ? 2 : 1;
  const { wall, trim, cap, lamp } = colors[f];
  const h = [0.43, 0.64, 0.74, 0.83][tier];
  const base = group(g, 0, 0, -0.015);
  base.scale.z = 0.69;
  base.add(put(cyl(1.41, 1.49, 0.23, wall, 12, stone), 0, 0.045));
  const lift = [0, 0.046, 0.28, 0.48][tier];
  if (lift) {
    g.add(
      put(cyl(0.87, 1.04, lift, wall, 12, stone), 0, 0.14 + lift / 2, -0.18),
      put(cyl(0.92, 0.93, 0.066, trim, 12, stone), 0, 0.14 + lift, -0.18),
    );
  }
  seat(group(g, 0, 0.13 + lift, -0.23, tier === 3 ? 0.455 : 0.43), f, hall);
  // Close the rear and flanks with a parapet between the corner towers.
  const curtain = (p: Group, span: number, bays: number) => {
    const surface = f === 'sylvan' ? wood : stone;
    p.add(
      put(box(span, h, 0.21, wall, surface), 0, h / 2),
      put(box(span, 0.061, 0.26, trim, surface), 0, h),
      put(box(span, 0.13, 0.28, cap, tile), 0, 0.15),
    );
    for (let i = 0; i < bays; i++) {
      const x = ((i + 0.5) / bays - 0.5) * span;
      p.add(
        put(box(0.073, 0.23, 0.026, coal, iron), x, h * 0.65, 0.107),
        put(box(0.035, 0.17, 0.021, lamp, plain), x, h * 0.65, 0.122),
        put(box(0.094, 0.068, 0.152, trim, surface), x, h + 0.056, 0.045),
      );
      if (i) p.add(put(box(0.074, h, 0.12, wall, surface), x - span / (2 * bays), h / 2, 0.105));
    }
  };
  curtain(group(g, 0, 0, -0.72, 1, pi), 2.11, 9);
  for (const s of sides) {
    const x = 1.09 * s;
    curtain(group(g, x, 0, 0.03, 1, (s * pi) / 2), 0.96, 4);
    const watch = [0.89, 1.21, 1.61, 1.95][tier];
    tower(group(g, x, 0, -0.43), f, tier >= 2 ? 0.33 : 0.26, watch);
    if (tier) tower(group(g, x, 0, 0.49), f, tier === 3 ? 0.325 : 0.26, tier === 3 ? 1.61 : h + 0.19);
    else
      g.add(
        put(cyl(0.25, 0.29, h + 0.06, wall, 8, stone), x, h / 2, 0.49),
        put(cone(0.32, 0.26, cap, 8, tile), x, h + 0.143, 0.49),
      );
    if (f === 'sylvan') bower(group(g, s * 0.86, 0, -0.48), 0.37, 0.92 + 0.14 * tier);
    if (tier >= 2) {
      tower(group(g, 0.66 * s, 0, -0.69), f, 0.18, watch - 0.24);
      if (f === 'sylvan') {
        balcony(group(g, x, 0, -0.43), watch * 0.61, 0.397, trim, true);
      }
      if (f === 'academy') orb(group(g, x, 0, -0.43), watch + 0.93, 0.233, lamp);
      if (f === 'inferno') horns(group(g, x, 0, -0.45), 0.365, watch + 0.86);
      if (f === 'necropolis') {
        const top = group(g, x, 0, -0.43);
        ring(top, watch + 1.04, 0.221, 0.024, trim, 0);
        top.add(put(gem(0.124, jade, plain), 0, watch + 1.04));
      }
    }
    const court = group(g, 0.72 * s, 0, 0.61, 1, s * 0.26);
    court.add(
      put(box(0.91, h, 0.26, wall, stone), 0, h / 2),
      put(box(0.98, 0.073, 0.33, trim, stone), 0, h),
      put(box(0.94, 0.105, 0.32, cap, tile), 0, 0.132),
    );
    for (const i of [-1, 0, 1]) {
      court.add(put(box(0.084, h * 0.5, 0.03, lamp, plain), i * 0.25, h * 0.56, 0.14));
      if (f === 'inferno' || f === 'necropolis') court.add(put(cone(0.098, 0.34, cap, 5, tile), i * 0.26, h + 0.17));
    }
    court.add(
      put(box(0.17, 0.31, 0.045, color, { tex: 'cloth' }), 0, h - 0.11, 0.18),
      put(box(0.22, 0.037, 0.052, gold, metal), 0, h + 0.052, 0.19),
    );
    if (f === 'inferno' && tier) horns(group(g, x, 0, 0.26), 0.32, tier === 3 ? 2.17 : 1.48);
    if (f === 'academy' && tier) pavilion(group(g, 0.58 * s, 0, 0.53), 0.22, 0.7 + 0.13 * tier);
  }
  g.add(
    put(box(0.76, h + 0.21, 0.49, wall, stone), 0, (h + 0.21) / 2, 0.63),
    put(box(0.83, 0.091, 0.51, trim, stone), 0, h + 0.21, 0.63),
  );
  portal(g, f, 0.903, 0.63);
  medallion(g, 0, h + 0.214, 0.924, 0.111, color);
  if (f === 'inferno') horns(group(g, 0, 0, 0.82), 0.44, 1.3);
  if (f === 'necropolis') for (const s of sides) pinnacle(group(g, s * 0.38, 0, 0.74), 0.144, 1.02);
  if (f === 'sylvan') lodge(group(g, 0, h + 0.19, 0.61), 0.34, 0.18);
  if (f === 'academy') g.add(oval(cap, 'roof', 0, h + 0.21, 0.6, 0.4, 0.39, 0.35));
  const pole = group(g, -0.84, 0.32, -0.76, 0.76);
  const length = 1.77 + 0.28 * tier;
  pole.add(put(cyl(0.023, 0.029, length, gold, 7, metal), 0, length * 0.5));
  flag(pole, 0, length, 0, color);
  return g;
}

// The moat and bridge fit the existing map footprint and south-facing gate.
function fortify(g: Group, f: FactionId, tier: number, color: number) {
  const trim = f === 'haven' ? 0xeadabd : colors[f].trim;
  const wall = f === 'haven' ? 0xae9d85 : colors[f].wall;
  const water = { haven: 0x287999, sylvan: 0x219a89, academy: 0x29ccdf, inferno: flame, necropolis: 0x2bb1a3 }[f];
  const rail = f === 'sylvan' ? wood : stone;
  // Follow the tower bases. Shade the inner bank dark and break up the
  // outer lip with small stones, leaving the drawbridge approach clear.
  const contour = new THREE.CatmullRomCurve3(
    [
      [0, 0.96],
      [0.87, 0.91],
      [1.29, 0.91],
      [1.42, 0.69],
      [1.37, 0],
      [1.42, -0.72],
      [1.24, -0.93],
      [0, -0.93],
      [-1.24, -0.93],
      [-1.42, -0.72],
      [-1.37, 0],
      [-1.42, 0.69],
      [-1.29, 0.91],
      [-0.87, 0.91],
    ].map(([x, z]) => new THREE.Vector3(x, 0, z)),
    true,
  );
  const n = 128,
    bed = new THREE.PlaneGeometry(1, 1, n, 6);
  const pebble = new THREE.DodecahedronGeometry(0.046);
  const shades: number[] = new Array(bed.attributes.position.count * 3);
  for (let i = 0; i <= n; i++) {
    const p = contour.getPointAt(i / n),
      d = contour.getTangentAt(i / n);
    const outward = new THREE.Vector3(-d.z, 0, d.x);
    const a = (tau * i) / n;
    const width = 0.226 + 0.026 * Math.sin(a * 13) + 0.025 * Math.sin(a * 5);
    for (let j = 0; j < 7; j++) {
      const v = p
        .clone()
        .addScaledVector(outward, [-0.24, -0.07, 0, width * 0.4, width * 0.81, width, width + 0.075][j]);
      const k = i + j * (n + 1);
      bed.attributes.position.setXYZ(
        k,
        v.x,
        [0.065, 0.096, 0.056, 0.046, 0.043, 0.033, -0.108][j] + 0.004 * Math.sin(a * 31 + j * 5),
        v.z,
      );
      const tint = new THREE.Color(j < 2 ? wall : j === 6 ? 0x594832 : water);
      tint.multiplyScalar([0.79, 0.64, 0.41, 0.94, 1.32, 0.86, 0.75][j] * (1 + 0.21 * Math.sin(17 * a + j * 3)));
      tint.toArray(shades, 3 * k);
    }
    const edge = p.addScaledVector(outward, width);
    if (i < n && (Math.abs(edge.x) > 0.34 || edge.z < 0)) {
      const block = mesh(pebble, i % 3 ? wall : trim, { tex: 'crag' });
      block.scale.set(1.14 + 0.51 * Math.cos(3 * i), 0.73 + 0.46 * Math.sin(5 * i), 1.04 + 0.37 * Math.sin(12 * i));
      g.add(put(block, edge.x, 0.038, edge.z, 0, i * 0.97));
    }
  }
  bed.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
  bed.computeVertexNormals();
  g.add(mesh(bed, 0xffffff, plain));
  for (let i = 0; i < 7; i++)
    g.add(put(box(0.61, 0.066, 0.074, i % 2 ? 0x704127 : 0x936438, wood), 0, 0.103 - i * 0.008, 0.953 + 0.079 * i));
  for (const s of sides) {
    const x = s * 0.29;
    g.add(
      put(box(0.054, 0.101, 0.553, 0x61472d, wood), x, 0.115, 1.196, 0.095),
      put(cyl(0.041, 0.052, 0.25, trim, 7, rail), x, 0.153, 1.408),
      put(gem(0.051, gold, metal), x, 0.303, 1.408),
      sweep(
        0x52463b,
        'metal',
        [
          [x, 0.28, 1.408],
          [x, 0.36, 1.18],
          [x, 0.618, 0.948],
        ],
        0.016,
        0.018,
      ),
    );
    if (tier === 3) {
      const guard = group(g, s * (f === 'haven' ? 1.18 : 1.09), 0, f === 'haven' ? 0.659 : 0.49);
      guard.add(
        put(cyl(0.371, 0.341, 0.131, trim, 12, rail), 0, 1.008),
        put(cyl(0.358, 0.36, 0.051, gold, 12, metal), 0, 1.092),
      );
      for (const t of sides) {
        const flagFace = group(guard, 0, 0.93, 0, 1, t === 1 ? 0 : (s * pi) / 2);
        flagFace.add(
          put(box(0.23, 0.49, 0.026, color, { tex: 'cloth' }), 0, -0.223, 0.361),
          put(box(0.31, 0.045, 0.051, gold, metal), 0, 0.026, 0.36),
          put(box(0.107, 0.107, 0.028, gold, metal), 0, -0.184, 0.382, 0, 0, pi / 4),
        );
      }
    }
  }
}

export class TownModel extends THREE.Group {
  private exterior: THREE.Mesh;
  constructor(faction: FactionId, buildings: string[], color: number) {
    super();
    const tier = fortificationLevel(buildings);
    const g = faction === 'haven' ? havenExterior(buildings, color, tier) : exterior(faction, buildings, color, tier);
    if (tier >= 2) fortify(g, faction, tier, color);
    this.exterior = bakeTown(g);
    if (faction !== 'haven') this.exterior.scale.y = 0.93;
    this.exterior.material = exteriorMaterial;
    this.add(this.exterior);
  }
  dispose() {
    for (const child of this.exterior.children) if (child instanceof THREE.InstancedMesh) child.dispose();
    this.exterior.geometry.dispose();
  }
}

function graves(g: Group, n: number) {
  for (let i = 0; i < n; i++) {
    const p = group(
      g,
      ((i % 3) - 1) * 0.72,
      0,
      Math.floor(i / 3) * 0.75 - 0.6,
      0.82 + 0.17 * Math.sin(i * 3),
      Math.sin(i) * 0.18,
    );
    p.add(
      put(box(0.51, 0.12, 0.73, 0x665973, stone), 0, 0.07, 0.26),
      put(box(0.42, 0.74, 0.16, 0xaba4a3, stone), 0, 0.4),
      put(cyl(0.21, 0.21, 0.16, 0xaba4a3, 10, stone), 0, 0.77, 0, pi / 2),
      put(box(0.055, 0.36, 0.04, coal, iron), 0, 0.62, 0.09),
      put(box(0.21, 0.05, 0.04, coal, iron), 0, 0.69, 0.09),
    );
  }
}
function pool(g: Group, r: number, f: Realm) {
  const { wall, trim } = colors[f];
  g.add(
    put(cyl(r, r * 1.08, 0.23, wall, 16, stone), 0, 0.12),
    put(cyl(r * 0.91, r, 0.08, trim, 16, metal), 0, 0.264),
    put(
      cyl(0.86 * r, 0.86 * r, 0.035, f === 'inferno' ? flame : f === 'necropolis' ? 0x137764 : 0x2fbdce, 24, plain),
      0,
      0.319,
    ),
  );
}

export function factionBuilding(f: Realm, id: string, color: number) {
  const elite = id.endsWith('Plus');
  id = id.replace(/Plus$/, '');
  const g = new THREE.Group();
  const tier = Number(id.at(-1));
  const { trim, lamp, cap } = colors[f];
  if (id.startsWith('hall')) {
    stairs(g, f, 2.85, 2.02, 5);
    seat(group(g, 0, 0.45), f, tier);
    g.add(put(box(3.25, 0.46, 2.85, colors[f].wall, stone), 0, 0.23));
    for (const s of sides) {
      const x = s * 1.11;
      medallion(g, x, 1.29, 1.592, 0.127, color);
      g.add(
        put(box(0.36, 0.86, 0.06, color, { tex: 'cloth' }), x, 1.27, 1.55),
        put(box(0.49, 0.07, 0.095, gold, metal), x, 1.72, 1.55),
        put(cyl(0.043, 0.05, 1.75, gold, 7, metal), x * 1.21, 1.04, 1.55),
        put(gem(0.096, gold, metal), x * 1.21, 1.95, 1.55),
      );
    }
  } else if (id.startsWith('guild')) {
    const height = 2.96 + 0.55 * tier;
    tower(g, f, 0.68, height);
    for (let i = 0; i < tier; i++) ring(g, height - 0.27 - i * 0.44, 0.81, 0.045, trim);
    for (const s of sides) tower(group(g, s * 0.91, 0, 0.29), f, 0.3, height * 0.66);
    orb(g, height + 1.41, 0.51, lamp);
  } else if (id === 'market') {
    for (const s of sides) {
      const stall = group(g, s * 0.71, 0, 0.18 * s, 0.93, -s * 0.22);
      tower(stall, f, 0.6, 1.08);
      stall.add(put(box(1.39, 0.62, 0.45, 0x794027, wood), 0, 0.31, 0.83));
      for (let i = 0; i < 8; i++)
        stall.add(put(ball(0.115, [0xa5c92c, 0xc93223, 0xf5bc36][i % 3]), i * 0.16 - 0.55, 0.72, 0.85));
    }
  } else if (id === 'tavern') {
    if (f === 'sylvan') {
      bower(group(g, -0.56, 0, -0.42), 0.86, 2.16);
      lodge(group(g, 0.42, 0.18, 0.27), 0.92, 1.24);
      lodge(group(g, -0.67, 0.51, 0.11), 0.62, 0.69);
    } else if (f === 'academy') {
      pavilion(group(g, 0, 0, -0.26), 1.1, 1.25, 0x219db6);
      for (const s of sides) pavilion(group(g, s * 0.91, 0, 0.34), 0.51, 0.88, 0xae552b);
    } else if (f === 'necropolis') {
      chapel(g, 1.12, 1.81);
      pinnacle(group(g, -0.98, 0, -0.64), 0.4, 2.07);
    } else {
      forge(g, 1.11, 1.57);
      horns(group(g, 0, 0, 0.67), 1.18, 2.46);
      portal(g, f, 1, 0.83);
    }
    for (const s of sides) g.add(put(cyl(0.21, 0.21, 0.59, 0xaa672c, 9, wood), s * 0.88, 0.3, 1.14));
    g.add(
      put(box(1.86, 0.13, 0.71, cap, tile), 0, 1.11, 1.12, 0.25),
      put(box(0.46, 0.47, 0.11, 0x4b2a13, wood), 0.53, 0.76, 1.47),
      put(cyl(0.17, 0.17, 0.12, gold, 10, metal), 0.53, 0.76, 1.51, pi / 2),
    );
  } else if (f === 'necropolis') {
    switch (tier) {
      case 1:
        graves(g, 9);
        for (const s of sides) pinnacle(group(g, s * 1.12, 0, -0.72), 0.25, 1.38);
        break;
      case 2:
        chapel(g, 0.9, 1.43);
        graves(group(g, 0, 0, 1.18, 0.58), 3);
        break;
      case 3:
        chapel(g, 0.86, 1.98);
        pinnacle(group(g, 0, 0, -0.61), 0.31, 2.39);
        break;
      case 4:
        chapel(g, 1.09, 2.23);
        for (const s of sides) pinnacle(group(g, s * 0.74, 0, -0.41), 0.42, 2.76, 0x752438);
        break;
      case 5:
        pinnacle(g, 0.84, 2.53);
        orb(g, 2.71, 0.85, jade);
        break;
      case 6:
        for (const i of [-1, 0, 1]) chapel(group(g, 0.92 * i, 0, 0), 0.46, 1.36);
        break;
      case 7:
        pool(g, 1.35, f);
        for (let i = 0; i < 6; i++)
          horns(group(g, 0, 0.24, i * 0.32 - 0.89, 1, 0), 1.14 - i * 0.065, 1.68 + 0.19 * Math.sin(i));
        pinnacle(group(g, 0, 0, -1), 0.51, 2.3);
        break;
    }
  } else if (f === 'sylvan') {
    switch (tier) {
      case 1:
        bower(group(g, -0.19, 0, -0.58), 0.89, 1.88, true);
        pool(group(g, 0, 0, 0.4), 0.92, f);
        break;
      case 2:
        bower(g, 0.78, 2.44);
        lodge(group(g, 0, 0.88, 0.48), 0.87, 0.73);
        break;
      case 3:
        for (let i = 0; i < 10; i++) {
          const t = (pi * i) / 9;
          g.add(
            put(rock(0.4, 0x857461, i), Math.cos(t), 0.21 + Math.sin(t), 0.25),
            put(rock(0.47, 0x546e38, i + 3), Math.cos(t), 0.37 + Math.sin(t), -0.16),
          );
        }
        g.add(oval(0x251811, 'bark', 0, 0.41, 0, 0.9, 0.79, 0.31));
        break;
      case 4:
        bower(g, 1.11, 2.96);
        orb(g, 1.14, 0.58, lamp);
        break;
      case 5:
        for (const s of sides) lodge(group(g, 0.7 * s), 0.66, 1.65);
        break;
      case 6:
        bower(g, 1.04, 2.32);
        bower(group(g, 0.85, 0, 0.4), 0.51, 1.25);
        break;
      case 7:
        for (let i = 0; i < 5; i++)
          g.add(put(rock(1.09 - i * 0.13, 0x70695e, i), -0.18 + i * 0.09, 0.51 + i * 0.61, -0.12));
        lodge(group(g, 0, 2.72), 0.84, 0.44);
        break;
    }
  } else if (f === 'academy') {
    switch (tier) {
      case 1:
        pavilion(g, 0.83, 1.11);
        orb(g, 2.31, 0.87, gold);
        break;
      case 2:
        for (const s of sides) pavilion(group(g, s * 0.71), 0.49, 1.82);
        break;
      case 3:
        forge(g, 1, 1.47);
        ring(g, 1.12, 1.08, 0.13, gold);
        break;
      case 4:
        pavilion(g, 1.13, 2.19);
        for (const s of sides) pavilion(group(g, s, 0, 0.58), 0.34, 1.87);
        break;
      case 5:
        pool(g, 1.27, f);
        pavilion(group(g, 0, 1.29), 0.86, 1.21);
        orb(g, 0.86, 0.59, lamp);
        break;
      case 6:
        for (const i of [-1, 0, 1]) pavilion(group(g, 0.9 * i), 0.47, 1.08);
        break;
      case 7:
        pavilion(g, 1.03, 2.67, gold);
        orb(g, 4.09, 0.9, lamp);
        break;
    }
  } else if (tier === 4) {
    // A low, open rotunda leaves the Devil Spire visible behind it.
    g.add(put(cyl(1.32, 1.43, 0.24, coal, 12, stone), 0, 0.12), put(cyl(1.16, 1.22, 0.12, trim, 12, iron), 0, 0.28));
    radial(g, 8, 1, 0.31, (p) => {
      p.add(
        put(cyl(0.095, 0.15, 1.37, coal, 8, stone), 0, 0.69),
        put(cyl(0.18, 0.14, 0.16, trim, 8, iron), 0, 1.32),
        put(cone(0.122, 0.7, coal, 5, iron), 0, 1.77, 0, 0.27),
      );
    });
    g.add(put(cyl(0.97, 1.27, 0.24, 0x83215c, 12, tile), 0, 1.74), put(cone(1.04, 0.64, 0x5d1744, 12, tile), 0, 2.17));
    ring(g, 1.65, 1.26, 0.052, trim);
    orb(g, 1, 0.89, 0xff669d);
    g.add(put(gem(0.187, 0xff90c6, plain), 0, 2.55));
  } else {
    forge(g, 1.08, 3.37);
    horns(group(g, 0, 0, 0.22), 1.09, 4.61);
    orb(g, 3.96, 0.54, flame);
  }
  if (elite) {
    const h = 1.21 + tier * .17;
    for (const side of sides) {
      const annex = group(g, 1.02*side, 0, tier % 2 ? .56 : -.57);
      if (f==='academy') {
        pavilion(annex,.32,h,0xe7a831);
        orb(annex,h+.72,.34,lamp);
      } else if (f==='necropolis') {
        pinnacle(annex,.29,h+.62,0x512468);
        for (let j=0;j<3;j++) annex.add(put(gem(.084,j===1?jade:gold),0,h*.43+j*.184,.295));
      } else if (f==='sylvan') {
        bower(annex,.39,h, tier===1 || tier===4 || tier===6);
        lodge(group(annex,0,h*.46,.1),.38,.47);
      } else {
        horns(annex,.33,h+.61);
        orb(annex,h*.65,.32,flame);
      }
    }
    if (f==='sylvan') orb(group(g,0,0,.89),.91,.33,lamp);
    if (f==='necropolis') portal(g,f,1.11,.62);
    if (f==='academy') ring(g,h+.41,1.22,.047,gold);
  }
  return bakeTown(g);
}

export function factionPlaza(f: Realm) {
  const g = new THREE.Group();
  const { wall, trim, cap, lamp } = colors[f];
  streets(g, f);
  const {
    landmark: [cx, cz],
    lights,
  } = plans[f];
  const center = group(
    g,
    cx,
    f === 'academy' ? 0.13 : 0.064,
    cz,
    f === 'necropolis' ? 0.69 : f === 'sylvan' ? 0.84 : 1,
  );
  pool(center, 1.51, f);
  if (f === 'inferno') {
    radial(center, 10, 1.28, 0, (p) => p.add(put(cone(0.18, 1.17, coal, 5, iron), 0, 0.6, 0, 0.23)));
    center.add(put(gem(0.54, 0xffb72f), 0, 1.21));
    horns(center, 0.86, 1.96);
  } else if (f === 'academy') {
    center.add(put(cyl(0.21, 0.38, 0.89, ivory, 10, stone), 0, 0.73));
    orb(center, 1.71, 0.99, 0x57e8ff);
  } else if (f === 'necropolis') {
    radial(center, 6, 1.19, 0, (p) => pinnacle(p, 0.19, 0.63));
    center.add(put(cyl(0.23, 0.5, 1.36, 0x372f4a, 5, stone), 0, 0.93), put(gem(0.41, jade), 0, 1.98));
    ring(center, 1.98, 0.55, 0.054, trim, 0);
  } else {
    // A luminous water lily distinguishes this spring from the faerie dwelling.
    for (let i = 0; i < 3; i++) {
      radial(center, 10, 0.67 - 0.16 * i, 0.52 + 0.17 * i, (p, j) => {
        p.add(
          oval(
            i === 0 ? 0x49853b : j % 2 ? 0xffddce : 0xfff7cc,
            'feather',
            0,
            0,
            0,
            0.247,
            0.087,
            0.559,
            -0.24 - 0.32 * i,
          ),
        );
      });
    }
    center.add(put(gem(0.31, 0xffe985, plain), 0, 1.21));
    radial(center, 16, 1.32, 0.31, (p, i) => p.add(put(rock(0.22, i % 2 ? 0x7f9428 : 0x4e8126, i % 3), 0, 0, 0)));
  }
  for (const [x, z] of lights) {
    const p = group(g, x, 0, z);
    p.add(
      put(cyl(0.05, 0.12, 1.11, trim, 7, iron), 0, 0.56),
      put(cyl(0.27, 0.18, 0.16, cap, 8, tile), 0, 1.1),
      put(gem(0.18, lamp), 0, 1.32),
    );
  }
  return bakeTown(g);
}

// One reusable cluster per biome. Empty sites are cleared as construction starts.
export function scenery(f: Realm, outskirts: boolean) {
  const g = new THREE.Group();
  if (f === 'sylvan') {
    bower(g, outskirts ? 1.14 : 0.76, outskirts ? 2.63 : 1.76, !outskirts);
    if (!outskirts) for (const s of sides) g.add(put(rock(0.48, 0x6c852d), s * 0.67, 0.08, 0.44));
  } else if (f === 'inferno') {
    g.add(put(cyl(1.1, 1.3, 0.1, 0xac381b, 8, stone), 0, 0.05));
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4,
        h = (0.4 + 0.28 * i) * (outskirts ? 1.47 : 0.78);
      const p = group(g, Math.sin(a) * 0.88, 0, Math.cos(a) * 0.78);
      p.rotation.z = Math.sin(a) * -0.35;
      p.add(
        put(cyl(0.14, 0.38, h, i % 2 ? coal : 0x50353d, 5, stone), 0, h / 2),
        put(cone(0.18, 0.5, coal, 5, stone), 0, h + 0.23),
      );
      if (i % 2) p.add(put(cyl(0.19, 0.21, 0.062, flame, 5, plain), 0, h - 0.17));
    }
    for (let i = 0; i < 3; i++)
      g.add(put(cone(0.18, 0.42 + i * 0.16, i % 2 ? flame : 0xffb626, 6, plain), 0.18 * i, 0.31, 0.16 * i));
  } else if (f === 'necropolis') {
    if (!outskirts) graves(group(g, 0, 0, 0.62, 0.77), 6);
    const t = group(g, -0.3, 0, -0.25, outskirts ? 1.62 : 1);
    t.add(
      sweep(
        0x44333c,
        'bark',
        [
          [0, 0, 0],
          [0.13, 0.75, 0],
          [-0.14, 1.32, 0.01],
          [0.02, 2, -0.1],
          [-0.21, 2.29, -0.1],
        ],
        0.2,
      ),
    );
    radial(t, 6, 0, 0, (p, i) => {
      const h = 0.66 + 0.16 * i;
      p.add(
        sweep(
          0x493540,
          'bark',
          [
            [0, h, 0],
            [0.03, h + 0.25, 0.39],
            [0, h + 0.27, 0.86],
            [0.22, h + 0.63, 1],
          ],
          0.084,
        ),
      );
      p.add(
        sweep(
          0x493540,
          'bark',
          [
            [0.03, h + 0.24, 0.44],
            [-0.11, h + 0.6, 0.6],
            [-0.2, h + 0.8, 0.56],
          ],
          0.05,
        ),
      );
    });
  } else {
    if (!outskirts) {
      g.add(
        put(cyl(0.92, 1.06, 0.2, ivory, 9, stone), 0, 0.11),
        put(cyl(0.87, 0.87, 0.1, 0x67782c, 9, stone), 0, 0.21),
      );
      radial(g, 9, 0.68, 0.34, (p, i) => p.add(put(rock(0.26, i % 2 ? 0x728e36 : 0x477652, i), 0, 0, 0)));
    }
    for (const s of sides) {
      const p = group(g, s * 0.71, 0, -0.23, s > 0 ? 1 : 0.74, s);
      p.add(
        sweep(
          0x95572f,
          'bark',
          [
            [0, 0, 0],
            [-0.21, 1, 0],
            [0, 2.13, 0],
          ],
          0.12,
          0.066,
        ),
      );
      radial(p, 9, 0, 2.12, (leaf, i) => {
        const y = 0.24 * Math.sin(i * 5);
        leaf.add(
          sweep(
            0x435823,
            'bark',
            [
              [0, 0, 0],
              [0, 0.22 + y, 0.56],
              [0, y - 0.21, 1.06],
            ],
            0.04,
            0.01,
          ),
        );
        for (let j = 0; j < 5; j++)
          leaf.add(
            oval(
              i % 2 ? 0x448449 : 0x779741,
              'feather',
              0,
              0.21 * Math.sin(j * 0.84) + y - 0.011 * j * j,
              0.23 + j * 0.18,
              0.16 - j * 0.014,
              0.034,
              0.21,
              j * 0.3 - 0.5,
            ),
          );
      });
    }
  }
  return bakeTown(g);
}
// Low ground cover on alternate vacant sites keeps the skyline clear.
export function garden(f: Realm) {
  const g = new THREE.Group();
  if (f === 'necropolis') {
    graves(group(g, 0, 0, 0.12, 0.7), 6);
    for (const s of sides) {
      g.add(put(rock(0.44, 0x4d4855), s * 0.8, 0.1, 0.18));
      g.add(put(gem(0.11, jade), s * 0.8, 0.57, 0.18));
    }
  } else if (f === 'inferno') {
    g.add(put(cyl(0.76, 0.83, 0.08, flame, 10, plain), 0, 0.055));
    radial(g, 10, 0.85, 0.1, (p, i) =>
      p.add(put(rock(0.32 + 0.16 * Math.sin(i), i % 2 ? 0x673737 : coal, i % 3), 0, 0, 0)),
    );
    for (let j = 0; j < 4; j++)
      g.add(
        put(
          cone(0.13, 0.53 + 0.25 * Math.sin(j), j % 2 ? 0xff9718 : flame, 5),
          Math.sin(j) * 0.37,
          0.34,
          0.13 * Math.cos(j),
          0,
          0,
          -0.13 * j,
        ),
      );
  } else if (f === 'academy') {
    pool(g, 0.91, f);
    g.add(
      put(cyl(0.17, 0.23, 0.64, gold, 8, metal), 0, 0.51),
      put(cyl(0.45, 0.14, 0.22, ivory, 10, stone), 0, 0.94),
      put(cyl(0.43, 0.43, 0.05, 0x2fbdce, 12, plain), 0, 1.06),
    );
  } else {
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4,
        x = 0.76 * Math.cos(a),
        z = 0.66 * Math.sin(a);
      g.add(put(rock(0.4, i % 2 ? 0x527c2b : 0x809037, i), x, 0.14, z));
      for (let j = 0; j < 6; j++)
        g.add(
          put(
            ball(0.077, j % 3 ? 0xe6accf : ivory, plain, 0),
            x + 0.22 * Math.sin(j),
            0.31 + 0.04 * Math.cos(j),
            z + 0.23 * Math.cos(j),
          ),
        );
    }
  }
  return bakeTown(g);
}
