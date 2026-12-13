import * as THREE from 'three';
import branchUrl from '../art/branches.webp';

const branches = new Image();
branches.src = branchUrl;
await branches.decode();

// Keep the vegetation independent of map generation and combat randomness.
function sequence(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

// Two variations of each plant. Draw in a local 256 unit square, with a
// transparent gutter so neighbouring species stay separate in smaller mips.
const TILE = 384;
const GUTTER = 8;
function foliageAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = TILE * 4;
  canvas.height = TILE * 2;
  const ctx = canvas.getContext('2d')!;
  const random = sequence(573);
  const tint = (h: number, s: number, l: number) => `hsl(${h},${s}%,${l}%)`;

  function stroke(x: number, y: number, tx: number, ty: number, width: number, color: string) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(tx, ty);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  function meadow(variant: number, flowers: boolean) {
    const hue = variant ? 77 : 65;
    for (let i = 0; i < 93; i++) {
      const x = 55 + random() * 146,
        tx = x + 0.48 * (x - 128) + random() * 36 - 23;
      const ty = 43 + random() * 138 + Math.abs(tx - 128) * 0.45;
      const w = 1.8 + random() * 3,
        bend = random() * 41 - 23;
      const grad = ctx.createLinearGradient(x, 256, tx, ty);
      grad.addColorStop(0, '#36411f');
      grad.addColorStop(0.58, tint(hue + random() * 23, 45, 26 + random() * 21));
      grad.addColorStop(1, tint(hue - random() * 11, 56, 47 + random() * 21));
      ctx.beginPath();
      ctx.moveTo(x - w, 256);
      ctx.quadraticCurveTo(x - w + bend, ty + 22, tx, ty);
      ctx.quadraticCurveTo(x + w + bend, ty + 19, x + w, 256);
      ctx.fillStyle = grad;
      ctx.fill();
    }
    for (let i = 0; i < (flowers ? 8 : 5); i++) {
      const x = 35 + random() * 187,
        y = 31 + random() * 117;
      stroke(104 + random() * 48, 256, x, y, 2.5, '#71843b');
      if (!flowers) {
        for (let j = 0; j < 9; j++) {
          stroke(x, y - j * 2, x + (j % 2 ? 6 : -5), y - j * 2 - 10, 2.7, '#d2b86e');
        }
        continue;
      }
      const petals = variant ? 5 : 8;
      const color = variant ? (i % 3 ? '#afa3ee' : '#dacced') : i % 3 ? '#fff9d7' : '#ffc336';
      for (let j = 0; j < petals; j++) {
        const a = (j * Math.PI * 2) / petals;
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a) * 7, y + Math.sin(a) * 5.2, 6.8, 3.8, a, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
      }
      ctx.beginPath();
      ctx.ellipse(x, y, 4, 3.2, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#ec9412';
      ctx.fill();
    }
  }

  for (let row = 0; row < 2; row++)
    for (let k = 0; k < 4; k++) {
      ctx.save();
      ctx.translate(k * TILE + GUTTER, row * TILE + GUTTER);
      ctx.scale((TILE - 2 * GUTTER) / 256, (TILE - 2 * GUTTER) / 256);
      ctx.beginPath();
      ctx.rect(0, 0, 256, 256);
      ctx.clip();
      if (k < 2) {
        const cell = branches.naturalWidth / 2;
        ctx.drawImage(branches, k * cell + 4, row * cell + 4, cell - 8, cell - 8, 0, 0, 256, 256);
      } else meadow(row, k === 3);
      ctx.restore();
    }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export const leaves = new THREE.MeshLambertMaterial({
  map: foliageAtlas(),
  alphaTest: 0.39,
  vertexColors: true,
  side: THREE.DoubleSide,
});

leaves.onBeforeCompile = (shader) => {
  // Mix sunlit and blue-green crowns without adding a material per instance.
  shader.vertexShader = shader.vertexShader.replace(
    '#include <color_vertex>',
    `
    #include <color_vertex>
    #ifdef USE_INSTANCING
      float warmth = fract(dot(instanceMatrix[3].xz, vec2(0.417, 0.817)));
      vColor.rgb *= mix(vec3(.76,.92,1.09), vec3(1.24,1.07,.79), warmth);
      // Choose the warm or lavender flower texture per patch of meadow.
      if (vMapUv.x > .75 && fract(dot(floor(instanceMatrix[3].xz), vec2(.337,.719))) > .55) {
        vMapUv.y = fract(vMapUv.y + .5);
      }
    #endif
  `,
  );
  // The canopy normal describes the growth direction on either face of
  // the spray. Compensate for black transparent texels in filtered edges.
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal *= faceDirection;')
    .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb /= mix(.85,1.,diffuseColor.a);');
};

const cache: THREE.BufferGeometry[] = [];

export function foliage(kind: number) {
  if (cache[kind]) return cache[kind];
  const random = sequence(793 + kind * 863);
  const pos: number[] = [],
    uv: number[] = [],
    col: number[] = [],
    normals: number[] = [],
    idx: number[] = [];

  // Curved strips on trees, simple planes on the much more numerous grasses.
  // Vertex normals follow the envelope of the crown, hiding inter-card seams.
  function spray(
    species: number,
    x: number,
    y: number,
    z: number,
    angle: number,
    width: number,
    length: number,
    rise: number,
    tilt: number,
    bow: number,
    light: number,
  ) {
    const dx = Math.cos(angle),
      dz = Math.sin(angle);
    const row = random() > 0.5 ? 1 : 0;
    const steps = species < 2 ? 2 : 1,
      cols = species === 1 ? 2 : 1;
    const hue = 0.89 + random() * 0.25;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      for (let i = 0; i <= cols; i++) {
        const u = (i / cols) * 2 - 1;
        const k = width * u;
        const r = t * length;
        const bend = bow * (4 * t * (1 - t) + (1 - u * u) * 0.75);
        pos.push(x + dx * r - dz * k, y + t * rise + tilt * u + bend, z + dz * r + dx * k);
        const ny = species >= 2 ? 1.7 : 0.63 + t * 0.45 + bow * 3;
        normals.push(dx * 0.62 - dz * u * 0.3, ny, dz * 0.62 + dx * u * 0.3);
        const a = GUTTER / TILE;
        uv.push((species + 0.5 + u * (0.5 - a)) / 4, (row + a + (1 - a * 2) * t) / 2);
        const brightness = light * (0.62 + 0.57 * t);
        const tree = species < 2;
        col.push(
          brightness * hue * (tree ? 0.58 : 1),
          brightness * (tree ? 0.8 : 1),
          brightness * (2 - hue) * (tree ? 1.32 : 1),
        );
        if (i && j) {
          const d = pos.length / 3 - 1,
            b = d - cols - 1;
          idx.push(b - 1, b, d - 1, d - 1, b, d);
        }
      }
    }
  }

  if (kind === 0) {
    // Stagger lengths and droop around the trunk. The lower boughs sag
    // under their weight and the tips near the leader turn upward.
    for (let j = 0; j < 11; j++) {
      const t = j / 11,
        count = 8 - Math.floor(t * 3);
      const y = 0.43 + t * 0.96,
        phase = j * 2.31;
      for (let i = 0; i < count; i++) {
        const angle = phase + ((i + 0.36 * random()) / count) * 2 * Math.PI;
        const span = (0.54 - 0.45 * t) * (0.77 + random() * 0.4);
        const rise = -0.18 + t * 0.33 + random() * 0.1;
        const light = 0.78 + t * 0.65 + random() * 0.12;
        spray(
          0,
          0,
          y + 0.078 * random(),
          0,
          angle,
          span * 0.47,
          span,
          rise,
          span * (random() - 0.5) * 0.38,
          -span * 0.09,
          light,
        );
        if ((i + j) % 2 === 0) {
          // Smaller side shoot angled out of the primary branch plane.
          spray(
            0,
            Math.cos(angle) * span * 0.22,
            y + rise * 0.22,
            Math.sin(angle) * span * 0.22,
            angle + 0.53,
            span * 0.29,
            span * 0.62,
            rise * 0.55 + 0.07,
            span * 0.19,
            0.012,
            light,
          );
        }
      }
    }
    for (let i = 0; i < 5; i++) spray(0, 0, 1.24, 0, i * 1.257, 0.08, 0.052, 0.32, 0, 0, 1.37);
  } else if (kind === 1) {
    // Cluster sprays around the actual seven branch tips and a central leader.
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4,
        r = i === 7 ? 0 : 0.262;
      const x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      const y = i === 7 ? 1.12 : 0.868 + i * 0.046;
      const spread = 0.22 + random() * 0.079;
      for (let j = 0; j < 8; j++) {
        const t = j / 8,
          angle = a + j * 2.4 + random() * 0.5;
        spray(
          1,
          x,
          y - 0.11 + 0.12 * t,
          z,
          angle,
          spread * (0.64 + random() * 0.24),
          spread * (1.04 - t * 0.41),
          -0.018 + t * 0.32,
          0.11 * (random() - 0.5),
          0.042 + random() * 0.042,
          0.47 + t * 0.36 + i * 0.04,
        );
      }
    }
  } else {
    for (let i = 0; i < 3; i++) {
      const species = i === 0 ? kind : 2;
      const height = species === 3 ? 0.29 : 0.17 + random() * 0.09;
      spray(
        species,
        0,
        -0.024,
        0,
        i * 2.094 + random() * 0.32,
        0.164 + random() * 0.038,
        0.07 + 0.068 * random(),
        height,
        0.014,
        0,
        1.14,
      );
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return (cache[kind] = g);
}
