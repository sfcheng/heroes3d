import * as THREE from 'three';
import type { FactionId } from '../game/types';
import { box, cyl, gem, mesh, put, rock, sweep } from './models';
import { plans, street } from './townPlans';

const stone = { tex: 'stone' } as const,
  wood = { tex: 'wood' } as const,
  gold = { tex: 'gold' } as const,
  plain = { tex: 'plain' } as const;
const sides = [-1, 1];
const brass = 0xe5af49;

// Each board or paving course faces along the tangent. Short raised sections
// become bridges, with posts and handrails independent of the decking.
export function streets(g: THREE.Group, f: Exclude<FactionId, 'haven'>) {
  const plan = plans[f];
  const forest = f === 'sylvan',
    fire = f === 'inferno',
    palace = f === 'academy';
  const paving = forest ? 0xb99864 : fire ? 0x604649 : palace ? 0xfff0d7 : 0x747283;
  const trim = forest ? 0x9e6b37 : fire ? 0xc75827 : palace ? brass : 0x393346;
  plan.paths.forEach((points, j) => {
    const path = street(points),
      n = Math.ceil(path.getLength() / (forest ? 0.29 : 0.42)),
      length = path.getLength() / n;
    const rails: [number, number, number][][] = [[], []];
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const pos = path.getPointAt(t),
        dir = path.getTangentAt(t);
      const bridge = pos.y > 0.052;
      const y = Math.max(0, pos.y) + 0.017 + 0.0013 * j;
      const p = put(new THREE.Group(), pos.x, y, pos.z, 0, Math.atan2(dir.x, dir.z));
      g.add(p);
      const course = new THREE.Group();
      p.add(course);
      course.rotation.x = -Math.asin(dir.y);
      if (forest && !bridge) {
        const radius = 0.47 + 0.057 * Math.sin(i * 1.61);
        const slab = put(
          cyl(radius, radius + 0.026, 0.078, i % 3 ? paving : 0xc7ab7d, 8, stone),
          0.073 * Math.sin(3 * i),
          0.002 * Math.sin(i),
          0,
          0,
          i * 0.42,
        );
        slab.scale.z = 0.86;
        course.add(slab);
        for (const s of sides)
          course.add(put(cyl(0.168, 0.18, 0.067, 0x978267, 7, stone), s * (radius + 0.087), 0, 0.045 * s));
      } else {
        const width = bridge ? 1.55 : 1.19;
        const plank = bridge && forest;
        course.add(put(box(width, 0.085, length + 0.025, plank ? 0x915127 : paving, plank ? wood : stone)));
        for (const s of sides) {
          const x = s * (width / 2 - 0.042);
          course.add(put(box(0.083, 0.121, length + 0.038, trim, plank ? wood : stone), x, 0));
          if (bridge) {
            course.add(put(box(0.112, 0.18, length + 0.055, trim, plank ? wood : stone), x, -0.104));
            if (i % 2 === 0) {
              p.add(
                put(cyl(0.046, 0.067, 0.62, trim, 7, plank ? wood : stone), x, 0.192),
                put(gem(0.079, fire ? 0xff691f : brass, gold), x, 0.526),
              );
              const point = new THREE.Vector3(x, 0.409, 0).applyQuaternion(p.quaternion).add(p.position);
              rails[s > 0 ? 1 : 0].push([point.x, point.y, point.z]);
            }
          }
        }
        if (palace) {
          course.add(
            put(box(0.5, 0.02, length + 0.018, 0x13758a, stone), 0, 0.049),
            put(box(0.193, 0.026, 0.193, brass, gold), 0, 0.069, 0, 0, Math.PI / 4),
          );
        } else if (!plank) {
          course.add(put(box(0.034, 0.02, length + 0.02, trim, stone), i % 2 ? 0.2 : -0.2, 0.04));
        }
      }
    }
    for (const rail of rails) if (rail.length > 1) g.add(sweep(trim, forest ? 'wood' : 'gold', rail, 0.038, 0.038));
  });
  const [x, z] = plan.landmark;
  if (palace) {
    // Eight-pointed marble court with a lapis border.
    for (let i = 0; i < 2; i++) {
      g.add(
        put(box(3.61, 0.116, 3.61, brass, gold), x, 0.047 + i * 0.004, z, 0, (i * Math.PI) / 4),
        put(box(3.36, 0.073, 3.36, 0x156885, stone), x, 0.075 + i * 0.005, z, 0, (i * Math.PI) / 4),
      );
    }
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      g.add(
        put(
          box(0.29, 0.046, 0.29, paving, stone),
          x + 1.67 * Math.sin(a),
          0.107,
          z + 1.67 * Math.cos(a),
          0,
          a + Math.PI / 4,
        ),
      );
    }
    // Marble canalside promenades.
    for (const s of sides) {
      g.add(put(box(0.21, 0.122, 22.6, brass, gold), -3.19 + s * 1.32, 0.028, 8.8));
      for (let i = 0; i < 36; i++) {
        const z = -2.22 + i * 0.62;
        g.add(put(box(0.24, 0.113, 0.587, paving, stone), -3.19 + s * 1.4, 0.079, z));
        if (i % 4 === 0 && Math.abs(z - 1.42) > 0.84 && Math.abs(z - 6.36) > 0.84) {
          g.add(
            put(cyl(0.14, 0.19, 0.59, paving, 8, stone), -3.19 + s * 1.4, 0.39, z),
            put(gem(0.155, brass, gold), -3.19 + s * 1.4, 0.75, z),
          );
        }
      }
    }
  }
  if (f === 'necropolis') {
    // Inlaid concentric processional rings encircle the raised cathedral.
    for (const r of [3.77, 3.91, 5.08, 5.23]) {
      const ring = mesh(
        new THREE.TorusGeometry(r, 0.036, 5, 96),
        r === 3.91 || r === 5.08 ? 0x40c6b4 : 0x888399,
        plain,
      );
      ring.geometry.rotateX(Math.PI / 2).scale(1.225, 1, 1);
      g.add(put(ring, 0, 0.08, -1.26));
    }
    for (let i = 0; i < 32; i++) {
      const a = (2 * Math.PI * i) / 32;
      g.add(
        put(
          box(0.23, 0.065, 0.23, i % 4 ? 0xc6bbc9 : 0x64e4ce, plain),
          5.47 * Math.sin(a),
          0.081,
          4.46 * Math.cos(a) - 1.26,
          0,
          a + 0.785,
        ),
      );
    }
  }
  // The platform and its approach remain part of the district when a hall upgrades.
  for (const [key, [px, pz, yaw, rise]] of Object.entries(plan.plots)) {
    if (!rise) continue;
    const pad = put(new THREE.Group(), px, 0, pz, 0, yaw);
    g.add(pad);
    const r = key === 'hall' ? 2.62 : 1.72;
    const steps = Math.ceil(rise / 0.14);
    for (let i = 0; i < steps; i++) {
      const radius = r + 0.31 * (1 - i / steps);
      pad.add(
        put(
          cyl(radius - 0.04, radius, rise / steps, i === steps - 1 ? paving : trim, 8, stone),
          0,
          ((i + 0.5) * rise) / steps,
          0,
          0,
          Math.PI / 8,
        ),
      );
    }
    if (key === 'hall')
      for (let i = 0; i < steps; i++)
        pad.add(put(box(2.44, rise / steps, 0.37, paving, stone), 0, ((i + 0.5) * rise) / steps, r + 0.64 - i * 0.17));
  }
}

