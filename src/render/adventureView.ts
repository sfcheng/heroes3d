import * as THREE from 'three';
import { clamp, lerp } from '../core/util';
import { CREATURES } from '../data/creatures';
import { HEROES } from '../data/heroes';
import type { Game } from '../game/game';
import type { PathStep } from '../game/path';
import {
  D_ROCK,
  D_TREE,
  NEUTRAL_COLOR,
  T_DIRT,
  T_GRASS,
  T_MOUNTAIN,
  T_ROAD,
  T_SAND,
  T_WATER,
  type Hero,
  type MapObj,
  type Town,
} from '../game/types';
import { easeInOut, floatText, OrbitCam, type Engine, type View } from './engine';
import {
  artifactModel,
  BAKED_MATERIAL,
  chestModel,
  heroSpec,
  learnStoneModel,
  mineModel,
  resourceModel,
  Rig,
  rockGeometry,
  shoreStones,
  statStoneModel,
  TownModel,
  treeGeometry,
  wellModel,
  windmillModel,
} from './models';
import { groundMaterial } from './textures';
import { sky, seaMaterial } from './daylight';
import { foliage, leaves } from './foliage';

const SUBDIV = 6;

interface Node {
  obj: THREE.Object3D;
  rig?: Rig;
  sig: string;
  x: number;
  y: number;
  walkUntil: number;
}

const TERRAIN_COLORS: Record<number, number> = {
  [T_GRASS]: 0xffffff,
  [T_DIRT]: 0xf1eddf,
  [T_SAND]: 0xfff2dc,
  [T_WATER]: 0x569392,
  [T_ROAD]: 0xfffaeb,
  [T_MOUNTAIN]: 0xd8dbea,
};

