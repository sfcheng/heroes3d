import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Reaction } from './reaction';
import { artifactFrame, artifactSheet } from '../art/artifacts';
import { mask } from './effectArt';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lerp } from '../core/util';
import type { BipedSpec, ModelSpec, QuadSpec, WingSpec } from '../data/creatures';
import type { HeroDef } from '../data/heroes';
import type { ResId, StatId } from '../game/types';
import { atlasUV, DETAIL_MAP, DETAIL_METAL, DETAIL_NORMAL, DETAIL_ROUGH, type TexKind } from './textures';

// ---------------------------------------------------------------------------
// Primitive helpers. Everything in the game is assembled from these.
// ---------------------------------------------------------------------------

interface MatOpts {
  emissive?: number;
  double?: boolean;
  metal?: number;
  /** Surface pattern. Guessed from the colour when omitted. */
  tex?: TexKind;
}

const mats = new Map<string, THREE.MeshStandardMaterial>();
export function mat(color: number, o: MatOpts = {}): THREE.MeshStandardMaterial {
  const key = `${color}|${o.emissive ?? ''}|${o.double ? 1 : 0}|${o.metal ?? 0}`;
  let m = mats.get(key);
  if (!m) {
    const glow = !!o.emissive;
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: glow ? 0.35 : 1,
      metalness: glow ? (o.metal ?? 0.15) : 1,
      emissive: o.emissive ?? 0x000000,
      emissiveIntensity: glow ? 1.2 : 0,
      side: o.double ? THREE.DoubleSide : THREE.FrontSide,
      map: glow ? null : DETAIL_MAP,
      normalMap: glow ? null : DETAIL_NORMAL,
      normalScale: new THREE.Vector2(0.76, 0.76),
      roughnessMap: glow ? null : DETAIL_ROUGH,
      metalnessMap: glow ? null : DETAIL_METAL,
    });
    mats.set(key, m);
  }
  return m;
}

const geos = new Map<string, THREE.BufferGeometry>();
const sharedGeometry = new WeakSet<THREE.BufferGeometry>();
function geo(key: string, make: () => THREE.BufferGeometry) {
  let g = geos.get(key);
  if (!g) {
    g = make();
    geos.set(key, g);
    sharedGeometry.add(g);
  }
  return g;
}

/** Picks a surface pattern from the colour so every part is textured even without an explicit kind. */
function resolveTex(color: number, o?: MatOpts): TexKind {
  if (o?.tex) return o.tex;
  if (o?.emissive) return 'plain';
  if ((o?.metal ?? 0) >= 0.35) return 'metal';
  const r = (color >> 16) & 255,
    g = (color >> 8) & 255,
    b = color & 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    sat = max - min;
  if (r > 170 && g > 120 && b < 100 && r > b + 50) return 'gold';
  if (sat < 36 && max > 80) return b > r + 4 && b >= g ? 'metal' : 'stone';
  if (r > 150 && g > 100 && b > 70 && g > b && r < 235 && sat < 140) return 'skin';
  if (g > r + 12 && g > b + 8 && g > 60) return 'cloth';
  if (b > r + 25 && b > g && b > 70) return 'roof';
  if (r > 100 && g < 70 && b < 70) return 'roof';
  if (r > g && g >= b - 8 && b < 140 && r < 200 && sat > 18) return 'wood';
  return 'cloth';
}

// Keep the continuous UVs and smooth normals of each sculpt. Three derives
// the tangent frame in the fragment shader, including on mirrored parts.
function writeSurface(src: THREE.BufferGeometry, sx: number, sy: number, sz: number, kind: TexKind) {
  const g = src.clone().scale(sx, sy, sz);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const [u, v] = atlasUV(kind, uv.getX(i), uv.getY(i));
    uv.setXY(i, u, v);
  }
  return g;
}