// A single strip follows the river bed from beyond one side of town to
// the other. UVs measure cross-channel distance and distance downstream.
export function waterway(f: FactionId, clock: { value: number }, banks: THREE.Group) {
  const channel = plans[f].channel;
  if (!channel) return;
  const lava = f === 'inferno',
    canal = f === 'academy';
  const path = street(channel.course);
  const count = Math.ceil(path.getLength() / 0.22);
  const pos: number[] = [],
    uv: number[] = [],
    index: number[] = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count,
      p = path.getPointAt(t),
      d = path.getTangentAt(t);
    for (const s of sides) {
      const wobble = canal
        ? 0
        : 0.14 * Math.sin(i * 0.35) + 0.088 * Math.sin(i * 0.875 + s * 3) + 0.16 * Math.cos(i * 0.16);
      const offset = s * (channel.width * 0.5 + wobble);
      const x = p.x + d.z * offset,
        z = p.z - d.x * offset;
      pos.push(x, 0.024, z);
      uv.push((s + 1) / 2, t * path.getLength());
      if (!canal && i % 2 === 0) {
        const size = 0.155 + 0.11 * (1 + Math.sin(i * 11 + s));
        const c = lava ? (i % 4 ? 0x3d282a : 0x281e24) : i % 6 ? 0x738453 : 0x93927a;
        const boulder = put(rock(size, c, i % 5), x, 0.01, z, 0, i);
        boulder.scale.y = lava ? 0.85 : 0.59;
        banks.add(boulder);
      }
    }
    const a = 2 * i;
    if (i) index.push(a - 2, a, a - 1, a - 1, a, a + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({
    roughness: lava ? 0.88 : 0.52,
    metalness: 0,
    envMapIntensity: 0.37,
  });
  material.defines = { USE_UV: '', ...(lava ? { LAVA: '' } : {}) };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.flowTime = clock;
    shader.fragmentShader =
      `
      uniform float flowTime;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float brook(vec2 p){
        vec2 a=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(a),hash(a+vec2(1,0)),f.x),mix(hash(a+vec2(0,1)),hash(a+1.),f.x),f.y);
      }
    ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
      float edge=smoothstep(.23,.5,abs(vUv.x-.5));
      vec2 p=vec2(vUv.x*2.,vUv.y-.37*flowTime);
      float ripple=brook(p*2.7+brook(p*1.83+flowTime*.23));
      float grain=brook(p*10.2+ripple*1.7);
      #ifdef LAVA
        float heat=ripple*.59+grain*.38+brook(p*28.)*.19-edge*.27;
        diffuseColor.rgb=vec3(.097,.019,.013);
        totalEmissiveRadiance=mix(vec3(.17,.012,.001),vec3(1.35,.083,.002),smoothstep(.21,.5,heat))
          +vec3(1.,.63,.049)*smoothstep(.52,.87,heat);
      #else
        float crest=sin(p.y*27.+ripple*8.+grain*3.+flowTime*6.);
        diffuseColor.rgb=mix(vec3(.008,.16,.23),vec3(.082,.58,.52),ripple*.6+edge*.62);
        diffuseColor.rgb+=vec3(.42,.73,.72)*(smoothstep(.95,1.,crest)*grain*.51+edge*grain*.46);
      #endif
    `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        #include <normal_fragment_maps>
        #ifndef LAVA
          normal = normalize(normal + mat3(viewMatrix)*vec3((grain-.5)*.21,0.,crest*.074));
        #endif
        `,
        );
  };
  const water = new THREE.Mesh(geometry, material);
  water.receiveShadow = true;
  return water;
}