const hash = (i: number, j: number) => {
  const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** The 3D adventure map: terrain, objects, heroes, fog of war and the camera. */
export class AdventureView implements View {
  scene = new THREE.Scene();
  cam = new OrbitCam();
  camera = this.cam.camera;
  onTileClick: (x: number, y: number, e: PointerEvent) => void = () => {};
  onTileHover: (x: number, y: number, e: PointerEvent) => void = () => {};
  onKeyDown: (e: KeyboardEvent) => void = () => {};

  onKey(e: KeyboardEvent, down: boolean) {
    if (down && !e.repeat) this.onKeyDown(e);
  }
  selectedHero: number | null = null;
  /** When set, the camera slowly circles this point (used behind the town screen). */
  private orbitTown: Town | null = null;
  get orbiting() {
    return this.orbitTown !== null;
  }

  private engine: Engine;
  private game: Game;
  private gw = 0;
  private gh = 0;
  private vh = new Float32Array(0);
  private vertTiles = new Int32Array(0);
  private vertWeights = new Float32Array(0);
  private visibility!: THREE.BufferAttribute;
  private terrain!: THREE.Mesh;
  private water!: THREE.Mesh;
  private decor: { mesh: THREE.InstancedMesh; tile: number; m: THREE.Matrix4 }[] = [];
  private decorMeshes: THREE.InstancedMesh[] = [];
  private nodes = new Map<string, Node>();
  private moving = new Set<number>();
  private objects = new THREE.Group();
  private sun = new THREE.DirectionalLight(0xffedcd, 3.12);
  private tide = { value: 0 };
  private ring: THREE.Mesh;
  private hover: THREE.Mesh;
  private markers: THREE.Mesh[] = [];
  private markerGroup = new THREE.Group();
  private raycaster = new THREE.Raycaster();
  private time = 0;
  private exploredCount = -1;
  private follow: THREE.Object3D | null = null;
  private savedCam: { yaw: number; pitch: number; dist: number; target: THREE.Vector3 } | null = null;

  constructor(engine: Engine, game: Game) {
    this.engine = engine;
    this.game = game;
    const { w, h } = game.state.map;
    this.scene.background = new THREE.Color(0x070b14);
    this.scene.fog = new THREE.Fog(0x070b14, 55, 130);
    this.scene.environment = sky;
    this.scene.environmentIntensity = 0.44;
    this.scene.add(new THREE.HemisphereLight(0xd8ecff, 0x726049, 0.72));
    const backlight = new THREE.DirectionalLight(0xc3daff, 0.69);
    backlight.position.set(-5, 3, -6);
    this.scene.add(backlight);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -26;
    sc.right = sc.top = 26;
    sc.near = 1;
    sc.far = 90;
    this.sun.shadow.bias = -0.00032;
    this.sun.shadow.normalBias = 0.018;
    this.scene.add(this.sun, this.sun.target);

    this.buildTerrain();
    this.buildWater();
    this.buildDecor();
    this.scene.add(this.objects, this.markerGroup);

    const under = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshBasicMaterial({ color: 0x04070d }));
    under.rotation.x = -Math.PI / 2;
    under.position.set(w / 2, -0.7, h / 2);
    this.scene.add(under);

    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.52, 28),
      new THREE.MeshBasicMaterial({
        color: 0xffe680,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    this.hover = new THREE.Mesh(
      new THREE.RingGeometry(0.56, 0.66, 4, 1),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.hover.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
    this.hover.visible = false;
    this.scene.add(this.ring, this.hover);

    this.cam.bounds = { minX: 2, maxX: w - 2, minZ: 2, maxZ: h - 2 };
    this.cam.dist = 10.8;
    this.cam.pitch = 0.7;
    this.cam.yaw = 0.26;
    this.cam.minDist = 3.4;
    this.sync();
  }

  // ---------- terrain ----------

  private buildTerrain() {
    const { w, h, terrain, tileH, decor } = this.game.state.map;
    const gw = (this.gw = SUBDIV * w + 1),
      gh = (this.gh = SUBDIV * h + 1);
    const cover = new Float32Array(gw * gh * 3);
    const n = gw * gh;
    this.vh = new Float32Array(n);
    this.vertTiles = new Int32Array(n * 4).fill(-1);
    this.vertWeights = new Float32Array(n * 4);
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const c = new THREE.Color(),
      shore = new THREE.Color(0xe7d4a1);
    const tints = Object.fromEntries(Object.entries(TERRAIN_COLORS).map(([t, color]) => [t, new THREE.Color(color)]));
    const snow = new THREE.Color(0xf2f4f8),
      rockC = new THREE.Color(TERRAIN_COLORS[T_MOUNTAIN]);
    const span = (v: number, max: number) => {
      const t = Math.floor(v - 0.5);
      return [t, t + 1].filter((i) => i >= 0 && i < max && Math.abs(i + 0.5 - v) < 1);
    };
    for (let j = 0; j < gh; j++) {
      const z = j / SUBDIV,
        ys = span(z, h);
      for (let i = 0; i < gw; i++) {
        const v = j * gw + i,
          x = i / SUBDIV,
          xs = span(x, w);
        let height = 0,
          k = 0,
          trees = 0,
          rock = 0,
          sand = 0,
          wet = 0,
          grass = 0,
          road = 0;
        c.setRGB(0, 0, 0);
        let sum = 0;
        for (const ty of ys)
          for (const tx of xs) {
            const t = ty * w + tx,
              weight = (1 - Math.abs(tx + 0.5 - x)) * (1 - Math.abs(ty + 0.5 - z));
            this.vertTiles[v * 4 + k] = t;
            this.vertWeights[v * 4 + k++] = weight;
            sum += weight;
            height += tileH[t] * weight;
            if (decor[t] === D_TREE) trees += weight;
            if (terrain[t] === T_MOUNTAIN) rock += weight;
            if (terrain[t] === T_WATER) wet += weight;
            if (terrain[t] === T_SAND) sand += weight;
            if (terrain[t] === T_GRASS) grass += weight;
            if (terrain[t] === T_ROAD) road += weight;
            const tint = tints[terrain[t]];
            c.r += weight * tint.r;
            c.g += weight * tint.g;
            c.b += weight * tint.b;
          }
        height /= sum;
        c.multiplyScalar(1 / sum);
        const edge = i === 0 || j === 0 || i === gw - 1 || j === gh - 1;
        const variation = hash(i, j) - 0.5;
        if (edge) height = Math.min(height, -0.45);
        else if (i % SUBDIV !== SUBDIV / 2 || j % SUBDIV !== SUBDIV / 2) {
          const swell = Math.sin(x * 5.36 + z * 3.45) * Math.cos(4.3 * z - x * 3.1);
          height += variation * (0.027 + rock * 0.32) + wet * (1 - wet) * (0.21 * swell + 0.16 * variation);
        }
        this.vh[v] = height;
        pos.set([x, height, z], v * 3);
        cover[v * 3] = grass / sum;
        cover[v * 3 + 1] = road / sum;
        cover[v * 3 + 2] = rock / sum;
        if (height > 0.75) c.copy(rockC).lerp(snow, clamp((height - 1.32 + variation * 0.45) / 0.95, 0, 1));
        else if (wet > 0) c.lerp(shore, 1 - Math.abs(wet - 0.48) * 1.8);
        const shade = (1.12 + variation * 0.12 + 0.12 * Math.sin(x * 1.55 + Math.sin(z * 2))) * (1 - trees * 0.55);
        if (height > 1.4) c.multiplyScalar(1 + 1.95 * clamp((height - 1.4) * 1.6, 0, 1));
        else c.multiplyScalar(1 + Math.min(1, sand + wet) * 0.71);
        col.set([c.r * shade, c.g * shade, c.b * shade], v * 3);
      }
    }
    const index: number[] = [];
    for (let j = 0; j < gh - 1; j++) {
      for (let i = 0; i < gw - 1; i++) {
        const a = j * gw + i,
          b = a + 1,
          d = a + gw,
          e = d + 1;
        if ((i + j) % 2) index.push(a, d, b, b, d, e);
        else index.push(a, d, e, a, e, b);
      }
    }
    this.visibility = new THREE.BufferAttribute(new Float32Array(n), 1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('exploration', this.visibility);
    const uv = new Float32Array(n * 2);
    for (let j = 0; j < gh; j++) {
      for (let i = 0; i < gw; i++) {
        const v = j * gw + i;
        uv[v * 2] = i / (SUBDIV * 3.4);
        uv[v * 2 + 1] = j / (SUBDIV * 3.4);
      }
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    geo.computeTangents();
    geo.setAttribute('cover', new THREE.BufferAttribute(cover, 3));
    this.terrain = new THREE.Mesh(geo, groundMaterial());
    this.terrain.receiveShadow = true;
    this.scene.add(this.terrain);
  }

  private buildWater() {
    const geo = new THREE.BufferGeometry();
    const pos = this.terrain.geometry.getAttribute('position').clone();
    for (let i = 0; i < pos.count; i++) pos.setY(i, 0);
    geo.setAttribute('position', pos);
    geo.setAttribute('floorY', new THREE.BufferAttribute(this.vh, 1));
    // Skip the water pass anywhere that is above even the highest tide.
    const land = this.terrain.geometry.index!;
    const indices: number[] = [];
    for (let i = 0; i < land.count; i += 3) {
      const a = land.getX(i),
        b = land.getX(i + 1),
        c = land.getX(i + 2);
      if (Math.min(this.vh[a], this.vh[b], this.vh[c]) < -0.16) indices.push(a, b, c);
    }
    geo.setIndex(indices);
    const n = pos.count;
    const c = new THREE.Color(),
      deep = new THREE.Color(0x125278),
      shallow = new THREE.Color(0x57cbc2);
    const waterBase = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const depth = this.vh[i];
      c.copy(deep).lerp(shallow, clamp((depth + 0.37) * 5, 0, 1));
      const s = 0.95 + hash(i, 5) * 0.09;
      waterBase[i * 3] = c.r * s;
      waterBase[i * 3 + 1] = c.g * s;
      waterBase[i * 3 + 2] = c.b * s;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(waterBase, 3));
    geo.setAttribute('exploration', this.visibility);
    geo.computeVertexNormals();
    this.water = new THREE.Mesh(geo, seaMaterial(this.tide));
    this.water.receiveShadow = true;
    this.water.position.y = -0.18;
    this.scene.add(this.water);
  }

  private buildDecor() {
    const { w, h, decor, terrain } = this.game.state.map;
    const lists: { tile: number; m: THREE.Matrix4 }[][] = [[], [], [], [], [], []];
    const q = new THREE.Quaternion(),
      up = new THREE.Vector3(0, 1, 0);
    for (let t = 0; t < w * h; t++) {
      const tx = t % w,
        ty = (t / w) | 0;
      const meadow = terrain[t] === T_GRASS,
        mountain = terrain[t] === T_MOUNTAIN;
      const patch = hash(t, 44);
      if (terrain[t] === T_WATER || terrain[t] === T_SAND) {
        // Dressed only on the shore. The stones here are smaller than obstacles.
        const reeds = hash(t, 175) < 0.38;
        for (let j = 0; j < 16; j++) {
          const x = tx + hash(t, j + 201),
            z = ty + hash(t, j + 241);
          const y = this.heightAt(x, z);
          if (y < -0.231 || y > -0.048) continue;
          const s = hash(t, j + 280);
          const scale = reeds
            ? new THREE.Vector3(0.64 + s * 0.31, 1 + s * 0.93, 0.66)
            : new THREE.Vector3(0.29 + 0.92 * s, 0.37 + 0.83 * s, 0.31 + 0.54 * s);
          const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y - 0.019, z), q.setFromAxisAngle(up, s * 7), scale);
          lists[reeds ? 3 : 5].push({ tile: t, m });
        }
      }
      const tufts = meadow ? 3 + Math.floor(patch * 10) : mountain ? 1 : terrain[t] === T_DIRT && hash(t, 99) > 0.61 ? 3 : 0;
      for (let k = 0; k < tufts; k++) {
        const a = hash(t, k + 36),
          b = hash(t, k + 68),
          seed = hash(t, k + 93);
        const clustered = k > 2 && meadow;
        const x = tx + (clustered ? 0.52 * hash(t, 88) + 0.48 * a : a),
          z = ty + (clustered ? 0.52 * hash(t, 89) + 0.48 * b : b);
        const s = mountain ? 0.79 + seed : (0.4 + seed * 0.81) * (meadow ? 1 : 0.58);
        const y = this.heightAt(x, z);
        if (y < -0.09) continue;
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(x, y - (mountain ? 0.14 : 0), z),
          q.setFromAxisAngle(up, seed * 21),
          new THREE.Vector3(s, s * (mountain ? 1.58 : 0.86), s),
        );
        lists[mountain ? 2 : clustered && patch > 0.69 && seed > 0.62 ? 4 : 3].push({ tile: t, m });
      }
      if (decor[t] !== D_TREE && decor[t] !== D_ROCK) continue;
      const count = decor[t] === D_TREE ? 2 : 1;
      for (let k = 0; k < count; k++) {
        const r1 = hash(t, k * 3 + 1),
          r2 = hash(t, k * 3 + 2),
          r3 = hash(t, k * 3 + 3);
        const x = tx + 0.5 + (r1 - 0.5) * 0.7,
          z = ty + 0.5 + (r2 - 0.5) * 0.7;
        const s = decor[t] === D_TREE ? (k === 0 ? 1.18 + r3 * 0.61 : 0.58 + r3 * 0.83) : 0.8 + r3 * 0.6;
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(x, this.heightAt(x, z) - 0.03, z),
          q.setFromAxisAngle(up, r3 * 6.28),
          new THREE.Vector3(s, s * (0.9 + r1 * 0.3), s),
        );
        const kind = decor[t] === D_ROCK ? 2 : hash(tx >> 2, ty >> 2) + 0.42 * (r2 - 0.5) < 0.56 ? 0 : 1;
        lists[kind].push({ tile: t, m });
      }
    }
    const geos = [treeGeometry(0), treeGeometry(1), rockGeometry(), foliage(2), foliage(3), shoreStones()];
    lists.forEach((list, kind) => {
      if (!list.length) return;
      // Keep distant forests out of both the main pass and the shadow map.
      const chunks = new Map<string, typeof list>();
      for (const entry of list) {
        const pos = entry.m.elements;
        const key = Math.floor(pos[12] / 10) + ',' + Math.floor(pos[14] / 10);
        const chunk = chunks.get(key);
        if (chunk) chunk.push(entry);
        else chunks.set(key, [entry]);
      }
      const variants = kind < 2 ? [geos[kind], foliage(kind)] : [geos[kind]];
      for (const geometry of variants) {
        const isLeaf = kind === 3 || kind === 4 || geometry !== geos[kind];
        for (const chunk of chunks.values()) {
          const mesh = new THREE.InstancedMesh(geometry, isLeaf ? leaves : BAKED_MATERIAL, chunk.length);
          mesh.castShadow = kind < 3;
          mesh.receiveShadow = true;
          // Fog repacks the visible subset. Bound the entire chunk just once.
          chunk.forEach((e, i) => {
            mesh.setMatrixAt(i, e.m);
            this.decor.push({ mesh, tile: e.tile, m: e.m });
          });
          mesh.computeBoundingSphere();
          this.decorMeshes.push(mesh);
          this.scene.add(mesh);
        }
      }
    });
  }

  /** Terrain height at a world position. */
  heightAt(x: number, z: number): number {
    const gx = clamp(x * SUBDIV, 0, this.gw - 1.001),
      gz = clamp(z * SUBDIV, 0, this.gh - 1.001);
    const i = Math.floor(gx),
      j = Math.floor(gz),
      fx = gx - i,
      fz = gz - j;
    const a = this.vh[j * this.gw + i],
      b = this.vh[j * this.gw + i + 1];
    const c = this.vh[(j + 1) * this.gw + i],
      d = this.vh[(j + 1) * this.gw + i + 1];
    return lerp(lerp(a, b, fx), lerp(c, d, fx), fz);
  }

  tilePos(x: number, y: number, lift = 0): THREE.Vector3 {
    return new THREE.Vector3(x + 0.5, this.heightAt(x + 0.5, y + 0.5) + lift, y + 0.5);
  }

  // ---------- fog of war ----------

  updateFog(force = false) {
    const ex = this.game.human.explored;
    let count = 0;
    for (let i = 0; i < ex.length; i++) count += ex[i];
    if (!force && count === this.exploredCount) return;
    this.exploredCount = count;
    const { w } = this.game.state.map;

    // Interpolate the explored tiles with the same weights as terrain height.
    // Fade gently to the background along the outermost half tile of the world.
    for (let v = 0; v < this.gw * this.gh; v++) {
      let f = 0;
      for (let q = 0; q < 4; q++) {
        const t = this.vertTiles[v * 4 + q];
        if (t < 0) break;
        f += ex[t] * this.vertWeights[v * 4 + q];
      }
      const x = v % this.gw,
        z = Math.floor(v / this.gw);
      const border = Math.min(x, z, this.gw - 1 - x, this.gh - 1 - z);
      this.visibility.setX(v, f * Math.min(1, (2 * border) / SUBDIV));
    }
    this.visibility.needsUpdate = true;

    for (const mesh of this.decorMeshes) mesh.count = 0;
    for (const d of this.decor) if (ex[d.tile]) d.mesh.setMatrixAt(d.mesh.count++, d.m);
    for (const m of this.decorMeshes) {
      m.visible = m.count > 0;
      if (m.visible) m.instanceMatrix.needsUpdate = true;
    }

    for (const node of this.nodes.values()) {
      // The visiting rider stands directly in front of the courtyard on the map.
      const visiting = node.rig && node.x === this.orbitTown?.x && node.y === this.orbitTown.y;
      node.obj.visible = !!ex[node.y * w + node.x] && !visiting;
    }
  }

  // ---------- scene objects ----------

  private makeObject(o: MapObj): { obj: THREE.Object3D; rig?: Rig } {
    switch (o.type) {
      case 'resource':
        return { obj: resourceModel(o.res!) };
      case 'chest':
        return { obj: chestModel() };
      case 'mine':
        return { obj: mineModel(o.res!) };
      case 'artifact':
        return { obj: artifactModel() };
      case 'statStone':
        return { obj: statStoneModel(o.stat!) };
      case 'learnStone':
        return { obj: learnStoneModel() };
      case 'well':
        return { obj: wellModel() };
      case 'windmill':
        return { obj: windmillModel() };
      case 'monster': {
        const c = CREATURES[o.creature!];
        const rig = new Rig(c.model, c.abilities.includes('flyer'));
        rig.root.scale.setScalar(0.85);
        rig.root.rotation.y = hash(o.x, o.y) * 6.28;
        return { obj: rig.root, rig };
      }
    }
  }

  private ensure(key: string, sig: string, x: number, y: number, make: () => { obj: THREE.Object3D; rig?: Rig }): Node {
    let node = this.nodes.get(key);
    if (node && node.sig !== sig) {
      this.objects.remove(node.obj);
      if (node.obj instanceof TownModel) node.obj.dispose();
      node = undefined;
    }
    if (!node) {
      const made = make();
      node = { ...made, sig, x, y, walkUntil: 0 };
      made.obj.userData.key = key;
      this.objects.add(made.obj);
      this.nodes.set(key, node);
    }
    node.x = x;
    node.y = y;
    node.obj.userData.tile = { x, y };
    return node;
  }

  /** Brings the scene in line with the game state. */
  sync() {
    const s = this.game.state;
    const seen = new Set<string>();
    for (const o of s.objects) {
      const key = `o${o.id}`;
      seen.add(key);
      const signature = o.type === 'mine' ? `mine-${o.res}` : o.type;
      const node = this.ensure(key, signature, o.x, o.y, () => this.makeObject(o));
      node.obj.position.copy(this.tilePos(o.x, o.y));
      if (o.type === 'mine') {
        const flag = node.obj.userData.flag as THREE.Mesh;
        const owner = o.owner ?? -1;
        (flag.material as THREE.MeshStandardMaterial).color.setHex(owner >= 0 ? s.players[owner].color : NEUTRAL_COLOR);
      }
    }
    for (const t of s.towns) {
      const key = `t${t.id}`;
      seen.add(key);
      const color = t.owner >= 0 ? s.players[t.owner].color : NEUTRAL_COLOR;
      const node = this.ensure(key, `${t.owner}|${t.buildings.join(',')}`, t.x, t.y, () => ({
        obj: new TownModel(t.faction, t.buildings, color),
      }));
      if (node.obj instanceof TownModel) node.obj.showInterior(t.id === this.orbitTown?.id);
      node.obj.position.set(t.x + 0.5, this.heightAt(t.x + 0.5, t.y - 1) + 0.03, t.y - 1);
    }
    for (const h of s.heroes) {
      const key = `h${h.id}`;
      seen.add(key);
      const node = this.ensure(key, String(h.owner), h.x, h.y, () => {
        const rig = new Rig(heroSpec(HEROES[h.defId], s.players[h.owner].color));
        rig.root.scale.setScalar(0.92);
        rig.root.rotation.y = 0.94;
        return { obj: rig.root, rig };
      });
      if (!this.moving.has(h.id)) node.obj.position.copy(this.tilePos(h.x, h.y));
    }
    for (const [key, node] of this.nodes) {
      if (!seen.has(key)) {
        this.objects.remove(node.obj);
        if (node.obj instanceof TownModel) node.obj.dispose();
        this.nodes.delete(key);
      }
    }
    this.updateFog(true);
  }

  townNode(t: Town) {
    return this.nodes.get(`t${t.id}`)?.obj;
  }

  /** Animates one step of a hero between neighbouring tiles. */
  async animateStep(hero: Hero, fx: number, fy: number, tx: number, ty: number): Promise<void> {
    const node = this.nodes.get(`h${hero.id}`);
    if (!node || !node.rig) return;
    const { w } = this.game.state.map;
    const ex = this.game.human.explored;
    node.x = tx;
    node.y = ty;
    node.obj.userData.tile = { x: tx, y: ty };
    const visible = ex[fy * w + fx] || ex[ty * w + tx];
    if (!visible) {
      node.obj.position.copy(this.tilePos(tx, ty));
      node.obj.visible = false;
      return;
    }
    node.obj.visible = true;
    this.moving.add(hero.id);
    if (node.rig.state !== 'walk') node.rig.play('walk');
    node.walkUntil = this.time + 0.4;
    node.rig.root.rotation.y = Math.atan2(tx - fx, ty - fy);
    this.follow = node.obj;
    const diag = fx !== tx && fy !== ty;
    await this.engine.tween(diag ? 0.2 : 0.15, (k) => {
      const x = lerp(fx, tx, k) + 0.5,
        z = lerp(fy, ty, k) + 0.5;
      node.obj.position.set(x, this.heightAt(x, z), z);
    });
    node.walkUntil = this.time + 0.12;
    this.moving.delete(hero.id);
    this.updateFog();
  }

  showPath(path: PathStep[] | null, movePts: number) {
    for (const m of this.markers) m.visible = false;
    if (!path) return;
    path.forEach((st, i) => {
      let m = this.markers[i];
      if (!m) {
        m = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        this.markers.push(m);
        this.markerGroup.add(m);
      }
      const last = i === path.length - 1;
      m.visible = true;
      m.position.copy(this.tilePos(st.x, st.y, last ? 0.5 : 0.22));
      m.scale.setScalar(last ? 2.1 : 1);
      (m.material as THREE.MeshBasicMaterial).color.setHex(st.total <= movePts + 0.01 ? 0x6dff5a : 0xd05a4a);
    });
  }

  toast(text: string, x: number, y: number, color = '#ffe680') {
    if (!this.game.human.explored[y * this.game.state.map.w + x]) return;
    floatText(this.engine, this.scene, text, this.tilePos(x, y, 1.3), color, 0.38);
  }

  // ---------- camera ----------

  focus(x: number, y: number, instant = false) {
    this.follow = null;
    const to = new THREE.Vector3(x + 0.5, 0, y + 0.5);
    if (instant) {
      this.cam.target.copy(to);
      return;
    }
    const from = this.cam.target.clone();
    this.engine.tween(0.45, (k) => this.cam.target.lerpVectors(from, to, easeInOut(k)));
  }

  /** Circles the camera around a town while its screen is open. */
  beginOrbit(t: Town) {
    if (!this.savedCam) {
      this.savedCam = { yaw: this.cam.yaw, pitch: this.cam.pitch, dist: this.cam.dist, target: this.cam.target.clone() };
    }
    this.follow = null;
    this.orbitTown = t;
    this.hover.visible = false;
    const town = this.townNode(t);
    if (town instanceof TownModel) town.showInterior(true);
    this.cam.target.set(t.x + 0.5, 0, t.y - 1);
    this.cam.dist = 9.5;
    this.cam.pitch = 0.62;
  }

  endOrbit() {
    const town = this.orbitTown && this.townNode(this.orbitTown);
    if (town instanceof TownModel) town.showInterior(false);
    this.orbitTown = null;
    this.camera.clearViewOffset();
    const s = this.savedCam;
    this.savedCam = null;
    if (!s) return;
    this.cam.yaw = s.yaw;
    this.cam.pitch = s.pitch;
    this.cam.dist = s.dist;
    this.cam.target.copy(s.target);
  }

  // ---------- input ----------

  private pick(e: PointerEvent): { x: number; y: number } | null {
    const { w, h } = this.game.state.map;
    const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const ex = this.game.human.explored;
    for (const hit of this.raycaster.intersectObjects(this.objects.children, true)) {
      let o: THREE.Object3D | null = hit.object;
      while (o && !o.userData.tile) o = o.parent;
      if (!o || !o.visible) continue;
      const t = o.userData.tile as { x: number; y: number };
      // A town model covers six tiles: report the one under the cursor.
      if ((o.userData.key as string).startsWith('t')) {
        const x = clamp(Math.floor(hit.point.x), 0, w - 1),
          y = clamp(Math.floor(hit.point.z), 0, h - 1);
        return this.game.townCovering(x, y) ? { x, y } : t;
      }
      return t;
    }
    const hit = this.raycaster.intersectObject(this.terrain)[0];
    if (!hit) return null;
    const x = clamp(Math.floor(hit.point.x), 0, w - 1),
      y = clamp(Math.floor(hit.point.z), 0, h - 1);
    return ex[y * w + x] ? { x, y } : null;
  }

  onPointerDown(e: PointerEvent) {
    if (!this.orbiting) this.cam.pointerDown(e);
  }

  onPointerMove(e: PointerEvent) {
    this.cam.pointerMove(e);
    if (e.buttons) {
      if (e.buttons & 6) this.follow = null;
      return;
    }
    const t = this.pick(e);
    this.hover.visible = !!t && !this.orbiting;
    if (t) {
      this.hover.position.copy(this.tilePos(t.x, t.y, 0.06));
      this.onTileHover(t.x, t.y, e);
    } else this.onTileHover(-1, -1, e);
  }

  onPointerUp() {
    this.cam.pointerUp();
  }

  onClick(e: PointerEvent) {
    if (e.button !== 0 || this.orbiting) return;
    const t = this.pick(e);
    if (t) this.onTileClick(t.x, t.y, e);
  }

  onWheel(e: WheelEvent) {
    if (!this.orbiting) this.cam.wheel(e);
  }

  // ---------- frame ----------

  update(dt: number) {
    this.time += dt;
    const keys = this.engine.keys;
    if (this.orbiting) {
      this.cam.yaw += dt * 0.12;
      // The town screen covers the lower half of the window: shift the picture up so the town stays visible.
      const w = window.innerWidth,
        h = window.innerHeight;
      this.camera.setViewOffset(w, h, 0, Math.round(h * 0.185), w, h);
    } else if (this.engine.inputEnabled()) {
      const sp = this.cam.dist * 1.1 * dt;
      let right = 0,
        fwd = 0;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) right -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) right += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) fwd += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) fwd -= 1;
      if (right || fwd) {
        this.follow = null;
        this.cam.pan(right * sp, fwd * sp);
      }
      if (keys.has('KeyQ')) this.cam.yaw += dt * 1.4;
      if (keys.has('KeyR')) this.cam.yaw -= dt * 1.4;
    }
    if (this.follow) {
      const k = 1 - Math.exp(-dt * 6);
      this.cam.target.x = lerp(this.cam.target.x, this.follow.position.x, k);
      this.cam.target.z = lerp(this.cam.target.z, this.follow.position.z, k);
    }
    const lift = this.orbiting ? 0 : clamp((9 - this.cam.dist) * 0.15, 0, 0.68);
    this.cam.target.y = lerp(
      this.cam.target.y,
      lift + Math.max(0, this.heightAt(this.cam.target.x, this.cam.target.z)),
      0.1,
    );
    this.cam.apply();

    this.sun.position.set(Math.round(this.cam.target.x) + 14, 19, Math.round(this.cam.target.z) + 9);
    this.sun.target.position.set(Math.round(this.cam.target.x), 0, Math.round(this.cam.target.z));

    for (const node of this.nodes.values()) {
      if (!node.obj.visible) continue;
      if (node.rig) {
        if (node.rig.state === 'walk' && this.time > node.walkUntil) node.rig.play('idle');
        node.rig.update(dt);
      }
      const anim = node.obj.userData.anim as ((t: number) => void) | undefined;
      if (anim) anim(this.time);
    }
    this.water.position.y = -0.18 + Math.sin(this.time * 0.8) * 0.015;
    this.tide.value = this.time;

    const sel = this.selectedHero !== null ? this.nodes.get(`h${this.selectedHero}`) : undefined;
    this.ring.visible = !!sel && !this.orbiting;
    if (sel) {
      this.ring.position.copy(sel.obj.position);
      this.ring.position.y += 0.07;
      const s = 1 + Math.sin(this.time * 4) * 0.06;
      this.ring.scale.set(s, s, 1);
    }
    const bobbing = Math.sin(this.time * 3) * 0.04;
    const last = this.markers.findLast((m) => m.visible);
    if (last) last.rotation.y = this.time * 2 + bobbing;
  }
}
