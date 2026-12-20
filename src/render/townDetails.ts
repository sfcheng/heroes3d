import * as THREE from 'three';
import { ball, box, cone, cyl, gem, mesh, put, sweep } from './models';

const stone = { tex: 'stone' } as const,
  brass = { tex: 'gold' } as const;
const plain = { tex: 'plain' } as const,
  metal = { tex: 'metal' } as const;
const gold = 0xe9b75b,
  iron = 0x403031;
const sides = [-1, 1];

// The sill, reveals and tracery sit at different depths so windows read
// from the side as well as straight on. The origin is the bottom of the sill.
export function lancet(g: THREE.Group, width: number, height: number, frame: number, glass: number) {
  const r = width * 0.5,
    h = height - r;
  const body = put(new THREE.Group(), 0, 0, 0);
  g.add(body);
  body.add(
    put(box(width, h, width * 0.16, iron, metal), 0, h / 2),
    put(cyl(r, r, width * 0.16, iron, 12, metal), 0, h, 0, Math.PI / 2),
    put(box(width * 0.78, h * 0.91, width * 0.08, glass, plain), 0, h * 0.55, width * 0.051),
    put(cyl(r * 0.78, r * 0.78, width * 0.08, glass, 12, plain), 0, h, width * 0.051, Math.PI / 2),
    put(box(width * 1.38, width * 0.14, width * 0.47, frame, stone), 0, 0, width * 0.072),
    put(box(width * 0.065, height * 0.85, width * 0.067, iron, metal), 0, height * 0.46, width * 0.098),
  );
  for (const y of [h * 0.43, h * 0.83])
    body.add(put(box(width * 0.82, width * 0.048, width * 0.052, iron, metal), 0, y, width * 0.102));
  for (const side of sides) {
    body.add(
      put(box(width * 0.124, h, width * 0.26, frame, stone), side * r, h * 0.5, width * 0.063),
      put(box(width * 0.21, width * 0.12, width * 0.32, frame, stone), side * r, h, width * 0.074),
    );
    body.add(
      sweep(
        frame,
        'stone',
        [
          [side * r, h, width * 0.061],
          [side * r * 0.77, h + r * 0.7, width * 0.061],
          [0, h + r * 1.1, width * 0.061],
        ],
        width * 0.086,
        width * 0.076,
      ),
    );
  }
  body.add(put(box(width * 0.17, width * 0.22, width * 0.25, frame, stone), 0, h + r * 1.1, width * 0.091));
}

export function lantern(g: THREE.Group, x: number, y: number, z: number, size: number, light: number) {
  const lamp = put(new THREE.Group(), x, y, z);
  g.add(lamp);
  lamp.scale.setScalar(size);
  lamp.add(
    put(cyl(0.12, 0.09, 0.27, light, 6, plain), 0, 0, 0.16),
    put(cone(0.18, 0.16, iron, 6, metal), 0, 0.21, 0.16),
    put(cyl(0.13, 0.07, 0.085, gold, 6, brass), 0, -0.17, 0.16),
    put(gem(0.04, gold, brass), 0, 0.31, 0.16),
    put(box(0.053, 0.056, 0.24, iron, metal), 0, -0.22, 0.085),
  );
  for (const s of sides) lamp.add(put(box(0.018, 0.31, 0.022, iron, metal), s * 0.064, 0, 0.239));
}

// An actual railing, with posts and braces under the projecting floor.
export function balcony(g: THREE.Group, y: number, r: number, trim: number, wooden = false) {
  const n = 12,
    edge = 2 * r * Math.sin(Math.PI / n);
  const surface = wooden ? ({ tex: 'wood' } as const) : stone;
  g.add(
    put(cyl(r, r * 0.94, 0.086, trim, n, surface), 0, y),
    put(cyl(r * 0.95, r * 0.89, 0.08, wooden ? 0x6c4225 : 0x836950, n, surface), 0, y - 0.071),
  );
  for (let i = 0; i < n; i++) {
    const a = (i * 2 * Math.PI) / n;
    const p = put(new THREE.Group(), Math.sin(a) * r, y, Math.cos(a) * r, 0, a);
    const rail = put(new THREE.Group(), 0, 0, 0, 0, Math.PI / n);
    g.add(p);
    p.add(
      rail,
      put(box(0.046, 0.32, 0.046, trim, surface), 0, 0.18),
      put(ball(0.039, gold, brass, 0), 0, 0.36),
      put(box(0.061, 0.42, 0.075, trim, surface), 0, -0.194, -0.17, 0.88),
    );
    rail.add(put(box(edge + 0.013, 0.046, 0.059, trim, surface), edge * 0.5, 0.302));
    for (const t of [0.33, 0.67]) rail.add(put(box(0.024, 0.27, 0.027, wooden ? trim : iron, metal), edge * t, 0.164));
  }
}

export function medallion(g: THREE.Group, x: number, y: number, z: number, r: number, field: number) {
  const m = put(new THREE.Group(), x, y, z);
  g.add(m);
  m.scale.setScalar(r);
  m.add(
    put(cyl(0.99, 0.99, 0.23, field, 20, { tex: 'cloth' }), 0, 0, 0, Math.PI / 2),
    put(mesh(new THREE.TorusGeometry(0.96, 0.092, 6, 24), gold, brass), 0, 0, 0.108),
  );
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    m.add(
      put(cone(0.14, i % 2 ? 0.38 : 0.59, gold, 4, brass), 0.49 * Math.sin(a), 0.49 * Math.cos(a), 0.15, 0, 0, -a),
      put(ball(0.066, 0xffedac, brass, 0), 0.94 * Math.sin(a), 0.94 * Math.cos(a), 0.2),
    );
  }
  m.add(put(gem(0.29, 0xffda77, brass), 0, 0, 0.23));
}
