import * as THREE from 'three';
import { field, hash } from '../core/noise';
import { D_ROCK, T_CAVERN, T_LAVA, T_MOUNTAIN, T_WATER, type GameMap } from '../game/types';
import { atlasUV, type TexKind } from './textures';
import { BAKED_MATERIAL } from './models';

// Per-vertex light allows crystal tips and the gills of the mushrooms to
// glow without allocating a point light for each instance.
export const cavernStone = BAKED_MATERIAL.clone();
cavernStone.onBeforeCompile = (shader) => {
  shader.vertexShader =
    'attribute float radiance; varying float emission;\n' +
    shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nemission = radiance;');
  shader.fragmentShader =
    'varying float emission;\n' +
    shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      'totalEmissiveRadiance += vColor.rgb * emission;',
    );
};

export const caveForms = [
  'ledge',
  'columns',
  'calcite',
  'prism',
  'amethyst',
  'fungi',
  'scree',
  'rift',
  'ice',
] as const;
type Form = (typeof caveForms)[number];
const shapes = new Map<Form, THREE.BufferGeometry>();

// Cross-sections give the formations a shared fracture direction, rough
// eroded edges and a dark mineral crust at the foot of each projection.
type Ring = [height: number, radius: number, color: number, glow?: number];

export function caveFormation(kind: Form) {
  const cached = shapes.get(kind);
  if (cached) return cached;
  const positions: number[] = [],
    uv: number[] = [],
    colors: number[] = [],
    radiance: number[] = [];
  const index: number[] = [];
  const color = new THREE.Color();
  let seed = caveForms.indexOf(kind) * 100;
  function form(
    x: number,
    z: number,
    width: number,
    depth: number,
    height: number,
    lean: number,
    sides: number,
    texture: TexKind,
    rough: number,
    rings: Ring[],
  ) {
    const start = radiance.length;
    const phase = hash(++seed, 8) * 6.28;
    const tilt = (hash(seed, 6) - 0.5) * rough * 0.78;
    const sweep = (hash(seed, 12) - 0.5) * 0.23;
    for (let j = 0; j < rings.length; j++) {
      const [y, r, rgb, glow = 0] = rings[j];
      for (let k = 0; k <= sides; k++) {
        const i = k % sides;
        const theta = phase + (6.2831853 * i) / sides;
        const roughness = hash(seed, i) - 0.5;
        const radius = r * (1 + rough * (roughness + 0.29 * (hash(seed + j, i) - 0.5)));
        const dx = Math.cos(theta) * radius,
          dz = Math.sin(theta) * radius;
        positions.push(
          x + dx * width + y * lean,
          (y + dx * tilt + rough * roughness * r * 0.17) * height,
          z + dz * depth + y * sweep * width,
        );
        color.setHex(rgb).multiplyScalar(0.95 + 0.32 * roughness);
        colors.push(color.r, color.g, color.b);
        radiance.push(glow);
        uv.push(...atlasUV(texture, k / sides, j / (rings.length - 1)));
        const a = start + j * (sides + 1) + k;
        if (k < sides && j + 1 < rings.length)
          index.push(a, a + sides + 1, a + 1, a + 1, a + sides + 1, a + sides + 2);
      }
    }
  }
  function stone(x: number, z: number, r: number, h: number) {
    form(x, z, r, r * 0.85, h, r * 0.17, 7, 'crag', 0.58, [
      [-0.64, 0.74, 0x171827],
      [0.28, 1, 0x48414c],
      [0.75, 0.84, 0x68606a],
      [0.89, 0.001, 0x8a8283],
    ]);
  }
  if (kind === 'rift' || kind === 'ice') {
    const ice = kind === 'ice';
    for (let i = 0; i < 5; i++) {
      const h = i === 0 ? 1.25 : 0.24 + 0.73 * hash(i, 52);
      const w = i === 0 ? 0.48 : 0.19 + 0.17 * hash(i, 43);
      const x = i ? 0.41 * Math.sin(i * 2.4) : 0,
        z = i ? 0.33 * Math.cos(i * 2.4) : 0;
      form(x, z, w, w * 0.64, h, 0.32 * h, 7, ice ? 'stone' : 'crag', 0.62, [
        [-1.83 / h, 1.16, 0x171c26],
        [-0.1, 1.2, ice ? 0x29435d : 0x2c2937],
        [0.35, 0.86, ice ? 0x398da2 : 0x554450],
        [0.46, 0.9, ice ? 0x7bdde4 : 0x746463],
        [0.84, 0.52, ice ? 0xa4ecef : 0x6c5d59],
        [1, 0.018, ice ? 0xf3fdff : 0x928479],
      ]);
    }
  } else if (kind === 'ledge' || kind === 'columns') {
    const tall = kind === 'columns';
    for (let i = 0; i < (tall ? 6 : 3); i++) {
      const a = i * 2.4,
        w = (i ? 0.17 + 0.14 * hash(i, 4) : 0.41) * (tall ? 0.8 : 1.32);
      const h = (i ? 0.22 + 0.69 * hash(i, 1) : 1.1) * (tall ? 1.34 : 0.83);
      const x = i ? 0.35 * Math.cos(a) : 0,
        z = i ? 0.37 * Math.sin(a) : 0;
      const layers: Ring[] = [
        [-2.1 / h, 1.28, 0x1c1e2d],
        [-0.22, 1.14, 0x332e38],
      ];
      const count = tall ? 2 : 3;
      for (let row = 0; row < count; row++) {
        const k = row / count,
          r = 1.19 - 0.51 * k;
        layers.push([k, r * 0.89, 0x302f3c], [k + 0.092, r, 0x55505d], [k + 0.91 / count, r * 0.96, 0x736976]);
      }
      layers.push([0.98, 0.42, 0x8a7e7d], [1.08, 0.001, 0x746d79]);
      form(x, z, w, w * (tall ? 0.89 : 0.74), h, -0.19 * h, 7, 'crag', 0.58, layers);
    }
  } else if (kind === 'calcite') {
    for (let i = 0; i < 10; i++) {
      const d = i ? 0.23 + 0.16 * hash(i, 6) : 0,
        a = i * 2.4;
      const h = i ? 0.3 + 0.71 * hash(i, 21) : 1.45;
      form(Math.cos(a) * d, Math.sin(a) * d, 0.087 + 0.093 * h, 0.11 + 0.064 * h, h, 0.064 * h, 9, 'stone', 0.52, [
        [-0.26, 1.36, 0x242032],
        [0.1, 1.23, 0x56454a],
        [0.45, 0.64, 0x957768],
        [0.56, 0.68, 0xb6997c],
        [0.86, 0.25, 0xd7bc94],
        [1, 0.018, 0xf5dfbb],
      ]);
    }
  } else if (kind === 'prism' || kind === 'amethyst') {
    const violet = kind === 'amethyst';
    const base = violet ? 0x512075 : 0x105072,
      mid = violet ? 0xae64ff : 0x2fede4;
    for (let i = 0; i < 10; i++) {
      const a = i * 2.4,
        x = i ? 0.25 * Math.cos(a) : 0;
      const h = i ? 0.19 + 0.6 * hash(i, 26) : violet ? 0.95 : 1.17;
      const w = 0.043 + 0.104 * h;
      form(x, i ? 0.23 * Math.sin(a) : 0, w, w * 0.81, h, i ? x * 0.7 : -0.076, 6, 'metal', 0.12, [
        [-0.06, 0.72, 0x24203b],
        [0.14, 1, base, 0.11],
        [0.77, 0.96, mid, 0.57],
        [0.82, 0.89, mid, 0.91],
        [1, 0.008, violet ? 0xf5c5ff : 0xcdffff, 1.62],
      ]);
    }
  } else if (kind === 'fungi') {
    for (let i = 0; i < 7; i++) {
      const d = i ? 0.21 + 0.19 * hash(i, 30) : 0;
      const x = d * Math.cos(2.4 * i),
        z = d * Math.sin(2.4 * i);
      const h = i ? 0.17 + 0.32 * hash(i, 13) : 0.63;
      const r = 0.031 + 0.33 * h;
      form(x, z, r, r, h, 0.066, 10, 'plain', 0.13, [
        [-0.13, 0.28, 0x28363d],
        [0.37, 0.119, 0x6f9583],
        [0.72, 0.2, 0xc2fcca, 0.29],
        [0.64, 0.8, 0x9fffea, 1.7],
        [0.68, 1, 0x69e3db, 0.94],
        [0.82, 0.95, 0x167e92, 0.39],
        [0.99, 0.51, 0x176183, 0.23],
        [1.05, 0.005, 0x66d5e4, 0.69],
      ]);
    }
  }
  if (kind === 'calcite' || kind === 'prism' || kind === 'amethyst' || kind === 'fungi' || kind === 'scree') {
    const chips = kind === 'scree';
    if (!chips) stone(0, 0, 0.37, 0.22);
    for (let i = 0; i < (chips ? 6 : 9); i++) {
      const r = (chips ? 0.22 : 0.37) * (0.58 + 0.63 * hash(i, 14));
      const w = (0.047 + 0.092 * hash(i, 31)) * (chips ? 0.67 : 1);
      stone(r * Math.cos(i * 2.4), r * Math.sin(i * 2.4), w, w * (chips ? 0.49 : 0.9));
    }
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  mesh.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  mesh.setAttribute('radiance', new THREE.Float32BufferAttribute(radiance, 1));
  mesh.setIndex(index);
  const geometry = mesh.toNonIndexed();
  geometry.computeVertexNormals();
  shapes.set(kind, geometry);
  return geometry;
}

/** Dress cliffs and shores in bands, leaving the middle of passable tiles
 * free. Decorations belong to their host tile for fog and save/load. */
export function dressCaverns(
  map: GameMap,
  place: (kind: Form, tile: number, x: number, z: number, scale: number, height: number, sink: number) => void,
) {
  const { terrain, decor, w } = map;
  const adj = [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1];
  for (let t = w * w; t < terrain.length; t++) {
    const x = (t % w) + 0.5,
      z = Math.floor(t / w) + 0.5;
    if (x < 1 || x > w - 1 || z < w + 1 || z > 2 * w - 1) continue;
    const u = hash(t, 22),
      v = hash(t, 35),
      seed = hash(t, 67);
    const patch = field(x * 0.24, z * 0.24);
    const cold = map.name === 'Frostfire' && z < 1.48 * w;
    const dx = (u - 0.5) * 0.65,
      dz = (v - 0.5) * 0.65;
    const jewel = cold || patch > 0.49 ? 'prism' : 'amethyst';
    const wet = adj.some((d) => terrain[t + d] === T_WATER);
    if (terrain[t] === T_MOUNTAIN) {
      const edge = adj.some((d) => terrain[t + d] !== T_MOUNTAIN);
      if (!edge && seed > 0.094) continue;
      const form =
        edge && seed < 0.072
          ? jewel
          : cold && patch > 0.26
            ? 'ice'
            : patch > 0.7
              ? 'columns'
              : seed < 0.53
                ? 'rift'
                : 'ledge';
      const h = (edge ? 0.57 : 0.24) + (edge ? 0.81 : 0.51) * hash(t, 77);
      place(form, t, x + dx, z + dz, 0.81 + v * 0.73, h, 0.34);
      if (edge && seed > 0.79) place('calcite', t, x - dx, z - dz, 0.51 + v * 0.39, h * 0.79, 0.14);
    } else if (terrain[t] === T_WATER) {
      const shore = adj.some((d) => terrain[t + d] !== T_WATER);
      if (shore && seed < 0.43) {
        place(
          cold ? 'ice' : v > 0.59 ? 'rift' : 'ledge',
          t,
          x + dx,
          z + dz,
          0.58 + u * 0.57,
          0.29 + 0.58 * v,
          0.084,
        );
        if (seed < 0.086) place('prism', t, x - dx, z - dz, 0.82, 0.63 + 0.44 * u, 0);
      } else if (!shore && patch > 0.64 && seed < 0.13) {
        place(cold ? 'ice' : 'rift', t, x, z, 1.25, 1.06 + u * 1.22, 0.08);
        place('prism', t, x + dx * 1.7, z + dz * 1.7, 0.95, 0.93 + v, 0.04);
      }
    } else if (terrain[t] === T_LAVA) {
      if (seed < 0.16 && patch > 0.33) place('rift', t, x + dx, z + dz, 0.46 + u * 0.43, 0.13 + v * 0.36, 0.12);
    } else if (terrain[t] === T_CAVERN) {
      if (decor[t] === D_ROCK) {
        const kind = seed < 0.28 ? jewel : cold ? 'ice' : seed < 0.59 ? 'calcite' : seed < 0.82 ? 'ledge' : 'fungi';
        place(kind, t, x + dx * 0.45, z + dz * 0.45, 0.78 + 0.29 * u, 0.73 + v * 0.56, 0.037);
      } else {
        const edge = adj.find((d) => terrain[t + d] === T_MOUNTAIN || terrain[t + d] === T_WATER);
        if (edge && seed < 0.49) {
          const ex = (((t + edge) % w) - (t % w)) * 0.36,
            ez = Math.round(edge / w) * 0.36;
          const kind = !cold && wet && patch > 0.37 && u > 0.38 ? 'fungi' : seed < 0.16 ? 'calcite' : 'scree';
          const scale = 0.39 + v * 0.46;
          place(kind, t, x + ex + dx * 0.33, z + ez + dz * 0.33, scale, scale * 0.7, 0.036);
        }
        if (seed < 0.17 || patch + seed > 1.34) {
          place('scree', t, x + dx, z + dz, 0.68 + 0.79 * u, 0.72 + v, 0.012);
        }
      }
    }
  }
}

/** Tiny cinders lift off the hot seams. Water carries much slower specks of
 * phosphorescence. Batch the explored sources into one draw call. */
export class CaveDrift extends THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  private sources: number[] = [];
  constructor(
    private map: GameMap,
    clock: { value: number },
  ) {
    const geometry = new THREE.BufferGeometry();
    super(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: { clock },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
        uniform float clock;
        attribute vec2 source;
        varying vec3 tint;
        void main() {
          float seed=source.x, hot=source.y;
          float age=fract(clock*(.12+.39*hot)*(.65+.47*seed)+seed*8.);
          vec3 p=position;
          p.xz+=vec2(sin(age*3.+seed*47.),cos(age*5.+seed*29.))*(.08+.14*age);
          p.y+=age*(.55+hot*.77)+.12*sin(age*6.+seed*28.);
          vec4 view=modelViewMatrix*vec4(p,1.);
          float fade=sin(3.14159*age)*(1.-smoothstep(14.,32.,-view.z));
          tint=mix(vec3(.15,.83,1.),vec3(1.,.37,.035),hot)*fade;
          gl_Position=projectionMatrix*view;
          gl_PointSize=clamp((36.+27.*seed)/max(.1,-view.z),1.,14.);
        }
      `,
        fragmentShader: `
        varying vec3 tint;
        void main() {
          vec2 delta=gl_PointCoord*2.-1.;
          float d=dot(delta,delta);
          gl_FragColor=vec4(tint, .84*exp(-15.*d)+.23*exp(-3.8*d));
        }
      `,
      }),
    );
    for (let t = map.w * map.w; t < map.terrain.length; t++) {
      if (map.terrain[t] === T_LAVA || (map.terrain[t] === T_WATER && hash(t, 51) < 0.26)) this.sources.push(t);
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.sources.length * 3), 3));
    geometry.setAttribute('source', new THREE.BufferAttribute(new Float32Array(this.sources.length * 2), 2));
    this.frustumCulled = false;
  }
  reveal(explored: number[], level: number) {
    this.visible = level === 1;
    if (!this.visible) return;
    const { w, terrain } = this.map;
    const { position, source } = this.geometry.attributes;
    let n = 0;
    for (const t of this.sources)
      if (explored[t]) {
        const hot = terrain[t] === T_LAVA;
        position.setXYZ(
          n,
          (t % w) + 0.2 + 0.6 * hash(t, 83),
          hot ? 0 : -0.1,
          Math.floor(t / w) + 0.2 + 0.6 * hash(t, 96),
        );
        source.setXY(n++, hash(t, 62), Number(hot));
      }
    position.needsUpdate = source.needsUpdate = true;
    this.geometry.setDrawRange(0, n);
  }
}

/** Continue the lower galleries around the tactical board. Keep the nearest
 * rim low so the camera can orbit without hiding troops. */
export function caveArena(scene: THREE.Scene, width: number, depth: number) {
  const batches = new Map<Form, THREE.Matrix4[]>();
  const up = new THREE.Vector3(0, 1, 0);
  function put(kind: Form, x: number, z: number, size: number, rise: number) {
    const rotation = new THREE.Quaternion().setFromAxisAngle(up, hash(x, z) * 6.28);
    const transform = new THREE.Matrix4().compose(
      new THREE.Vector3(x + width / 2, -0.06, z + depth / 2),
      rotation,
      new THREE.Vector3(size, rise, size),
    );
    if (!batches.has(kind)) batches.set(kind, []);
    batches.get(kind)!.push(transform);
  }
  for (let i = 0; i < 73; i++) {
    const angle = (i * 6.283185) / 73;
    const u = Math.sin(angle),
      v = Math.cos(angle);
    const dist = 11.9 + 3.6 * hash(i, 34);
    const height = 2 + 5 * hash(i, 14);
    const type = field(u * 3, v * 3);
    put(type > 0.51 ? 'rift' : 'columns', u * dist * 1.31, v * dist, 3.6, height);
    if (i % 2 === 0) put('ledge', u * 11.7, v * 9.8, 2.6, 1.4);
    const r = 8.1 + hash(i, 38);
    const bright = type > 0.62 ? 'amethyst' : 'prism';
    put(
      i % 3 === 0 ? bright : i % 2 === 1 ? 'calcite' : 'fungi',
      u * r * 1.32,
      v * r,
      1.36,
      0.45 + hash(i, 19) * 1.5,
    );
    put('scree', u * r * 1.25, v * r * 0.94, 1.81, 1);
  }
  for (const [kind, list] of batches) {
    const mesh = new THREE.InstancedMesh(caveFormation(kind), cavernStone, list.length);
    list.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.receiveShadow = true;
    mesh.castShadow = kind !== 'scree';
    scene.add(mesh);
  }
}
