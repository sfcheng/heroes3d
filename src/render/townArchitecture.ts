import { balcony, lancet, lantern, medallion } from './townDetails';
import { plotOf } from './townPlans';
import { factionBuilding, factionPlaza } from './factionTowns';
import * as THREE from 'three';
import { bake, ball, box, cone, cyl, gem, put } from './models';
import type { FactionId } from '../game/types';

const stone = { tex: 'stone' } as const,
  roof = { tex: 'roof' } as const,
  wood = { tex: 'wood' } as const;
const brass = { tex: 'gold' } as const,
  cloth = { tex: 'cloth' } as const;
const gold = 0xe7af4f,
  iron = 0x413632,
  timber = 0x693d21;
const sides = [-1, 1];
const tau = Math.PI * 2;

export function architecture(faction: FactionId, color: number) {
  if (faction !== 'haven' && faction !== 'inferno') {
    return {
      building: (id: string) => factionBuilding(faction, id, color),
      plaza: () => factionPlaza(faction),
    };
  }
  const dark = faction === 'inferno';
  const accent = dark ? 0xf26c22 : color;
  const [masonry, trim, slate, light, base] = {
    haven: [0xe2d4b5, 0xffe9b6, 0x315b9b, 0xffcd67, 0x998c77],
    inferno: [0x665159, 0xa48372, 0x882226, 0xff741b, 0x50444b],
  }[faction];

  function pennant(g: THREE.Group, x: number, y: number, z: number) {
    g.add(put(cyl(0.018, 0.023, 0.81, gold, 6, brass), x, y + 0.33, z), put(gem(0.062, gold, brass), x, y + 0.77, z));
    for (let i = 0; i < 8; i++) {
      const h = 0.28 - 0.012 * i;
      g.add(
        put(
          box(0.082, h, 0.034, accent, cloth),
          x + i * 0.075 + 0.04,
          y + 0.54 - 0.008 * i,
          z + 0.06 * Math.sin(i * 0.76),
          0,
          -0.5 * Math.cos(i * 0.76),
        ),
      );
    }
  }

  function spire(g: THREE.Group, x: number, z: number, r: number, h: number, shade = slate, flag = false) {
    const round = (
      rt: number,
      rb: number,
      height: number,
      y: number,
      c: number,
      tex: typeof stone | typeof roof | typeof brass = stone,
    ) => g.add(put(cyl(rt * r, rb * r, height, c, 12, tex), x, y, z));
    round(0.91, 1, h, h / 2, masonry);
    for (const y of [0.14, h * 0.57, h - 0.16]) round(1.05, 1.07, 0.105, y, trim);
    round(1.19, 0.94, 0.23, h - 0.02, base);
    round(1.21, 1.21, 0.09, h + 0.12, trim);
    for (let i = 0; i < 10; i++) {
      const a = (i * tau) / 10;
      const inset = (w: number, l: number, d: number, y: number, c: number) =>
        g.add(put(box(w, l, 0.05, c, { tex: 'plain' }), x + Math.sin(a) * d * r, y, z + Math.cos(a) * d * r, 0, a));
      inset(r * 0.25, h * 0.19, 0.935, h * 0.78, iron);
      inset(r * 0.11, h * 0.134, 0.965, h * 0.78, light);
      inset(r * 0.23, 0.22, 1.02, h - 0.23, trim);
    }
    for (let i = 0; i < 4; i++)
      round((3 - i) * 0.306, (4 - i) * 0.306 + 0.07, r * 0.62, h + 0.47 * r + i * r * 0.57, shade, roof);
    round(1.31, 1.31, 0.065, h + 0.16, gold, brass);
    if (r > 0.62) {
      const walk = put(new THREE.Group(), x, 0, z);
      g.add(walk);
      balcony(walk, h * 0.56, 1.27 * r, trim);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      g.add(
        put(
          box(0.12 * r, 2.51 * r, 0.115 * r, 0x354465, roof),
          x + Math.sin(a) * 0.641 * r,
          h + 1.35 * r,
          z + Math.cos(a) * 0.641 * r,
          -0.474,
          a,
        ),
      );
    }
    g.add(put(gem(r * 0.16, gold, brass), x, h + 2.54 * r, z));
    if (flag) pennant(g, x, h + 2.51 * r, z);
    if (dark) for (const dx of sides) g.add(put(cone(0.13, 0.93, iron, 6), x + dx * r, h + 0.4, z, 0, 0, -dx * 0.32));
  }

  function entrance(g: THREE.Group, z: number, h: number, w: number) {
    g.add(put(box(w, h, 0.1, timber, wood), 0, h / 2, z));
    for (const s of sides) {
      g.add(put(box(0.11, h + 0.06, 0.17, trim, stone), s * w * 0.56, h / 2, z));
      for (const y of [0.2, 0.68]) g.add(put(box(w * 0.39, 0.044, 0.08, iron), s * w * 0.29, h * y, z + 0.06));
      g.add(put(ball(0.047, gold, brass), s * 0.07, h * 0.46, z + 0.09));
    }
    for (let i = 0; i < 11; i++) {
      const a = (Math.PI * i) / 10;
      g.add(
        put(
          box(0.15, 0.18, 0.16, i === 5 ? gold : trim, stone),
          Math.cos(a) * w * 0.56,
          h + Math.sin(a) * w * 0.53,
          z,
          0,
          0,
          a,
        ),
      );
    }
    g.add(put(cyl(w * 0.48, w * 0.48, 0.09, timber, 16, wood), 0, h, z, Math.PI / 2));
    g.add(put(box(0.02, h + 0.41 * w, 0.024, iron), 0, (h + 0.41 * w) / 2, z + 0.046));
    for (const side of sides) {
      for (const y of [0.2, 0.68])
        for (const x of [0.146, 0.365]) g.add(put(ball(0.022, gold, brass, 0), side * w * x, h * y, z + 0.099));
      if (w > 0.46) lantern(g, side * w * 0.83, h * 0.68, z, 0.57, light);
    }
  }

  function lodge(g: THREE.Group, x: number, z: number, w: number, h: number, d: number, shade: number, framed = true) {
    const b = new THREE.Group();
    g.add(put(b, x, 0, z));
    b.add(put(box(w + 0.15, 0.23, d + 0.15, base, stone), 0, 0.13), put(box(w, h, d, masonry, stone), 0, h / 2));
    for (const y of [0.26, h - 0.08])
      b.add(put(box(w + 0.1, 0.1, d + 0.1, framed ? timber : trim, framed ? wood : stone), 0, y));
    for (const side of sides) {
      for (const end of sides)
        b.add(
          put(box(0.12, h, 0.12, framed ? timber : trim, framed ? wood : stone), (side * w) / 2, h / 2, (end * d) / 2),
        );
      for (const i of [-1, 0, 1]) {
        const window = put(new THREE.Group(), side * w * 0.504, h * 0.4, i * d * 0.29, 0, (side * Math.PI) / 2);
        b.add(window);
        lancet(window, d * 0.142, h * 0.36, framed ? timber : trim, light);
      }
      const wx = side * w * 0.335;
      for (const end of sides) {
        const window = put(new THREE.Group(), wx, h * 0.39, end * d * 0.5, 0, end > 0 ? 0 : Math.PI);
        b.add(window);
        lancet(window, w * 0.139, h * 0.38, framed ? timber : trim, light);
      }
      if (framed) b.add(put(box(0.073, h * 0.37, 0.05, timber, wood), wx, h * 0.17, d / 2 + 0.02, 0, 0, side * 0.63));
    }
    entrance(b, d / 2 + 0.02, h * 0.49, Math.min(0.72, w * 0.34));
    const rise = Math.min(w * 0.43, 1.1);
    // Stepped hips and a gilded ridge.
    for (let i = 0; i < 5; i++) {
      const part = cyl((4 - i) * 0.14, (5 - i) * 0.14 + 0.055, rise * 0.222, shade, 4, roof);
      part.geometry.rotateY(Math.PI / 4);
      part.scale.set(w + 0.27, 1, d + 0.27);
      b.add(put(part, 0, h + (i + 0.46) * rise * 0.2));
    }
    b.add(put(gem(0.105, gold, brass), 0, h + rise));
    // Shadow line below the eaves, with corbels on both long elevations.
    b.add(put(box(w + 0.32, 0.075, d + 0.32, framed ? timber : base, wood), 0, h));
    for (const end of sides)
      for (let i = -4; i <= 4; i++) {
        b.add(
          put(
            box(0.067, 0.2, 0.19, framed ? timber : base, wood),
            i * w * 0.11,
            h - 0.097,
            end * (d * 0.5 + 0.055),
            end * 0.5,
          ),
        );
      }
    // Hooded dormers with lit panes and dark timber mullions.
    if (w > 1.55) {
      for (const side of sides) {
        const dx = side * w * 0.236,
          dz = d * 0.406;
        b.add(
          put(box(0.41, 0.39, 0.39, trim, stone), dx, h + rise * 0.39, dz),
          put(box(0.265, 0.28, 0.045, iron), dx, h + rise * 0.39, dz + 0.198),
          put(box(0.193, 0.21, 0.04, light, { tex: 'plain' }), dx, h + rise * 0.39, dz + 0.208),
          put(box(0.035, 0.235, 0.04, timber, wood), dx, h + rise * 0.39, dz + 0.225),
          put(cone(0.434, 0.36, shade, 4, roof), dx, h + rise * 0.39 + 0.35, dz, 0, 0.785),
        );
      }
    }
    if (framed) {
      b.add(
        put(box(0.24, rise, 0.26, base, stone), w * 0.28, h + rise * 0.45, -0.1),
        put(box(0.32, 0.115, 0.34, trim, stone), w * 0.28, h + rise * 0.95, -0.1),
      );
    }
  }

  function banner(g: THREE.Group, x: number, y: number, z: number) {
    g.add(put(box(0.46, 0.054, 0.07, gold, brass), x, y, z), put(box(0.37, 0.84, 0.04, accent, cloth), x, y - 0.45, z));
    g.add(put(box(0.157, 0.157, 0.05, gold, brass), x, y - 0.42, z + 0.02, 0, 0, 0.785));
    for (const s of sides) g.add(put(box(0.02, 0.84, 0.02, gold, brass), x + s * 0.165, y - 0.45, z + 0.02));
  }

  function stall(g: THREE.Group, x: number, z: number, c: number) {
    const b = new THREE.Group();
    g.add(put(b, x, 0, z));
    for (const s of sides)
      for (const t of sides) b.add(put(box(0.075, 1.47, 0.075, timber, wood), s * 0.63, 0.735, t * 0.45));
    b.add(put(box(1.45, 0.61, 0.85, timber, wood), 0, 0.31), put(box(1.54, 0.1, 0.98, 0xbc8847, wood), 0, 0.62));
    for (let i = 0; i < 7; i++) {
      const tint = i % 2 ? 0xffe6ad : c,
        dx = (i - 3) * 0.24;
      b.add(
        put(box(0.241, 0.075, 1.5, tint, cloth), dx, 1.58, 0, 0.31),
        put(box(0.241, 0.19, 0.055, tint, cloth), dx, 1.29, 0.7),
      );
      for (let j = 0; j < 3; j++)
        b.add(put(ball(0.098, [0xc83621, 0xafd548, 0xffb527][Math.floor(i / 3)]), dx, 0.74, j * 0.18));
    }
  }

  function firePit(g: THREE.Group, x: number, z: number, r: number, h: number) {
    g.add(
      put(cyl(r * 0.92, r, h * 0.51, base, 10, stone), x, h * 0.255, z),
      put(cyl(r, r * 0.69, h * 0.49, iron, 10, stone), x, h * 0.755, z),
      put(cyl(r * 1.04, r * 1.04, 0.105, gold, 10, brass), x, h, z),
      put(cyl(r * 0.92, r * 0.92, 0.05, 0xff590b, 16, { tex: 'plain' }), x, h + 0.064, z),
    );
    for (let i = 0; i < 9; i++) {
      const a = (tau * i) / 9;
      g.add(
        put(
          cone(0.15, 0.29 + 0.23 * Math.cos(3 * a), i % 2 ? 0xffb218 : 0xff4a0a, 5),
          x + r * 0.57 * Math.cos(a),
          h + 0.21,
          z + r * 0.57 * Math.sin(a),
          0,
          0,
          0.27 * Math.cos(a),
        ),
      );
    }
  }

  function building(id: string) {
    const elite = id.endsWith('Plus');
    const dwelling = id.replace(/Plus$/, '');
    // Retain the infernal crucible, portal, kennels, stables and sacrificial pit.
    if (dark && !['dwell1', 'dwell2', 'dwell3', 'dwell5', 'dwell6'].includes(dwelling))
      return factionBuilding('inferno', id, color);
    id = dwelling;
    const g = new THREE.Group();
    const level = Number(id.at(-1));
    switch (dark && id === 'dwell5' ? 'stables' : plotOf(id)) {
      case 'hall':
        for (let i = 0; i < 6; i++)
          g.add(put(box(3.6 - i * 0.12, 0.12, 3.7 - i * 0.23, trim, stone), 0, 0.06 + 0.1 * i, 0.49));
        const keep = new THREE.Group();
        g.add(put(keep, 0, 0.63));
        lodge(keep, 0, 0, 3.3, 1.87 + level * 0.24, 2.14, slate, false);
        spire(keep, 0, -0.71, 0.73, 2.65 + level * 0.31, slate, true);
        for (const s of sides) {
          spire(keep, s * 1.59, 0.56, 0.46, 2.38 + level * 0.26, slate, level > 1);
          if (level >= 2) spire(keep, s * 1.07, -0.89, 0.38, 2.98 + level * 0.36);
          banner(keep, s * 0.79, 1.85 + level * 0.19, 1.135);
          if (level >= 3) spire(keep, s * 2.06, -0.39, 0.36, 2.34, slate, true);
        }
        medallion(keep, 0, 1.59 + level * 0.22, 1.2, 0.33, accent);
        for (const s of sides)
          for (let i = 0; i < 6; i++) {
            keep.add(put(box(0.186, 0.111, 0.23, base, stone), s * 1.45, -0.58 + i * 0.098, 2.175 - i * 0.187));
          }
        break;
      case 'guild': {
        const violet = dark ? 0xc92977 : 0x6950be,
          height = 1.73 + 0.55 * level;
        spire(g, 0, 0, 0.83, height, violet);
        for (const s of sides) spire(g, s * 0.91, 0.28, 0.32, height * 0.7, violet);
        g.add(put(gem(0.42, 0x76edff, { tex: 'plain' }), 0, height + 2.58));
        for (const s of sides)
          g.add(put(cyl(0.07, 0.105, 0.86, gold, 7, brass), s * 0.47, height + 2.38, 0, 0, 0, -s * 0.27));
        entrance(g, 0.9, 0.78, 0.54);
        break;
      }
      case 'tavern':
        lodge(g, 0, 0, 2.45, 1.74, 1.8, 0xb94725);
        lodge(g, -1.08, 0.35, 1.05, 1.19, 1.36, 0x9a351a);
        for (const s of sides) g.add(put(cyl(0.23, 0.22, 0.57, 0xae6b32, 10, wood), s * 0.98, 0.29, 1.25));
        g.add(put(box(2.69, 0.13, 0.8, 0x9b321c, roof), 0, 1.37, 1.23, 0.22));
        for (const x of [-1.16, 1.16]) g.add(put(box(0.09, 1.39, 0.09, timber, wood), x, 0.7, 1.51));
        g.add(
          put(box(0.54, 0.48, 0.08, 0x5e2c16, wood), 0.79, 1.11, 1.65),
          put(cyl(0.15, 0.15, 0.09, gold, 10, brass), 0.79, 1.11, 1.71, Math.PI / 2),
        );
        break;
      case 'market':
        stall(g, -0.72, -0.24, 0x147e73);
        stall(g, 0.76, 0.3, 0xc1331d);
        break;
      case 'dwell1':
        if (dark) {
          firePit(g, 0, 0.26, 1.03, 0.79);
          for (const side of sides) {
            spire(g, side * 0.86, -0.52, 0.38, 1.64, iron);
            g.add(put(box(0.32, 1.27, 0.36, base, stone), side * 1.21, 0.62, 0.47, 0, 0, side * 0.2));
          }
          break;
        }
        lodge(g, -0.55, -0.4, 1.85, 1.27, 1.54, 0xc38539);
        lodge(g, 0.87, 0.33, 1.28, 1, 1.24, 0xb66430);
        for (let i = 0; i < 7; i++) g.add(put(box(0.08, 0.52, 0.08, timber, wood), i * 0.21 - 1.54, 0.26, 1.02));
        g.add(put(box(1.42, 0.09, 0.07, timber, wood), -0.91, 0.33, 1));
        break;
      case 'dwell2':
        if (dark) {
          for (let i = 0; i < 3; i++)
            g.add(put(box(2.75 - i * 0.21, 0.17, 1.94 - i * 0.26, base, stone), 0, 0.09 + i * 0.16, 0.1));
          for (let i = 0; i < 17; i++) {
            const a = (tau * i) / 17;
            g.add(
              put(box(0.39, 0.37, 0.43, i % 2 ? base : iron, stone), Math.sin(a), 1.49 + Math.cos(a), 0, 0, 0, -a),
              put(
                box(0.26, 0.32, 0.25, 0xff8b11, { tex: 'plain' }),
                0.83 * Math.sin(a),
                1.49 + 0.83 * Math.cos(a),
                0.11,
                0,
                0,
                -a,
              ),
            );
          }
          g.add(
            put(cyl(0.81, 0.81, 0.1, 0x961838, 24), 0, 1.49, 0, Math.PI / 2),
            put(gem(0.43, 0xff4b22), 0, 1.49, 0.07),
          );
          for (const side of sides) g.add(put(cone(0.23, 1.26, iron, 6), side * 0.93, 2.52, 0, 0, 0, -side * 0.46));
          break;
        }
        lodge(g, 0, -0.41, 2, 1.31, 1.22, 0x377459);
        for (const s of sides) {
          g.add(put(box(0.087, 1, 0.08, timber, wood), s * 0.73, 0.5, 0.6));
          for (let i = 0; i < 4; i++)
            g.add(
              put(
                cyl(0.38 - i * 0.092, 0.38 - i * 0.092, 0.052, i % 2 ? 0xb62f22 : trim, 16),
                s * 0.73,
                0.88,
                0.65 + i * 0.035,
                Math.PI / 2,
              ),
            );
        }
        break;
      case 'dwell3':
      case 'stables':
        if (dark) {
          const stable = id === 'dwell5',
            h = stable ? 1.87 : 1.1;
          lodge(g, 0, -0.24, 2.57, h, 1.5, stable ? iron : slate);
          for (const x of [-0.81, 0, 0.81]) {
            g.add(put(box(0.72, h * 0.72, 0.16, iron), x, h * 0.37, 0.58));
            for (let i = -2; i <= 2; i++)
              g.add(put(box(0.05, h * 0.72, 0.07, stable ? timber : base), x + i * 0.135, h * 0.37, 0.68));
            for (const side of sides) g.add(put(ball(0.053, light), x + side * 0.09, h * 0.4, 0.69));
          }
          if (stable) for (const side of sides) spire(g, side * 1.13, -0.74, 0.35, 2.25, iron);
          break;
        }
        lodge(g, 0, 0, 2, 1.31, 1.5, slate, false);
        for (const s of sides) {
          spire(g, s * 0.98, 0.54, 0.32, 1.44);
          banner(g, s * 0.6, 1.3, 0.83);
        }
        break;
      case 'dwell4':
        spire(g, 0, 0, 0.79, 2.8, dark ? 0x7d2154 : 0x9e6b32, true);
        for (const s of sides) spire(g, s * 0.86, 0.32, 0.33, 1.59, dark ? 0x7d2154 : 0x9e6b32);
        entrance(g, 0.81, 0.84, 0.54);
        break;
      case 'dwell5':
        lodge(g, 0, 0, 2.06, 1.62, 1.61, slate, false);
        for (const s of sides) spire(g, s * 0.84, -0.18, 0.36, 2.15);
        spire(g, 0, -0.34, 0.42, 2.71, 0xb68131);
        break;
      case 'dwell6':
        if (dark) {
          firePit(g, 0, 0, 1.25, 0.45);
          for (let i = 0; i < 11; i++) {
            const a = (tau * i) / 11;
            const h = 1.38 + 0.93 * Math.cos(a);
            g.add(
              put(cone(0.23, h, iron, 5), 1.17 * Math.sin(a), h / 2, -1.17 * Math.cos(a), 0, 0, -0.19 * Math.sin(a)),
            );
          }
          g.add(put(gem(0.37, 0xf43529), 0, 1.53));
          break;
        }
        lodge(g, 0, -0.48, 2.34, 1.16, 1, slate);
        for (const s of sides) {
          g.add(put(box(2.42, 0.13, 0.09, timber, wood), 0, 0.46, s * 0.68));
          for (const x of [-1.17, 0, 1.17]) g.add(put(box(0.1, 0.72, 0.1, timber, wood), x, 0.36, s * 0.68));
          pennant(g, s * 1.17, 0.71, 0.68);
        }
        break;
      case 'dwell7':
        for (let i = 0; i < 6; i++)
          g.add(put(cyl(1.48 - i * 0.1, 1.51 - i * 0.1, 0.135, trim, 12, stone), 0, 0.065 + i * 0.12));
        for (let i = 0; i < 7; i++)
          spire(
            g,
            Math.sin(i * 0.68 - 2.04),
            -Math.cos(i * 0.68 - 2.04),
            0.22,
            3.36 - 0.52 * Math.abs(3 - i),
            dark ? slate : gold,
          );
        g.add(put(gem(0.55, dark ? 0xff4a1b : 0xffdf76), 0, 1.66));
        break;
    }
    if (elite) {
      // Keep the original footprint and landmarks visible between the annexes.
      const height = 1.48 + level * .17;
      for (const side of sides) {
        if (dark) {
          const x = side * 1.13;
          g.add(put(cyl(.124,.24,height,iron,6,stone),x,height/2,.74));
          for (let i=0;i<4;i++) {
            const y = height * (.27 + i*.205);
            g.add(put(cyl(.211,.22,.08,i===3?gold:base,8,brass),x,y,.74));
          }
          g.add(put(gem(.19,light),x,height,.74));
          for (const j of sides) g.add(put(cone(.09,.55,iron,5,stone),x+j*.16,height+.09,.74,0,0,-j*.3));
        } else {
          spire(g,side*1.06,-.64,.34,height,level>=5?gold:slate,true);
          const x=side*1.09;
          g.add(put(cyl(.025,.042,1.77,gold,8,brass),x,.88,1.02));
          banner(g,x,1.68,1.02);
          g.add(put(gem(.085,gold,brass),x,1.81,1.02));
        }
      }
      if (!dark && level===2) spire(g,0,-.68,.42,2.46,slate,true);
      if (!dark && level===6) lodge(g,0,-.61,1.52,2.01,.92,slate);
      if (dark && level===3) firePit(g,0,1.03,.32,.45);
    }
    return bake(g);
  }

  function plaza() {
    if (dark) return factionPlaza('inferno');
    const g = new THREE.Group();
    // Sandstone avenues, curbs and a circular mosaic around a tiered fountain.
    const pavers = [0xbba483, 0xb9aa90, 0xc3af95, 0xa7987d];
    function avenue(x: number, z: number, n: number, angle: number) {
      const b = new THREE.Group();
      g.add(put(b, x, 0, z, 0, angle));
      for (let i = 0; i < n; i++)
        for (let j = -1; j <= 1; j++)
          b.add(put(box(0.59, 0.054, 0.51, pavers[Math.abs(i + 3 * j) % 4], stone), j * 0.6, 0.012, i * 0.52));
      for (const s of sides) b.add(put(box(0.12, 0.087, n * 0.52, trim, stone), s * 0.96, 0.03, n * 0.26 - 0.26));
    }
    avenue(0, -2.5, 26, 0);
    for (const s of sides) {
      avenue(0, 1.41, 19, (s * Math.PI) / 2);
      avenue(s * 3.45, -1.49, 11, s * 1.74);
      avenue(s * 4.1, 2, 8, s * 0.43);
    }
    const cz = 1.43;
    for (let i = 0; i < 36; i++) {
      const a = (i * tau) / 36;
      g.add(
        put(
          box(0.31, 0.08, 0.55, i % 2 ? base : trim, stone),
          1.84 * Math.sin(a),
          0.065,
          cz + 1.84 * Math.cos(a),
          0,
          a,
        ),
      );
    }
    const tier = (r: number, h: number, y: number, c: number) =>
      g.add(put(cyl(r, r * 0.98, h, c, 24, stone), 0, y, cz));
    tier(1.56, 0.12, 0.087, base);
    tier(1.23, 0.27, 0.26, trim);
    tier(1.06, 0.045, 0.396, 0x41afbc);
    tier(0.37, 0.67, 0.68, base);
    tier(0.68, 0.16, 1, trim);
    tier(0.56, 0.03, 1.1, 0x4ebaca);
    tier(0.19, 0.46, 1.31, base);
    g.add(put(gem(0.23, gold, brass), 0, 1.67, cz));
    // The road continues out of the valley on tall displays.
    avenue(0, 11.02, 31, 0);
    for (const s of sides)
      for (const k of [1.96, 8.9])
        for (const z of [-1.2, 3.72]) {
          const x = s * k;
          g.add(
            put(cyl(0.092, 0.14, 1.06, iron, 8), x, 0.53, z),
            put(cyl(0.15, 0.1, 0.31, light, 6), x, 1.19, z),
            put(cone(0.22, 0.23, iron, 6), x, 1.46, z),
            put(cyl(0.21, 0.23, 0.18, base, 8, stone), x, 0.1, z),
          );
        }
    return bake(g);
  }
  return { building, plaza };
}