function mesh(g: THREE.BufferGeometry, color: number, o?: MatOpts, sx = 1, sy = 1, sz = 1) {
  const kind = resolveTex(color, o);
  const m = new THREE.Mesh(writeSurface(g, Math.abs(sx), Math.abs(sy), Math.abs(sz), kind), mat(color, o));
  m.scale.set(Math.sign(sx) || 1, Math.sign(sy) || 1, Math.sign(sz) || 1);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function box(w: number, h: number, d: number, color: number, o?: MatOpts) {
  const g = geo('box', () => new THREE.BoxGeometry());
  return mesh(g, color, o, w, h, d);
}
function cyl(rt: number, rb: number, h: number, color: number, seg = 12, o?: MatOpts) {
  return mesh(
    geo(`c${rt}|${rb}|${h}|${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg)),
    color,
    o,
  );
}
function cone(r: number, h: number, color: number, seg = 10, o?: MatOpts) {
  return mesh(
    geo(`k${r}|${h}|${seg}`, () => new THREE.ConeGeometry(r, h, seg)),
    color,
    o,
  );
}
function ball(r: number, color: number, o?: MatOpts, detail = 1) {
  return mesh(
    geo(`b${r}|${detail}`, () => new THREE.IcosahedronGeometry(r, detail)),
    color,
    o,
  );
}
function crag(seed: number) {
  return geo(`crag${seed}`, () => {
    const g = new THREE.IcosahedronGeometry(1, 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const n = Math.sin(p.getX(i) * 12.9898 + p.getY(i) * 17.21 + p.getZ(i) * 3.24 + seed * 78.233) * 43758.5453;
      const h = n - Math.floor(n);
      const k = 0.78 + h * 0.4;
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * (0.66 + h * 0.4), p.getZ(i) * k);
    }
    g.computeVertexNormals();
    return g;
  });
}
function rock(r: number, color: number, seed = 1) {
  return mesh(crag(seed), color, { tex: 'crag' }, r, r * 0.82, r);
}
function gem(r: number, color: number, o?: MatOpts) {
  return mesh(
    geo(`g${r}|1`, () => new THREE.OctahedronGeometry(r, 1)),
    color,
    o,
  );
}
function put<T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): T {
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  return o;
}

const BAKED = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 1,
  metalness: 1,
  side: THREE.DoubleSide,
  map: DETAIL_MAP,
  normalMap: DETAIL_NORMAL,
  normalScale: new THREE.Vector2(0.76, 0.76),
  roughnessMap: DETAIL_ROUGH,
  metalnessMap: DETAIL_METAL,
});

/** Merges every mesh under `root` into one textured, vertex-tinted mesh. */
export function bake(root: THREE.Object3D): THREE.Mesh {
  root.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry.clone();
    // Preserve shared vertices on curved surfaces even in a mixed batch.
    if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
    g.applyMatrix4(m.matrixWorld);
    // A reflection normally flips front-face culling per draw. A merged batch
    // can contain both hands of the same model so correct its winding here.
    if (m.matrixWorld.determinant() < 0) {
      const ix = g.index!;
      for (let i = 0; i < ix.count; i += 3) {
        const t = ix.getX(i);
        ix.setX(i, ix.getX(i + 1));
        ix.setX(i + 1, t);
      }
    }
    const c = (m.material as THREE.MeshStandardMaterial).color;
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    const tint = g.getAttribute('color');
    for (let i = 0; i < n; i++) {
      col[i * 3] = c.r * (tint ? tint.getX(i) : 1);
      col[i * 3 + 1] = c.g * (tint ? tint.getY(i) : 1);
      col[i * 3 + 2] = c.b * (tint ? tint.getZ(i) : 1);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g);
  });
  const merged = mergeGeometries(parts, false)!;
  const out = new THREE.Mesh(merged, BAKED);
  out.castShadow = true;
  out.receiveShadow = true;
  for (const p of parts) p.dispose();
  return out;
}

// ---------------------------------------------------------------------------
// Creatures
// ---------------------------------------------------------------------------

type Parts = Record<string, THREE.Object3D>;
const STEEL = 0xd0d4dc;
const WOOD = 0x7a5a36;

const BRASS = 0xeabe68,
  DARK = 0x302029,
  IVORY = 0xf4e5bd;
const sides = [-1, 1];
type Point = [number, number, number];
type Section = [y: number, width: number, depth: number, z?: number, x?: number];

// A parametric patch with a continuous UV chart. Average normals on the
// duplicated seam so the highlight can travel all the way around a limb.
function patch(cols: number, rows: number, sample: (u: number, v: number) => Point, closed = false) {
  const g = new THREE.BufferGeometry(),
    pos = [],
    uv = [],
    idx = [];
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const u = i / cols,
        v = j / rows;
      pos.push(...sample(u, v));
      uv.push(u, v);
      const a = j * (cols + 1) + i,
        b = a + cols + 1;
      if (i < cols && j < rows) idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (closed) {
    const n = g.attributes.normal;
    for (let j = 0; j <= rows; j++) {
      const a = j * (cols + 1),
        b = a + cols;
      const avg = new THREE.Vector3()
        .fromBufferAttribute(n, a)
        .add(new THREE.Vector3().fromBufferAttribute(n, b))
        .normalize();
      for (const i of [a, b]) n.setXYZ(i, avg.x, avg.y, avg.z);
    }
  }
  return g;
}

function sculpt(color: number, tex: TexKind, sections: Section[], facets = 16, folds = 0) {
  const rings: Section[] = [sections[0], ...sections, sections[sections.length - 1]];
  return mesh(
    patch(
      facets,
      rings.length - 1,
      (u, v) => {
        const [y, w, d, z = 0, x = 0] = rings[Math.round(v * (rings.length - 1))];
        const a = u * Math.PI * 2,
          k = v === 0 || v === 1 ? 0.001 : 1 + folds * Math.cos(9 * a);
        return [x + w * Math.sin(a) * k, y, z + d * Math.cos(a) * k];
      },
      true,
    ),
    color,
    { tex },
  );
}

function oval(c: number, tex: TexKind, x: number, y: number, z: number, w: number, h: number, d: number, rx = 0, rz = 0) {
  const shape = geo('oval', () => new THREE.SphereGeometry(1, 14, 10));
  return put(mesh(shape, c, { tex }, w, h, d), x, y, z, rx, 0, rz);
}

// A tapered curve for horns, locks of hair, trim and tendons.
function sweep(c: number, tex: TexKind, points: Point[], start: number, end = 0.001, glow = false) {
  const path = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const steps = points.length * 2,
    frames = path.computeFrenetFrames(steps, false);
  const shape = patch(
    7,
    steps,
    (u, v) => {
      const i = Math.round(v * steps),
        a = u * Math.PI * 2,
        r = lerp(start, end, v);
      return path
        .getPointAt(v)
        .addScaledVector(frames.normals[i], r * Math.cos(a))
        .addScaledVector(frames.binormals[i], r * Math.sin(a))
        .toArray();
    },
    true,
  );
  const result = mesh(shape, c, { tex, emissive: glow ? c : undefined, double: true });
  // Luminous strands use length along the spline for their heat gradient.
  // Negative U distinguishes them from eyes and gems in the emissive batch.
  if (glow) {
    const uv = shape.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) - 2);
    result.geometry.setAttribute('uv', uv);
  }
  return result;
}

// Tint the sculpt itself so the tips of plumage, horns and hair catch
// light differently from their roots. The texture supplies finer surface grain.
function coat<T extends THREE.Mesh>(part: T, shade: (u: number, v: number) => number) {
  const uv = part.geometry.getAttribute('uv');
  const colors = new Float32Array(uv.count * 3);
  let left = Infinity,
    right = -Infinity,
    top = -Infinity,
    bottom = Infinity;
  for (let i = 0; i < uv.count; i++) {
    left = Math.min(left, uv.getX(i));
    right = Math.max(right, uv.getX(i));
    bottom = Math.min(bottom, uv.getY(i));
    top = Math.max(top, uv.getY(i));
  }
  for (let i = 0; i < uv.count; i++) {
    const intensity = shade((uv.getX(i) - left) / (right - left || 1), (uv.getY(i) - bottom) / (top - bottom || 1));
    colors.fill(intensity, i * 3, i * 3 + 3);
  }
  part.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return part;
}

// A vane with a curved central quill and two asymmetric, ridged webs.
// The same loft also works for the shorter plumes around a griffin's neck.
function plume(color: number, from: Point, to: Point, width: number, bow: number, long = false) {
  const dx = to[0] - from[0],
    dy = to[1] - from[1];
  const length = Math.hypot(dx, dy) || 1;
  const vane = mesh(
    patch(6, long ? 11 : 6, (u, v) => {
      const f = u * 2 - 1;
      const taper = (0.6 + 0.4 * Math.sin(Math.PI * v)) * (1 - v ** (long ? 4 : 3));
      const arc = Math.sin(v * Math.PI);
      const d = width * (taper * f * (f < 0 ? 0.76 : 1) + bow * arc);
      return [
        lerp(from[0], to[0], v) - (d * dy) / length,
        lerp(from[1], to[1], v) + (d * dx) / length,
        lerp(from[2], to[2], v) + width * (0.37 * arc + 0.23 * (1 - Math.abs(f))),
      ];
    }),
    color,
    { tex: 'feather', double: true },
  );
  return coat(vane, (u, v) => 0.53 + 0.43 * v + (u < 0.5 ? 0.1 : 0) + (Math.abs(u - 0.5) < 0.04 ? 0.24 : 0));
}

function addWings(parent: THREE.Object3D, w: WingSpec, parts: Parts, x: number, y: number, z: number) {
  for (const side of sides) {
    const pivot = put(new THREE.Group(), side * x, y, z, 0, side * 0.36);
    pivot.scale.set(side * w.span, w.span, w.span);
    parent.add(pivot);
    parts[side > 0 ? 'wingL' : 'wingR'] = pivot;
    if (w.type === 'feather') {
      const tawny = w.color !== 0xffffff;
      const arc = (t: number) => 0.068 + 0.46 * Math.sin(t * 2.15) + 0.096 * t;
      // The wing bends at the wrist. Primaries fan away from it, unlike
      // the overlapping secondary and covert rows closer to the shoulder.
      for (let row = 0; row < 4; row++) {
        const count = [16, 17, 20, 21][row];
        for (let i = 0; i < count; i++) {
          const t = i / (count - 1),
            outer = Math.max(0, (t - 0.45) / 0.55);
          const reach = [1, 0.68, 0.41, 0.24][row];
          const dx = (0.027 + 0.18 * t + 0.304 * outer) * reach;
          const dy = (-0.366 - 0.21 * Math.sin(t * 3.3) + 0.44 * outer) * reach;
          const sx = 0.028 + t * 0.783,
            sy = arc(t) + 0.03 * row;
          const sz = -0.08 * t + 0.031 * row;
          const pigment = tawny && row === 0 ? (i % 3 === 1 ? 0x8f6e49 : 0xa88d64) : row === 1 ? 0xe7d7bb : w.color;
          pivot.add(
            plume(
              pigment,
              [sx, sy, sz],
              [sx + dx, sy + dy, sz - reach * (0.085 + 0.13 * outer)],
              [0.082, 0.07, 0.062, 0.048][row],
              0.34 + outer * 0.56,
              row === 0,
            ),
          );
        }
      }
      pivot.add(
        sweep(
          w.color,
          'feather',
          [
            [0, 0, 0],
            [0.28, 0.43, 0.06],
            [0.59, 0.635, 0.034],
            [0.912, 0.59, 0.004],
          ],
          0.073,
        ),
      );
    } else {
      const wrist: Point = [0.446, 0.645, 0.032];
      const tips: Point[] = [
        [0.012, -0.126, 0],
        [0.221, -0.301, -0.183],
        [0.559, -0.245, -0.279],
        [0.91, -0.042, -0.271],
        [1.19, 0.34, -0.177],
      ];
      const bone = w.color === 0x33203f ? 0x53435c : 0x762e35;
      const rib = (i: number, v: number): Point => {
        const end = tips[i],
          t = Math.sin(v * Math.PI);
        return [
          lerp(wrist[0], end[0], v) + t * (i - 2) * 0.032,
          lerp(wrist[1], end[1], v) + t * (0.032 + i * 0.015),
          lerp(wrist[2], end[2], v) + 0.025 * t,
        ];
      };
      for (let i = 0; i < tips.length; i++) {
        if (i > 0) {
          const web = mesh(
            patch(12, 9, (u, v) => {
              const a = rib(i - 1, v),
                b = rib(i, v),
                arch = Math.sin(Math.PI * u);
              const scallop = v ** 3 * arch;
              return [
                lerp(a[0], b[0], u) - scallop * (i - 1) * 0.018,
                lerp(a[1], b[1], u) + 0.134 * scallop,
                lerp(a[2], b[2], u) - (0.097 * arch + 0.013 * Math.sin(Math.PI * u * 6)) * Math.sin(v * Math.PI),
              ];
            }),
            w.color,
            { tex: 'membrane', double: true },
          );
          pivot.add(coat(web, (u, v) => 0.51 + 0.92 * Math.sin(Math.PI * u) ** 0.5 + 0.3 * v));
        }
        pivot.add(
          coat(
            sweep(
              bone,
              'scale',
              [0, 0.25, 0.56, 0.83, 1].map((v) => rib(i, v)),
              i === 4 ? 0.036 : 0.021,
              0.006,
            ),
            (_, v) => 1.4 - 0.7 * v,
          ),
        );
        if (i > 0) {
          const [tx, ty, tz] = tips[i];
          pivot.add(
            sweep(
              0xe2c29c,
              'plain',
              [tips[i], [tx + 0.013 * i, ty - 0.046, tz - 0.029], [tx + 0.011 * i, ty - 0.068, tz - 0.046]],
              0.012,
            ),
          );
        }
      }
      pivot.add(sweep(bone, 'scale', [[0, 0, 0], [0.198, 0.207, -0.027], [0.317, 0.51, 0.002], wrist], 0.067, 0.034));
      pivot.add(sweep(IVORY, 'plain', [wrist, [0.436, 0.742, 0.034], [0.499, 0.79, 0.046]], 0.035));
    }
  }
}

function addWeapon(hand: THREE.Group, s: BipedSpec) {
  const wc = s.weaponColor ?? STEEL;

  switch (s.weapon) {
    case 'sword':
      {
        const blade = sculpt(
          wc,
          'metal',
          [
            [0, 0.017, 0.041],
            [0.139, 0.02, 0.053],
            [0.483, 0.012, 0.03],
            [0.622, 0.001, 0.001],
          ],
          4,
        );
        if (s.weaponColor) blade.material = mat(wc, { emissive: wc });
        hand.add(put(blade, 0, 0, 0.046, Math.PI / 2));
      }
      hand.add(put(gem(0.033, BRASS, { tex: 'gold' }), 0, 0, -0.092));
      for (const side of sides)
        hand.add(
          sweep(
            BRASS,
            'gold',
            [
              [0, 0, 0.053],
              [side * 0.101, 0, 0.042],
              [side * 0.131, 0, 0.075],
            ],
            0.025,
            0.009,
          ),
        );
      break;
    case 'lance':
      hand.add(put(cone(0.045, 1.5, 0xe8e0d0, 6), 0, 0.02, 0.5, Math.PI / 2));
      break;
    case 'whip':
      hand.add(
        sweep(
          0x381528,
          'leather',
          [
            [0, 0, 0],
            [-0.024, 0.016, 0.267],
            [-0.063, -0.194, 0.51],
            [-0.104, -0.329, 0.405],
            [-0.19, -0.364, 0.189],
          ],
          0.019,
        ),
      );
      break;
    case 'spear':
      hand.add(put(cyl(0.018, 0.018, 1.3, WOOD, 5), 0, 0.2, 0));
      hand.add(put(cone(0.045, 0.16, wc, 5, { metal: 0.6 }), 0, 0.93, 0));
      break;
    case 'pitchfork':
      hand.add(put(cyl(0.018, 0.018, 1.1, WOOD, 5), 0, 0.15, 0));
      hand.add(put(box(0.2, 0.02, 0.02, 0x9a9aa0), 0, 0.7, 0));
      for (const x of [-0.09, 0, 0.09]) hand.add(put(cone(0.014, 0.2, 0x9a9aa0, 4), x, 0.8, 0));
      break;
    case 'staff':
      hand.add(put(cyl(0.022, 0.022, 1.25, WOOD, 5), 0, 0.2, 0));
      hand.add(put(gem(0.053, wc, { emissive: wc }), 0, 0.908, 0));
      for (const side of sides)
        hand.add(
          sweep(
            BRASS,
            'gold',
            [
              [0, 0.8, 0],
              [side * 0.074, 0.894, 0],
              [side * 0.046, 0.971, 0],
            ],
            0.018,
            0.005,
          ),
        );
      break;
    case 'scythe':
      hand.add(put(cyl(0.025, 0.025, 1.4, 0x2a2018, 5), 0, 0.25, 0));
      hand.add(
        sweep(
          STEEL,
          'metal',
          [
            [0, 0.899, 0],
            [0, 0.949, 0.181],
            [0, 0.898, 0.41],
            [0, 0.761, 0.574],
          ],
          0.061,
        ),
      );
      break;
  }
}

// The face has narrower temples and a projected chin. Shape the cheekbones,
// sockets and bridge directly into the surface so they share one highlight.
function sculptFace(s: BipedSpec, slender: boolean) {
  const jaw = slender ? 0.86 : s.head === 'horns' ? 1.06 : 1;
  const rings: Section[] = [
    [-0.108, 0.002, 0.002, 0.067],
    [-0.105, 0.026, 0.038, 0.061],
    [-0.096, 0.054 * jaw, 0.062, 0.042],
    [-0.08, 0.07 * jaw, 0.077, 0.024],
    [-0.065, 0.078 * jaw, 0.086, 0.019],
    [-0.055, 0.079 * jaw, 0.089, 0.016],
    [-0.039, 0.081 * jaw, 0.093, 0.01],
    [-0.026, 0.086, 0.098, 0.005],
    [-0.012, 0.09, 0.102],
    [0, 0.091, 0.102],
    [0.012, 0.09, 0.101],
    [0.024, 0.088, 0.104],
    [0.04, 0.087, 0.101, -0.002],
    [0.068, 0.084, 0.097, -0.004],
    [0.085, 0.078, 0.09, -0.007],
    [0.108, 0.062, 0.063, -0.012],
    [0.123, 0.034, 0.045, -0.016],
    [0.128, 0.001, 0.001, -0.018],
  ];
  const surface = patch(
    48,
    rings.length - 1,
    (u, v) => {
      const [y, w, d, offset = 0] = rings[Math.round(v * (rings.length - 1))];
      const a = u * Math.PI * 2,
        x = w * Math.sin(a),
        c = Math.cos(a);
      const bulge = (cx: number, cy: number, rx: number, ry: number) =>
        Math.exp(-(((Math.abs(x) - cx) / rx) ** 2 + ((y - cy) / ry) ** 2));
      const form =
        0.013 * bulge(0.054, -0.02, 0.032, 0.022) +
        0.006 * bulge(0.042, 0.026, 0.024, 0.012) -
        0.011 * bulge(0.038, 0.007, 0.024, 0.014) +
        0.008 * bulge(0, -0.012, 0.012, 0.04) +
        0.004 * bulge(0, -0.06, 0.036, 0.022);
      return [x, y, offset + d * c + Math.max(0, c) * form];
    },
    true,
  );
  const positions = surface.getAttribute('position');
  const tones = new Float32Array(positions.count * 3);
  for (let i = 0; i < positions.count; i++) {
    const x = Math.abs(positions.getX(i)),
      y = positions.getY(i);
    const mask = (dx: number, dy: number, wx: number, wy: number) =>
      Math.exp(-(((x - dx) / wx) ** 2 + ((y - dy) / wy) ** 2));
    const light =
      1 -
      0.33 * mask(0.038, 0.009, 0.029, 0.013) -
      0.14 * mask(0.046, -0.047, 0.026, 0.015) -
      0.23 * mask(0, -0.074, 0.023, 0.006) -
      0.26 * mask(0, -0.042, 0.019, 0.005);
    const cheek = mask(0.051, -0.022, 0.036, 0.024);
    tones.set([light + 0.085 * cheek, light - 0.16 * cheek, light - 0.09 * cheek], i * 3);
  }
  surface.setAttribute('color', new THREE.BufferAttribute(tones, 3));
  return mesh(surface, s.skin, { tex: 'skin' });
}

// Recessed almond-shaped lids wrap over the iris, with a narrow upper lash.
function addEye(head: THREE.Group, side: number, glow: number | undefined, demon: boolean, iris: number) {
  const lid = (u: number, v: number): Point => {
    const arch = Math.sin(u * Math.PI),
      q = 2 * u - 1;
    return [
      side * (0.015 + u * 0.043),
      0.006 + q * (demon ? 0.005 : 0.002) + arch * (v - 0.46) * 0.0145,
      0.098 - 0.012 * u + 0.006 * arch,
    ];
  };
  head.add(mesh(patch(12, 2, lid), glow ?? 0xeee0cb, { tex: 'plain', emissive: glow, double: true }));
  const pupil = oval(iris, 'plain', side * 0.036, 0.006, 0.098, demon ? 0.003 : 0.0073, 0.0076, 0.0024);
  pupil.rotation.y = side * 0.26;
  head.add(pupil);
  head.add(oval(0x15101b, 'plain', side * 0.036, 0.006, 0.1004, 0.0035, 0.005, 0.001));
  head.add(oval(0xfffbf4, 'plain', side * 0.036 + 0.0026, 0.009, 0.102, 0.0018, 0.0018, 0.001));
  head.add(sweep(0x38201f, 'plain', [lid(0, 1), lid(0.3, 1), lid(0.65, 1), lid(1, 1)], 0.0014, 0.0024));
}

// Each lame flares over the preceding one. Dip the outer edge further
// than the inner edge to give the shoulder room to turn.
function addPauldron(
  arm: THREE.Group,
  side: number,
  plate: number,
  trim: number,
  demon: boolean,
  stone: boolean,
  ornate: boolean,
) {
  const facets = stone ? 8 : 22;
  const face: TexKind = stone ? 'crag' : 'metal';
  for (let i = 0; i < 3; i++) {
    const shell = (u: number, v: number): Point => {
      const a = 2 * Math.PI * u,
        out = Math.sin(a) * side;
      const k = (0.88 + i * 0.085) * (1 - 0.13 * v - (i === 2 ? 0.87 * v ** 2 : 0));
      return [
        Math.sin(a) * 0.098 * k + side * 0.009,
        -0.115 + i * 0.046 + v * (i === 2 ? 0.104 : 0.062) - 0.023 * out * (1 - v) - 0.012 * Math.cos(2 * a) * (1 - v),
        Math.cos(a) * 0.116 * k,
      ];
    };
    arm.add(mesh(patch(facets, 5, shell, true), plate, { tex: face }));
    arm.add(
      mesh(
        patch(
          facets,
          2,
          (u, v) => {
            const [x, y, z] = shell(u, v * 0.16);
            return [x * 1.026, y - 0.002, z * 1.028];
          },
          true,
        ),
        trim,
        { tex: stone ? 'crag' : 'gold' },
      ),
    );
    if (!stone && i === 2) {
      for (let j = 0; j < 6; j++) {
        const [x, y, z] = shell(side * (j - 1) * 0.085, 0.23);
        arm.add(put(gem(0.008, trim, { tex: 'gold' }), x * 1.025, y, z * 1.025));
      }
    }
  }
  if (demon) {
    for (let j = -1; j <= 1; j++)
      arm.add(
        sweep(
          0xd9ad77,
          'gold',
          [
            [side * 0.048, 0.036, j * 0.056],
            [side * 0.104, 0.096, j * 0.071],
            [side * 0.151, 0.166 - 0.063 * Math.abs(j), j * 0.077],
          ],
          0.027,
        ),
      );
  } else if (ornate) {
    for (let j = -1; j <= 1; j++)
      arm.add(
        sweep(
          trim,
          'gold',
          [
            [side * 0.088, -0.026, j * 0.052],
            [side * 0.09, 0.012, j * 0.046],
            [side * 0.065, 0.056, j * 0.029],
            [side * 0.015, 0.086, 0],
          ],
          0.006,
          0.003,
        ),
      );
  }
}

function addHand(arm: THREE.Group, side: number, skin: number, glove: number | undefined, stone: boolean) {
  const base = glove ?? skin,
    tex = stone ? 'crag' : glove ? 'metal' : 'skin';
  arm.add(
    sculpt(
      base,
      tex,
      [
        [-0.403, 0.035, 0.035, 0.077],
        [-0.386, 0.042, 0.047, 0.074],
        [-0.35, 0.041, 0.044, 0.066],
        [-0.326, 0.035, 0.035, 0.055],
      ],
      stone ? 6 : 12,
    ),
  );
  for (let i = 0; i < 4; i++) {
    const y = -0.348 - 0.018 * i,
      z = 0.095 - Math.abs(i - 1) * 0.003;
    arm.add(
      sweep(
        base,
        tex,
        [
          [side * 0.033, y, z - 0.014],
          [side * 0.025, y - 0.002, z + 0.014],
          [-side * 0.012, y - 0.006, z + 0.016],
          [-side * 0.026, y - 0.003, z - 0.003],
        ],
        0.012,
        0.008,
      ),
    );
  }
  arm.add(
    sweep(
      base,
      tex,
      [
        [-side * 0.021, -0.332, 0.065],
        [-side * 0.039, -0.355, 0.088],
        [-side * 0.027, -0.375, 0.108],
      ],
      0.021,
      0.011,
    ),
  );
}

function buildBiped(s: BipedSpec, parts: Parts, mounted = false): THREE.Group {
  const g = new THREE.Group(),
    bulk = s.bulk ?? 1;
  const imp = s.head === 'horns' && s.scale < 0.7;
  const slender = ['isolde', 'elira', 'xhara', 'nyssa'].includes(s.heroId ?? '') || s.weapon === 'whip' || !!s.halo;
  const demon = s.head === 'horns',
    stone = s.head === 'bare',
    plate = s.head === 'helmet' || s.halo || s.heroId === 'isolde';
  const tree = s.head === 'boughs';
  const hide: TexKind = tree ? 'bark' : stone ? 'crag' : plate ? 'metal' : demon && !s.robe ? 'scale' : 'cloth';
  const trim = stone ? 0x52575e : demon ? 0xd8934c : s.heroId === 'elira' ? STEEL : BRASS;
  const hc = s.headColor ?? s.body,
    legC = s.legs ?? s.body;
  const armor = s.crest && !plate ? s.body : plate ? STEEL : stone ? s.body : demon ? 0x472833 : s.heroId === 'marcus' ? 0xb89a58 : 0x693e27;
  const boot = stone ? legC : plate ? 0x8996ae : demon ? 0x3e1821 : 0x503122;
  const bootTex: TexKind = stone ? 'crag' : plate ? 'metal' : 'leather';
  if (s.robe && !mounted) {
    const robe = new THREE.Group();
    g.add(robe);
    parts.robe = robe;
    robe.add(
      sculpt(
        s.body,
        'cloth',
        [
          [0.01, 0.29, 0.235, -0.04],
          [0.09, 0.267, 0.218, -0.035],
          [0.34, 0.172, 0.15],
          [0.54, 0.137, 0.11],
        ],
        48,
        0.083,
      ),
    );
    robe.add(
      sculpt(
        trim,
        'gold',
        [
          [0.026, 0.293, 0.237, -0.04],
          [0.052, 0.286, 0.234, -0.04],
        ],
        48,
        0.083,
      ),
    );
    const stole = (u: number, v: number): Point => [
      (u - 0.5) * (0.108 + 0.04 * v),
      0.526 - 0.48 * v + 0.044 * Math.abs(2 * u - 1) * v,
      0.121 + v * 0.095 + 0.005 * Math.sin(v * 7 + u * 2),
    ];
    robe.add(mesh(patch(10, 14, stole), demon ? 0x822643 : 0x8f3927, { tex: 'cloth', double: true }));
    for (const u of [0.06, 0.94])
      robe.add(sweep(trim, 'gold', [stole(u, 0), stole(u, 0.4), stole(u, 0.72), stole(u, 1)], 0.006, 0.006));
  } else
    for (const side of sides) {
      const p = put(new THREE.Group(), side * 0.09 * bulk, 0.475, 0);
      if (!mounted) {
        parts[side > 0 ? 'legL' : 'legR'] = p;
        p.rotation.z = side * 0.068;
        p.rotation.y = side * 0.102;
        p.position.z = side * 0.031;
      }
      g.add(p);
      p.scale.x = bulk;
      const kneeX = mounted ? side * (0.245 / bulk - 0.09) : 0,
        kneeZ = mounted ? 0.155 : 0.031;
      const kneeY = mounted ? -0.176 : -0.225;
      const legTex: TexKind = plate ? 'mail' : hide;
      p.add(
        sculpt(
          legC,
          legTex,
          [
            [kneeY - 0.03, 0.049, 0.049, kneeZ, kneeX],
            [kneeY + 0.023, 0.058, 0.064, kneeZ, kneeX],
            [kneeY + 0.055, 0.069, 0.074, kneeZ * 0.84, kneeX * 0.94],
            [kneeY + 0.072, 0.063, 0.072, kneeZ * 0.77, kneeX * 0.88],
            [-0.066, 0.084, 0.089, kneeZ * 0.46, kneeX * 0.6],
            [0.021, 0.078, 0.092, 0, 0],
          ],
          stone ? 7 : 16,
        ),
      );
      const shin = put(new THREE.Group(), kneeX, kneeY, kneeZ, mounted ? 0.38 : 0.135);
      p.add(shin);
      shin.add(
        sculpt(
          boot,
          bootTex,
          [
            [-0.217, 0.048, 0.054],
            [-0.17, 0.042, 0.043],
            [-0.142, 0.046, 0.049, -0.006],
            [-0.09, 0.059, 0.066, -0.012],
            [-0.052, 0.06, 0.061],
            [-0.017, 0.051, 0.057],
            [0.006, 0.048, 0.051],
          ],
          stone ? 7 : 16,
        ),
      );
      const foot = put(new THREE.Group(), 0, -0.192, 0, -shin.rotation.x);
      shin.add(foot);
      if (!mounted) {
        parts[side > 0 ? 'kneeL' : 'kneeR'] = shin;
        parts[side > 0 ? 'footL' : 'footR'] = foot;
      }
      foot.add(
        sculpt(
          boot,
          bootTex,
          [
            [-0.043, 0.056, 0.108, 0.037],
            [-0.026, 0.058, 0.113, 0.04],
            [-0.005, 0.055, 0.096, 0.031],
            [0.022, 0.049, 0.058, 0.005],
            [0.045, 0.043, 0.042],
          ],
          stone ? 7 : 14,
        ),
      );
      foot.add(
        sculpt(
          stone ? 0x464954 : DARK,
          stone ? 'crag' : 'leather',
          [
            [-0.057, 0.056, 0.111, 0.04],
            [-0.042, 0.059, 0.114, 0.04],
          ],
          stone ? 7 : 14,
        ),
      );
      if (plate || demon || stone || mounted) {
        shin.add(
          sculpt(
            armor,
            bootTex,
            [
              [-0.071, 0.033, 0.024, 0.048],
              [-0.014, 0.062, 0.041, 0.053],
              [0.025, 0.065, 0.035, 0.051],
              [0.059, 0.036, 0.02, 0.04],
            ],
            8,
          ),
        );
        shin.add(
          sweep(
            trim,
            stone ? 'crag' : 'gold',
            [
              [-0.055, 0.018, 0.069],
              [0, 0.043, 0.077],
              [0.055, 0.018, 0.069],
            ],
            0.005,
            0.005,
          ),
        );
        shin.add(
          sweep(
            trim,
            stone ? 'crag' : 'gold',
            [
              [0, -0.165, 0.045],
              [0, -0.09, 0.059],
              [0, -0.028, 0.085],
            ],
            0.003,
            0.006,
          ),
        );
      }
      for (const y of [-0.154, -0.048]) {
        const r = y < -0.1 ? 0.048 : 0.064;
        shin.add(put(cyl(r, r + 0.001, 0.015, plate ? trim : armor, 12, { tex: plate ? 'gold' : bootTex }), 0, y, 0));
      }
    }
  const torso = put(new THREE.Group(), 0, 0.475, 0);
  g.add(torso);
  parts.torso = torso;
  const chest = new THREE.Group();
  chest.scale.set(bulk, 1, Math.sqrt(bulk));
  torso.add(chest);
  chest.add(
    sculpt(
      plate ? 0x777c84 : s.body,
      plate ? 'mail' : hide,
      [
        [-0.066, 0.161, 0.115],
        [0.032, 0.137, 0.101],
        [0.106, slender ? 0.109 : 0.13, 0.092],
        [0.143, slender ? 0.112 : 0.133, 0.096],
        [0.216, slender ? 0.141 : 0.162, 0.112, 0.008],
        [0.302, slender ? 0.168 : 0.185, 0.118, 0.013],
        [0.361, slender ? 0.17 : 0.183, 0.098],
        [0.406, 0.079, 0.075],
      ],
      stone ? 7 : 24,
    ),
  );
  chest.add(
    sculpt(boot, bootTex, [
      [0.019, 0.154, 0.119],
      [0.074, 0.146, 0.113],
    ]),
  );
  chest.add(put(box(0.078, 0.059, 0.024, trim, { tex: 'gold' }), 0, 0.048, 0.121));
  chest.add(put(box(0.042, 0.026, 0.01, DARK, { tex: 'leather' }), 0, 0.048, 0.138));
  chest.add(
    sculpt(s.skin, stone ? 'crag' : 'skin', [
      [0.365, 0.085, 0.078],
      [0.406, 0.064, 0.059],
      [0.475, 0.053, 0.057],
    ]),
  );
  for (const side of sides) {
    for (let i = 1; i <= 3; i++) {
      const a = i * 0.32;
      chest.add(put(gem(0.008, trim, { tex: 'gold' }), side * 0.154 * Math.sin(a), 0.05, 0.119 * Math.cos(a)));
    }
    if (!stone && !demon && !mounted && !s.robe) {
      const hem = (u: number, v: number): Point => [
        side * (0.014 + u * (0.133 + v * 0.026)),
        0.032 - v * (0.169 - 0.051 * u),
        0.133 - 0.078 * u * u + 0.024 * v + 0.007 * Math.cos(8 * u),
      ];
      chest.add(mesh(patch(10, 7, hem), s.shield ?? s.body, { double: true, tex: 'cloth' }));
      chest.add(sweep(trim, 'gold', [hem(0, 0.96), hem(0.5, 0.96), hem(1, 0.96)], 0.006, 0.005));
    }
  }
  if (plate || stone || demon) {
    chest.add(
      sculpt(
        s.body,
        hide,
        [
          [0.124, 0.144, 0.118, 0.008],
          [0.239, 0.187, 0.144, 0.015],
          [0.313, 0.198, 0.14, 0.017],
          [0.364, 0.189, 0.119, 0.008],
          [0.408, 0.115, 0.097],
        ],
        stone ? 7 : 20,
      ),
    );
    chest.add(
      sculpt(armor, bootTex, [
        [0.38, 0.123, 0.108],
        [0.418, 0.118, 0.103],
        [0.434, 0.127, 0.108],
      ]),
    );
    chest.add(
      sculpt(trim, 'gold', [
        [0.422, 0.126, 0.11],
        [0.435, 0.128, 0.111],
      ]),
    );
  }
  for (const side of sides) {
    if (plate || demon || stone) {
      chest.add(
        sweep(
          trim,
          'gold',
          [
            [0, 0.18, 0.143],
            [side * 0.106, 0.22, 0.131],
            [side * 0.17, 0.28, 0.081],
            [side * 0.193, 0.36, 0.035],
          ],
          0.013,
          0.006,
        ),
      );
      for (let j = 0; j < 3; j++) {
        const w = 0.186 - j * 0.011;
        const guard = (u: number, v: number): Point => {
          const a = u * 1.62 + 0.48;
          return [
            side * w * Math.sin(a),
            0.037 - j * 0.036 - v * 0.059 - 0.024 * Math.sin(1.95 * u),
            0.13 * Math.cos(a) + 0.018,
          ];
        };
        chest.add(mesh(patch(10, 3, guard), armor, { tex: bootTex, double: true }));
      }
      if (!stone) {
        for (let j = 0; j < 3; j++) {
          const y = 0.25 + j * 0.029;
          chest.add(
            sweep(
              demon ? trim : IVORY,
              'gold',
              [
                [side * 0.022, y, 0.164],
                [side * 0.082, y + 0.013, 0.148],
                [side * 0.121, y + 0.03, 0.119],
                [side * 0.15, y + 0.048, 0.086],
              ],
              0.008,
              0.002,
            ),
          );
        }
        for (let j = 0; j < 2; j++)
          chest.add(
            sweep(
              trim,
              'gold',
              [
                [0, 0.116 + j * 0.032, 0.122 + j * 0.009],
                [side * 0.078, 0.143 + j * 0.032, 0.119],
                [side * 0.144, 0.18 + j * 0.032, 0.078],
              ],
              0.007,
              0.004,
            ),
          );
      }
    } else {
      chest.add(
        sweep(
          s.robe ? trim : boot,
          s.robe ? 'gold' : 'leather',
          [
            [side * 0.113, 0.394, 0.052],
            [side * 0.083, 0.301, 0.132],
            [side * 0.067, 0.174, 0.121],
            [side * 0.072, 0.066, 0.1],
          ],
          0.019,
          0.013,
        ),
      );
    }
  }
  if (stone || s.ornate || s.halo || s.robe) {
    const inset = s.glowEyes ?? (demon ? hc : s.heroId === 'isolde' ? 0xb91949 : s.heroId === 'elira' ? 0x128568 : 0x3378b9);
    const setting = gem(0.053, trim, { tex: 'gold' });
    setting.scale.set(0.86, 1.23, 0.61);
    chest.add(put(setting, 0, 0.294, 0.156));
    const centre = gem(0.031, inset, { emissive: stone || demon ? inset : undefined, tex: 'metal' });
    centre.scale.set(0.82, 1.22, 0.61);
    chest.add(put(centre, 0, 0.294, 0.18));
  }
  if (s.ornate || s.robe || s.head === 'hood') {
    const cape: (u: number, v: number) => Point = (u, v) => [
      (u - 0.5) * (0.374 + 0.199 * v) + 0.061 * v * v,
      0.382 - v * (mounted ? 0.474 : 0.682) + (0.068 * (2 * u - 1) ** 2 + 0.018 * Math.sin(11 * u)) * v,
      -0.108 - v * (mounted ? 0.435 : 0.184) + (0.018 + 0.036 * v) * Math.cos(26 * u + v * 2),
    ];
    const cloth = new THREE.Group();
    chest.add(cloth);
    if (!mounted) parts.cape = cloth;
    cloth.add(mesh(patch(26, 8, cape), s.ornate ? s.body : hc, { tex: 'cloth', double: true }));
    for (const u of [0.018, 0.982]) cloth.add(sweep(trim, 'gold', [cape(u, 0), cape(u, 0.5), cape(u, 1)], 0.01, 0.008));
    const piping = Array.from({ length: 25 }, (_, i) => cape(i / 24, 0.982));
    cloth.add(sweep(trim, 'gold', piping, 0.008, 0.008));
    for (const side of sides) chest.add(oval(trim, 'gold', side * 0.113, 0.364, 0.099, 0.032, 0.032, 0.016));
  }

  const head = put(new THREE.Group(), 0, imp ? 0.472 : 0.511, imp ? 0.094 : 0.017);
  torso.add(head);
  parts.head = head;
  const headScale = stone ? 1.09 : imp ? 1.28 : mounted ? 0.91 : demon ? 0.93 : 0.843;
  head.scale.setScalar(headScale);
  if (s.crest !== undefined) {
    // A jewelled gorget follows the torso, while the raised circlet moves with the head.
    const metal = demon ? 0x99402c : BRASS;
    const depth = s.robe || plate ? .145 : .137;
    for (const d of sides) {
      chest.add(sweep(metal,'gold',[[d*.147,.357,.05],[d*.093,.325,depth],[0,.272,depth+.012]],.014,.009));
    }
    chest.add(put(gem(.046,metal,{tex:'gold'}),0,.28,depth+.008),
      put(gem(.032,s.crest,{emissive:s.crest}),0,.28,depth+.031));
    if (['succubus','lich','angel','devil','titan'].includes(s.regalia??'')) {
      const width = s.head==='hood'||plate ? .135 : .105;
      for(let i=-4;i<=4;i++){
        const a=i*.35, x=width*Math.sin(a),z=(width+.007)*Math.cos(a);
        head.add(put(box(.052,.035,.018,metal,{tex:'gold'}),x,.069,z,0,a));
        if(i%2===0) head.add(put(cone(.024,i===0?.112:.081,metal,5,{tex:'gold'}),x,.119,z));
      }
      head.add(put(gem(.021,s.crest,{emissive:s.crest}),0,.079,width+.021));
    }
    if(s.regalia==='priest'){
      head.add(sculpt(IVORY,'cloth',[[.09,.118,.118],[.17,.136,.11],[.23,.094,.09],[.313,.01,.023]]));
      head.add(put(cyl(.139,.13,.025,BRASS,16,{tex:'gold'}),0,.156,0));
      head.add(put(gem(.03,0x2c86cf),0,.183,.117));
    }
    if(s.regalia==='mage'){
      head.add(sweep(hc,'cloth',[[0,.08,0],[0,.18,0],[.012,.276,-.04],[.077,.349,-.083]],.122,.004));
      head.add(put(gem(.023,BRASS),.079,.351,-.081));
    }
    if(s.regalia==='skeleton'){
      head.add(sculpt(STEEL,'metal',[[.05,.15,.148],[.071,.119,.12],[.149,.086,.083],[.18,.008,.008]]));
      head.add(put(cyl(.123,.126,.015,BRASS,16,{tex:'gold'}),0,.075));
    }
    if(s.regalia==='gremlin')for(const side of sides){
      head.add(put(cyl(.053,.05,.041,BRASS,12,{tex:'gold'}),side*.054,.023,.109,Math.PI/2));
      head.add(put(cyl(.038,.038,.042,0x169aa9,12,{tex:'metal'}),side*.054,.023,.114,Math.PI/2));
    }
    if(s.regalia==='sprite'||s.regalia==='druid'||tree)for(let j=-3;j<=3;j++){
      const a=.42*j;
      head.add(plume(j%2?0xd5e87e:0x4b983c,[.083*Math.sin(a),.074,.082*Math.cos(a)],
        [.21*Math.sin(a),.212+.051*Math.cos(a*4),.12*Math.cos(a)],.043,.13));
      head.add(put(gem(.024,j%2?hc:0xffd773),.117*Math.sin(a),.09,.113*Math.cos(a)));
    }
    if(s.regalia==='archer'||s.regalia==='longbow'){
      for(let j=-1;j<=1;j++){
        const x=-.15+j*.03;
        chest.add(put(cyl(.008,.008,.38,WOOD,6),x,.391,-.145,0,0,.23));
        chest.add(plume(j?BRASS:IVORY,[x-.023,.493,-.145],[x-.061,.621,-.145],.023,.14));
      }
      head.add(plume(s.crest,[-.105,.064,-.022],[-.149,.226,-.14],.032,.14));
    }
    if(s.regalia==='vampire')for(const side of sides)
      chest.add(oval(0x9a1234,'cloth',side*.104,.439,-.098,.088,.18,.041,0,-.46*side));
    if(s.regalia==='ghost'||s.regalia==='djinn')for(let j=0;j<2;j++)
      chest.add(sweep(s.crest,'plain',Array.from({length:17},(_,i)=>{
        const a=i*.26+j*Math.PI;
        return [.262*Math.cos(a),-.31+i*.015,.204*Math.sin(a)] as Point;
      }),.004,.012));
  }

  if (stone) {
    head.add(
      sculpt(
        s.skin,
        'crag',
        [
          [-0.095, 0.063, 0.066],
          [0, 0.098, 0.106],
          [0.108, 0.087, 0.095],
        ],
        7,
      ),
    );
  } else if (s.head !== 'helmet') {
    head.add(sculptFace(s, slender));
  }
  if (s.head === 'helmet') {
    head.add(
      sculpt(hc, 'metal', [
        [0.024, 0.119, 0.139],
        [0.076, 0.117, 0.13],
        [0.122, 0.082, 0.1],
        [0.15, 0.027, 0.04],
      ]),
    );
    head.add(
      sculpt(DARK, 'plain', [
        [-0.055, 0.105, 0.122, 0.009],
        [0.028, 0.113, 0.137],
      ]),
    );
    head.add(
      sculpt(armor, 'metal', [
        [-0.105, 0.069, 0.079, 0.038],
        [-0.066, 0.111, 0.114, 0.029],
        [-0.012, 0.116, 0.138, 0.011],
      ]),
    );
    head.add(
      sculpt(trim, 'gold', [
        [0.025, 0.122, 0.145],
        [0.042, 0.124, 0.143],
      ]),
    );
    head.add(
      sweep(
        trim,
        'gold',
        [
          [0, 0.14, -0.046],
          [0, 0.137, 0.064],
          [0, 0.047, 0.146],
          [0, -0.084, 0.14],
        ],
        0.019,
        0.009,
      ),
    );
    for (const side of sides) {
      head.add(oval(trim, 'gold', 0.113 * side, 0.009, 0, 0.021, 0.044, 0.041));
      for (let n = 1; n <= 3; n++)
        head.add(
          put(box(0.007, 0.039, 0.009, DARK, { tex: 'plain' }), side * n * 0.021, -0.044, 0.149 - n * n * 0.0026, 0.23),
        );
    }
    const plume = s.ornate ? s.body : 0x9e2837;
    head.add(put(cyl(0.03, 0.039, 0.043, trim, 12, { tex: 'gold' }), 0, 0.155, 0));
    for (const side of sides) {
      head.add(
        sweep(
          trim,
          'gold',
          [
            [side * 0.008, 0.059, 0.132],
            [side * 0.063, 0.079, 0.114],
            [side * 0.104, 0.066, 0.055],
            [side * 0.113, 0.026, 0.007],
          ],
          0.006,
          0.004,
        ),
      );
      head.add(
        sweep(
          0x47505e,
          'metal',
          [
            [0, -0.012, 0.15],
            [side * 0.058, 0.001, 0.129],
            [side * 0.108, 0.009, 0.043],
          ],
          0.005,
          0.007,
        ),
      );
      for (let j = 0; j < 3; j++) {
        const t = (j + 1) * 0.31;
        head.add(put(gem(0.006, IVORY, { tex: 'gold' }), side * 0.123 * Math.sin(t), 0.034, 0.143 * Math.cos(t)));
      }
      if (s.ornate)
        for (let i = 0; i < 3; i++)
          head.add(
            sweep(
              trim,
              'gold',
              [
                [side * 0.101, 0.014, -0.007],
                [side * 0.134, 0.092 - 0.016 * i, -0.03],
                [side * (0.161 - i * 0.009), 0.182 - i * 0.039, -0.072 - i * 0.021],
              ],
              0.018,
            ),
          );
    }
    for (let i = -3; i <= 3; i++) {
      const x = i * 0.014;
      head.add(
        sweep(
          i % 2 ? plume : s.ornate ? 0x4869c3 : 0xcd3d3d,
          'feather',
          [
            [0, 0.156, 0],
            [x * 0.6, 0.246, 0.011],
            [x, 0.281 - 0.006 * i, -0.094],
            [x * 1.38, 0.226 + 0.016 * i, -0.198],
            [x * 1.2, 0.142 + 0.02 * i, -0.243],
          ],
          0.022,
        ),
      );
    }
  } else {
    const eye = s.glowEyes ?? (demon ? 0xffae29 : undefined);
    if (imp || (demon && bulk > 1.3)) {
      for (const side of sides) {
        head.add(
          sweep(
            s.skin,
            'skin',
            [
              [side * 0.075, 0.004, 0.003],
              [side * 0.149, 0.032, -0.02],
              [side * 0.206, 0.097, -0.056],
            ],
            0.037,
          ),
        );
        head.add(
          sweep(
            0x772019,
            'skin',
            [
              [side * 0.094, 0.006, 0.028],
              [side * 0.135, 0.026, 0.007],
              [side * 0.188, 0.079, -0.04],
            ],
            0.013,
          ),
        );
      }
      head.add(oval(0x390d14, 'skin', 0, -0.061, 0.097, 0.064, 0.024, 0.019));
      head.add(oval(0x762022, 'skin', 0, -0.032, 0.104, 0.045, 0.022, 0.021));
      for (let j = -3; j <= 3; j++)
        head.add(put(cone(0.006, 0.02, IVORY, 6), j * 0.014, -0.058, 0.116 - j * j * 0.001, Math.PI));
    }
    const brow = stone ? s.body : demon ? 0x52202a : s.head === 'hair' ? 0x885633 : 0x57382c;
    const lips = slender ? 0xae5551 : stone ? 0x463e42 : 0x894138;
    const iris = eye ? DARK : s.heroId === 'elira' ? 0x44734b : s.head === 'hat' ? 0x69371a : 0x3a6479;
    for (const side of sides) {
      head.add(oval(s.skin, 'skin', side * 0.093, -0.009, -0.005, 0.016, 0.032, 0.021));
      if (stone) head.add(oval(s.body, 'crag', side * 0.084, -0.018, 0.036, 0.029, 0.07, 0.049));
      if (stone) {
        const glow = eye ?? 0x66e0ff;
        const socket = oval(glow, 'plain', side * 0.039, 0.006, 0.098, 0.022, 0.009, 0.007, 0, side * 0.23);
        socket.material = mat(glow, { emissive: glow });
        head.add(socket);
      } else addEye(head, side, eye, demon, iris);
      head.add(
        sweep(
          brow,
          stone ? 'crag' : 'fur',
          [
            [side * 0.012, 0.021, 0.105],
            [side * 0.032, 0.026, 0.103],
            [side * 0.051, 0.03, 0.092],
            [side * 0.069, 0.024, 0.07],
          ],
          slender ? 0.0037 : 0.006,
          0.0013,
        ),
      );
      head.add(oval(s.skin, stone ? 'crag' : 'skin', side * 0.011, -0.032, 0.109, 0.009, 0.006, 0.01));
      head.add(oval(0x582820, 'plain', side * 0.01, -0.0355, 0.115, 0.004, 0.0019, 0.003));
      head.add(
        sweep(
          lips,
          'skin',
          [
            [0, -0.057, 0.111],
            [side * 0.008, -0.055, 0.111],
            [side * 0.025, -0.059, 0.101],
          ],
          slender ? 0.0039 : 0.003,
          0.001,
        ),
      );
      if (slender) head.add(oval(trim, 'gold', side * 0.096, -0.05, 0.008, 0.007, 0.02, 0.007));
    }
    head.add(
      sculpt(
        s.skin,
        stone ? 'crag' : 'skin',
        [
          [-0.037, 0.007, 0.01, 0.111],
          [-0.032, 0.011, 0.015, 0.112],
          [-0.025, 0.01, 0.014, 0.113],
          [-0.011, 0.008, 0.013, 0.108],
          [0.012, 0.011, 0.009, 0.099],
          [0.026, 0.015, 0.006, 0.091],
        ],
        12,
      ),
    );
    head.add(oval(lips, 'skin', 0, -0.063, 0.108, 0.019, 0.0048, 0.004));
    head.add(
      sweep(
        0x4a1f27,
        'skin',
        [
          [-0.025, -0.059, 0.101],
          [0, -0.059, 0.114],
          [0.025, -0.059, 0.101],
        ],
        0.0015,
        0.0015,
      ),
    );
    if (stone || s.heroId === 'malzeth') {
      const mask = stone ? s.body : 0x423849;
      head.add(
        sculpt(
          mask,
          stone ? 'crag' : 'metal',
          [
            [-0.122, 0.056, 0.073, 0.034],
            [-0.087, 0.104, 0.103, 0.031],
            [-0.021, 0.105, 0.118, 0.013],
          ],
          8,
        ),
      );
      head.add(
        sculpt(
          mask,
          stone ? 'crag' : 'metal',
          [
            [0.025, 0.112, 0.114],
            [0.095, 0.111, 0.112],
            [0.136, 0.084, 0.088],
          ],
          8,
        ),
      );
      for (const side of sides)
        head.add(put(box(0.019, 0.091, 0.021, trim, { tex: 'metal' }), side * 0.052, -0.067, 0.112, 0.03, 0, side * 0.26));
      head.add(put(gem(0.024, eye ?? trim, { emissive: eye }), 0, 0.074, 0.117));
    }
    if (s.heroId === 'vorgath' || s.weapon === 'scythe' || (demon && bulk > 1.3)) {
      for (const side of sides) {
        head.add(
          sweep(
            IVORY,
            'plain',
            [
              [side * 0.044, -0.082, 0.079],
              [side * 0.049, -0.058, 0.115],
              [side * 0.047, -0.029, 0.128],
            ],
            0.013,
          ),
        );
        head.add(
          sweep(
            0x4d2122,
            'fur',
            [
              [side * 0.032, -0.086, 0.089],
              [side * 0.018, -0.117, 0.088],
              [0, -0.184, 0.109],
            ],
            0.026,
          ),
        );
      }
    }
    if (s.heroId === 'isolde' || s.heroId === 'nyssa' || s.heroId === 'xhara' || s.halo) {
      const jewel = s.heroId === 'xhara' ? 0xff52bb : s.heroId === 'nyssa' ? 0xffcd4b : 0x2da9db;
      for (const side of sides) {
        head.add(
          sweep(
            BRASS,
            'gold',
            [
              [0, 0.052, 0.105],
              [side * 0.062, 0.081, 0.092],
              [side * 0.11, 0.107, 0.032],
              [side * 0.142, 0.161, -0.007],
            ],
            0.009,
            0.002,
          ),
        );
        for (let j = 0; j < 3; j++)
          head.add(
            sweep(
              IVORY,
              'gold',
              [
                [side * (0.018 + j * 0.029), 0.061 + j * 0.011, 0.097 - j * 0.012],
                [side * (0.032 + j * 0.037), 0.117 + j * 0.012, 0.109 - j * 0.018],
                [side * (0.045 + j * 0.039), 0.14 + j * 0.014, 0.089 - j * 0.021],
              ],
              0.009,
            ),
          );
      }
      head.add(put(gem(0.021, jewel, { emissive: jewel }), 0, 0.06, 0.117));
    }
    if (s.head === 'hood') {
      // Fold a continuous cowl around an open face. The edge curves forward
      // at the brow, with a second fine embroidered line on the fold.
      const cowl = (u: number, v: number): Point => {
        const a = (u - 0.5) * Math.PI * 1.32;
        const w = 0.114 + 0.025 * Math.sin(v * Math.PI) + 0.004 * Math.cos(a * 7);
        return [
          w * Math.sin(a),
          0.011 + (0.13 + 0.023 * Math.sin(v * Math.PI)) * Math.cos(a) - 0.051 * v * v,
          0.098 - 0.211 * v - 0.028 * Math.sin(a) ** 2 + 0.009 * Math.sin(a * 5 + v * 2),
        ];
      };
      head.add(mesh(patch(32, 10, cowl), hc, { tex: 'cloth', double: true }));
      head.add(oval(hc, 'cloth', 0, 0.011, -0.081, 0.108, 0.137, 0.098));
      head.add(
        sculpt(
          hc,
          'cloth',
          [
            [-0.165, 0.164, 0.122],
            [-0.129, 0.137, 0.127],
            [-0.09, 0.113, 0.092, -0.026],
          ],
          28,
          0.064,
        ),
      );
      for (const v of [0, 0.081])
        head.add(
          sweep(
            v === 0 ? hc : trim,
            v === 0 ? 'cloth' : 'gold',
            Array.from({ length: 21 }, (_, i) => cowl(i / 20, v)),
            v === 0 ? 0.012 : 0.003,
            v === 0 ? 0.012 : 0.003,
          ),
        );
    } else if (s.head === 'hat') {
      head.add(
        sculpt(hc, 'cloth', [
          [0.058, 0.188, 0.191],
          [0.077, 0.188, 0.19],
          [0.089, 0.112, 0.116],
          [0.157, 0.088, 0.094],
          [0.17, 0.05, 0.066],
        ]),
      );
      head.add(put(cyl(0.107, 0.114, 0.021, boot, 16, { tex: 'leather' }), 0, 0.101, 0));
    } else if (demon) {
      const h = imp ? 0.115 : s.ornate ? (s.heroId === 'xhara' ? 0.306 : 0.232) : 0.2 * bulk;
      const spread = s.heroId === 'vorgath' || s.weapon === 'scythe' ? 0.238 : s.heroId === 'nyssa' ? 0.126 : 0.169;
      for (const side of sides) {
        head.add(
          sweep(
            0x452331,
            'leather',
            [
              [side * 0.066, 0.058, -0.01],
              [side * spread * 0.87, 0.108, -0.047],
              [side * spread, h * 0.8, -0.114],
              [side * (spread - 0.05), h, -0.092],
              [side * (spread - 0.061), h * 1.12, -0.026],
            ],
            0.053,
          ),
        );
        head.add(oval(trim, 'gold', side * 0.105, 0.079, -0.031, 0.038, 0.05, 0.05, 0, side * 0.45));
        if (s.ornate)
          head.add(
            sweep(
              hc,
              'gold',
              [
                [side * 0.034, 0.072, 0.056],
                [side * 0.048, 0.135, 0.043],
                [side * 0.044, h * 0.68, 0.026],
              ],
              0.024,
            ),
          );
      }
    }
    if (s.head === 'hair' || s.weapon === 'whip' || s.heroId === 'xhara') {
      const hair = s.heroId === 'xhara' ? 0x361337 : hc;
      const lowlight = s.heroId === 'xhara' ? 0x200e22 : s.weapon === 'whip' ? 0x8c2e20 : 0xa96e40;
      head.add(oval(hair, 'fur', 0, 0.071, -0.031, 0.105, 0.086, 0.129));
      for (const side of sides)
        for (let i = 0; i < 9; i++) {
          const z = 0.061 - i * 0.023;
          const curl = Math.sin(2 * i + side);
          head.add(
            sweep(
              i % 3 === 1 ? lowlight : hair,
              'fur',
              [
                [side * 0.009, 0.118, z],
                [side * 0.074, 0.108, z + 0.015],
                [side * 0.101, 0.039, z],
                [side * (0.101 + 0.009 * curl), -0.049, z - 0.019],
                [side * 0.129, -0.132, z - 0.068 + 0.031 * curl],
                [side * (0.119 + 0.029 * curl), -0.186, z - 0.067],
                [side * 0.135, -0.235 + curl * 0.043, z - 0.13],
              ],
              0.023,
            ),
          );
        }
    }
    if ((s.head === 'hat' || s.robe || s.heroId === 'marcus') && !['lich','ghost','gremlin'].includes(s.regalia??'')) {
      const beard = s.regalia === 'mage' ? IVORY : s.head === 'hat' ? 0x69402b : demon ? 0x8d787a : 0xbab1a2;
      for (let i = -5; i <= 5; i++) {
        const x = i * 0.013;
        head.add(
          sweep(
            beard,
            'fur',
            [
              [x, -0.079, 0.097 - Math.abs(x) * 0.35],
              [x, -0.11, 0.097 - Math.abs(x) * 0.44],
              [x * 0.5, s.head === 'hat' ? -0.134 : -0.238 + Math.abs(x), 0.126 - Math.abs(x)],
            ],
            0.015,
          ),
        );
      }
      for (const side of sides)
        head.add(
          sweep(
            beard,
            'fur',
            [
              [0, -0.046, 0.112],
              [side * 0.03, -0.053, 0.109],
              [side * 0.061, -0.071, 0.082],
            ],
            0.009,
            0.006,
          ),
        );
    }
    if (s.halo)
      head.add(
        put(
          mesh(
            geo('halo', () => new THREE.TorusGeometry(0.149, 0.012, 6, 32)),
            BRASS,
            { emissive: 0xffcc53 },
          ),
          0,
          0.215,
          0,
          Math.PI / 2,
        ),
      );
  }

  for (const side of sides) {
    const p = put(new THREE.Group(), side * (slender ? 0.191 : 0.205) * bulk, 0.355, 0);
    p.rotation.z = side * (stone ? 0.21 : demon ? 0.138 : 0.084);
    torso.add(p);
    parts[side > 0 ? 'armL' : 'armR'] = p;
    const arm = new THREE.Group();
    arm.scale.x = arm.scale.z = bulk;
    p.add(arm);
    arm.add(
      sculpt(
        plate ? 0x818188 : s.body,
        plate ? 'mail' : hide,
        [
          [-0.219, 0.043, 0.046, -0.023],
          [-0.194, 0.05, 0.052, -0.023],
          [-0.147, 0.055, 0.063, -0.017],
          [-0.092, 0.063, 0.062, -0.002],
          [-0.05, 0.071, 0.068],
          [0.004, 0.065, 0.071],
          [0.034, 0.051, 0.05],
        ],
        stone ? 7 : 16,
      ),
    );
    const elbow = put(new THREE.Group(), 0, -0.2, -0.018);
    const forearm = put(new THREE.Group(), 0, 0.2, 0.018);
    forearm.scale.copy(arm.scale);
    p.add(elbow);
    elbow.add(forearm);
    if (!mounted) parts[side > 0 ? 'elbowL' : 'elbowR'] = elbow;
    forearm.add(
      sculpt(
        armor,
        bootTex,
        [
          [-0.344, 0.039, 0.042, 0.059],
          [-0.316, 0.044, 0.047, 0.046],
          [-0.258, 0.059, 0.061, 0.012],
          [-0.226, 0.061, 0.054, -0.005],
          [-0.187, 0.046, 0.048, -0.027],
        ],
        stone ? 7 : 14,
      ),
    );
    forearm.add(put(cyl(0.047, 0.045, 0.017, trim, 12, { tex: 'gold' }), 0, -0.319, 0.051, -0.505));
    forearm.add(put(cyl(0.064, 0.065, 0.012, trim, 12, { tex: 'gold' }), 0, -0.228, -0.004, -0.505));
    addHand(forearm, side, s.skin, plate || stone ? armor : undefined, stone);
    if (demon || plate || stone || s.ornate) {
      addPauldron(arm, side, armor, trim, demon, stone, !!s.ornate);
    } else {
      arm.add(
        sculpt(
          s.body,
          'cloth',
          [
            [-0.116, 0.059, 0.059, -0.012],
            [-0.094, 0.071, 0.074, -0.008],
            [-0.04, 0.078, 0.076],
            [0.01, 0.07, 0.068],
            [0.038, 0.051, 0.051],
            [0.048, 0.029, 0.031],
          ],
          26,
          0.052,
        ),
      );
      arm.add(put(cyl(0.07, 0.066, 0.013, boot, 14, { tex: 'leather' }), 0, -0.1, -0.01));
    }
    const hand = put(new THREE.Group(), 0, -0.174, 0.088);
    elbow.add(hand);
    if (side < 0 && s.weapon && s.weapon !== 'bow') {
      if (!mounted) parts.grip = hand;
      if (mounted) hand.rotation.y = -0.45;
      addWeapon(hand, s);
    }
    if (side > 0 && s.weapon === 'bow' && s.crest) {
      const arc = new THREE.Group();
      hand.add(arc);
      parts.bow = arc;
      for (const d of sides) {
        arc.add(sweep(BRASS, 'gold', [[0,0,0],[0,-.046,d*.13],[0,-.028,d*.243],
          [0,.11,d*.36],[0,.123,d*.434]],.022,.009));
        arc.add(sweep(s.body, 'cloth', [[0,-.038,d*.09],[0,-.064,d*.174],[0,-.046,d*.244]],.017,.013));
        arc.add(put(gem(.023,s.crest),0,-.046,d*.122));
      }
      arc.add(put(box(.005,.005,.862,IVORY),0,.122,0));
    } else if (side > 0 && s.weapon === 'bow') {
      const bowMesh = mesh(
        geo('bow', () => new THREE.TorusGeometry(0.24, 0.016, 4, 10, Math.PI)),
        WOOD,
      );
      // Long axis along the hand's Z so the bow stands upright when the arm is raised.
      hand.add(put(bowMesh, 0, 0.24, 0, Math.PI, -Math.PI / 2, 0));
      hand.add(put(box(0.006, 0.006, 0.48, 0xe8e8e8), 0, 0.24, 0));
    }
    if (side > 0 && s.shield !== undefined) {
      const shield = put(new THREE.Group(), 0.097, -0.24, 0.125, 0.19, -0.39);
      const panel = (c: number, offset: number, scale: number) =>
        mesh(
          patch(10, 10, (u, v) => {
            const t = u * 2 - 1;
            return [
              offset + 0.065 * (1 - t * t),
              scale * (0.213 - v * 0.49 - 0.03 * t * t),
              scale * t * 0.184 * (1 - 0.92 * v ** 3),
            ];
          }),
          c,
          { tex: c === trim ? 'gold' : 'metal', double: true },
        );
      shield.add(panel(trim, 0, 1), panel(s.shield, 0.007, 0.9));
      shield.add(oval(trim, 'gold', 0.082, 0.025, 0, 0.031, 0.06, 0.06));
      for (const d of sides)
        shield.add(
          sweep(
            IVORY,
            'gold',
            [
              [0.072, -0.185, 0],
              [0.078, 0.026, 0],
              [0.055, 0.119, d * 0.107],
            ],
            0.007,
            0.02,
          ),
        );
      elbow.add(shield);
      shield.position.sub(elbow.position);
    }
  }
  if (s.head === 'antlers' || tree) {
    const wood = tree ? s.body : 0xc3905b;
    for (const side of sides) {
      head.add(sweep(wood, 'bark', [[side*.06,.05,0],[side*.16,.14,-.04],[side*.22,.26,-.07],
        [side*.20,.39,-.1]], tree ? .072 : .034));
      for (let i = 0; i < 3; i++) {
        const x = side * (.29 + .065 * Math.sin(i * 3 + side)), y = .19 + i * .092;
        head.add(sweep(wood, 'bark', [[side*(.14+.026*i),y-.085,-.04],[x,y,-.03],[x,y+.095,.015]], tree ? .045 : .022));
        if (tree) {
          head.add(oval(i === 1 ? hc : 0x7e932f, 'bark', x,y+.08,-.06,.14,.095,.17,0,side*.35));
          for (let j=0; j<5; j++) head.add(plume(j%2 ? 0xd6b637 : hc, [x,y+.08,-.01],
            [x+.17*Math.cos(j),y+.06+.12*Math.sin(j),.16],.052,.08));
        }
      }
    }
  }
  if (s.head === 'skull') {
    head.scale.setScalar(1.08);
    for (const side of sides) {
      head.add(oval(0x221f28,'plain',side*.046,.014,.092,.046,.042,.034),
        put(gem(.017, s.glowEyes ?? 0x76ffde),side*.046,.014,.126));
      for (let i=0; i<4; i++) {
        const y = .19 + i*.047;
        torso.add(sweep(s.skin,'plain',[[0,y,.14],[side*.092,y+.02,.112],[side*.125,y+.025,0]],.014,.01));
      }
    }
    for (let i=-3; i<=3; i++) head.add(put(box(.014,.039,.023,s.skin),i*.015,-.071,.119-.002*i*i));
  }
  if (s.head === 'turban') {
    for (let i=0; i<4; i++) head.add(oval(i===1 ? BRASS : IVORY, i===1 ? 'gold' : 'cloth',
      0,.078+i*.029,-.005,.148-i*.009,.061,.15-i*.008,0,i%2 ? -.21 : .18));
    head.add(put(gem(.038,0x24cbf6),0,.117,.146));
  }
  if (s.wings) addWings(torso, s.wings, parts, 0.076, 0.302, -0.105);
  if (s.tail)
    g.add(
      sweep(
        s.skin,
        'scale',
        [
          [0, 0.48, -0.067],
          [0.035, 0.31, -0.306],
          [0.19, 0.22, -0.451],
          [0.32, 0.33, -0.503],
          [0.29, 0.45, -0.535],
        ],
        0.043,
      ),
    );
  // Preserve rig height and a broad stance on mounts while giving the
  // standing models a longer silhouette than the stocky stone constructs.
  const width = stone ? 1 : mounted ? 0.965 : imp ? 0.8 : demon ? 0.94 : 0.88;
  g.scale.set(width * s.scale, s.scale, (stone ? 1 : 0.95) * s.scale);
  return g;
}

// Cross-sections along the spine. The centerline can arch independently of
// the girth, so the abdomen tucks up between rib cage and haunches.
type BeastSection = [z: number, y: number, width: number, depth: number];
function spine(c: number, tex: TexKind, profile: BeastSection[], facets = 16) {
  const shape = sculpt(
    c,
    tex,
    profile.map(([z, y, w, h]) => [z, w, h, -y]),
    facets,
  );
  shape.rotation.x = Math.PI / 2;
  return coat(shape, (u, v) => 0.84 - 0.24 * Math.cos(Math.PI * 2 * u) - 0.18 * Math.cos(Math.PI * 2 * v));
}

function beastLeg(s: QuadSpec, front: boolean, side: number, h: number) {
  const p = new THREE.Group();
  const horse = s.head === 'horse',
    wolf = s.head === 'wolf' || s.head === 'tiger',
    dragon = s.head === 'dragon',
    talon = s.head === 'eagle' && front;
  const hide = dragon ? 'scale' : talon ? 'feather' : 'fur';
  const color = talon ? 0xe4ce9d : s.body;
  // Forward elbow and rear hock point in opposite directions. A staggered
  // stance keeps the hooves visible when viewed in profile.
  const step = side * (front ? 0.063 : -0.061);
  const k = front ? 0.014 : -0.102,
    ankle = (front ? -0.012 : -0.053) + step;
  const bulk = dragon ? 1.35 : wolf ? 0.86 : 1;
  const leg = sculpt(
    color,
    hide,
    [
      [-h * 0.64, 0.037, 0.043, k + step * 0.44],
      [-h * 0.55, 0.043, 0.056, k + step * 0.28],
      [-h * 0.47, 0.048, 0.053, k + step * 0.23],
      [-h * 0.295, 0.063, 0.092, front ? -0.044 : 0.019],
      [-h * 0.17, 0.073, 0.123, front ? -0.041 : 0.049],
      [0.012, 0.092, 0.138, front ? -0.012 : 0.021],
      [0.091, 0.091, 0.143],
      [0.154, 0.072, 0.123, front ? -0.023 : 0.009],
      [0.217, 0.029, 0.056, front ? -0.061 : 0.018],
    ],
    14,
  );
  leg.scale.x = bulk;
  leg.scale.z = wolf ? 0.88 : 1;
  p.add(coat(leg, (u, v) => 0.71 + 0.23 * Math.sin(v * Math.PI) + 0.15 * Math.cos((u + 0.14) * 4 * Math.PI)));
  const shin = sculpt(
    talon ? 0xc99242 : s.body,
    dragon || talon ? 'scale' : 'fur',
    [
      [-h + 0.034, 0.042, 0.044, ankle + 0.032],
      [-h + 0.078, 0.034, 0.038, ankle + 0.014],
      [-h * 0.787, 0.04, 0.046, ankle],
      [-h * 0.722, 0.03, 0.033, lerp(ankle, k, 0.37)],
      [-h * 0.587, 0.032, 0.041, k + step * 0.4],
      [-h * 0.517, 0.042, 0.043, k + step * 0.29],
    ],
    12,
  );
  shin.scale.x = bulk;
  p.add(coat(shin, (_, v) => 0.42 + 0.6 * v));
  if (horse) {
    p.add(
      sculpt(
        0x382927,
        'leather',
        [
          [-h, 0.057, 0.073, ankle + 0.052],
          [-h + 0.012, 0.059, 0.074, ankle + 0.051],
          [-h + 0.053, 0.049, 0.055, ankle + 0.031],
          [-h + 0.066, 0.042, 0.048, ankle + 0.024],
        ],
        14,
      ),
    );
    if (s.armor !== undefined || s.flameMane) {
      const trim = s.flameMane ? 0xde722c : BRASS;
      const steel = s.flameMane ? 0x543543 : 0x7d899b;
      p.add(
        sculpt(
          steel,
          'metal',
          [
            [-0.444, 0.043, 0.047, ankle],
            [-0.411, 0.036, 0.039, lerp(ankle, k, 0.37)],
            [-0.323, 0.041, 0.045, k + step * 0.35],
            [-0.297, 0.049, 0.055, k + step * 0.3],
          ],
          12,
        ),
      );
      for (const [y, z, r] of [
        [-0.438, ankle, 0.046],
        [-0.308, k + step * 0.32, 0.052],
      ])
        p.add(put(cyl(r, r, 0.015, trim, 12, { tex: 'gold' }), 0, y, z));
      p.add(put(gem(0.027, trim, { tex: 'gold' }), 0, -0.316, k + 0.055 + step * 0.32));
    }
  } else if (talon || dragon) {
    const scale = talon ? 0xe1ad53 : 0x54455f;
    for (let j = -1; j <= 1; j++) {
      const z = ankle + 0.118 - 0.027 * Math.abs(j);
      p.add(
        sweep(
          scale,
          'scale',
          [
            [0, -h + 0.068, ankle + 0.023],
            [j * 0.035, -h + 0.035, ankle + 0.06],
            [j * 0.052, -h + 0.033, z],
          ],
          0.032,
          0.019,
        ),
      );
      p.add(
        sweep(
          talon ? 0x453225 : IVORY,
          'plain',
          [
            [j * 0.052, -h + 0.033, z],
            [j * 0.062, -h + 0.026, z + 0.048],
            [j * 0.065, -h + 0.002, z + 0.069],
          ],
          0.018,
        ),
      );
    }
    p.add(
      sweep(
        0x4d3730,
        'leather',
        [
          [0, -h + 0.063, ankle + 0.018],
          [0, -h + 0.041, ankle - 0.037],
          [0, -h + 0.009, ankle - 0.06],
        ],
        0.021,
      ),
    );
  } else {
    const paw = s.head === 'tiger' ? s.body : s.glowEyes ? 0x42232a : wolf ? 0xb5b2a9 : 0xc99646;
    p.add(oval(paw, 'fur', 0, -h + 0.04, ankle + 0.04, 0.057, 0.041, 0.069));
    for (let j = -1; j <= 1; j++) {
      const z = ankle + 0.085 - 0.009 * Math.abs(j);
      p.add(oval(paw, 'fur', j * 0.038, -h + 0.027, z, 0.026, 0.027, 0.04));
      p.add(
        sweep(
          0x423128,
          'plain',
          [
            [j * 0.038, -h + 0.026, z + 0.023],
            [j * 0.042, -h + 0.02, z + 0.044],
            [j * 0.042, -h + 0.004, z + 0.06],
          ],
          0.01,
        ),
      );
    }
  }
  // Preserve the sculpted lower leg, hoof and trimmings as a single joint.
  const hock = put(new THREE.Group(), 0, -h * 0.56, k + step * 0.32);
  for (const piece of p.children.slice(1)) {
    piece.position.sub(hock.position);
    hock.add(piece);
  }
  p.add(hock);
  return { leg: p, hock };
}

function horseBarding(body: THREE.Group, s: QuadSpec, clothColor: number) {
  const trim = s.flameMane ? 0xd18955 : BRASS,
    leather = 0x533023;
  body.add(oval(0x764634, 'leather', 0, 0.358, -0.042, 0.199, 0.057, 0.219));
  // Hang the blanket from the back all the way over the hindquarters.
  for (const side of sides) {
    const cloth = (u: number, v: number, lift = 0): Point => {
      const ripple = 0.011 * Math.cos(u * 31 + v * 1.9) * (0.25 + v);
      return [
        side * (0.081 + 0.15 * Math.sin(Math.min(1, v * 1.9) * 1.47) + ripple + lift),
        0.363 - v * (0.318 + 0.13 * Math.sin(Math.PI * u) + 0.012 * Math.cos(u * 25)),
        -0.359 + u * 0.533 - 0.043 * v,
      ];
    };
    body.add(
      coat(
        mesh(patch(32, 12, cloth), clothColor, { tex: 'cloth', double: true }),
        (u, v) => 0.87 + 0.18 * Math.sin(31 * u + v * 2) + 0.14 * v,
      ),
    );
    for (const v of [0.84, 0.93, 0.99]) {
      const line = Array.from({ length: 17 }, (_, i) => cloth(i / 16, v, 0.004));
      body.add(sweep(trim, 'gold', line, v === 0.84 ? 0.005 : 0.009, 0.006));
    }
    // The embroidered sunburst follows the folds instead of floating over them.
    body.add(
      mesh(
        patch(32, 2, (u, v) => {
          const a = u * Math.PI * 2,
            r = 0.45 + v * (0.3 + 0.25 * Math.cos(8 * a));
          return cloth(0.277 + 0.137 * r * Math.sin(a), 0.589 + 0.204 * r * Math.cos(a), 0.008);
        }),
        trim,
        { tex: 'gold', double: true },
      ),
    );
    const [cx, cy, cz] = cloth(0.277, 0.589, 0.012);
    body.add(put(gem(0.039, IVORY, { tex: 'gold' }), cx, cy, cz));
    const strap: Point[] = [
      [side * 0.157, 0.328, 0.174],
      [side * 0.214, 0.223, 0.244],
      [side * 0.182, 0.162, 0.378],
      [side * 0.121, 0.153, 0.445],
      [0, 0.135, 0.484],
    ];
    body.add(sweep(leather, 'leather', strap, 0.032, 0.024));
    body.add(
      sweep(
        trim,
        'gold',
        strap.map(([x, y, z]): Point => [x + side * 0.016, y + 0.017, z + 0.014]),
        0.006,
        0.006,
      ),
    );
    for (const [x, y, z] of strap.slice(0, 3)) body.add(put(gem(0.021, trim, { tex: 'gold' }), x + side * 0.027, y, z));
  }
  body.add(oval(trim, 'gold', 0, 0.136, 0.501, 0.068, 0.058, 0.022));
  body.add(put(gem(0.044, clothColor, { tex: 'metal' }), 0, 0.139, 0.524));
}

function buildQuad(s: QuadSpec, parts: Parts): THREE.Group {
  const g = new THREE.Group();
  const horse = s.head === 'horse',
    wolf = s.head === 'wolf' || s.head === 'tiger',
    dragon = s.head === 'dragon';
  const legH = horse ? 0.5 : wolf ? 0.31 : 0.38,
    bl = dragon ? 1.05 : wolf ? 0.7 : 0.85,
    bw = dragon ? 0.42 : 0.32,
    bh = wolf ? 0.28 : 0.34;
  const accent = s.accent ?? s.body;
  const hide: TexKind = dragon ? 'scale' : 'fur';
  const body = put(new THREE.Group(), 0, legH, 0);
  g.add(body);
  parts.torso = body;
  const barrel = spine(
    s.body,
    hide,
    [
      [-0.539, 0.161, 0.058, 0.083],
      [-0.483, 0.17, 0.148, 0.159],
      [-0.351, 0.163, 0.19, 0.204],
      [-0.213, 0.165, 0.181, 0.184],
      [-0.104, wolf ? 0.201 : 0.173, 0.153, wolf ? 0.132 : 0.166],
      [0.094, 0.165, 0.183, 0.194],
      [0.243, 0.156, 0.19, 0.209],
      [0.372, 0.154, 0.176, 0.195],
      [0.459, 0.174, 0.12, 0.127],
      [0.512, 0.199, 0.045, 0.076],
    ],
    22,
  );
  barrel.scale.set(bw / 0.32, bh / 0.34, bl);
  body.add(barrel);
  if (s.head === 'tiger') {
    for (let i=-3; i<=3; i++) for (const side of sides) {
      const z = i*.079;
      body.add(sweep(accent,'fur',[[0,.286,z],[side*.114,.26,z+.012],[side*.181,.18,z-.026],
        [side*.167,.077,z-.045]],.021));
    }
  }
  if (dragon)
    for (let i = 0; i < 9; i++) {
      const z = -0.453 + i * 0.103;
      body.add(
        sweep(
          i % 2 ? accent : s.body,
          'scale',
          [
            [0, 0.316, z],
            [0, 0.409, z - 0.032],
            [0, 0.471 + 0.018 * Math.sin(i), z - 0.101],
          ],
          0.038,
        ),
      );
    }
  if (s.armor !== undefined && (horse || !s.crest)) horseBarding(body, s, s.armor);
  if (s.crest && !horse) {
    for (const side of sides) {
      for(let i=0;i<3;i++){
        const x=side*(bw*.53+i*.007), y=bh*(.73-.155*i), z=bl*.26;
        body.add(oval(s.armor??BRASS,'metal',x,y,z,.064,.074,.145-i*.021,-.27));
        body.add(oval(BRASS,'gold',x,y-.03,z,.064,.055,.14-i*.021,-.27));
        body.add(put(gem(.024,s.crest),x+side*.062,y,z+.024));
      }
    }
  }
  for (const sx of sides)
    for (const sz of sides) {
      const { leg: p, hock } = beastLeg(s, sz > 0, sx, legH + 0.07);
      p.position.set(sx * bw * 0.347, legH + 0.07, sz * bl * 0.309);
      g.add(p);
      const limb = (sz > 0 ? 'F' : 'B') + (sx > 0 ? 'L' : 'R');
      parts['leg' + limb] = p;
      parts['hock' + limb] = hock;
    }
  const neck = put(new THREE.Group(), 0, bh * 0.72, bl * 0.365);
  body.add(neck);
  parts.head = neck;
  function eyes(y: number, z: number, dx: number) {
    if(s.crest) {
      const inset=dragon?.044:.02;
      for (const side of sides) {
        neck.add(sweep(BRASS,'gold',[[0,y+.041,z+inset],[side*dx,y+.056,z],[side*dx*1.18,y+.082,z-.112]],.016,.011));
        neck.add(put(cone(.027,.143,BRASS,6,{tex:'gold'}),side*dx*.74,y+.108,z-.035,-.44,0,-side*.46));
      }
      neck.add(put(gem(.036,s.crest,{emissive:s.crest}),0,y+.045,z+inset+.013));
    }
    const size = horse ? 0.76 : dragon ? 1.21 : 1;
    const irisColor = s.glowEyes ?? (horse ? 0x6f4533 : 0xe4a042);
    for (const side of sides) {
      const x = side * dx;
      neck.add(oval(0x231b20, 'plain', x, y, z, 0.014 * size, 0.022 * size, 0.036 * size, wolf || dragon ? 0.28 : 0));
      const iris = oval(
        irisColor,
        'plain',
        x + side * 0.009 * size,
        y,
        z + 0.006 * size,
        0.009 * size,
        0.016 * size,
        0.019 * size,
      );
      if (s.glowEyes) iris.material = mat(irisColor, { emissive: irisColor });
      neck.add(iris);
      neck.add(
        oval(
          0x1d1412,
          'plain',
          x + side * 0.018 * size,
          y,
          z + 0.009 * size,
          0.004 * size,
          0.011 * size,
          (dragon ? 0.003 : 0.008) * size,
        ),
      );
      neck.add(
        oval(
          IVORY,
          'plain',
          x + side * 0.021 * size,
          y + 0.009 * size,
          z + 0.014 * size,
          0.003 * size,
          0.004 * size,
          0.005 * size,
        ),
      );
    }
  }
  if (horse) {
    const nightmare = s.flameMane,
      trim = nightmare ? 0xf69446 : BRASS;
    const mane = s.rider?.heroId === 'elira' ? 0x53332a : nightmare ? 0x69252a : 0x958678;
    neck.add(
      coat(
        sculpt(
          s.body,
          'fur',
          [
            [-0.16, 0.129, 0.119, -0.059],
            [-0.026, 0.142, 0.155, -0.006],
            [0.094, 0.133, 0.15, 0.033],
            [0.199, 0.114, 0.151, 0.099],
            [0.304, 0.09, 0.123, 0.128],
            [0.388, 0.078, 0.1, 0.171],
            [0.439, 0.058, 0.081, 0.211],
            [0.468, 0.034, 0.052, 0.236],
          ],
          20,
        ),
        (u, v) => 0.78 + 0.24 * v + 0.11 * Math.sin(4 * u * Math.PI),
      ),
    );
    // The jowl bulges below the eye, then narrows to the bridge of the nose.
    neck.add(
      spine(
        s.body,
        hide,
        [
          [0.145, 0.373, 0.034, 0.052],
          [0.201, 0.366, 0.077, 0.098],
          [0.253, 0.36, 0.093, 0.111],
          [0.297, 0.348, 0.096, 0.112],
          [0.344, 0.336, 0.089, 0.095],
          [0.365, 0.322, 0.076, 0.082],
          [0.412, 0.272, 0.062, 0.081],
          [0.447, 0.234, 0.058, 0.061],
          [0.473, 0.223, 0.041, 0.039],
        ],
        20,
      ),
    );
    neck.add(
      spine(nightmare ? 0x492c34 : 0x8e7c72, 'skin', [
        [0.39, 0.217, 0.053, 0.042],
        [0.435, 0.205, 0.069, 0.053],
        [0.482, 0.193, 0.063, 0.044],
        [0.508, 0.192, 0.034, 0.023],
      ]),
    );
    eyes(0.376, 0.334, 0.082);
    for (const side of sides) {
      neck.add(oval(0x271c1c, 'plain', side * 0.047, 0.213, 0.482, 0.012, 0.016, 0.021, -0.31));
      neck.add(
        sweep(
          0x452c25,
          'plain',
          [
            [side * 0.059, 0.18, 0.431],
            [side * 0.057, 0.175, 0.469],
            [0, 0.176, 0.504],
          ],
          0.005,
          0.003,
        ),
      );
      neck.add(
        sweep(
          s.body,
          hide,
          [
            [side * 0.08, 0.339, 0.182],
            [side * 0.122, 0.175, 0.059],
            [side * 0.131, 0.107, -0.074],
          ],
          0.016,
        ),
      );
      neck.add(
        sculpt(
          s.body,
          hide,
          [
            [0.426, 0.027, 0.026, 0.224, side * 0.051],
            [0.481, 0.03, 0.026, 0.21, side * 0.064],
            [0.535, 0.018, 0.018, 0.214, side * 0.078],
            [0.57, 0.002, 0.003, 0.232, side * 0.086],
          ],
          10,
        ),
      );
      neck.add(
        plume(nightmare ? 0x92392a : 0x92736a, [side * 0.066, 0.471, 0.238], [side * 0.084, 0.553, 0.236], 0.018, 0.05),
      );
      if (nightmare) {
        neck.add(
          sweep(
            0x552d32,
            'scale',
            [
              [side * 0.052, 0.429, 0.267],
              [side * 0.102, 0.524, 0.196],
              [side * 0.103, 0.567, 0.074],
            ],
            0.03,
          ),
        );
        neck.add(
          sweep(
            0xff7a20,
            'scale',
            [
              [side * 0.095, 0.363, 0.317],
              [side * 0.094, 0.334, 0.274],
              [side * 0.071, 0.314, 0.247],
            ],
            0.005,
            0.001,
            true,
          ),
        );
      }
      if (s.rider) {
        neck.add(
          sweep(
            0x553729,
            'leather',
            [
              [side * 0.061, 0.441, 0.216],
              [side * 0.102, 0.35, 0.275],
              [side * 0.09, 0.292, 0.356],
              [side * 0.073, 0.237, 0.419],
              [0, 0.263, 0.475],
            ],
            0.014,
            0.012,
          ),
        );
        neck.add(
          sweep(
            trim,
            'gold',
            [
              [side * 0.082, 0.414, 0.244],
              [side * 0.089, 0.416, 0.322],
              [0, 0.414, 0.369],
            ],
            0.01,
            0.009,
          ),
        );
        neck.add(oval(trim, 'gold', side * 0.08, 0.245, 0.415, 0.012, 0.028, 0.028));
        neck.add(
          sweep(
            0x4d2e22,
            'leather',
            [
              [side * 0.078, 0.245, 0.419],
              [side * 0.15, 0.133, 0.118],
              [side * 0.189, 0.234, -0.209],
            ],
            0.009,
            0.007,
          ),
        );
        neck.add(oval(trim, 'gold', side * 0.105, 0.336, 0.294, 0.012, 0.032, 0.033));
      }
    }
    if (s.rider) {
      // A bowed forehead plate following the slope of the horse's face.
      const chamfron = (u: number, v: number): Point => {
        const t = u * 2 - 1,
          width = 0.039 + 0.045 * v + 0.006 * Math.cos(7 * v);
        return [
          t * width,
          0.234 + 0.211 * v + 0.029 * t * t,
          0.491 - 0.148 * v - 0.032 * t * t + 0.016 * Math.sin(Math.PI * v),
        ];
      };
      neck.add(mesh(patch(10, 10, chamfron), nightmare ? 0x504152 : 0xa9b5c5, { tex: 'metal', double: true }));
      for (const u of [0, 0.5, 1])
        neck.add(
          sweep(
            trim,
            'gold',
            [0, 0.25, 0.5, 0.75, 1].map((v) => chamfron(u, v)),
            0.006,
            0.008,
          ),
        );
      neck.add(put(gem(0.033, trim, { tex: 'gold' }), 0, 0.401, 0.392));
      neck.add(put(gem(0.021, s.armor ?? accent, { tex: 'metal' }), 0, 0.399, 0.413));
    } else if (!nightmare)
      neck.add(
        sweep(
          IVORY,
          'fur',
          [
            [0, 0.434, 0.321],
            [0, 0.367, 0.395],
            [0, 0.238, 0.471],
          ],
          0.022,
          0.009,
        ),
      );
    for (let i = 0; i < 23; i++) {
      const t = i / 22,
        x = 0.039 * Math.sin(i * 4),
        z = -0.103 + 0.286 * t * t,
        y = 0.096 + 0.352 * t;
      const col = nightmare ? (i % 2 ? 0xff5a0d : 0xffad26) : i % 2 ? mane : accent;
      const lift = nightmare ? 0.11 + 0.057 * Math.sin(i * 8) : 0.025;
      neck.add(
        coat(
          sweep(
            col,
            'fur',
            [
              [0, y, z + 0.033],
              [x, y + 0.054, z - 0.048],
              [x * 1.27, y + lift, z - 0.096],
              [x * 1.56, y + lift - (nightmare ? -0.028 : 0.136), z - 0.158 + 0.038 * Math.sin(i)],
            ],
            nightmare ? 0.026 : 0.034,
            0.001,
            nightmare,
          ),
          (_, v) => 0.61 + 0.63 * v,
        ),
      );
    }
  } else if (wolf) {
    const fiend = s.head === 'wolf' && !!s.glowEyes;
    if (s.head === 'tiger') neck.scale.set(1.4,1.15,.83);
    const ruff = fiend ? 0x732e23 : 0xcac5b6;
    neck.add(
      spine(
        s.body,
        'fur',
        [
          [-0.176, -0.02, 0.096, 0.127],
          [-0.073, 0.007, 0.136, 0.166],
          [0.027, 0.042, 0.156, 0.161],
          [0.11, 0.076, 0.138, 0.144],
          [0.22, 0.101, 0.124, 0.123],
          [0.279, 0.099, 0.104, 0.093],
          [0.322, 0.083, 0.073, 0.055],
          [0.418, 0.074, 0.056, 0.039],
        ],
        20,
      ),
    );
    neck.add(
      spine(ruff, 'fur', [
        [0.194, 0.027, 0.069, 0.063],
        [0.274, 0.006, 0.071, 0.044],
        [0.354, -0.009, 0.055, 0.029],
        [0.413, -0.007, 0.044, 0.021],
      ]),
    );
    neck.add(
      spine(0x391c1d, 'plain', [
        [0.238, 0.034, 0.061, 0.019],
        [0.331, 0.028, 0.071, 0.03],
        [0.412, 0.029, 0.049, 0.023],
      ]),
    );
    neck.add(
      spine(
        0x231b20,
        'skin',
        [
          [0.385, 0.078, 0.045, 0.031],
          [0.418, 0.078, 0.061, 0.037],
          [0.448, 0.079, 0.043, 0.028],
        ],
        10,
      ),
    );
    eyes(0.132, 0.283, 0.094);
    for (const side of sides) {
      neck.add(oval(0x100d12, 'plain', side * 0.024, 0.086, 0.445, 0.013, 0.009, 0.007));
      neck.add(
        sweep(
          accent,
          'fur',
          [
            [side * 0.061, 0.145, 0.311],
            [side * 0.098, 0.155, 0.275],
            [side * 0.117, 0.183, 0.203],
          ],
          0.014,
          0.023,
        ),
      );
      neck.add(
        sculpt(
          accent,
          hide,
          [
            [0.159, 0.053, 0.057, 0.16, side * 0.068],
            [0.212, 0.055, 0.041, 0.153, side * 0.086],
            [0.277, 0.024, 0.021, 0.128, side * 0.111],
            [0.318, 0.003, 0.004, 0.118, side * 0.131],
          ],
          10,
        ),
      );
      neck.add(plume(ruff, [side * 0.081, 0.211, 0.195], [side * 0.124, 0.301, 0.129], 0.033, 0));
      for (let i = 0; i < 4; i++)
        neck.add(
          put(
            cone(i === 0 ? 0.012 : 0.007, i === 0 ? 0.057 : 0.031, IVORY, 7),
            side * (0.054 + 0.003 * i),
            i === 0 ? 0.022 : 0.035,
            0.383 - 0.025 * i,
            Math.PI + 0.19,
          ),
        );
      for (let j = 0; j < 12; j++) {
        const y = 0.169 - j * 0.019;
        neck.add(
          plume(
            j < 3 ? accent : ruff,
            [side * 0.054, y, 0.219],
            [side * (0.177 + 0.022 * Math.cos(j)), y - 0.105, 0.054],
            0.036,
            0.21,
          ),
        );
        neck.add(
          coat(
            sweep(
              j % 2 ? s.body : accent,
              hide,
              [
                [side * 0.071, y, 0.139],
                [side * 0.138, y - 0.027, 0.067],
                [side * (0.153 + 0.02 * Math.sin(j)), y - 0.11, -0.038 - 0.024 * Math.cos(j)],
              ],
              0.042,
            ),
            (_, v) => 0.44 + 0.68 * v,
          ),
        );
      }
      if (fiend)
        neck.add(
          sweep(
            0x783e32,
            'scale',
            [
              [side * 0.073, 0.19, 0.169],
              [side * 0.143, 0.239, 0.087],
              [side * 0.161, 0.315, -0.044],
            ],
            0.036,
          ),
        );
    }
    if (fiend)
      for (let i = 0; i < 10; i++) {
        const z = 0.151 - i * 0.051;
        neck.add(
          sweep(
            i % 3 ? 0xff5712 : 0xffb02b,
            'scale',
            [
              [0, 0.148, z],
              [0.016, 0.216, z - 0.052],
              [0.017, 0.272 + 0.047 * Math.cos(i * 5), z - 0.138],
            ],
            0.037,
            0.001,
            true,
          ),
        );
      }
  } else if (!dragon) {
    neck.add(
      sculpt(accent, 'feather', [
        [-0.171, 0.139, 0.143],
        [-0.053, 0.181, 0.188, 0.011],
        [0.047, 0.172, 0.183, 0.033],
        [0.168, 0.137, 0.134, 0.081],
        [0.257, 0.126, 0.12, 0.134],
        [0.326, 0.104, 0.105, 0.151],
      ]),
    );
    neck.add(
      spine(accent, 'feather', [
        [0.031, 0.291, 0.076, 0.081],
        [0.147, 0.29, 0.137, 0.142],
        [0.242, 0.299, 0.128, 0.123],
        [0.309, 0.298, 0.105, 0.086],
        [0.358, 0.29, 0.063, 0.072],
      ]),
    );
    neck.add(
      spine(0xaa6027, 'plain', [
        [0.289, 0.234, 0.061, 0.029],
        [0.357, 0.231, 0.062, 0.026],
        [0.41, 0.238, 0.015, 0.016],
      ]),
    );
    neck.add(
      spine(0xf1b036, 'plain', [
        [0.279, 0.29, 0.077, 0.051],
        [0.341, 0.29, 0.087, 0.061],
        [0.39, 0.277, 0.068, 0.049],
        [0.427, 0.253, 0.042, 0.047],
        [0.439, 0.217, 0.018, 0.035],
        [0.428, 0.18, 0.004, 0.004],
      ]),
    );
    eyes(0.32, 0.29, 0.107);
    for (const side of sides) {
      neck.add(oval(0x683821, 'plain', side * 0.072, 0.302, 0.366, 0.012, 0.009, 0.016));
      neck.add(
        sweep(
          IVORY,
          'feather',
          [
            [side * 0.06, 0.327, 0.346],
            [side * 0.105, 0.348, 0.292],
            [side * 0.139, 0.359, 0.163],
          ],
          0.021,
          0.014,
        ),
      );
      for (let i = 0; i < 10; i++) {
        const y = 0.371 - i * 0.036;
        neck.add(
          plume(
            i % 3 ? accent : 0xe4d3b0,
            [side * 0.078, y, 0.217 - i * 0.006],
            [side * (0.156 + 0.01 * i), y - 0.103, 0.042 - i * 0.01],
            0.046,
            0.14,
          ),
        );
        neck.add(plume(accent, [side * 0.036, y, 0.181], [side * 0.179, y - 0.124, -0.079 - i * 0.019], 0.061, 0.33));
      }
      for (let i = 0; i < 8; i++) {
        const x = side * (i + 0.5) * 0.019;
        neck.add(
          plume(
            i % 3 === 0 ? 0xe0ccac : accent,
            [x, 0.147, 0.19 - 0.004 * i],
            [x * 1.19, -0.16 + 0.009 * i, 0.191 - 0.009 * i],
            0.024,
            0.062,
          ),
        );
      }
    }
  } else {
    neck.add(
      sculpt(s.body, 'scale', [
        [-0.11, 0.193, 0.207],
        [0.082, 0.16, 0.153, 0.092],
        [0.224, 0.105, 0.119, 0.127],
        [0.39, 0.098, 0.107, 0.139],
        [0.532, 0.116, 0.148, 0.221],
        [0.59, 0.065, 0.09, 0.276],
      ]),
    );
    // Overlapping ventral scutes and two rows of swept-back neck spines.
    for (let i = 0; i < 8; i++) {
      const t = i / 7,
        y = 0.035 + t * 0.36;
      neck.add(
        oval(
          i % 2 ? accent : s.body,
          'scale',
          0,
          y,
          0.208 + 0.033 * Math.sin(Math.PI * t),
          0.114 - 0.032 * t,
          0.047,
          0.039,
          -0.33,
        ),
      );
      neck.add(
        sweep(
          accent,
          'scale',
          [
            [0, y, 0.043],
            [0, y + 0.089, -0.018],
            [0, y + 0.139, -0.114],
          ],
          0.033,
        ),
      );
    }
    neck.add(
      spine(
        s.body,
        'scale',
        [
          [0.142, 0.46, 0.062, 0.091],
          [0.243, 0.477, 0.137, 0.137],
          [0.366, 0.479, 0.16, 0.132],
          [0.471, 0.467, 0.144, 0.106],
          [0.547, 0.427, 0.111, 0.061],
          [0.647, 0.419, 0.098, 0.062],
          [0.715, 0.423, 0.104, 0.058],
          [0.757, 0.421, 0.076, 0.043],
        ],
        12,
      ),
    );
    neck.add(
      spine(0x4d1b29, 'skin', [
        [0.327, 0.38, 0.106, 0.043],
        [0.511, 0.363, 0.113, 0.049],
        [0.699, 0.34, 0.08, 0.036],
      ]),
    );
    neck.add(
      spine(
        s.body,
        'scale',
        [
          [0.213, 0.367, 0.074, 0.073],
          [0.36, 0.331, 0.129, 0.063],
          [0.479, 0.303, 0.127, 0.051],
          [0.653, 0.288, 0.088, 0.036],
          [0.723, 0.292, 0.071, 0.032],
        ],
        12,
      ),
    );
    eyes(0.506, 0.471, 0.136);
    for (const side of sides) {
      neck.add(oval(0x100e13, 'plain', side * 0.087, 0.451, 0.71, 0.014, 0.014, 0.026));
      neck.add(
        sweep(
          0x635261,
          'scale',
          [
            [side * 0.077, 0.513, 0.57],
            [side * 0.145, 0.541, 0.431],
            [side * 0.194, 0.586, 0.281],
          ],
          0.022,
          0.036,
        ),
      );
      neck.add(
        coat(
          sweep(
            0xd8b79a,
            'leather',
            [
              [side * 0.084, 0.539, 0.32],
              [side * 0.164, 0.664, 0.216],
              [side * 0.201, 0.683, 0.078],
              [side * 0.215, 0.765, -0.059],
            ],
            0.064,
          ),
          (_, v) => 0.3 + 0.81 * v,
        ),
      );
      for (let j = 0; j < 7; j++) {
        const fang = j === 1 || j === 5;
        neck.add(
          put(
            cone(fang ? 0.016 : 0.011, fang ? 0.082 : 0.05, IVORY, 6),
            side * (0.119 - 0.006 * j),
            0.372 - j * 0.004,
            0.446 + j * 0.043,
            Math.PI - 0.2,
          ),
        );
        neck.add(
          put(cone(0.008, 0.039, 0xe4cead, 6), side * (0.117 - 0.006 * j), 0.347 - j * 0.004, 0.428 + j * 0.044, 0.147),
        );
      }
      for (let j = 0; j < 5; j++) {
        const y = 0.55 - j * 0.045;
        neck.add(
          sweep(
            j % 2 ? accent : 0x584067,
            'scale',
            [
              [side * 0.123, y, 0.361],
              [side * 0.184, y + 0.026, 0.221],
              [side * (0.264 - j * 0.01), y + 0.12 - 0.026 * j, 0.092],
            ],
            0.039,
          ),
        );
      }
    }
  }
  const tail = put(new THREE.Group(), 0, bh * 0.67, -bl * 0.398);
  body.add(tail);
  parts.tail = tail;
  if (horse)
    for (let j = -3; j <= 3; j++) {
      const x = j * 0.017;
      tail.add(
        sweep(
          s.flameMane ? (j % 2 ? accent : 0xff3a08) : accent,
          'fur',
          [
            [0, 0, 0],
            [x, -0.071, -0.149],
            [x, -0.326, -0.199],
            [x + 0.022, -0.522 + Math.abs(x), -0.301],
            [x, -0.55 + j * 0.026, -0.381],
          ],
          0.043,
          0.003,
          s.flameMane,
        ),
      );
    }
  else if (dragon) {
    tail.add(
      sweep(
        s.body,
        hide,
        [
          [0, 0, 0],
          [0.04, -0.093, -0.314],
          [0.211, -0.2, -0.72],
          [0.57, -0.115, -1],
          [0.78, 0.128, -1.07],
        ],
        0.132,
      ),
    );
    for (let i = 0; i < 5; i++)
      tail.add(put(cone(0.038, 0.123, accent, 7), 0.012 * i * i, 0.129 - 0.071 * i, -0.16 * i, -0.55));
  } else if (s.head === 'tiger') {
    tail.add(sweep(s.body,'fur',[[0,0,0],[.06,-.17,-.22],[.16,-.26,-.45],[.28,-.16,-.61]],.037,.022));
    for (let i=0; i<4; i++) tail.add(oval(accent,'fur',.16+.04*i,-.26+.011*i*i,-.45-.054*i,.028,.03,.023));
  } else if (wolf) {
    const brush = spine(s.body, hide, [
      [-0.537, -0.227, 0.009, 0.011],
      [-0.419, -0.169, 0.058, 0.078],
      [-0.304, -0.061, 0.074, 0.094],
      [-0.17, 0.01, 0.068, 0.079],
      [0, 0.009, 0.041, 0.053],
    ]);
    tail.add(coat(brush, (_, v) => 0.49 + 0.6 * v));
  } else {
    tail.add(
      sweep(
        s.body,
        hide,
        [
          [0, 0, 0],
          [0, 0.041, -0.162],
          [0.055, -0.075, -0.341],
          [0.107, 0.086, -0.544],
        ],
        0.025,
        0.013,
      ),
    );
    tail.add(oval(0x744324, 'fur', 0.107, 0.086, -0.544, 0.047, 0.094, 0.048, -0.56));
  }
  if (s.wings) addWings(body, s.wings, parts, bw / 2 - 0.03, bh * 0.95, 0.08);

  if (s.rider) {
    const rp: Parts = {};
    const r = buildBiped(s.rider, rp, true);
    r.position.set(0, bh - 0.4 * s.rider.scale, -0.04);
    body.add(r);
    parts.riderArm = rp.armR;
    parts.riderArmL = rp.armL;
    parts.riderTorso = rp.torso;
    parts.riderHead = rp.head;
  }
  if (s.banner !== undefined) {
    body.add(put(cyl(0.015, 0.015, 1.25, WOOD, 5), 0, bh + 0.55, -bl / 2 + 0.1));
    const silk = (u: number, v: number): Point => [
      0.064 * Math.sin(8 * u + v) * u,
      bh + 1.154 - 0.299 * v - 0.041 * u,
      -bl / 2 + 0.1 - u * (0.537 - 0.107 * Math.sin(v * Math.PI)),
    ];
    body.add(mesh(patch(16, 6, silk), s.banner, { tex: 'cloth', double: true }));
    for (const v of [0, 1])
      body.add(
        sweep(
          BRASS,
          'gold',
          [0, 0.25, 0.5, 0.75, 1].map((u) => silk(u, v)),
          0.009,
          0.007,
        ),
      );
    for (const side of sides) body.add(put(gem(0.063, BRASS, { tex: 'gold' }), side * 0.017, bh + 0.988, -bl / 2 - 0.092));
    body.add(put(ball(0.035, 0xe2c044), 0, bh + 1.19, -bl / 2 + 0.1));
  }
  g.scale.setScalar(s.scale);
  return g;
}

// Batch the static pieces within each animated joint. Cloned rigs share the
// same buffers, but keep independent pose transforms and animation clocks.
const templates = new Map<string, THREE.Group>();
const radiant = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
const emberClock = { value: 0 };
radiant.onBeforeRender = () => {
  emberClock.value = performance.now() * 0.001;
};
radiant.onBeforeCompile = (shader) => {
  shader.uniforms.fireTime = emberClock;
  const common = 'uniform float fireTime; varying vec3 strand;\n';
  shader.vertexShader =
    common +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
    #include <begin_vertex>
    strand=vec3(uv,position.y*31.+position.z*17.);
    if(uv.x<0.) {
      float phase=strand.z-fireTime*6.2+modelMatrix[3].x;
      transformed.x += uv.y*uv.y*(.021*sin(phase)+.011*cos(phase*2.6));
      transformed.y += uv.y*(.013*cos(phase*.9)+.008*sin(phase*2.4));
    }
  `,
    );
  shader.fragmentShader =
    common +
    shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
    #include <color_fragment>
    if(strand.x<0.) {
      float twist=strand.z+strand.y*14.-fireTime*7.;
      float streak=sin(twist+cos(strand.x*12.566+3.*strand.y)+sin(2.3*twist));
      float heat=clamp(1.-strand.y+.17*streak+.16*diffuseColor.g,0.,1.);
      diffuseColor.rgb=mix(vec3(.46,.015,.004),vec3(1.,.112,.003),smoothstep(0.,.4,heat))
        +vec3(.43,.72,.18)*smoothstep(.48,1.,heat);
    }
  `,
    );
};
function assemble(spec: ModelSpec, parts: Parts) {
  const key = JSON.stringify(spec);
  let template = templates.get(key);
  if (!template) {
    const joints: Parts = {};
    template = spec.kind === 'biped' ? buildBiped(spec, joints) : buildQuad(spec, joints);
    for (const [name, joint] of Object.entries(joints)) joint.name = name;
    const pivots = new Set<THREE.Object3D>();
    for (const joint of Object.values(joints)) {
      pivots.add(joint);
      joint.traverseAncestors((o) => pivots.add(o));
    }
    function batch(group: THREE.Group) {
      const solid = new THREE.Group(),
        lit = new THREE.Group();
      // Flatten only children which never move relative to this joint.
      function collect(node: THREE.Object3D, parent: THREE.Matrix4) {
        if (node instanceof THREE.Group && pivots.has(node)) {
          batch(node);
          return;
        }
        node.updateMatrix();
        const matrix = parent.clone().multiply(node.matrix);
        if (node instanceof THREE.Mesh) {
          const material = node.material as THREE.MeshStandardMaterial;
          node.matrixAutoUpdate = false;
          node.matrix.copy(matrix);
          (material.emissiveIntensity ? lit : solid).add(node);
        } else {
          for (const child of [...node.children]) collect(child, matrix);
          node.removeFromParent();
        }
      }
      for (const child of [...group.children]) collect(child, new THREE.Matrix4());
      if (solid.children.length) group.add(bake(solid));
      if (lit.children.length) {
        const glow = bake(lit);
        glow.material = radiant;
        glow.castShadow = false;
        group.add(glow);
      }
    }
    batch(template);
    templates.set(key, template);
  }
  const copy = template.clone();
  copy.traverse((o) => {
    if (o.name) parts[o.name] = o;
  });
  return copy;
}

export type RigState = 'idle' | 'walk' | 'attack' | 'cast' | 'hit' | 'dead';

// Soft contact occlusion anchors feet and hovering units to the board.
function contactShadow() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(21,12,8,.53)');
  gradient.addColorStop(0.48, 'rgba(21,12,8,.34)');
  gradient.addColorStop(1, 'rgba(21,12,8,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false });
}
const occlusion = contactShadow();

/** An animated creature or hero built from a ModelSpec. Faces +Z. */
export class Rig {
  root = new THREE.Group();
  model: THREE.Group;
  parts: Parts = {};
  spec: ModelSpec;
  flyer: boolean;
  state: RigState = 'idle';
  height: number;
  private t = 0;
  private phase = Math.random() * 10;
  private shadow?: THREE.Mesh;
  private reaction?: Reaction;
  private hitVariant = Math.random();

  constructor(spec: ModelSpec, flyer = false, grounded = true) {
    this.spec = spec;
    this.flyer = flyer;
    this.model = assemble(spec, this.parts);
    this.root.add(this.model);
    if (grounded) {
      const shade = new THREE.Mesh(
        geo('shade', () => new THREE.PlaneGeometry(1, 1)),
        occlusion,
      );
      shade.rotation.x = -Math.PI / 2;
      shade.scale.set(0.86 * spec.scale, (spec.kind === 'quad' ? 1.41 : 0.64) * spec.scale, 1);
      shade.position.y = 0.025;
      shade.raycast = () => {};
      this.shadow = shade;
      this.root.add(shade);
    }
    this.height = (spec.kind === 'biped' ? 1.2 : spec.rider ? 1.45 : 1.0) * spec.scale + (flyer ? 0.25 : 0);
  }

  play(s: RigState) {
    if (s === 'hit' || s === 'dead') {
      this.react(new THREE.Vector3(0, 0, -1).applyQuaternion(this.root.quaternion), s === 'dead', 1);
      return;
    }
    this.state = s;
    this.t = 0;
  }

  react(incoming: THREE.Vector3, fatal: boolean, strength: number) {
    const local = incoming.clone().applyQuaternion(this.root.getWorldQuaternion(new THREE.Quaternion()).invert());
    this.hitVariant = (this.hitVariant + 0.618034) % 1;
    const next = new Reaction(
      this.model,
      this.parts,
      this.spec,
      this.shadow,
      this.flyer,
      fatal,
      local,
      strength,
      this.hitVariant,
    );
    this.reaction?.reset();
    this.reaction = next;
    this.state = fatal ? 'dead' : 'hit';
    this.t = 0;
    return next;
  }

  update(dt: number) {
    if (this.state === 'dead' && this.reaction && this.t >= this.reaction.duration) return;
    this.reaction?.reset();
    this.t += dt;
    this.phase += dt;
    const p = this.parts,
      ph = this.phase,
      t = this.t;
    const walking = this.state === 'walk';
    let bob = Math.sin(ph * 2) * 0.012,
      lean = 0,
      lunge = 0,
      leg = 0;
    let armR = -0.35 + Math.sin(ph * 1.7) * 0.04;
    let armL = -0.2 - Math.sin(ph * 1.7) * 0.04;
    const bow = this.spec.kind === 'biped' && this.spec.weapon === 'bow';
    if (bow) armL = -0.6;

    if (walking) {
      leg = Math.sin(ph * 13) * 0.7;
      bob = Math.abs(Math.sin(ph * 13)) * 0.04;
      if (!bow) armL = -0.2 - leg * 0.4;
    } else if (this.state === 'attack') {
      const k = Math.min(1, t / 0.5);
      const swing = k < 0.4 ? lerp(-0.35, -2.7, k / 0.4) : k < 0.65 ? lerp(-2.7, -0.4, (k - 0.4) / 0.25) : -0.4;
      if (bow) {
        armL = -1.5;
        armR = lerp(-1.4, -0.9, Math.sin(k * Math.PI));
      } else armR = swing;
      lean = Math.sin(k * Math.PI) * 0.22;
      lunge = Math.sin(k * Math.PI) * 0.25;
      if (k >= 1) this.state = 'idle';
    } else if (this.state === 'cast') {
      const k = Math.min(1, t / 0.7);
      const up = Math.sin(k * Math.PI);
      // Present the open palm to the target and brace the opposite arm.
      armR = lerp(armR, -0.69, up);
      armL = lerp(armL, -2.31, up);
      if (k >= 1) this.state = 'idle';
    }

    if (p.armR) p.armR.rotation.x = armR;
    if (p.armL) p.armL.rotation.x = armL;
    if (p.bow) {
      p.bow.rotation.x = -1.44 - armL;
      p.bow.rotation.y = .23;
    }
    if (p.riderArm) p.riderArm.rotation.x = armR;
    if (p.riderArmL) p.riderArmL.rotation.x = this.state === 'cast' ? armL : -0.5;
    if (p.legL) {
      p.legL.rotation.x = leg;
      p.legR.rotation.x = -leg;
    }
    if (p.legFL) {
      p.legFL.rotation.x = p.legBR.rotation.x = leg;
      p.legFR.rotation.x = p.legBL.rotation.x = -leg;
      p.head.rotation.x = Math.sin(ph * 1.5) * 0.05 + lean * 1.2;
    }
    if (p.tail) p.tail.rotation.y = Math.sin(ph * (walking ? 6 : 2.4)) * 0.21;
    if (p.wingL) {
      const busy = this.flyer || walking;
      const f = Math.sin(ph * (busy ? 9 : 2)) * (busy ? 0.5 : 0.1);
      p.wingL.rotation.z = f;
      p.wingR.rotation.z = -f;
    }
    if (p.torso) {
      p.torso.scale.y = 1 + Math.sin(ph * 2.4) * 0.012;
      p.torso.rotation.y = leg * 0.112;
    }
    const hover = this.flyer ? 0.22 + Math.sin(ph * 2.3) * 0.05 : 0;
    this.model.position.y = hover + bob;
    this.model.position.z = lunge;
    this.model.rotation.x = lean;
    if (this.reaction && !this.reaction.update(dt, this.state !== 'dead' && this.state !== 'hit')) {
      this.reaction = undefined;
      if (this.state === 'hit') this.state = 'idle';
    }
  }
}

const SKIN = 0xe0b090;

export function heroSpec(def: HeroDef, color: number): QuadSpec {
  const inferno = def.faction === 'inferno', undead = def.faction === 'necropolis';
  const haven = !inferno && !undead;
  const mystic = def.faction === 'academy' || ['sorcery','wisdom'].includes(def.skill) || def.id === 'marcus';
  const scout = def.faction === 'sylvan' || def.skill === 'logistics';
  const hair = def.id === 'isolde';
  const bulk = ['vorgath', 'malzeth'].includes(def.id)
    ? 1.22
    : ['nyssa', 'xhara', 'isolde', 'elira'].includes(def.id)
      ? 0.9
      : 1;
  return {
    kind: 'quad',
    scale: 1,
    head: 'horse',
    body: haven ? (scout ? 0x995539 : hair ? 0x81879a : 0xe8e4dc) : 0x38242a,
    accent: undead ? 0x7cdad5 : haven ? 0xb0a890 : 0xff6a00,
    flameMane: inferno,
    glowEyes: undead ? 0x7dffdc : haven ? undefined : 0xff9a2a,
    armor: def.colors[0],
    banner: color,
    rider: {
      kind: 'biped',
      scale: 0.85,
      body: def.colors[0],
      legs: 0x4a4a52,
      skin: undead ? 0xd8cadf : def.id === 'azul' ? 0x619ad7 : def.faction === 'academy' ? 0xbb7952 :
        haven ? SKIN : def.id === 'xhara' ? 0xbd746d : def.id === 'nyssa' ? 0xb64435 : 0x92352e,
      head: inferno ? 'horns' : hair ? 'hair' : def.id === 'azul' || def.id === 'farid' ? 'turban' :
        def.id === 'orren' ? 'antlers' : scout || mystic || undead ? 'hood' : 'helmet',
      bulk,
      heroId: def.id,
      headColor: undead || scout || def.faction === 'academy' ? def.colors[0] : def.colors[1],
      weapon: mystic ? 'staff' : undead ? 'scythe' : def.id === 'nyssa' ? 'whip' : 'sword',
      glowEyes: haven ? undefined : def.colors[1],
      weaponColor: mystic ? def.colors[1] : undefined,
      shield: !mystic && (haven || def.id === 'malzeth') ? def.colors[0] : undefined,
      ornate: true,
    },
  };
}

// ---------------------------------------------------------------------------
// Static map objects
// ---------------------------------------------------------------------------

const RES_COLORS: Record<ResId, number> = {
  gold: 0xf2c230,
  wood: 0x7a5230,
  ore: 0x77706a,
  mercury: 0xc8d0d8,
  sulfur: 0xe8d030,
  crystal: 0xd8305a,
  gems: 0x30c070,
};

// Resource pickups and the samples outside mines use the same small sculpts.
function timberPile(g: THREE.Group) {
  const stack = put(new THREE.Group(), 0, 0, 0, 0, -0.78);
  g.add(stack);
  const positions = [
    [-0.152, 0.075],
    [0, 0.075],
    [0.152, 0.075],
    [-0.076, 0.205],
    [0.076, 0.205],
    [0, 0.335],
  ];
  positions.forEach(([z, y], i) => {
    const length = 0.326 + 0.018 * Math.sin(i * 9);
    const log = put(new THREE.Group(), 0.024 * Math.sin(i * 4), y, z);
    stack.add(log);
    const bark = patch(
      14,
      5,
      (u, v) => {
        const a = u * Math.PI * 2;
        const r = 0.075 + 0.004 * Math.cos(a * 5 + i) + 0.002 * Math.sin(3 * a + v * 6);
        return [(2 * v - 1) * length, r * Math.cos(a), r * Math.sin(a)];
      },
      true,
    );
    log.add(coat(mesh(bark, i % 2 ? 0x855031 : 0x6d4124, { tex: 'bark' }), (u) => 0.77 + 0.32 * Math.cos(u * 31 + i)));
    for (const side of sides) {
      // Uneven annular growth rings on the sawn ends.
      const face = patch(
        14,
        12,
        (u, v) => {
          const a = u * 2 * Math.PI;
          const r = 0.068 * v * (1 + 0.04 * Math.sin(a * 3 + i));
          return [side * (length + 0.001), r * Math.cos(a) + 0.004 * (1 - v), r * Math.sin(a)];
        },
        true,
      );
      log.add(coat(mesh(face, 0xffc880, { tex: 'wood' }), (_, v) => 0.96 + 0.31 * Math.cos(v * 30) - 0.33 * v));
    }
  });
  // Two tight bands follow the rounded corners of the bundle.
  for (const side of sides) {
    const path = new THREE.CatmullRomCurve3(
      [
        [0, 0.416],
        [-0.07, 0.378],
        [-0.222, 0.115],
        [-0.218, 0.028],
        [-0.15, 0.001],
        [0.15, 0.001],
        [0.218, 0.028],
        [0.222, 0.115],
        [0.07, 0.378],
      ].map(([z, y]) => new THREE.Vector3(0.18 * side, y, z)),
      true,
      'catmullrom',
      0.27,
    );
    const band = patch(
      44,
      1,
      (u, v) => {
        const pt = path.getPoint(u);
        return [pt.x + (v - 0.5) * 0.041, pt.y, pt.z];
      },
      true,
    );
    stack.add(mesh(band, 0x503323, { tex: 'leather' }));
    for (const dx of [-0.018, 0.018])
      stack.add(put(mesh(new THREE.TubeGeometry(path, 40, 0.004, 4, true), 0xc9974e, { tex: 'leather' }), dx));
    stack.add(put(box(0.054, 0.034, 0.015, BRASS, { tex: 'gold' }), side * 0.18, 0.25, 0.148, -0.54));
  }
}

// Hard-edged mineral faces with distinct lit and shaded planes. Wide bases
// and offset tips break up the silhouette, even from overhead.
function mineral(color: number, radius: number, height: number, cut: 'shard' | 'gem' | 'ore') {
  const profile =
    cut === 'gem'
      ? [
          [0, 0.32],
          [0.47, 1],
          [0.61, 1],
          [1, 0.54],
        ]
      : cut === 'ore'
        ? [
            [0, 0.65],
            [0.32, 1],
            [0.8, 0.85],
            [1, 0.45],
          ]
        : [
            [0, 0.75],
            [0.18, 1],
            [0.75, 0.94],
            [1, 0.03],
          ];
  const n = cut === 'gem' ? 8 : 6;
  profile.push([1, 0]);
  const shape = patch(n, profile.length - 1, (u, v) => {
    const [y, r] = profile[Math.round(v * (profile.length - 1))];
    const a = 2 * Math.PI * u + (cut === 'gem' ? 0.28 * v : 0);
    const k = cut === 'ore' ? 1 + 0.21 * Math.sin(3 * a + v * 5 + height * 100) : 1;
    return [radius * (Math.sin(a) * r * k + (cut === 'shard' ? 0.21 * y : 0)), y * height, radius * Math.cos(a) * r * k];
  }).toNonIndexed();
  shape.computeVertexNormals();
  const stone = mesh(shape, 0xffffff, { tex: cut === 'ore' ? 'crag' : 'plain' });
  const base = new THREE.Color(color);
  const colors = [];
  for (let i = 0; i < shape.attributes.position.count; i++) {
    const facet = Math.floor(i / 3);
    const v = shape.attributes.uv.getY(i);
    const value = (0.38 + 1.12 * v) * (0.91 + 0.52 * Math.sin(4.7 * facet));
    // Change the tint across facets so the crown catches white light and
    // the base stays rich in colour even under diffuse sky lighting.
    const flash = cut === 'ore' ? 0 : Math.max(0, Math.sin(facet * 7.2)) ** 4 * v * v * 0.78;
    colors.push(base.r * value + flash, base.g * value + flash, base.b * value + flash);
  }
  stone.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return stone;
}
function resourceParts(res: ResId): THREE.Group {
  const g = new THREE.Group();
  const coin = geo('crown', () => new THREE.CylinderGeometry(0.048, 0.048, 0.012, 12));
  const nugget = (i: number) =>
    coat(mesh(coin, i % 3 === 0 ? 0xffb432 : 0xffdb6d, { tex: 'gold' }), (_, v) => 1.12 + 0.78 * v);
  const rim = (r: number, w: number, c = BRASS, tex: TexKind = 'gold') =>
    mesh(
      geo(`hoop-${r}-${w}`, () => new THREE.TorusGeometry(r, w, 5, 16)),
      c,
      { tex },
    );
  if (res === 'wood') timberPile(g);
  if (res === 'gold') {
    const bag = sculpt(
      0x965123,
      'leather',
      [
        [0, 0.112, 0.093],
        [0.047, 0.162, 0.13],
        [0.18, 0.153, 0.119],
        [0.24, 0.066, 0.06],
        [0.285, 0.046, 0.041],
        [0.322, 0.088, 0.073],
      ],
      18,
      0.115,
    );
    g.add(put(bag, -0.136, 0, -0.051));
    for (const y of [0.248, 0.267]) g.add(put(rim(0.056, 0.011), -0.136, y, -0.051, Math.PI / 2));
    g.add(put(cyl(0.052, 0.052, 0.015, BRASS, 12, { tex: 'gold' }), -0.136, 0.15, 0.076, Math.PI / 2));
    g.add(put(box(0.042, 0.042, 0.014, 0x864211, { tex: 'gold' }), -0.136, 0.15, 0.085, 0, 0, 0.785));
    for (const [x, z, n] of [
      [0.107, -0.082, 12],
      [0.207, -0.02, 8],
      [0.067, 0.033, 6],
      [-0.041, 0.14, 4],
      [0.164, 0.124, 3],
      [-0.19, 0.186, 1],
      [0.054, 0.224, 1],
      [0.263, 0.082, 1],
    ]) {
      for (let i = 0; i < n; i++) g.add(put(nugget(i), x + 0.004 * Math.cos(i * 3), 0.008 + i * 0.012, z, 0, i));
      g.add(put(rim(0.036, 0.003, 0xffea88), x, n * 0.012 + 0.003, z, Math.PI / 2));
    }
    g.add(put(nugget(0), 0.08, 0.052, 0.151, 1.06, 0.5));
  }
  if (res === 'ore') {
    // Low iron-strapped ore bin. Loose chunks spill over the nearer rim.
    g.rotation.y = -0.2;
    for (const s of sides) {
      for (let i = 0; i < 2; i++) {
        g.add(put(box(0.516, 0.073, 0.025, i ? 0xac7043 : 0x7d4b30, { tex: 'wood' }), 0, 0.045 + 0.079 * i, 0.167 * s));
        g.add(put(box(0.024, 0.074, 0.32, 0x855531, { tex: 'wood' }), s * 0.242, 0.045 + 0.079 * i, 0));
      }
      g.add(put(box(0.042, 0.171, 0.374, 0x595765, { tex: 'metal' }), s * 0.194, 0.087));
      for (const y of [0.046, 0.126]) g.add(put(ball(0.011, BRASS, { tex: 'gold' }, 0), s * 0.194, y, 0.19));
    }
    for (const [i, [x, y, z, r]] of [
      [-0.145, 0.078, -0.04, 0.129],
      [0.131, 0.066, -0.05, 0.141],
      [0, 0.093, 0.05, 0.128],
      [-0.15, 0.11, 0.087, 0.077],
      [0.167, 0.108, 0.082, 0.082],
      [0.006, 0.177, -0.049, 0.13],
      [-0.175, 0, 0.25, 0.088],
      [-0.064, 0, 0.29, 0.056],
      [0.26, 0.004, 0.214, 0.067],
    ].entries()) {
      const chunk = mineral(i % 2 ? 0x536379 : 0x445164, r, r * 1.52, 'ore');
      chunk.add(
        put(
          mineral(i % 3 === 0 ? 0xff9848 : 0xceebff, r * 0.51, r * 0.79, 'ore'),
          r * 0.31,
          r * 0.76,
          r * 0.29,
          0.31,
          0.18,
          -0.45,
        ),
      );
      chunk.add(put(mineral(0xb2cbe8, r * 0.34, r * 0.57, 'ore'), -r * 0.6, r * 0.52, r * 0.32, 0.51, 0.31, 0.36));
      g.add(put(chunk, x, y, z, 0, i * 2.32));
    }
  }
  if (res === 'mercury') {
    const bottle = sculpt(
      0xc9e4fc,
      'metal',
      [
        [0.02, 0.118, 0.118],
        [0.075, 0.155, 0.155],
        [0.18, 0.183, 0.183],
        [0.259, 0.13, 0.13],
        [0.301, 0.058, 0.058],
        [0.402, 0.05, 0.05],
      ],
      20,
    );
    g.add(bottle);
    for (const [y, r] of [
      [0.034, 0.133],
      [0.17, 0.18],
      [0.3, 0.066],
      [0.389, 0.064],
    ])
      g.add(put(rim(r, 0.014), 0, y, 0, Math.PI / 2));
    g.add(put(cyl(0.048, 0.04, 0.071, 0x894922, 9, { tex: 'wood' }), 0, 0.424));
    for (const side of sides) g.add(put(rim(0.072, 0.014), side * 0.14, 0.254, 0));
    g.add(put(cyl(0.059, 0.059, 0.02, 0xffc254, 8, { tex: 'gold' }), 0, 0.171, 0.188, Math.PI / 2));
    g.add(put(gem(0.044, 0x52d9ff, { tex: 'plain' }), 0, 0.171, 0.207));
    for (const [x, z, r] of [
      [-0.175, 0.158, 0.056],
      [0.126, 0.194, 0.042],
      [0.203, 0.093, 0.026],
    ])
      g.add(oval(0xe2f4ff, 'metal', x, 0.015, z, r, r * 0.64, r));
  }
  if (res === 'sulfur' || res === 'crystal' || res === 'gems') {
    const sulfur = res === 'sulfur',
      jewels = res === 'gems';
    const tones = sulfur
      ? [0xffd528, 0xffac0b, 0xffee42]
      : jewels
        ? [0x16e999, 0x21aaff, 0xb450fe]
        : [0xff2456, 0xc00c47, 0xff7598];
    const base = rock(0.245, sulfur ? 0x875633 : 0x534451, 4);
    base.scale.set(1.18, 0.6, 1);
    g.add(put(base, 0, 0.046));
    for (let i = 0; i < 12; i++) {
      const angle = i * 2.4,
        r = 0.17 + 0.11 * Math.sin(i * 4.26) ** 2;
      const part = rock(0.046 + 0.027 * Math.cos(i) ** 2, i % 3 ? 0x62545a : 0x887865, (i % 4) + 1);
      g.add(put(part, r * Math.cos(angle), 0.032, r * Math.sin(angle), 0.2, angle));
    }
    for (let i = 0; i < 18; i++) {
      const a = i * 2.4,
        r = i === 0 ? 0 : i < 6 ? 0.136 : 0.202 + 0.042 * Math.sin(i * 5);
      const size = i === 0 ? 1 : i < 6 ? 0.63 + 0.22 * Math.sin(i) ** 2 : 0.24 + 0.24 * Math.cos(i) ** 2;
      const h = (sulfur ? 0.299 : jewels ? 0.248 : 0.485) * size;
      const w = (jewels ? 0.145 : sulfur ? 0.119 : 0.086) * size;
      const cut = jewels ? 'gem' : 'shard';
      const stone = mineral(tones[i % 3], w, h, cut);
      const tilt = i === 0 ? 0.09 : jewels ? 0.35 : sulfur ? 0.51 : 0.37;
      stone.position.set(r * Math.cos(a), i === 0 ? 0.105 : i < 6 ? 0.071 : 0.047, r * Math.sin(a));
      stone.rotation.set(0, -a, -tilt, 'YZX');
      stone.rotateY(i * 0.52);
      g.add(stone);
    }
  }
  return g;
}

const pickups = new Map<ResId, THREE.Mesh>();
export function resourceModel(res: ResId): THREE.Object3D {
  let model = pickups.get(res);
  if (!model) {
    model = bake(resourceParts(res));
    pickups.set(res, model);
    sharedGeometry.add(model.geometry);
  }
  const group = new THREE.Group();
  const shade = put(
    new THREE.Mesh(
      geo('shade', () => new THREE.PlaneGeometry(1, 1)),
      occlusion,
    ),
    0,
    0.014,
    0,
    -Math.PI / 2,
  );
  shade.scale.set(0.99, 0.89, 1);
  shade.raycast = () => {};
  return group.add(model.clone(), shade);
}

// Shared geometry for all map chests. Shape the lid about the rear hinge so
// the same coffer can be shown wide open in the reward illustration.
function buildChest(open: boolean) {
  const body = new THREE.Group();
  const lid = new THREE.Group();
  const shell = new THREE.Group();
  const vault = new THREE.Group();
  const gold = 0xffca62,
    light = 0xffe59b,
    bronze = 0x9d5825,
    iron = 0x322835;
  const timber = [0x914321, 0xb65a2a, 0x9c411d, 0x80301b];
  const block = (w: number, h: number, d: number, c: number, tex: TexKind, bevel = 0.004) =>
    Math.min(w, h, d) < 0.02
      ? box(w, h, d, c, { tex })
      : mesh(
          geo(`edge-${w}-${h}-${d}-${bevel}`, () => new RoundedBoxGeometry(w, h, d, 1, bevel)),
          c,
          { tex },
        );
  const stud = (r: number, c = light) => ball(r, c, { tex: 'gold' }, 0);
  const ring = (r: number, tube: number, c: number) =>
    mesh(
      geo(`ring-${r}-${tube}`, () => new THREE.TorusGeometry(r, tube, 5, r > 0.03 ? 18 : 10)),
      c,
      { tex: 'gold' },
    );

  // Recessed planks, stepped mouldings, and iron straps with gilt edging.
  shell.add(put(box(0.62, 0.23, 0.383, 0x381c19, { tex: 'wood' }), 0, 0.15));
  for (let i = 0; i < 3; i++) shell.add(put(block(0.632, 0.065, 0.398, timber[i], 'wood'), 0, 0.092 + i * 0.068));
  for (const y of [0.047, 0.25]) {
    shell.add(put(block(0.66, 0.041, 0.421, bronze, 'gold', 0.009), 0, y));
    body.add(put(block(0.666, 0.019, 0.426, gold, 'gold'), 0, y + 0.008));
  }
  for (const side of sides) {
    const x = side * 0.216;
    body.add(put(cyl(0.022, 0.022, 0.105, gold, 10, { tex: 'gold' }), x, 0.286, -0.212, 0, 0, Math.PI / 2));
    body.add(put(block(0.069, 0.224, 0.435, iron, 'metal'), x, 0.148));
    for (const s of sides) {
      body.add(put(block(0.011, 0.226, 0.441, gold, 'gold'), x + s * 0.031, 0.149));
      body.add(put(block(0.046, 0.063, 0.046, bronze, 'gold'), side * 0.298, 0.032, s * 0.18));
      body.add(put(block(0.053, 0.176, 0.054, bronze, 'gold'), side * 0.302, 0.148, s * 0.187));
      for (const y of [0.084, 0.15, 0.215]) {
        body.add(put(stud(0.011), x, y, s * 0.219), put(stud(0.009), side * 0.303, y, s * 0.215));
      }
    }
    // Swing handles, each suspended from a pair of bosses on the end panel.
    body.add(put(ring(0.059, 0.01, gold), side * 0.353, 0.145, 0, 0, Math.PI / 2));
    for (const s of sides) {
      body.add(put(cyl(0.025, 0.028, 0.034, bronze, 8, { tex: 'gold' }), side * 0.333, 0.186, s * 0.043, 0, 0, Math.PI / 2));
      body.add(put(stud(0.013), side * 0.354, 0.186, s * 0.043));
    }
  }

  // A barrel vault. The boards follow the arc, with a dark bed visible
  // between staves and continuous raised bands over the top.
  const arch = (width: number, radius: number, c: number, tex: TexKind, start = 0, arc = Math.PI) => {
    const shape = new THREE.CylinderGeometry(radius, radius, width, Math.ceil(arc * 10), 1, false, start, arc);
    return put(mesh(shape, c, { tex }, 0.79, 1, 1), 0, 0.035, 0, 0, 0, Math.PI / 2);
  };
  vault.add(arch(0.633, 0.197, 0x491f12, 'wood'));
  for (let i = 0; i < 9; i++)
    vault.add(arch(0.638, 0.202, timber[i % 4], 'wood', ((i + 0.017) * Math.PI) / 9, (0.966 * Math.PI) / 9));
  vault.add(put(block(0.658, 0.044, 0.425, bronze, 'gold', 0.008), 0, 0.021));
  lid.add(put(block(0.665, 0.016, 0.431, light, 'gold'), 0, 0.009));
  for (const side of sides) {
    const x = side * 0.216;
    const strap = arch(0.069, 0.215, iron, 'metal');
    strap.position.x = x;
    lid.add(strap);
    for (const s of sides) {
      const trim = arch(0.011, 0.22, gold, 'gold');
      trim.position.x = x + s * 0.031;
      lid.add(trim);
    }
    for (let i = 0; i < 9; i++) {
      const a = ((i + 0.5) * Math.PI) / 9;
      lid.add(put(stud(0.011), x, 0.035 + 0.17 * Math.sin(a), 0.216 * Math.cos(a)));
    }
    const edge = arch(0.024, 0.213, gold, 'gold');
    edge.position.x = side * 0.32;
    lid.add(edge);
    const inset = arch(0.006, 0.185, 0x8e3c1f, 'wood');
    inset.position.x = side * 0.334;
    lid.add(inset);
    lid.add(put(block(0.018, 0.067, 0.067, gold, 'gold'), side * 0.34, 0.102, 0, Math.PI / 4));
    lid.add(put(stud(0.023, bronze), side * 0.351, 0.102, 0));
  }
  // Gold-framed garniture repeated on the lock and the crown of the lid.
  function crest() {
    const badge = new THREE.Group();
    for (const [radius, z, c] of [
      [0.099, 0, bronze],
      [0.091, 0.008, light],
      [0.076, 0.014, iron],
      [0.057, 0.02, gold],
    ]) {
      badge.add(put(cyl(radius - 0.004, radius, 0.011, c, 4, { tex: c === iron ? 'metal' : 'gold' }), 0, 0, z, Math.PI / 2));
    }
    for (const s of sides) {
      badge.add(put(stud(0.008), s * 0.063, 0, 0.024), put(stud(0.008), 0, s * 0.063, 0.024));
      for (const f of sides) {
        badge.add(put(block(0.054, 0.014, 0.012, gold, 'gold'), s * 0.091, f * 0.016, 0.002, 0, 0, f * s * 0.52));
        badge.add(put(stud(0.009), s * 0.118, f * 0.031, 0.003));
      }
    }
    const cut = new THREE.CylinderGeometry(0.022, 0.045, 0.024, 8).toNonIndexed();
    cut.computeVertexNormals();
    const stone = mesh(cut, 0x09d9a1, { tex: 'plain' }, 0.89, 1, 1.08);
    const facets = cut.attributes.position;
    const colors = [];
    for (let i = 0; i < facets.count; i++) {
      const shine = i >= 48 ? 0.58 : [0.6, 1.6, 0.35, 0.94, 0.34, 0.86, 0.53, 1.4][Math.floor(i / 6) % 8];
      colors.push(shine, shine, shine);
    }
    stone.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    badge.add(put(stone, 0, 0, 0.036, Math.PI / 2));
    return badge;
  }
  body.add(put(crest(), 0, 0.179, 0.219));
  lid.add(put(crest(), 0, 0.201, 0, -Math.PI / 2));

  // Velvet lining and a shallow mound of coins that peeks through the seam.
  lid.add(put(block(0.601, 0.008, 0.361, 0x642037, 'cloth'), 0, -0.002));
  if (open) {
    lid.add(put(crest(), 0, -0.01, 0, Math.PI / 2));
    for (const side of sides) {
      lid.add(put(box(0.57, 0.006, 0.009, gold, { tex: 'gold' }), 0, -0.007, 0.163 * side));
      lid.add(put(box(0.009, 0.006, 0.33, gold, { tex: 'gold' }), side * 0.285, -0.007, 0));
      for (const s of sides)
        lid.add(put(block(0.066, 0.006, 0.066, gold, 'gold'), side * 0.265, -0.01, s * 0.142, 0, Math.PI / 4));
    }
  }
  body.add(put(block(0.62, 0.018, 0.388, 0x754123, 'gold'), 0, 0.267));
  body.add(oval(0xe69320, 'gold', 0, 0.271, 0, 0.301, open ? 0.072 : 0.026, 0.185));
  const coin = geo('treasure-coin', () => new THREE.CylinderGeometry(0.026, 0.026, 0.008, 10));
  const mint = (i: number) =>
    coat(mesh(coin, [0xffda62, 0xffad29, 0xffe683][i % 3], { tex: 'gold' }), (_, v) => (open ? 0.65 : 1.25) + 0.95 * v);
  const rows = open ? 8 : 4;
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < 13; col++) {
      const i = row * 13 + col;
      const x = (col - 6) * 0.045 + 0.009 * Math.sin(17 * i);
      const z = 0.17 - row * 0.046 + 0.01 * Math.cos(i * 3);
      const pile = Math.sqrt(Math.max(0, 1 - (x / 0.3) ** 2 - (z / 0.185) ** 2));
      const y = 0.276 + 0.004 * Math.sin(11 * i) + (open ? 0.074 : 0.026) * pile;
      body.add(put(mint(i), x, y, z, 0.34 * Math.cos(i * 4), i, 0.5 * Math.sin(i * 7)));
    }
  if (open) {
    for (const [x, z, n] of [
      [-0.21, -0.09, 8],
      [0.218, -0.077, 6],
      [0.156, -0.095, 9],
      [-0.127, 0.091, 5],
    ]) {
      for (let i = 0; i < n; i++) body.add(put(mint(i), x, 0.3 + i * 0.008, z, 0, i));
    }
  }
  for (const [x, z, n] of [
    [-0.245, 0.28, 6],
    [-0.173, 0.306, 3],
    [-0.3, 0.324, 1],
    [-0.115, 0.36, 1],
    [0.267, 0.29, 2],
    [0.19, 0.321, 1],
    [0.335, 0.248, 1],
  ]) {
    for (let j = 0; j < n; j++) body.add(put(mint(j), x + 0.003 * Math.cos(j), 0.008 + j * 0.009, z, j * 0.012, j));
    body.add(put(ring(0.019, 0.002, light), x, 0.005 + n * 0.009, z, Math.PI / 2));
  }
  const ruby = new THREE.OctahedronGeometry(0.037);
  body.add(put(mesh(ruby, 0xee1655, { tex: 'plain' }, 1, 0.83, 1.4), -0.223, 0.022, 0.361, 0.23, 0.75, 0.55));
  const hinge = put(new THREE.Group(), 0, 0.286, -0.2, open ? -1.53 : -0.174);
  const pivot = hinge.clone();
  pivot.add(put(vault, 0, 0, 0.2));
  shell.add(pivot);
  hinge.add(put(lid, 0, 0, 0.2));
  body.add(hinge);
  // Only the silhouette needs to be drawn again for the sun's shadow map.
  const trim = bake(body);
  trim.castShadow = false;
  return new THREE.Group().add(bake(shell), trim);
}

function treasureGlint() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const pen = canvas.getContext('2d')!;
  pen.translate(48, 48);
  const halo = pen.createRadialGradient(0, 0, 0, 0, 0, 48);
  halo.addColorStop(0, '#fff9c9');
  halo.addColorStop(0.24, 'rgba(255,186,65,.5)');
  halo.addColorStop(1, 'rgba(255,122,21,0)');
  pen.fillStyle = halo;
  pen.fillRect(-48, -48, 96, 96);
  pen.fillStyle = '#fffce3';
  pen.beginPath();
  pen.moveTo(0, -47);
  for (let i = 0; i < 4; i++) {
    pen.quadraticCurveTo(2, -2, 47, 0);
    pen.rotate(Math.PI / 2);
  }
  pen.fill();
  return new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(canvas),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}
let chestTemplate: THREE.Group | undefined;
let glintMaterial: THREE.SpriteMaterial | undefined;
export function mapTreasure(sea:boolean,marked:boolean) {
  const chest=chestModel();
  if(!sea && !marked) return chest;
  const root=new THREE.Group();
  root.add(chest);
  if(sea) {
    for(let i=-2;i<=2;i++) root.add(put(box(1.04-.04*Math.abs(i),.13,.17,i%2?0x99623a:0x76401e),0,.11,i*.176));
    for(const x of [-.38,.38]) root.add(put(box(.046,.18,.90,0xd9ad67),x,.11,0));
    chest.position.y=.18;
  }
  const gem=new THREE.Group();
  if(marked) {
    root.add(gem);
    for(const sign of [-1,1]) {
      gem.add(put(cyl(0,.145,.21,0xffdc55,5,{emissive:0xc46606}),0,sign*.105,0,sign<0?Math.PI:0));
    }
  }
  root.userData.anim=(t:number)=>{
    chest.userData.anim(t);
    if(sea) {
      root.rotation.z=.065*Math.sin(t*1.7+root.position.x);
      root.rotation.x=.055*Math.cos(t*2+root.position.z);
    }
    if(marked) {
      gem.position.y=chest.position.y+.94+.07*Math.sin(3*t);
      gem.rotation.y=t;
    }
  };
  return root;
}

export function chestModel(open = false): THREE.Object3D {
  const out = new THREE.Group();
  if (!open && !chestTemplate) {
    chestTemplate = buildChest(false);
    chestTemplate.traverse(o => { if (o instanceof THREE.Mesh) sharedGeometry.add(o.geometry); });
  }
  out.add(open ? buildChest(true) : chestTemplate!.clone());
  const shade = put(
    new THREE.Mesh(
      geo('shade', () => new THREE.PlaneGeometry(1, 1)),
      occlusion,
    ),
    0,
    0.012,
    0,
    -Math.PI / 2,
  );
  shade.scale.set(1.12, 0.83, 1);
  shade.raycast = () => {};
  out.add(shade);
  const glint = new THREE.Sprite((glintMaterial ??= treasureGlint()));
  glint.raycast = () => {};
  out.add(glint);
  glint.position.set(-0.146, 0.315, 0.201);
  glint.scale.setScalar(0.12);
  // A brief reflection at the gold seam, staggered across the map.
  out.userData.anim = (time: number) => {
    const phase = time * 0.32 + out.position.x * 0.27 + out.position.z * 0.53;
    const pulse = Math.max(0, Math.cos(phase * Math.PI * 2)) ** 6;
    glint.visible = pulse > 0.02;
    glint.scale.setScalar(pulse * 0.12);
  };
  return out;
}

// Production sites share an ownership standard, but each industry has its own
// silhouette. Bake the masonry and timber together, leaving moving parts free.
const mineTimber = 0x794329,
  mineIron = 0x4c4650;
function mineHoop(r: number, width: number, color: number, tex: TexKind) {
  return mesh(new THREE.TorusGeometry(r, width, 6, 24), color, { tex });
}

function sawmill(g: THREE.Group, out: THREE.Group) {
  const shed = put(new THREE.Group(), 0.065, 0, -0.105);
  g.add(shed);
  shed.add(put(box(0.73, 0.18, 0.59, 0x847970, { tex: 'stone' }), 0, 0.07));
  shed.add(put(box(0.63, 0.39, 0.39, 0x472519, { tex: 'wood' }), 0, 0.32, -0.08));
  for (const s of sides) {
    for (const x of [-0.31, 0, 0.31]) {
      shed.add(put(box(0.054, 0.42, 0.052, 0xb17442), x, 0.33, s * 0.264));
      shed.add(put(box(0.05, 0.25, 0.04, 0xb07547), x * 0.73, 0.425, s * 0.263, 0, 0, x * 2.45));
    }
    shed.add(put(box(0.76, 0.066, 0.063, mineTimber), 0, 0.51, s * 0.264));
    shed.add(put(box(0.51, 0.057, 0.758, 0xa54020, { tex: 'roof' }), 0.207 * s, 0.651, 0, 0, 0, -s * 0.65));
    for (let j = 0; j < 5; j++) {
      const x = 0.046 + j * 0.083;
      shed.add(
        put(
          box(0.105, 0.024, 0.77, j % 2 ? 0xcb592b : 0xb74b23, { tex: 'roof' }),
          x * s,
          0.852 - x * 0.76,
          0,
          0,
          0,
          -s * 0.56,
        ),
      );
    }
    shed.add(put(box(0.51, 0.047, 0.05, 0xdd995a), s * 0.2, 0.647, 0.381, 0, 0, -s * 0.65));
  }
  shed.add(put(box(0.066, 0.068, 0.8, mineTimber), 0, 0.84));
  shed.add(put(box(0.056, 0.32, 0.05, mineTimber), 0, 0.658, 0.29));
  shed.add(put(box(0.116, 0.48, 0.12, 0x89746b, { tex: 'stone' }), 0.224, 0.714, -0.19));
  shed.add(put(box(0.155, 0.045, 0.155, 0xb7a084, { tex: 'stone' }), 0.224, 0.95, -0.19));
  const logs = new THREE.Group();
  timberPile(logs);
  logs.scale.setScalar(0.67);
  g.add(put(logs, 0.265, 0.018, 0.32, 0, 0.43));

  const wheel = new THREE.Group();
  for (const s of sides) {
    wheel.add(put(mineHoop(0.231, 0.023, 0xa05f2f, 'wood'), 0, 0, s * 0.06));
    wheel.add(put(mineHoop(0.257, 0.009, mineIron, 'metal'), 0, 0, s * 0.063));
  }
  for (let j = 0; j < 12; j++) {
    const a = (j * Math.PI) / 6;
    wheel.add(put(box(0.075, 0.025, 0.156, 0xb47239), -0.253 * Math.sin(a), 0.253 * Math.cos(a), 0, 0, 0, a));
    if (j < 4) wheel.add(put(box(0.035, 0.465, 0.074, 0xbc814b), 0, 0, 0, 0, 0, (j * Math.PI) / 4));
  }
  wheel.add(put(cyl(0.05, 0.05, 0.23, BRASS, 10), 0, 0, 0, Math.PI / 2));
  const rotor = put(bake(wheel), -0.245, 0.28, 0.325);
  out.add(rotor);
  out.userData.anim = (t: number) => {
    rotor.rotation.z = -t * 0.57;
  };
}

function orePit(g: THREE.Group, out: THREE.Group) {
  // Exposed terraces surrounding a dark shaft and a braced timber hoist.
  const ledges = [
    [0.52, 0],
    [0.49, 0.19],
    [0.38, 0.19],
    [0.365, 0.127],
    [0.28, 0.127],
    [0.25, 0.08],
    [0.2, 0.08],
    [0.18, 0.02],
  ];
  const quarry = patch(
    28,
    ledges.length - 1,
    (u, v) => {
      const a = u * Math.PI * 2;
      const [r, h] = ledges[Math.round(v * (ledges.length - 1))];
      const radius = r * (1 + 0.051 * Math.cos(a * 7) + 0.035 * Math.sin(a * 11));
      return [radius * Math.sin(a) - 0.044, h * (1 + 0.095 * Math.cos(9 * a)), radius * Math.cos(a)];
    },
    true,
  ).toNonIndexed();
  quarry.computeVertexNormals();
  g.add(coat(mesh(quarry, 0x85828a, { tex: 'crag' }), (u, v) => (1.08 - v) * (0.94 + Math.sin(59 * u) * 0.146)));
  g.add(put(cyl(0.48, 0.52, 0.08, 0x201d24, 14), 0, 0.035));
  for (let j = 0; j < 13; j++) {
    const a = j * 2.4;
    g.add(
      put(
        mineral(j % 2 ? 0x727985 : 0x4b5161, 0.106, 0.12 + 0.088 * Math.cos(a), 'ore'),
        0.45 * Math.cos(a),
        0,
        0.45 * Math.sin(a),
      ),
    );
  }
  for (const z of [-0.245, 0.048]) {
    for (const s of sides) {
      g.add(put(box(0.059, 0.956, 0.065, mineTimber), 0.207 + s * 0.122, 0.554, z, 0, 0, s * 0.222));
      g.add(put(box(0.035, 0.53, 0.04, 0xbc7846), 0.207, 0.43, z + 0.033, 0, 0, s * 0.72));
    }
    g.add(put(box(0.49, 0.058, 0.066, mineTimber), 0.206, 0.627, z));
    g.add(put(box(0.85, 0.071, 0.068, 0x98582e), 0.027, 1.005, z));
    g.add(put(box(0.046, 0.51, 0.046, mineTimber), -0.061, 0.814, z, 0, 0, 0.83));
  }
  for (const x of [-0.32, 0.193]) {
    g.add(put(cyl(0.087, 0.087, 0.406, mineIron, 14, { tex: 'metal' }), x, 1.004, -0.099, Math.PI / 2));
    g.add(put(cyl(0.031, 0.031, 0.444, BRASS, 8), x, 1.004, -0.099, Math.PI / 2));
  }
  g.add(put(box(0.52, 0.025, 0.025, 0x271b13), -0.061, 1.086, -0.1));
  const load = new THREE.Group();
  load.add(cyl(0.131, 0.099, 0.151, 0x97582c, 10, { tex: 'wood' }));
  for (const y of [-0.055, 0.054]) load.add(put(mineHoop(0.117 + y * 0.21, 0.013, mineIron, 'metal'), 0, y, 0, Math.PI / 2));
  for (let j = 0; j < 6; j++)
    load.add(put(mineral(0x8b93a2, 0.05, 0.093, 'ore'), 0.075 * Math.cos(j), 0.035, 0.075 * Math.sin(j)));
  load.add(put(mineHoop(0.13, 0.01, mineIron, 'metal'), 0, 0.053));
  const bucket = put(bake(load), -0.32, 0.49, -0.1);
  const cable = put(cyl(0.011, 0.011, 1, 0x3a251a, 6), -0.32, 0.8, -0.1);
  out.add(bucket, cable);
  out.userData.anim = (t: number) => {
    bucket.position.y = 0.5 + 0.123 * Math.sin(t * 0.84);
    cable.scale.y = 1 - bucket.position.y - 0.18;
    cable.position.y = 1 - cable.scale.y / 2;
  };
  const bin = resourceParts('ore');
  bin.scale.setScalar(0.74);
  g.add(put(bin, 0.145, 0.115, 0.336));
}

function goldMine(g: THREE.Group) {
  for (let i = 0; i < 9; i++) {
    const a = (i * Math.PI) / 8;
    const h = 0.4 + Math.sin(a) * 0.48;
    g.add(put(mineral(i % 2 ? 0x95663c : 0x66422d, 0.211, h, 'ore'), Math.cos(a) * 0.36, 0, 0.115 - Math.sin(a) * 0.408));
    g.add(
      put(
        mineral(0xffbe22, 0.064, h * 0.75, 'ore'),
        Math.cos(a) * 0.411,
        h * 0.24,
        0.25 - Math.sin(a) * 0.4,
        0,
        0,
        Math.cos(a) * 0.13,
      ),
    );
  }
  g.add(put(box(0.423, 0.327, 0.32, 0x140c07), 0, 0.15, 0.123));
  g.add(put(cyl(0.201, 0.201, 0.32, 0x140c07, 18), 0, 0.3, 0.123, Math.PI / 2));
  for (const side of sides) {
    const x = side * 0.238;
    g.add(put(box(0.105, 0.337, 0.175, 0xb38e62, { tex: 'stone' }), x, 0.168, 0.285));
    for (const y of [0.048, 0.298]) g.add(put(box(0.142, 0.067, 0.2, 0xffc339), x, y, 0.29));
    g.add(put(box(0.028, 0.285, 0.05, BRASS), x, 0.18, 0.372));
    g.add(put(box(0.024, 0.03, 0.38, 0xa29480, { tex: 'metal' }), 0.099 * side, 0.043, 0.413));
  }
  for (let i = -4; i <= 4; i++) {
    const a = (i * Math.PI) / 9;
    g.add(
      put(
        box(0.087, i === 0 ? 0.192 : 0.122, 0.19, i % 2 ? 0xc48028 : 0xffc93d),
        0.237 * Math.sin(a),
        0.316 + 0.237 * Math.cos(a),
        0.294,
        0,
        0,
        -a,
      ),
    );
  }
  g.add(put(gem(0.055, 0xffec6c), 0, 0.575, 0.401));
  for (let i = 0; i < 5; i++) g.add(put(box(0.327, 0.028, 0.042, mineTimber), 0, 0.019, 0.286 + i * 0.073));
  for (const s of sides) {
    for (const z of [0.352, 0.503])
      g.add(put(cyl(0.049, 0.049, 0.029, mineIron, 10), 0.121 * s, 0.099, z, 0, 0, Math.PI / 2));
    g.add(put(box(0.021, 0.148, 0.239, mineIron), 0.081 * s, 0.2, 0.43));
  }
  g.add(put(box(0.258, 0.126, 0.23, 0xa25f29), 0, 0.2, 0.428));
  for (let j = 0; j < 14; j++)
    g.add(
      put(
        mineral(0xffcf2d, 0.041, 0.072, 'ore'),
        Math.sin(j * 4) * 0.094,
        0.235 + 0.024 * Math.cos(j),
        0.431 + Math.cos(j * 3) * 0.069,
      ),
    );
}

function alchemyLab(g: THREE.Group) {
  const x = -0.085,
    z = -0.1;
  g.add(put(cyl(0.452, 0.496, 0.128, 0x968372, 20, { tex: 'stone' }), 0, 0.05));
  g.add(put(cyl(0.291, 0.315, 0.553, 0xe8d1a9, 16, { tex: 'stone' }), x, 0.361, z));
  for (const y of [0.174, 0.571, 0.628]) g.add(put(cyl(0.33, 0.336, 0.035, y === 0.571 ? BRASS : 0xaa8363, 16), x, y, z));
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const bay = put(new THREE.Group(), x + Math.sin(a) * 0.302, 0.362, z + Math.cos(a) * 0.302, 0, a);
    g.add(bay);
    bay.add(box(0.091, 0.238, 0.023, 0x362021));
    bay.add(put(box(0.053, 0.184, 0.028, 0xffbb42), 0, 0, 0.001));
    bay.add(put(box(0.009, 0.21, 0.035, 0x623821)));
    bay.add(put(cyl(0.023, 0.03, 0.366, 0xffe5ba, 8, { tex: 'stone' }), 0.12, 0, -0.018));
  }
  g.add(
    put(
      sculpt(
        0x259797,
        'metal',
        [
          [0, 0.34, 0.34],
          [0.07, 0.332, 0.332],
          [0.182, 0.257, 0.257],
          [0.244, 0.172, 0.172],
          [0.28, 0.058, 0.058],
        ],
        24,
      ),
      x,
      0.65,
      z,
    ),
  );
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    g.add(
      put(
        sweep(
          BRASS,
          'gold',
          [
            [0, 0, 0.345],
            [0, 0.095, 0.328],
            [0, 0.222, 0.22],
            [0, 0.28, 0.049],
          ],
          0.013,
          0.009,
        ),
        x,
        0.65,
        z,
        0,
        a,
      ),
    );
  }
  g.add(put(cone(0.054, 0.195, BRASS), x, 1.012, z), put(ball(0.058, BRASS), x, 0.949, z));
  // Distillation coil and two receiving vessels.
  const coil: Point[] = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i * Math.PI) / 6;
    coil.push([0.314 + Math.sin(a) * 0.081, 0.26 + i * 0.009, 0.036 + Math.cos(a) * 0.081]);
  }
  g.add(sweep(0xe89a45, 'gold', coil, 0.018, 0.018));
  g.add(put(cyl(0.054, 0.066, 0.59, 0x866042, 12), 0.314, 0.41, 0.036));
  for (const [px, py, pz, color] of [
    [0.197, 0.228, 0.293, 0x458adc],
    [-0.093, 0.26, 0.328, 0xccf0ff],
  ]) {
    g.add(put(ball(0.116, color, { tex: 'metal' }, 2), px, py, pz));
    g.add(put(cyl(0.035, 0.041, 0.111, BRASS), px, py + 0.133, pz));
    g.add(put(mineHoop(0.109, 0.012, BRASS, 'gold'), px, py - 0.031, pz, Math.PI / 2));
    g.add(
      sweep(
        0xd59046,
        'gold',
        [
          [px, py + 0.18, pz],
          [px, py + 0.269, pz],
          [px, py + 0.285, 0.22],
          [px, py + 0.285, 0.077],
        ],
        0.021,
        0.02,
      ),
    );
  }
}

function sulfurDune(g: THREE.Group, out: THREE.Group) {
  const vapor = Array.from({ length: 8 }, () => {
    const puff = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: mask('aura'),
        color: 0xfff6ca,
        transparent: true,
        depthWrite: false,
      }),
    );
    puff.raycast = () => {};
    out.add(puff);
    return puff;
  });
  out.userData.anim = (t: number) => {
    vapor.forEach((puff, i) => {
      const k = (t * 0.49 + i * 0.375) % 1;
      const drift = (0.15 + 0.055 * Math.sin(t * 2 + i)) * k;
      puff.position.set((i % 2 ? -0.17 : 0.19) - drift, (i % 2 ? 0.796 : 0.56) + 0.47 * k, i % 2 ? -0.108 : -0.17);
      puff.scale.setScalar(0.172 + 0.37 * k);
      puff.material.opacity = 0.45 * Math.sin(k * Math.PI);
    });
  };
  for (let j = 0; j < 15; j++) {
    const a = (j * Math.PI * 2) / 15;
    g.add(
      put(
        mineral(j % 3 ? 0x595056 : 0xad7628, 0.132, 0.15 + 0.065 * Math.sin(4 * a), 'ore'),
        0.425 * Math.sin(a),
        0,
        0.411 * Math.cos(a),
      ),
    );
  }
  for (const [x, z, h, r] of [
    [-0.17, -0.108, 0.796, 0.301],
    [0.19, -0.17, 0.56, 0.213],
    [0.046, 0.184, 0.333, 0.241],
    [-0.31, 0.18, 0.25, 0.14],
  ]) {
    // An open scalloped crater with mineral deposits built up in bands.
    const profile = [
      [1, 0],
      [1, 0.15],
      [0.65, 0.36],
      [0.43, 0.79],
      [0.34, 1],
      [0.22, 1],
      [0.18, 0.77],
    ];
    const vent = patch(
      30,
      6,
      (u, v) => {
        const a = u * Math.PI * 2;
        const [w, y] = profile[Math.round(v * 6)];
        const radius = r * w * (1 + 0.077 * Math.cos(a * 9) + 0.069 * Math.sin(a * 5));
        return [radius * Math.sin(a), y * h * (1 + Math.sin(a * 5) * 0.054), radius * Math.cos(a)];
      },
      true,
    );
    g.add(
      put(
        coat(mesh(vent, 0xffc518, { tex: 'crag' }), (_, v) => 0.46 + 1.18 * v),
        x,
        0,
        z,
      ),
    );
    g.add(put(cyl(r * 0.226, r * 0.2, 0.03, 0x77321a, 12), x, h * 0.885, z));
    for (let j = 0; j < 9; j++) {
      const a = j * 2.39;
      g.add(
        put(
          mineral(j % 3 ? 0xffd635 : 0xff931d, r * 0.225, h * (0.42 + 0.23 * Math.sin(j * 5)), 'ore'),
          x + r * 0.637 * Math.sin(a),
          h * 0.14,
          z + r * 0.637 * Math.cos(a),
          Math.cos(a) * 0.29,
          0,
          -Math.sin(a) * 0.29,
        ),
      );
    }
  }
}

function crystalCavern(g: THREE.Group) {
  for (let j = 0; j < 10; j++) {
    const a = (j * Math.PI) / 9;
    g.add(
      put(
        mineral(j % 2 ? 0x473144 : 0x653246, 0.172, 0.264 + 0.49 * Math.sin(a), 'ore'),
        0.395 * Math.cos(a),
        0,
        0.053 - 0.327 * Math.sin(a),
        0,
        0,
        Math.cos(a) * 0.21,
      ),
    );
  }
  g.add(put(cyl(0.41, 0.485, 0.113, 0x552235, 12, { tex: 'crag' }), 0, 0.05));
  for (const [x, z, r, h, lean] of [
    [-0.07, 0, 0.178, 1.04, -0.098],
    [-0.221, 0.039, 0.128, 0.75, 0.359],
    [0.14, 0.038, 0.139, 0.716, -0.46],
    [0.02, 0.202, 0.123, 0.536, -0.305],
  ]) {
    g.add(put(mineral(0xf30d49, r, h, 'shard'), x, 0.061, z, 0.15, 0.3, lean));
  }
  for (let j = 0; j < 14; j++) {
    const a = (j * Math.PI) / 13;
    g.add(
      put(
        mineral(j % 3 ? 0xe51452 : 0xff6983, 0.063, 0.18 + 0.089 * Math.sin(j * 4), 'shard'),
        0.405 * Math.cos(a),
        0,
        0.38 * Math.sin(a),
        0.25,
        0,
        -0.47 * Math.cos(a),
      ),
    );
  }
}

function gemPond(g: THREE.Group, out: THREE.Group) {
  g.add(put(cyl(0.461, 0.437, 0.127, 0x0badae, 24, { tex: 'plain' }), 0, 0.055));
  for (let i = 0; i < 23; i++) {
    const a = (i / 23) * Math.PI * 2;
    const height = 0.148 + Math.max(0, -Math.cos(a)) ** 4 * 0.336;
    g.add(
      put(
        mineral(i % 3 ? 0x627351 : 0x434c43, 0.104, height + 0.045 * Math.sin(i * 2), 'ore'),
        0.456 * Math.sin(a),
        0,
        0.431 * Math.cos(a),
      ),
    );
  }
  for (const [x, z, color] of [
    [-0.31, 0.211, 0x0ed795],
    [0.331, 0.145, 0x237bfa],
    [0.248, -0.237, 0xa842f7],
    [-0.252, -0.241, 0xa251ef],
  ]) {
    for (const s of [-1, 0, 1]) {
      const h = (s === 0 ? 0.418 : 0.241) - 0.364 * z + 0.042 * Math.sin(21 * x + 3.6 * s);
      g.add(
        put(
          mineral(color, s === 0 ? 0.11 : 0.077, h, s === 0 ? 'gem' : 'shard'),
          x + s * 0.082,
          0.085,
          z + 0.043 * s,
          0.132,
          s,
          -0.35 * s,
        ),
      );
    }
  }
  // A single thin sheet curls over the cliff and spreads at the pool.
  const cascade = patch(34, 15, (u, v) => {
    const wave = 0.007 * Math.sin(39 * u + v * 3) + 0.004 * Math.sin(79 * u - v * 4);
    return [(u - 0.5) * (0.214 + 0.068 * v), 0.507 - 0.398 * v * v + wave, -0.403 + v * 0.243 + wave];
  });
  g.add(
    coat(
      mesh(cascade, 0x8ed9df, { tex: 'plain' }),
      (u, v) => 0.78 + Math.sin(82 * u + 2 * v) * 0.21 + Math.pow(v, 5) + 0.35 * Math.cos(21 * u),
    ),
  );
  for (let j = 0; j < 28; j++) {
    const x = 0.129 * Math.cos(2.4 * j);
    g.add(put(ball(0.019 + 0.01 * Math.sin(j), 0xbff8ff, { tex: 'plain' }, 0), x, 0.133, -0.152 + Math.cos(j * 4) * 0.022));
  }
  const ripple = put(mineHoop(0.18, 0.007, 0x9dfbff, 'plain'), 0, 0.123, -0.135, Math.PI / 2);
  out.add(ripple);
  out.userData.anim = (t: number) => {
    ripple.scale.setScalar(0.72 + 0.234 * Math.sin(t * 3));
  };
}

/** Release the unique baked parts of map sites. Rigs and towns have their
 * own lifecycle. Shared primitives and pickup templates span campaigns. */
export function disposeScenery(root: THREE.Object3D) {
  root.traverse(o => {
    if (o instanceof THREE.Mesh && !sharedGeometry.has(o.geometry)) o.geometry.dispose();
  });
  // Mine flags are tinted per instance. Other scenery materials are shared.
  root.userData.flag?.material.dispose();
  root.userData.vortex?.dispose();
}

export function mineModel(res: ResId): THREE.Group {
  const g = new THREE.Group(),
    out = new THREE.Group();
  const sites: Record<ResId, (group: THREE.Group, root: THREE.Group) => void> = {
    wood: sawmill,
    ore: orePit,
    gold: goldMine,
    mercury: alchemyLab,
    sulfur: sulfurDune,
    crystal: crystalCavern,
    gems: gemPond,
  };
  sites[res](g, out);
  if (res === 'gold' || res === 'crystal') {
    const glint = new THREE.Sprite((glintMaterial ??= treasureGlint()));
    glint.raycast = () => {};
    out.add(glint);
    if (res === 'gold') glint.position.set(0, 0.32, 0.478);
    else glint.position.set(0.074, 0.892, 0.219);
    out.userData.anim = (t: number) => {
      glint.scale.setScalar(0.209 * Math.max(0, Math.sin(t * 2.63)) ** 9);
    };
  }
  g.add(put(cyl(0.017, 0.021, 1.122, mineTimber, 8), 0.41, 0.55, 0.232));
  g.add(put(ball(0.034, BRASS), 0.41, 1.123, 0.232));
  out.add(bake(g));
  const flag = mesh(
    patch(14, 5, (u, v) => [
      u * (0.36 - 0.075 * Math.sin(v * Math.PI)),
      0.2 * v - 0.024 * u,
      u * 0.054 * Math.sin(u * 8 + v),
    ]),
    0x9a9a9a,
    { tex: 'cloth', double: true },
  );
  flag.material = (flag.material as THREE.MeshStandardMaterial).clone();
  flag.position.set(0.41, 0.89, 0.232);
  flag.castShadow = true;
  out.add(flag);
  out.userData.flag = flag;
  return out;
}

const artifactMaterials = new Map<string, THREE.SpriteMaterial>();

function artifactMaterial(id: string) {
  const cached = artifactMaterials.get(id);
  if (cached) return cached;
  const { x, y, size } = artifactFrame(id);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.shadowColor = '#ffba36';
  ctx.shadowBlur = 14;
  ctx.drawImage(artifactSheet, x, y, size, size, 21, 21, 150, 150);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map, depthWrite: false, toneMapped: false });
  artifactMaterials.set(id, material);
  return material;
}

export function artifactModel(id: string): THREE.Group {
  const out = new THREE.Group();
  const g = new THREE.Group();
  g.add(put(cyl(.25,.32,.12,0x46404a,8),0,.05,0));
  g.add(put(cyl(.254,.26,.035,BRASS,8),0,.119,0));
  g.add(put(cyl(.21,.22,.09,0x50485c,8),0,.177,0));
  g.add(put(cyl(.29,.24,.067,BRASS,8),0,.25,0));
  g.add(put(cyl(.25,.25,.021,0x52222b,8),0,.289,0));
  out.add(bake(g));
  const relic = new THREE.Sprite(artifactMaterial(id));
  relic.scale.setScalar(.91);
  relic.position.y = .86;
  out.add(relic);
  out.userData.anim = (t: number) => {
    relic.position.y = .86 + Math.sin(t * 2) * .04;
  };
  return out;
}

function swordPeak() {
  const g = new THREE.Group();
  g.add(put(rock(0.34, 0x635963, 4), 0, 0.09, 0));
  for (let i = 0; i < 11; i++) {
    const a = i * Math.PI * 2 / 11;
    g.add(put(rock(0.09 + (i % 3) * 0.034, i % 2 ? 0x918479 : 0x554856, i % 5),
      0.34 * Math.sin(a), 0.035, 0.32 * Math.cos(a), 0, a));
  }
  for (const s of sides) {
    const standard = put(new THREE.Group(), s * 0.29, 0, -0.16, 0, 0, -s * 0.085);
    standard.add(put(cyl(0.014, 0.022, 0.86, WOOD), 0, 0.43));
    standard.add(put(gem(0.044, BRASS), 0, 0.88));
    standard.add(put(cyl(0.012, 0.012, 0.29, BRASS), 0, 0.81, 0, 0, 0, Math.PI / 2));
    const cloth = (u: number, v: number): Point => [
      (u - 0.5) * 0.25, 0.81 - (0.51 - 0.2 * Math.abs(u - 0.5)) * v,
      0.02 + 0.027 * Math.sin(10 * u + v) + 0.06 * v * v,
    ];
    standard.add(mesh(patch(16, 8, cloth), 0xe51e25, { tex: 'cloth' }));
    standard.add(mesh(patch(16, 1, (u,v) => {
      const [x,y,z] = cloth(u, 0.86 + v * 0.065);
      return [x,y,z + 0.004];
    }), BRASS, { tex: 'gold' }));
    g.add(standard);
  }
  const sword = put(new THREE.Group(), 0, 0, 0.04, -0.14);
  sword.add(sculpt(0xeaf6ff, 'metal', [[0.19,0.048,0.025],[0.8,0.095,0.048],[0.91,0.082,0.042]], 4));
  sword.add(put(cyl(0.043, 0.048, 0.31, 0x582729, 12, {tex:'leather'}), 0, 1.055));
  for (let i = 0; i < 6; i++)
    sword.add(put(cyl(0.049, 0.049, 0.014, BRASS), 0, 0.96 + i * 0.044, 0, 0, 0, 0.16));
  for (const s of sides) {
    sword.add(sweep(BRASS, 'gold', [[0,0.91,0],[s*0.17,0.89,0],[s*0.31,0.82,0]], 0.064, 0.026));
    sword.add(put(gem(0.049, BRASS), s*0.31, 0.82));
    sword.add(put(gem(0.059, 0xed1926), 0, 0.91, s*0.067));
  }
  sword.add(put(gem(0.095, BRASS), 0, 0.91), put(gem(0.081, BRASS), 0, 1.22));
  g.add(sword);
  return bake(g);
}

function shieldBastion() {
  const g = new THREE.Group();
  const stone = { tex: 'stone' } as const;
  g.add(put(cyl(0.39, 0.47, 0.18, 0x766f69, 24, stone), 0, 0.07));
  g.add(put(cyl(0.35, 0.37, 0.56, 0x625953, 24, stone), 0, 0.4));
  for (let row = 0; row < 5; row++) {
    for (let i = 0; i < 12; i++) {
      const a = (i + (row % 2) / 2) * Math.PI / 6;
      const r = 0.36 - row * 0.005;
      const tint = [0xaaa69a,0xd1c5ad,0xbeb7a6][(i + row) % 3];
      g.add(put(box(0.2, 0.101, 0.081, tint, stone), r*Math.sin(a), 0.2 + row*0.11, r*Math.cos(a), 0, a));
    }
  }
  g.add(put(cyl(0.455, 0.38, 0.096, 0xada594, 24, stone), 0, 0.73));
  g.add(put(cyl(0.46, 0.46, 0.052, 0xe4d7b9, 24, stone), 0, 0.8));
  g.add(put(cyl(0.34, 0.34, 0.02, 0x665449, 24, {tex:'wood'}), 0, 0.82));
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5;
    g.add(put(box(0.153, 0.16, 0.123, 0xd3c9af, stone), 0.39*Math.sin(a), 0.9, 0.39*Math.cos(a), 0, a));
  }
  for (let i = 0; i < 4; i++) {
    const face = put(new THREE.Group(), 0, 0, 0, 0, i*Math.PI/2);
    const shield = put(new THREE.Group(), 0, 0.54, 0.42, -0.23);
    for (const inset of [false, true]) {
      const k = inset ? 0.85 : 1;
      shield.add(mesh(patch(12,12,(u,v) => {
        const x = (u-0.5)*2;
        return [x*0.233*k*Math.sqrt(1-(1-v)**3), (v-0.5)*0.56*k,
          (inset ? 0.012 : 0) + 0.065*(1-x*x*k*k)];
      }), inset ? 0x1553cc : BRASS, {tex: inset ? 'metal' : 'gold'}));
    }
    shield.add(put(box(0.046,0.345,0.018,BRASS),0,0,0.082));
    shield.add(put(box(0.27,0.045,0.018,BRASS),0,0.061,0.082));
    shield.add(put(gem(0.052,IVORY),0,0.061,0.092));
    face.add(shield);
    g.add(face);
  }
  return bake(g);
}

const STAT_COLORS = { sp: 0xc050ff, kn: 0x40e0d0 };

export function statStoneModel(stat: StatId): THREE.Group {
  const out = new THREE.Group();
  if (stat === 'atk' || stat === 'def') {
    out.add(stat === 'atk' ? swordPeak() : shieldBastion());
    out.rotation.y = 0.26;
    return out;
  }
  const g = new THREE.Group();
  g.add(put(box(0.4, 0.08, 0.4, 0x4a4a52), 0, 0.04, 0));
  g.add(put(cyl(0.09, 0.16, 0.85, 0x5a5a66, 4), 0, 0.5, 0, 0, Math.PI / 4));
  out.add(bake(g));
  out.add(put(cone(0.12, 0.18, STAT_COLORS[stat], 4, { emissive: STAT_COLORS[stat] }), 0, 1.01, 0, 0, Math.PI / 4));
  return out;
}

export function learnStoneModel(): THREE.Group {
  const out = new THREE.Group();
  const g = new THREE.Group();
  for (const x of [-0.22, 0.22]) g.add(put(box(0.13, 0.62, 0.14, 0x8a8a8a), x, 0.31, 0, 0, 0, x * 0.2));
  g.add(put(box(0.66, 0.12, 0.16, 0x9a9a9a), 0, 0.67, 0));
  out.add(bake(g));
  out.add(put(gem(0.08, 0x9fe0ff, { emissive: 0x60c0ff }), 0, 0.36, 0));
  return out;
}

export function wellModel(): THREE.Group {
  const out = new THREE.Group();
  const g = new THREE.Group();
  g.add(put(cyl(0.26, 0.29, 0.22, 0x9a958c, 10), 0, 0.11, 0));
  for (const x of [-0.24, 0.24]) g.add(put(box(0.04, 0.5, 0.04, WOOD), x, 0.45, 0));
  g.add(put(cone(0.38, 0.2, 0x8a3a2a, 4), 0, 0.8, 0, 0, Math.PI / 4));
  out.add(bake(g));
  out.add(put(cyl(0.21, 0.21, 0.02, 0x40a0ff, 10, { emissive: 0x2080ff }), 0, 0.215, 0));
  return out;
}

export function windmillModel(): THREE.Group {
  const out = new THREE.Group();
  const g = new THREE.Group();
  g.add(put(cyl(0.17, 0.27, 0.85, 0xd8ccb0, 12, { tex: 'stone' }), 0, 0.42, 0));
  g.add(put(cone(0.23, 0.26, 0x8a3a2a, 12, { tex: 'roof' }), 0, 0.98, 0));
  for (const y of [0.054, 0.59, 0.84])
    g.add(put(cyl(0.298 - y * 0.118, 0.3 - y * 0.118, 0.052, WOOD, 12, { tex: 'wood' }), 0, y, 0));
  for (let j = 0; j < 6; j++) {
    const a = (j * Math.PI) / 3;
    g.add(put(box(0.061, 0.106, 0.024, 0x362b24, { tex: 'wood' }), 0.224 * Math.sin(a), 0.404, 0.224 * Math.cos(a), 0, a));
  }
  g.add(put(box(0.12, 0.2, 0.03, 0x4a3a2a), 0, 0.1, 0.25));
  out.add(bake(g));
  // Bake in axle-local coordinates. A translation baked into the vertices
  // would make the hub orbit the base of the mill as the blades turn.
  const blades = new THREE.Group();
  blades.add(put(cyl(0.053, 0.056, 0.22, 0xb58b50, 12, { tex: 'metal' }), 0, 0, -0.068, Math.PI / 2));
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i * Math.PI) / 2;
    arm.add(put(box(0.104, 0.452, 0.011, 0xf0e8d0, { tex: 'cloth' }), 0.052, 0.346, 0));
    for (const x of [0, 0.103]) arm.add(put(box(0.012, x ? 0.46 : 0.578, 0.02, WOOD), x, x ? 0.346 : 0.286, 0));
    for (let k = 0; k < 6; k++) arm.add(put(box(0.143, 0.011, 0.014, 0x865320), 0.048, 0.127 + k * 0.088, 0.012));
    blades.add(arm);
  }
  const rotor = put(bake(blades), 0, 0.78, 0.305);
  out.add(rotor);
  out.userData.anim = (t: number) => (rotor.rotation.z = t * 0.9);
  return out;
}

/** Small fantasy siege cart outside the attacker's deployment area. */
export function siegeCart(color: number) {
  const g = new THREE.Group();
  const timber = 0x774424, rim = 0x453a34, gold = 0xe1ab4c;
  for (const s of [-1,1]) {
    g.add(put(box(1.48,0.19,0.18,timber),0,0.34,s*0.33));
    g.add(put(box(0.15,0.8,0.14,timber),0.24,0.76,s*0.33,0,0,-0.16));
    g.add(put(box(0.15,0.91,0.14,timber),0,0.72,s*0.33,0,0,-0.68));
    g.add(put(box(0.24,0.38,0.04,color),0.18,0.64,s*0.45));
    g.add(put(box(0.1,0.1,0.05,gold),0.18,0.64,s*0.46,0,0,Math.PI/4));
    for (const x of [-0.47,0.47]) {
      g.add(put(cyl(0.3,0.3,0.13,rim,16),x,0.3,s*0.49,Math.PI/2));
      g.add(put(cyl(0.24,0.24,0.15,0x9d6236,16),x,0.3,s*0.49,Math.PI/2));
      for (let i=0;i<4;i++) g.add(put(box(0.44,0.04,0.04,timber),x,0.3,s*0.57,0,0,i*Math.PI/4));
      g.add(put(ball(0.075,gold),x,0.3,s*0.59));
    }
  }
  g.add(put(cyl(.11,.11,.99,rim,12),.19,1,0,Math.PI/2));
  const beam=new THREE.Group();
  beam.add(put(box(1.66,.14,.18,timber),-.26,0,0));
  beam.add(put(cyl(.27,.16,.18,rim,10),-.93,.12));
  beam.add(put(box(.24,.38,.36,rim),.49,0,0));
  const cart=bake(g), arm=put(bake(beam),.19,1,0,0,0,.48);
  const load=put(ball(.21,0x625950),-.93,.32,0);
  arm.add(load);
  cart.add(arm);
  return {cart,arm,load};
}

export function moatBanks() {
  const g = new THREE.Group();
  for (const side of [-1,1]) {
    for (let i=0;i<16;i++) {
      g.add(put(box(0.14,0.085,0.245,i%3 ? 0x897e6a : 0xafa58d,{tex:'stone'}),side*0.44,0.01,i/4-1.875));
      const ripple = 0.05+0.18*Math.sin(i*13);
      g.add(put(box(0.014,0.01,0.11,0x71aaa7),side*(0.15+ripple),0.014,i/4-1.875));
    }
    g.add(put(box(0.79,0.085,0.09,0x918678),0,0.01,side*1.95));
  }
  return bake(g);
}

/** Independently destructible two-cell stretch of the town perimeter. */
export function siegeSection(gate: boolean, tier: number, banner: number, tower: boolean) {
  const group = new THREE.Group();
  const stone = { tex: 'stone' } as const;
  const wood = { tex: 'wood' } as const;
  const ashlar = [0x95897a, 0xb6a995, 0xa69988, 0x918a81];
  const trim = 0xd9c7a6, iron = 0x433e38;
  if (gate || !tier) {
    for (let i = 0; i < 14; i++) {
      const z = (i - 6.5) / 7;
      const height = gate ? 1.1 - 0.23*z*z : 0.78 + 0.06*Math.cos(i*3);
      group.add(put(box(0.21,height,0.137,i%2 ? 0x794423 : 0x945933,wood),0,height/2,z));
      if (!gate) group.add(put(cone(0.094,0.19,0xc19362,5,wood),0,height+0.09,z));
    }
    for (const y of [0.24,0.65]) {
      for(const s of [-1,1]) group.add(put(box(.26,.075,.98,iron),0,y,s*.493));
      for (let i=-4;i<=4;i++) group.add(put(box(0.28,0.034,0.034,0xe4af59),0,y,i*0.21));
    }
    if (gate) for (const z of [-0.9,0.9]) {
      group.add(put(box(0.49,1.25,0.22,ashlar[1],stone),0,0.625,z));
      group.add(put(box(0.55,0.11,0.28,trim,stone),0,1.26,z));
      group.add(put(cone(0.24,0.38,banner,4),0,1.5,z));
    }
  } else {
    for (let row=0;row<5;row++) {
      for (let i=0;i<5;i++) {
        const z = (i-2)*0.4;
        group.add(put(box(0.54-row*0.027,0.165,0.394,ashlar[(row*3+i)%4],stone),0,0.086+row*0.17,z));
      }
    }
    for(let i=-2;i<=2;i++) group.add(put(box(.58,.085,.395,trim,stone),0,.87,i*.4));
    for (let i=-2;i<=2;i++) group.add(put(box(0.49,0.21,0.24,ashlar[1],stone),0,1,i*0.4));
    if (tower) {
      for(let i=0;i<8;i++) {
        const r=.49-i*.0075;
        group.add(put(cyl(r-.009,r,.188,ashlar[i%4],12,stone),0,.095+i*.19));
      }
      for (const h of [0.23,1.43,1.58]) group.add(put(cyl(0.53,0.51,0.09,trim,12,stone),0,h));
      for (let i=0;i<8;i++) {
        const a = i*Math.PI/4;
        group.add(put(box(0.09,0.53,0.09,iron),0.4*Math.sin(a),1.8,0.4*Math.cos(a)));
      }
      group.add(put(cone(0.64,0.78,banner,8),0,2.43));
      group.add(put(cone(0.09,0.38,0xe9b446,8),0,2.89));
    } else {
      for (const side of [-1,1]) {
        group.add(put(box(0.06,0.58,0.35,banner),side*0.28,0.58));
        group.add(put(box(0.08,0.14,0.14,0xffd264),side*0.29,0.61,0,Math.PI/4));
      }
    }
  }
  return group;
}

export { box, cyl, cone, gem, ball, put, oval, sweep, mesh, rock };

export function havenExterior(buildings: string[], color: number, tier: number) {
  const g = new THREE.Group();
  const pale = 0xefe2c5, wall = 0xc6baa4, base = 0x827865, roof = 0x2852a2, eaves = 0x263351, light = 0xffda77;
  const stone: MatOpts = { tex: 'stone' };
  const gold: MatOpts = { tex: 'gold' };
  const has = (id: string) => buildings.includes(id);
  const hall = has('hall4') ? 3 : has('hall3') ? 2 : has('hall2') ? 1 : 0;

  function masonry(x: number, y: number, z: number, w: number, h: number, d: number, tint = wall) {
    g.add(put(box(w, h, d, tint, stone), x, y, z));
  }

  function spire(x: number, z: number, h: number, r: number, pointed = true) {
    const tower = put(new THREE.Group(), x, 0, z);
    g.add(tower);
    const n = 16;
    const band = (y: number, top: number, bottom: number, height: number, tint: number, tex: TexKind = 'stone') =>
      tower.add(put(cyl(r * top, r * bottom, height, tint, n, { tex }), 0, y, 0));
    band(h / 2, 1, 1, h, wall);
    band(0.075, 1.03, 1.17, 0.23, base);
    band(0.205, 1.06, 1.09, 0.044, pale);
    band(h - 0.13, 1.2, 1, 0.11, base);
    band(h - 0.048, 1.22, 1.22, 0.074, pale);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const face = put(new THREE.Group(), 0, 0, 0, 0, a);
      tower.add(face);
      face.add(put(box(r * 0.49, 0.132, r * 0.37, wall, stone), 0, h + 0.045, r * 1.026));
      face.add(put(box(r * 0.54, 0.027, r * 0.41, pale, stone), 0, h + 0.119, r * 1.026));
      face.add(put(box(0.048, 0.17, 0.025, 0x251d1b, { tex: 'plain' }), 0, h - 0.308, r));
      face.add(put(box(0.078, 0.032, 0.054, pale, stone), 0, h - 0.395, r));
      face.add(put(box(r * 0.32, 0.094, 0.061, wall, stone), 0, h - 0.14, r * 1.102, 0.33));
      if (i % 2 === 0) face.add(put(box(0.019, 0.115, 0.01, light, { tex: 'plain' }), 0, h - 0.302, r + 0.014));
    }
    if (!pointed) return;
    const rise = r * 2.43;
    band(h + 0.064, 1.02, 1.25, 0.12, eaves, 'roof');
    band(h + 0.126, 1.06, 1.07, 0.025, BRASS, 'gold');
    tower.add(put(cone(r * 1.08, rise, roof, n, { tex: 'roof' }), 0, h + 0.134 + rise / 2, 0));
    for (const t of [0.28, 0.58]) {
      const width = 1.08 * (1 - t);
      band(h + 0.134 + rise * t, width, width + 0.11, 0.032, eaves, 'roof');
    }
    band(h + 0.104 + rise, 0.045, 0.19, 0.086, BRASS, 'gold');
    tower.add(put(gem(0.043, BRASS, gold), 0, h + 0.135 + rise, 0));
    tower.add(put(cone(0.023, 0.131, BRASS, 8, gold), 0, h + 0.201 + rise, 0));
  }

  // A stepped plinth, continuous curtain walls and a roof over the lower hall.
  const rampart = [0.56, 0.74, 0.81, 0.88][tier];
  masonry(0, 0.02, 0, 2.85, 0.22, 1.83, base);
  masonry(0, rampart / 2, 0, 2.68, rampart, 1.68);
  masonry(0, 0.155, 0, 2.76, 0.063, 1.75, pale);
  masonry(0, rampart - 0.082, 0, 2.76, 0.064, 1.75, base);
  masonry(0, rampart - 0.026, 0, 2.81, 0.05, 1.8, pale);
  const lowerRoof = cyl(0.85, 1.77, 0.4, roof, 4, { tex: 'roof' });
  lowerRoof.geometry.rotateY(Math.PI / 4).scale(1, 1, 0.6);
  g.add(put(lowerRoof, 0, rampart + 0.19, 0));
  for (const s of sides) {
    if (tier) {
      for (let i = -5; i <= 5; i++) masonry(i * 0.216, rampart + 0.056, s * 0.823, 0.129, 0.128, 0.132, pale);
      for (let i = -3; i <= 3; i++) masonry(s * 1.326, rampart + 0.056, i * 0.203, 0.13, 0.128, 0.125, pale);
      spire(s * 1.18, 0.659, tier === 3 ? 1.67 : rampart + 0.326, tier === 3 ? 0.272 : 0.233, tier >= 2);
    }
    spire(s * 1.17, -0.659, [1.04, 1.27, 1.73, 2.06][tier], tier >= 2 ? 0.26 : 0.21);
    for (const z of [-0.33, 0, 0.33]) {
      masonry(s * 1.342, 0.37, z, 0.025, 0.167, 0.043, 0x271f23);
      masonry(s * 1.356, 0.369, z, 0.009, 0.102, 0.02, light);
    }
  }

  // Tall central keep with a ridge, flanking turrets and a flying standard.
  const top = 1.32 + hall * 0.093 + [0, 0.09, 0.36, 0.65][tier];
  masonry(0, top / 2, -0.232, 1.38, top, 0.994);
  masonry(0, top - 0.352, -0.232, 1.415, 0.048, 1.03, pale);
  masonry(0, top - 0.043, -0.232, 1.46, 0.09, 1.067, pale);
  for (const s of sides) {
    for (let i = -2; i <= 2; i++) {
      const z = -0.232 + s * 0.503;
      masonry(i * 0.179, top - 0.203, z, 0.081, 0.188, 0.024, eaves);
      masonry(i * 0.179, top - 0.209, z + s * 0.014, 0.044, 0.14, 0.016, light);
      masonry(i * 0.179, top - 0.177, z + s * 0.025, 0.061, 0.016, 0.013, eaves);
      masonry(i * 0.179, top - 0.305, z + s * 0.012, 0.117, 0.024, 0.058, pale);
    }
    for (const z of [-0.2, -0.01, 0.18]) {
      masonry(s * 0.691, top - 0.201, z, 0.024, 0.185, 0.082, eaves);
      masonry(s * 0.706, top - 0.207, z, 0.016, 0.142, 0.044, light);
    }
    if (tier || hall > 0) spire(s * 0.628, -0.539, top + 0.208, 0.168);
    if (tier === 3) spire(s * 0.644, 0.235, top - 0.068, 0.176);
  }
  const crown = cyl(0.336, 0.865, 0.518, roof, 4, { tex: 'roof' });
  crown.geometry.rotateY(Math.PI / 4).scale(1.25, 1, 0.94);
  g.add(put(crown, 0, top + 0.253, -0.232));
  for (const s of sides) {
    for (const t of sides) {
      g.add(sweep(BRASS, 'gold', [
        [s * 0.765, top, -0.232 + t * 0.575],
        [s * 0.53, top + 0.26, -0.232 + t * 0.401],
        [s * 0.296, top + 0.514, -0.232 + t * 0.223],
      ], 0.023, 0.016));
    }
    g.add(put(box(1.534, 0.032, 0.035, BRASS, gold), 0, top - 0.003, -0.232 + s * 0.574));
    g.add(put(box(0.035, 0.032, 1.163, BRASS, gold), s * 0.765, top - 0.003, -0.232));
  }
  masonry(0, top + 0.526, -0.232, 0.63, 0.052, 0.478, eaves);
  g.add(put(cyl(0.014, 0.02, 0.55, BRASS, 8, gold), 0, top + 0.799, -0.232));
  g.add(put(gem(0.043, BRASS, gold), 0, top + 1.077, -0.232));
  g.add(
    put(
      mesh(
        patch(16, 5, (u, v) => [
          u * (0.563 - 0.125 * Math.sin(Math.PI * v)),
          0.266 * v - 0.049 * u,
          u * 0.091 * Math.sin(u * 8 + v),
        ]),
        color,
        { tex: 'cloth', double: true },
      ),
      0,
      top + 0.77,
      -0.232,
    ),
  );

  // Closed arched gate, dressed arch stones and two heraldic banners.
  masonry(0, 0.442, 0.813, 0.773, 0.886, 0.281);
  masonry(0, 0.884, 0.813, 0.806, 0.073, 0.324, pale);
  g.add(put(cyl(0.085, 0.085, 0.038, BRASS, 12, gold), 0, 0.777, 0.966, Math.PI / 2));
  g.add(put(box(0.082, 0.082, 0.041, color, { tex: 'cloth' }), 0, 0.777, 0.978, 0, 0, Math.PI / 4));
  for (let i = -2; i <= 2; i++) masonry(i * 0.173, 0.97, 0.89, 0.108, 0.128, 0.171, pale);
  g.add(put(box(0.446, 0.395, 0.043, 0x4d2d1f, { tex: 'wood' }), 0, 0.195, 0.962));
  g.add(put(cyl(0.223, 0.223, 0.041, 0x4d2d1f, 24, { tex: 'wood' }), 0, 0.39, 0.962, Math.PI / 2));
  for (let j = 0; j < 11; j++) {
    const a = ((j + 0.5) * Math.PI) / 11;
    g.add(
      put(
        box(0.075, j === 5 ? 0.144 : 0.094, 0.083, j % 2 ? pale : wall, stone),
        0.264 * Math.cos(a),
        0.39 + 0.264 * Math.sin(a),
        0.984,
        0,
        0,
        a - Math.PI / 2,
      ),
    );
  }
  for (let i = -3; i <= 3; i++) {
    const h = 0.39 + Math.sqrt(0.223 ** 2 - (0.066 * i) ** 2);
    g.add(put(box(0.019, h, 0.016, DARK, { tex: 'metal' }), 0.066 * i, h / 2, 0.989));
  }
  for (const y of [0.156, 0.355]) g.add(put(box(0.443, 0.031, 0.018, BRASS, gold), 0, y, 0.997));
  for (const s of sides) {
    masonry(s * 0.265, 0.195, 0.984, 0.096, 0.39, 0.083, pale);
    spire(s * 0.449, 0.795, 1.01 + tier * 0.102, 0.138);
    const x = s * 0.796;
    g.add(put(box(0.233, 0.426, 0.028, color, { tex: 'cloth' }), x, rampart - 0.18, 0.91));
    g.add(put(box(0.278, 0.035, 0.048, BRASS, gold), x, rampart + 0.043, 0.91));
    g.add(put(box(0.09, 0.09, 0.02, BRASS, gold), x, rampart - 0.136, 0.93, 0, 0, Math.PI / 4));
  }
  return g;
}

export function treeGeometry(kind: number) {
  return geo('tree' + kind, () => {
    const g = new THREE.Group();
    g.add(
      sculpt(
        0x73523c,
        'bark',
        [
          [-0.07, 0.129, 0.132],
          [0.143, 0.074, 0.071],
          [0.55, 0.056, 0.052, 0.014],
          [kind ? 1.16 : 1.31, 0.009, 0.01],
        ],
        10,
      ),
    );
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4,
        x = Math.cos(a),
        z = Math.sin(a);
      g.add(
        sweep(
          0x644733,
          'bark',
          [
            [0, 0.222, 0],
            [x * 0.072, 0.073, z * 0.072],
            [x * 0.208, 0.004, z * 0.208],
          ],
          0.042,
        ),
      );
      if (kind)
        g.add(
          sweep(
            0x76503a,
            'bark',
            [
              [0, 0.346 + 0.047 * i, 0],
              [x * 0.174, 0.61 + i * 0.054, z * 0.174],
              [x * 0.278, 0.887 + i * 0.046, z * 0.278],
            ],
            0.036,
            0.008,
          ),
        );
    }
    return bake(g).geometry;
  });
}

export function shoreStones(): THREE.BufferGeometry {
  return geo('shoreStones', () => {
    const g = new THREE.Group();
    g.add(put(rock(0.128, 0x9c9788, 2), 0, 0.021, 0, 0.22));
    g.add(put(rock(0.072, 0xb9b1a3, 3), 0.089, 0.034, 0.083));
    return bake(g).geometry;
  });
}

/** Fractured basalt has broad slabs and broken faces, with smaller chips
 * collected at the base. The lowest variant is scattered over open ground. */
export function basaltGeometry(variant: number) {
  return geo('basalt-' + variant, () => {
    const g = new THREE.Group();
    const shard = geo('basalt-shard', () => {
      const stone = new THREE.DodecahedronGeometry(1);
      const p = stone.attributes.position;
      for (let i=0; i<p.count; i++) {
        const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
        p.setXYZ(i, x+.17*y, Math.min(y,.59+.23*x-.21*z), z+.09*x);
      }
      stone.computeVertexNormals();
      return stone;
    });
    const colors = [0x554f51, 0x706563, 0x49474b, 0x71615a, 0x5c5959];
    const piece = (i: number, x: number, z: number, width: number, height: number, depth: number) => {
      const rock = mesh(shard, colors[(i+variant)%colors.length], { tex:'crag' }, width, height, depth);
      g.add(put(rock, x, height*.35, z, .16*Math.sin(i), i*.92, -.21+.13*Math.cos(i)));
    };
    if (variant === 0) {
      piece(0, -.06, 0, .12, .058, .083);
      piece(1, .07, .04, .072, .05, .045);
    } else {
      piece(0, -.12, -.07, .27, variant === 1 ? .55 : .3, .25);
      piece(1, .13, .04, .18, variant === 1 ? .29 : .42, .27);
      piece(2, -.15, .18, .25, .17, .15);
      piece(3, .22, -.13, .26, .14, .13);
    }
    for (let i=0; i<9; i++) {
      const r = (variant ? .33 : .13) + .067*Math.cos(i*6.87);
      const s = (variant ? .085 : .034) * (1+.49*Math.sin(i*7.9));
      piece(i+4, r*Math.sin(i*2.4), r*Math.cos(i*2.4), s, s*.7, s*.87);
    }
    return bake(g).geometry;
  });
}

export function rockGeometry(): THREE.BufferGeometry {
  return geo('boulders', () => {
    const g = new THREE.Group();
    g.add(put(rock(0.34, 0x8e8879, 1), 0, 0.16, 0));
    g.add(put(rock(0.2, 0xa39982, 2), 0.22, 0.1, 0.1));
    g.add(put(rock(0.12, 0x746f60, 3), -0.16, 0.07, 0.12));
    for (let i = 0; i < 8; i++)
      g.add(
        put(rock(0.041 + 0.024 * Math.sin(i), 0xa49d83, i), 0.323 * Math.cos(i * 2.4), 0.028, 0.279 * Math.sin(i * 2.4)),
      );
    return bake(g).geometry;
  });
}

/** Clinker hull and a billowing, two-tone square sail. The bow faces local +Z. */
export function sailingShip(color: number) {
  return new THREE.Mesh(geo('ship-'+color, () => {
    const g=new THREE.Group();
    for(let i=0;i<6;i++){
      const y=.024+i*.054;
      g.add(sculpt(i===5?BRASS:i%2?0x784022:0x512618,'wood',
        [[y-.065,.103+i*.028,.38+i*.036],[y,.139+i*.028,.43+i*.036]],18));
    }
    g.add(sculpt(0xcd9353,'wood',[[.29,.25,.56],[.306,.252,.565]],18));
    g.add(put(cyl(.017,.033,1.28,WOOD),0,.86,0));
    g.add(put(cyl(.017,.023,.96,WOOD),0,1.28,0,0,0,Math.PI/2));
    g.add(put(cyl(.017,.026,.62,WOOD),0,.39,.555,1.27));
    for(const s of sides) {
      g.add(sweep(0xb99870,'cloth',[[0,1.42,0],[s*.132,.87,-.24],[s*.19,.312,-.39]],.009,.011));
      g.add(sweep(BRASS,'gold',[[0,.32,-.59],[s*.27,.31,0],[0,.375,.65]],.021,.018));
      g.add(put(box(.12,.14,.18,WOOD),s*.11,.374,-.31));
    }
    for(let n=0;n<7;n++) g.add(mesh(patch(3,12,(u,v)=>{
      const a=(u+n)/7-.5;
      return [a*(.85-.18*v),1.28-.725*v+.16*a*a*v,.04+.235*Math.sin(v*2.85)*(1-a*a)];
    }), n===0||n===6||n===3 ? color : IVORY, {tex:'cloth'}));
    g.add(mesh(patch(10,3,(u,v)=>[.052*Math.sin(u*7),1.49-.156*v-.06*u,-.4*u+.085*Math.sin(v*Math.PI)*u]),color,{tex:'cloth'}));
    return bake(g).geometry;
  }),BAKED);
}

export function harborModel() {
  const dock=new THREE.Group();
  for(let n=0;n<9;n++) dock.add(put(box(.71,.065,.104,n%2?0xad7641:0x885731,{tex:'wood'}),0,.038,n*.11-.38));
  for(const s of sides) for(const z of [-.34,.38]){
    dock.add(put(cyl(.05,.064,.74,WOOD),.32*s,-.11,z));
    dock.add(put(cyl(.056,.056,.064,BRASS),.32*s,.197,z));
  }
  const out=new THREE.Group();
  out.add(bake(dock));
  return out;
}

/** The lower landing has a recessed arch and a level apron. A returning
 * hero can stand in front of the gate without clipping through its steps. */
export function caveGate() {
  const frame = new THREE.Group(), gate = new THREE.Group();
  const stone = { tex:'stone' } as const;
  const brass = { tex:'gold' } as const;
  const glow = { emissive:0x983fff };
  for (let i=0;i<3;i++) {
    frame.add(put(cyl(.73-.071*i,.79-.07*i,.12,0x554f62+i*0x0d0c0b,12,stone),0,-.31+i*.12,-.044));
  }
  const back = -.53;
  for (const s of sides) {
    const x=s*.566;
    frame.add(put(box(.37,.32,.45,0x544d5e,stone),x,.05,back));
    frame.add(put(cyl(.102,.157,1.07,0x9f93a1,9,stone),x,.68,back));
    for (const y of [.19,.29,.94,1.06]) {
      frame.add(put(cyl(.182,.18,.067,BRASS,9,brass),x,y,back));
    }
    frame.add(put(box(.28,.22,.32,0x5a526b,stone),x,.98,back));
    frame.add(put(cone(.16,.44,0x697281,7,stone),x,1.31,back));
    for (const y of [.41,.59,.77]) {
      frame.add(put(box(.028,.12,.028,BRASS,brass),x,y,back+.136));
    }
    frame.add(put(cyl(.11,.066,.135,BRASS,7,brass),x,.256,back+.22));
    const light = gem(.078,0xc8a4ff,glow);
    light.scale.y=1.82;
    gate.add(put(light,x,.401,back+.22));
  }
  for(let i=-7;i<=7;i++) {
    const a=i*Math.PI/15;
    const y=.91+.58*Math.cos(a), x=.58*Math.sin(a);
    frame.add(put(box(.123,.27,.32,i===0?BRASS:i%2?0x827891:0xb1a5a7,stone),x,y,back,0,0,-a));
    frame.add(put(box(.115,.033,.038,BRASS,brass),x-.083*Math.sin(a),y-.083*Math.cos(a),back+.17,0,0,-a));
    if(i%2===0) gate.add(put(gem(i===0?.071:.028,0xcfbbff,glow),x,y,back+.168));
  }
  frame.add(put(box(.88,.95,.09,0x221338),0,.43,back));
  frame.add(oval(0x241435,'stone',0,.894,back,.459,.478,.075));
  gate.add(bake(frame));
  const magic = new THREE.Group();
  for (let i=0;i<3;i++) {
    const loop = mesh(new THREE.TorusGeometry(.362-.086*i,.012,5,36),0xb17bf7,glow);
    loop.scale.y=1.39;
    magic.add(loop);
  }
  gate.add(put(magic,0,.734,back+.09));
  gate.userData.anim = (time: number) => magic.scale.setScalar(.96+.043*Math.sin(time*2.4));
  return gate;
}

export function passageModel() {
  const out=new THREE.Group(), g=new THREE.Group();
  for(let i=0;i<4;i++) g.add(put(box(.9-i*.06,.09,.28,0x958b99,{tex:'stone'}),0,.045+i*.08,.39-.16*i));
  for(const s of sides) {
    for(let i=0;i<5;i++) g.add(put(box(.205,.146,.31,i%2?0x706076:0xa197ab,{tex:'stone'}),s*.37,.08+i*.15,-.13));
    for(const y of [.24,.74]) g.add(put(box(.25,.055,.36,BRASS),s*.37,y,-.13));
    out.add(put(gem(.067,0xc765ff,{emissive:0xb548ff}),s*.37,.53,.052));
  }
  for(let i=0;i<11;i++){
    const a=(i-5)*Math.PI/11;
    g.add(put(box(.118,.218,.31,i===5?BRASS:0xada2b3,{tex:'stone'}),.37*Math.sin(a),.75+.37*Math.cos(a),-.13,0,0,-a));
  }
  g.add(put(box(.56,.72,.09,0x1a0928),0,.52,-.22));
  g.add(oval(0x260f38,'stone',0,.73,-.22,.308,.322,.07));
  out.add(bake(g));
  for(let i=0;i<3;i++){
    const portal=put(mesh(new THREE.TorusGeometry(.22-i*.072,.013,6,24),0x994ede,{emissive:0x9c39ff}),0,.656,-.08);
    portal.scale.y=1.38;
    out.add(portal);
  }
  return out;
}

export function battleDeck(width:number, depth:number, colors:number[]) {
  const g=new THREE.Group();
  const plank={tex:'wood'} as const;
  g.add(put(box(width+5,.74,depth+1,0x482b20,plank),width/2,-.45,depth/2));
  for(let j=0;j<(depth+1)*3;j++) {
    const z=(j+.5)/3-.5;
    let left=-2.5;
    while (left<width+2.5) {
      const length=Math.min(width+2.5-left,left===-2.5 ? 1+j%4 : 4);
      g.add(put(box(length-.016,.09,.325,[0xb27946,0xa26a3d,0x986039][(j+Math.floor(left+3))%3],plank),left+length*.5,-.048,z));
      left+=length;
    }
  }
  for(const z of [-.45,depth+.45]) {
    for(let x=-2;x<=width+2;x++) {
      g.add(put(cyl(.067,.084,.49,WOOD,8,plank),x,.21,z));
      g.add(put(cyl(.075,.075,.065,BRASS),x,.435,z));
    }
    g.add(put(box(width+5,.072,.08,0x6f3e1f,plank),width/2,.36,z));
  }
  for(const [i,x] of [-2.39,width+2.39].entries()){
    g.add(put(box(.2,.62,depth+1,0x704323,plank),x,.15,depth/2));
    g.add(put(box(.22,.08,depth+1,BRASS),x,.48,depth/2));
    for(const z of [.4,depth-1]){
      g.add(put(cyl(.063,.11,2.8,WOOD),x,1.4,z));
      g.add(put(gem(.125,BRASS),x,2.84,z));
      g.add(put(mesh(patch(12,6,(u,v)=>[(i?1:-1)*u*1.3,-v*.68+.1*Math.sin(u*6),.2*Math.sin(7*u+v)]),colors[i],{tex:'cloth'}),x,2.7,z));
      g.add(put(cyl(.32,.33,.83,0x905027,12,plank),x+(i?-.49:.49),.42,z));
      for(const y of [.17,.7]) g.add(put(cyl(.344,.344,.075,0x393a39),x+(i?-.49:.49),y,z));
    }
  }
  return bake(g);
}

/** Underground counterpart of the weekly resource mill. */
export function foundryModel() {
  const g = new THREE.Group(), out = new THREE.Group(), wheel = new THREE.Group();
  const iron = 0x3c373e, copper = 0xb76436, stone = {tex:'stone'} as const;
  const fire = {emissive:0xff4507};
  g.add(put(cyl(.54,.62,.19,0x4b4452,10,stone),0,.035,0));
  g.add(put(cyl(.31,.43,.56,0x736168,12,stone),0,.41,0));
  for (const y of [.14,.62,.72]) {
    const r = y>.5 ? .365 : .46;
    g.add(put(cyl(r,r,.06,iron,12),0,y,0));
    g.add(put(cyl(r+.006,r+.006,.014,BRASS,12),0,y+.02,0));
  }
  for (const side of sides) {
    const x = side*.32, h = side>0 ? 1.28 : 1.04;
    g.add(put(cyl(.089,.145,h,copper,9),x,h*.5,-.15));
    for (const y of [.41,.74,h-.11,h]) g.add(put(cyl(.14,.14,.068,iron,10),x,y,-.15));
    out.add(put(cyl(.094,.094,.018,0xffba43,12,fire),x,h+.039,-.15));
    g.add(put(box(.095,.47,.18,iron),side*.198,.33,.365));
  }
  g.add(put(cone(.394,.28,0x40827b,10,{tex:'metal'}),0,.87,0));
  g.add(put(gem(.085,BRASS),0,1.037,0));
  out.add(put(box(.292,.31,.074,0xff971d,fire),0,.296,.399));
  for (let i=-4;i<=4;i++) {
    const a=i*Math.PI/9;
    g.add(put(box(.068,.112,.13,i%2?BRASS:copper),.18*Math.sin(a),.377+.18*Math.cos(a),.419,0,0,-a));
    if (i%2===0) g.add(put(box(.017,.33,.023,iron),i*.032,.3,.45));
  }
  g.add(put(box(.37,.084,.26,iron),0,.137,.498));
  out.add(put(box(.22,.018,.24,0xff9414,fire),0,.186,.498));
  wheel.add(mesh(new THREE.TorusGeometry(.188,.031,6,18),copper));
  wheel.add(put(cyl(.065,.065,.1,BRASS,10),0,0,0,Math.PI/2));
  for (let i=0;i<12;i++) {
    const a=i*Math.PI/6;
    wheel.add(put(box(.044,.068,.044,BRASS),.21*Math.sin(a),.21*Math.cos(a),0,0,0,-a));
    if (i%2===0) wheel.add(put(box(.024,.18,.021,iron),.09*Math.sin(a),.09*Math.cos(a),0,0,0,-a));
  }
  const gear = put(bake(wheel),.385,.424,.247);
  out.add(gear,bake(g));
  out.userData.anim = (time: number) => { gear.rotation.z=time*.53; };
  return out;
}

export const BAKED_MATERIAL = BAKED;
export { patch, BRASS, WOOD };
export { RES_COLORS };
