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
  type EnemyTrail,
  type Hero,
  type MapObj,
} from '../game/types';
import { easeInOut, floatText, OrbitCam, type Engine, type View } from './engine';
import {
  artifactModel,
  basaltGeometry,
  BAKED_MATERIAL,
  mapTreasure,
  heroSpec,
  learnStoneModel,
  mineModel,
  resourceModel,
  Rig,
  rockGeometry,
  shoreStones,
  statStoneModel,
  treeGeometry,
  wellModel,
  windmillModel,
} from './models';
import { caveTextures, groundMaterial } from './textures';
import { TownModel } from './factionTowns';
import { beaconModel, dimensionDoor, habitatModel, marketModel, shrineModel } from './adventureSites';
import { field, hash } from '../core/noise';
import { caveLighting, roadCoverage } from './landscape';
import { caveMaterial } from './caveMaterial';
import { CaveDrift, caveFormation, caveForms, cavernStone, dressCaverns } from './caveScenery';
import { sky, seaMaterial } from './daylight';
import { foliage, leaves } from './foliage';

import { levelAt, T_ASH, T_CAVERN, T_LAVA, T_MARSH, T_PORT, T_SNOW, T_STAIRS } from '../game/types';
import { caveGate, disposeScenery, foundryModel, harborModel, passageModel, sailingShip } from './models';

type MapHero = Pick<Hero, 'id' | 'owner' | 'defId' | 'x' | 'y'>;

interface Node {
  obj: THREE.Object3D;
  rig?: Rig;
  sig: string;
  x: number;
  y: number;
  walkUntil: number;
}

const TERRAIN_COLORS: Record<number, number> = {
  [T_SNOW]: 0xe8f7ff, [T_MARSH]: 0x75a986, [T_ASH]: 0xc5bab5, [T_LAVA]: 0xff4e10,
  [T_CAVERN]: 0x736998, [T_PORT]: 0xe8ce92, [T_STAIRS]: 0x9486c1,
  [T_GRASS]: 0xffffff,
  [T_DIRT]: 0xf1eddf,
  [T_SAND]: 0xfff2dc,
  [T_WATER]: 0x569392,
  [T_ROAD]: 0xfffaeb,
  [T_MOUNTAIN]: 0xd8dbea,
};


/** The 3D adventure map: terrain, objects, heroes, fog of war and the camera. */
export class AdventureView implements View {
  scene = new THREE.Scene();
  cam = new OrbitCam();
  camera = this.cam.camera;
  onTileClick: (x: number, y: number, e: PointerEvent) => void = () => {};
  onTravelClick?: (tile: { x: number; y: number } | null) => void;
  onTileHover: (x: number, y: number) => void = () => {};
  onKeyDown: (e: KeyboardEvent) => void = () => {};

  onKey(e: KeyboardEvent, down: boolean) {
    if (down && !e.repeat) this.onKeyDown(e);
  }
  selectedHero: number | null = null;
  private engine: Engine;
  private game: Game;
  private gw = 0;
  private gh = 0;
  private vh = new Float32Array(0);
  private vertTiles = new Int32Array(0);
  private vertWeights = new Float32Array(0);
  private visibility!: THREE.BufferAttribute;
  private terrain!: THREE.Mesh;
  private surface = groundMaterial();
  private cavern?: THREE.MeshStandardMaterial;
  private drift?: CaveDrift;
  private water!: THREE.Mesh;
  private decor: { mesh: THREE.InstancedMesh; tile: number; m: THREE.Matrix4 }[] = [];
  private decorMeshes: THREE.InstancedMesh[] = [];
  private nodes = new Map<string, Node>();
  private moving = new Set<number>();
  replayMarker: { heroId: number; owner: number; x: number; y: number } | null = null;
  private objects = new THREE.Group();
  private sun = new THREE.DirectionalLight(0xffedcd, 3.12);
  private tide = { value: 0 };
  private ring: THREE.Mesh;
  private markers: THREE.Mesh[] = [];
  private destinationMarker?: THREE.Mesh;
  private highlighted?: Node;
  private restoreTarget: (() => void)[] = [];
  private targetLight = new THREE.Color();
  private targetTint = new THREE.Color();
  private markerGroup = new THREE.Group();
  private raycaster = new THREE.Raycaster();
  private time = 0;
  private exploredCount = -1;
  private follow: THREE.Object3D | null = null;
  private focusRevision = 0;

  level = 0;
  private readonly subdiv: number;
  constructor(engine: Engine, game: Game) {
    this.engine = engine;
    this.subdiv = game.state.map.levels ? 4 : 6;
    this.game = game;
    if (game.state.map.levels === 2) {
      void caveTextures();
      this.drift = new CaveDrift(game.state.map,this.tide);
      this.scene.add(this.drift);
    }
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
    this.scene.add(this.ring);

    this.cam.bounds = { minX: 2, maxX: w - 2, minZ: 2, maxZ: (game.state.map.levels ? w : h) - 2 };
    this.cam.dist = 10.8;
    this.cam.pitch = 0.7;
    this.cam.yaw = 0.26;
    this.cam.minDist = 3.4;
    this.sync();
  }

  // ---------- terrain ----------

  private buildTerrain() {
    const { w, h, terrain, tileH, decor, levels, name } = this.game.state.map;
    const gw = (this.gw = this.subdiv * w + 1),
      gh = (this.gh = this.subdiv * h + 1);
    const gates = new Set(this.game.state.towns.map(t => t.y*w + t.x));
    const roads = roadCoverage(this.game.state.map, this.subdiv, gates);
    const climate = new Float32Array(gw*gh*4);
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
      const z = j / this.subdiv,
        ys = span(z, h);
      for (let i = 0; i < gw; i++) {
        const v = j * gw + i,
          x = i / this.subdiv,
          xs = span(x, w);
        let height = 0,
          k = 0,
          trees = 0,
          rock = 0,
          sand = 0,
          wet = 0,
          grass = 0,
          ash = 0,
          boulders = 0;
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
            if (decor[t] === D_ROCK) boulders += weight;
            if (terrain[t] === T_MOUNTAIN) rock += weight;
            if (terrain[t] === T_SNOW) climate[v*4] += weight;
            if (terrain[t] === T_LAVA) climate[v*4+1] += weight;
            if (terrain[t] === T_MARSH) climate[v*4+2] += weight;
            if (terrain[t] === T_ASH) ash += weight;
            if (terrain[t] === T_WATER) wet += weight;
            if (terrain[t] === T_SAND) sand += weight;
            if (terrain[t] === T_GRASS) grass += weight;
            const tint = tints[terrain[t]];
            c.r += weight * tint.r;
            c.g += weight * tint.g;
            c.b += weight * tint.b;
          }
        height /= sum;
        c.multiplyScalar(1 / sum);
        const road = Math.min(1, roads[v]);
        climate[v*4+3] = ash / sum;
        const edge = i === 0 || j === 0 || i === gw - 1 || j === gh - 1;
        const variation = hash(i, j) - 0.5;
        if (levels===2 && z>=w) {
          // A walkable shelf has smooth relief at the scale of a horse's
          // stride. Put the sharp ridges on the impassable cliff faces.
          const mantle = field(x*.62+z*.24,z*.76)-.5;
          const shale = field(1.83*x,1.6*z)-.5;
          const lava = climate[v*4+1];
          const folds = (.122*mantle + .045*shale) * (1-wet) * (1-lava);
          height += folds + rock*(.51*shale+.3*variation+.25*mantle);
          height += wet*(1-wet)*(.62*shale+.8*mantle);
          if (edge) height = -.45;
          this.vh[v] = height;
          pos.set([x,height,z],v*3);
          const shade = (1-.52*boulders)*(.95+.32*mantle)*(1-.45*rock);
          const frost = name==='Frostfire' ? clamp((w*1.52-z)/12 + .68*mantle,0,1) : 0;
          col.set([shade,shade,shade],v*3);
          cover.set([rock/sum,frost,lava/sum],v*3);
          climate.fill(0,v*4,v*4+4);
          continue;
        }
        if (edge) height = Math.min(height, -0.45);
        else if (i % this.subdiv !== this.subdiv / 2 || j % this.subdiv !== this.subdiv / 2) {
          const swell = Math.sin(x * 5.36 + z * 3.45) * Math.cos(4.3 * z - x * 3.1);
          height += variation * (0.027 + rock * 0.32) + wet * (1 - wet) * (0.21 * swell + 0.16 * variation);
        }
        // Long eroded shelves separated by flatter beds of ash. Keep the
        // roadbed smooth and leave the waterline at its original height.
        if (ash > 0 && !edge) {
          const uplift = field(x*.48+z*.19, z*.78);
          const scoria = field(x*1.64, z*1.82);
          height += ash*(1-road)*(1-wet)*(.18*(uplift-.5) + .08*(scoria-.5));
        }
        this.vh[v] = height;
        pos.set([x, height, z], v * 3);
        cover[v * 3] = grass / sum;
        cover[v * 3 + 1] = road;
        cover[v * 3 + 2] = rock / sum;
        if (height>.75 && levels && Math.hypot(x-w/2,z-w/2)<6.5) c.setHex(0x673130);
        else if (height > 0.75) c.copy(rockC).lerp(snow, clamp((height - 1.32 + variation * 0.45) / 0.95, 0, 1));
        else if (wet > 0) c.lerp(shore, 1 - Math.abs(wet - 0.48) * 1.8);
        const shade = (1.12 + variation*.08 + .36*(field(x*.34, z*.31)-.5)) * (1-trees*.55-boulders*.53);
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
        uv[v * 2] = i / (this.subdiv * 3.4);
        uv[v * 2 + 1] = j / (this.subdiv * 3.4);
      }
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    geo.computeTangents();
    geo.setAttribute('climate', new THREE.BufferAttribute(climate,4));
    geo.setAttribute('cover', new THREE.BufferAttribute(cover, 3));
    this.terrain = new THREE.Mesh(geo, this.surface);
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
      shallow = new THREE.Color(0x57cbc2),
      grotto = new THREE.Color(0x021324),
      spring = new THREE.Color(0x108590);
    const { w, levels } = this.game.state.map;
    const waterBase = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const depth = this.vh[i];
      if (levels===2 && pos.getZ(i)>=w) {
        const band = field(pos.getX(i)*.34,pos.getZ(i)*.34);
        c.copy(grotto).lerp(spring,clamp((depth+.46+band*.093)*3.4,0,1));
      }
      else c.copy(deep).lerp(shallow, clamp((depth + 0.37) * 5, 0, 1));
      const s = 0.95 + hash(i, 5) * 0.09;
      waterBase[i * 3] = c.r * s;
      waterBase[i * 3 + 1] = c.g * s;
      waterBase[i * 3 + 2] = c.b * s;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(waterBase, 3));
    geo.setAttribute('exploration', this.visibility);
    geo.computeVertexNormals();
    this.water = new THREE.Mesh(geo, seaMaterial(this.tide,levels===2 ? w : 1e4));
    // The transparent ocean spans the map. Distance sorting by its center can
    // otherwise draw it over translucent route markers on the far shore.
    this.water.renderOrder = -1;
    this.water.receiveShadow = true;
    this.water.position.y = -0.18;
    this.scene.add(this.water);
  }

  private buildDecor() {
    const { w, h, decor, terrain, levels } = this.game.state.map;
    const glow = caveLighting(this.game.state.map,this.subdiv,
      this.terrain.geometry.getAttribute('climate').array as Float32Array);
    const geos = [treeGeometry(0), treeGeometry(1), rockGeometry(), foliage(2), foliage(3),
      shoreStones(), basaltGeometry(0), basaltGeometry(1), basaltGeometry(2)];
    const caveStart = geos.length;
    if (levels===2) geos.push(...caveForms.map(caveFormation));
    const lists: { tile: number; m: THREE.Matrix4 }[][] = geos.map(() => []);
    const q = new THREE.Quaternion(),
      up = new THREE.Vector3(0, 1, 0);
    if (levels===2) dressCaverns(this.game.state.map,(kind,tile,x,z,s,sy,sink) => {
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(x, this.heightAt(x,z)-sink, z),
        q.setFromAxisAngle(up, hash(tile,93)*6.28), new THREE.Vector3(s,sy,s));
      lists[caveStart+caveForms.indexOf(kind)].push({ tile,m });
      if (kind==='prism' || kind==='amethyst' || kind==='fungi') glow(x,z,1.64*s,kind==='fungi'?.9:1);
    });
    for (let t = 0; t < w * (levels===2 ? w : h); t++) {
      const tx = t % w,
        ty = (t / w) | 0;
      const meadow = terrain[t] === T_GRASS,
        mountain = terrain[t] === T_MOUNTAIN;
      const rim = mountain && levels && Math.hypot(tx-w/2, ty-w/2) < 6.5;
      const patch = hash(t, 44);
      if (terrain[t] === T_ASH) {
        // Cluster loose fragments around outcrops and leave clear ash between them.
        const count = decor[t] === D_ROCK ? 5 : patch < .31 ? 1+Math.floor(hash(t,81)*3) : 0;
        for (let j=0; j<count; j++) {
          const x = tx+.5 + (hash(t,55+j)-.5)*.83;
          const z = ty+.5 + (hash(t,61+j)-.5)*.83;
          const s = .34 + hash(t,74+j)*.86;
          const m = new THREE.Matrix4().compose(
            new THREE.Vector3(x, this.heightAt(x,z)-.012, z),
            q.setFromAxisAngle(up, hash(t,39+j)*6.28), new THREE.Vector3(s, s*.9, s));
          lists[6].push({ tile:t, m });
        }
      }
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
      const tufts = meadow ? 3 + Math.floor(patch * 10)
        : rim ? (patch > .36 ? 1 : 0)
        : mountain ? (ty<w || patch>.84 ? 1 : 0)
        : terrain[t]===T_MARSH ? Math.floor(patch*7) : terrain[t] === T_DIRT && hash(t, 99) > 0.61 ? 3 : 0;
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
          new THREE.Vector3(s, s * (rim ? 1.1 : mountain ? 1.58 : 0.86), s),
        );
        const kind = rim ? (patch>.7 ? 7 : 8) : mountain ? 2 : clustered && patch > .69 && seed > .62 ? 4 : 3;
        lists[kind].push({ tile: t, m });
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
        const kind = terrain[t]===T_ASH ? (patch>.5 ? 7 : 8)
          : terrain[t]===T_SNOW ? 0 : decor[t] === D_ROCK ? 2
          : hash(tx >> 2, ty >> 2) + 0.42 * (r2 - 0.5) < 0.56 ? 0 : 1;
        lists[kind].push({ tile: t, m });
      }
    }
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
          const material = kind>=caveStart ? cavernStone : isLeaf ? leaves : BAKED_MATERIAL;
          const mesh = new THREE.InstancedMesh(geometry, material, chunk.length);
          mesh.castShadow = kind < 3 || (kind >= 6 && caveForms[kind-caveStart] !== 'scree');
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
    const gx = clamp(x * this.subdiv, 0, this.gw - 1.001),
      gz = clamp(z * this.subdiv, 0, this.gh - 1.001);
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
    const map=this.game.state.map;
    const sea=map.terrain[y*map.w+x]===T_WATER;
    return new THREE.Vector3(x + 0.5, (sea ? -.18 : this.heightAt(x + 0.5, y + 0.5)) + lift, y + 0.5);
  }

  // ---------- fog of war ----------

  updateFog(force = false) {
    const ex = this.game.human.explored;
    const map = this.game.state.map;
    const { w } = map;
    // Moving heroes and newly created models need visibility even on unchanged terrain.
    const hidden = this.replayMarker && 'h' + this.replayMarker.heroId;
    const actor = this.replayMarker && this.nodes.get('h-1');
    const occupiedBoat = actor && 'boat' + (actor.y * w + actor.x);
    for (const [key, node] of this.nodes) {
      node.obj.visible = key !== hidden && key !== occupiedBoat &&
        !!ex[node.y * w + node.x] && levelAt(map, node.y) === this.level;
    }
    let count = 0;
    for (let i = 0; i < ex.length; i++) count += ex[i];
    if (!force && count === this.exploredCount) return;
    this.exploredCount = count;
    this.drift?.reveal(ex,this.level);
    if (map.levels===2) {
      // Rows are indexed in order. Keep the other level out of both
      // rasterization and ray casting, even when it is fully explored.
      const half = this.terrain.geometry.index!.count/2;
      this.terrain.geometry.setDrawRange(this.level*half,half);
    }

    // Interpolate the explored tiles with the same weights as terrain height.
    // Fade gently to the background along the outermost half tile of the world.
    for (let v = 0; v < this.gw * this.gh; v++) {
      let f = 0;
      for (let q = 0; q < 4; q++) {
        const t = this.vertTiles[v * 4 + q];
        if (t < 0) break;
        if (ex[t] && Math.floor(t/(w*w))===this.level) f += this.vertWeights[v * 4 + q];
      }
      const x = v % this.gw,
        z = Math.floor(v / this.gw);
      const border = Math.min(x, z, this.gw - 1 - x, this.gh - 1 - z);
      this.visibility.setX(v, f * Math.min(1, (2 * border) / this.subdiv));
    }
    this.visibility.needsUpdate = true;

    for (const mesh of this.decorMeshes) mesh.count = 0;
    for (const d of this.decor) if (ex[d.tile] && Math.floor(d.tile/(w*w))===this.level) d.mesh.setMatrixAt(d.mesh.count++, d.m);
    for (const m of this.decorMeshes) {
      m.visible = m.count > 0;
      if (m.visible) m.instanceMatrix.needsUpdate = true;
    }

  }

  // ---------- scene objects ----------

  private makeObject(o: MapObj): { obj: THREE.Object3D; rig?: Rig } {
    switch (o.type) {
      case 'market': return { obj:marketModel() };
      case 'beacon': return {obj:beaconModel(this.game.state.players[o.owner!]?.color ?? 0xffc155)};
      case 'habitat': return { obj:habitatModel(o.creature!) };
      case 'door': return { obj:dimensionDoor(o.doorMode!) };
      case 'resource':
        return { obj: resourceModel(o.res!) };
      case 'chest':
        return { obj: mapTreasure(this.game.state.map.terrain[o.y*this.game.state.map.w+o.x]===T_WATER,!!o.prize) };
      case 'mine':
        return { obj: mineModel(o.res!) };
      case 'artifact':
        return { obj: artifactModel(o.artifact!) };
      case 'statStone':
        return { obj: statStoneModel(o.stat!) };
      case 'learnStone':
        return { obj: learnStoneModel() };
      case 'shrine': return { obj: shrineModel(o.spell!) };
      case 'well':
        return { obj: wellModel() };
      case 'windmill':
        return { obj: levelAt(this.game.state.map,o.y) ? foundryModel() : windmillModel() };
      case 'monster': {
        const c = CREATURES[o.creature!];
        const rig = new Rig(c.model, c.abilities.includes('flyer'));
        rig.root.scale.setScalar(0.85);
        rig.root.rotation.y = hash(o.x, o.y) * 6.28;
        return { obj: rig.root, rig };
      }
    }
  }

  private removeNode(node: Node) {
    if (node === this.highlighted) this.highlightTarget();
    if (this.follow === node.obj) this.follow = null;
    this.objects.remove(node.obj);
    if (node.obj instanceof TownModel) node.obj.dispose();
    else if (!node.rig) disposeScenery(node.obj);
  }

  private ensure(key: string, sig: string, x: number, y: number, make: () => { obj: THREE.Object3D; rig?: Rig }): Node {
    let node = this.nodes.get(key);
    if (node && node.sig !== sig) {
      this.removeNode(node);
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
    const map=s.map;
    if (map.levels) map.terrain.forEach((tile,i)=>{
      if (tile!==T_PORT && tile!==T_STAIRS) return;
      const x=i%map.w,y=Math.floor(i/map.w), key='site'+i;
      seen.add(key);
      const node=this.ensure(key, key, x,y,()=>({
        obj:tile===T_PORT ? harborModel() : levelAt(map,y) ? caveGate() : passageModel(),
      }));
      node.obj.position.copy(this.tilePos(x,y));
      const dir=map.terrain[i+1]===T_WATER ? 1 : -1;
      node.obj.rotation.y=tile===T_STAIRS ? .26 : dir*Math.PI/2;
    });
    for (const tile of s.boats ?? []) {
      const x=tile%map.w, y=Math.floor(tile/map.w), key='boat'+tile;
      if (!this.game.human.explored[tile] || this.game.heroAt(x,y)) continue;
      seen.add(key);
      const node = this.ensure(key, key, x,y, () => {
        const obj = sailingShip(0xd35424);
        obj.scale.setScalar(.77);
        obj.rotation.y = .28;
        obj.userData.anim = (t:number) => { obj.rotation.x=.055*Math.sin(t*1.8); };
        return {obj};
      });
      node.obj.position.copy(this.tilePos(x,y));
    }
    for (const o of s.objects) {
      if (map.levels && !this.game.human.explored[o.y*map.w+o.x]) continue;
      const key = `o${o.id}`;
      seen.add(key);
      const signature = o.type === 'beacon' ? 'beacon-'+o.owner : o.type === 'mine' ? `mine-${o.res}`
        : o.type==='shrine' ? 'shrine-'+o.spell : o.type==='monster' ? 'monster-'+o.creature : o.prize ? 'prize' : o.type;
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
      const node = this.ensure(key, `${t.faction}|${t.owner}|${t.buildings.join(',')}`, t.x, t.y, () => ({
        obj: new TownModel(t.faction, t.buildings, color),
      }));
      node.obj.position.set(t.x + 0.5, this.heightAt(t.x + 0.5, t.y - 1) + 0.03, t.y - 1);
    }
    for (const h of s.heroes) {
      if (h.stationedAt !== undefined) continue;
      const key = `h${h.id}`;
      seen.add(key);
      const node = this.heroNode(h);
      if (!this.moving.has(h.id)) node.obj.position.copy(this.tilePos(h.x, h.y));
    }
    for (const [key, node] of this.nodes) {
      if (!seen.has(key)) {
        this.removeNode(node);
        this.nodes.delete(key);
      }
    }
    this.updateFog();
  }


  markLandings(tiles: {x:number; y:number}[], color: number) {
    const ring = new THREE.RingGeometry(.23, .29, 32).rotateX(-Math.PI / 2);
    const dense = tiles.length > 12;
    const material = new THREE.MeshBasicMaterial({ color, transparent:true, opacity:dense ? .58 : .8, depthWrite:false });
    const marks = new THREE.InstancedMesh(ring, material, tiles.length);
    const matrix = new THREE.Matrix4();
    const setSize = (i:number, size:number) => {
      const {x,y} = tiles[i];
      marks.setMatrixAt(i,matrix.makeScale(size,1,size).setPosition(this.tilePos(x,y,.14)));
    };
    const size = dense ? .48 : 1;
    tiles.forEach((_,i) => setSize(i,size));
    this.scene.add(marks);
    let hovered = -1;
    const highlight = (i:number) => {
      if (i === hovered) return;
      if (hovered >= 0) setSize(hovered,size);
      if (i >= 0) setSize(i,1.28);
      hovered = i;
      marks.instanceMatrix.needsUpdate = true;
    };
    const clear = () => {
      this.scene.remove(marks);
      marks.dispose();
      ring.dispose();
      material.dispose();
    };
    return { highlight, clear };
  }

  async magicCrossing(hero: Hero, start: {x:number; y:number}, flying: boolean) {
    const node = this.heroNode(hero);
    const from = this.tilePos(start.x,start.y), to = this.tilePos(hero.x,hero.y);
    const duration = Math.min(2, .45 + from.distanceTo(to) * .13);
    node.obj.rotation.y = Math.atan2(to.x-from.x,to.z-from.z);
    this.follow = node.obj;
    node.rig?.play('walk');
    node.walkUntil = this.time + duration;
    await this.engine.tween(duration, k => {
      const pos = node.obj.position.lerpVectors(from,to,easeInOut(k));
      const arc = Math.sin(k*Math.PI);
      if (flying) pos.y += arc * 3.8;
      else pos.y = lerp(pos.y, -.09, Math.min(1,arc*2)) + .04*Math.abs(Math.sin(k*24));
    });
    this.sync();
  }

  async crossDoor(hero:Hero,x:number,y:number) {
    if(hero.owner===0){
      const previous = this.nodes.get('h'+hero.id)?.obj;
      if (previous) {
        const before = previous.scale.clone();
        await this.engine.tween(.22,k=>previous.scale.copy(before).multiplyScalar(1-easeInOut(k)));
        previous.scale.copy(before);
      }
      this.focus(x,y,true);
    }
    const root=this.heroNode(hero).obj;
    const scale=root.scale.clone();
    const appear=(k:number)=>root.scale.copy(scale).multiplyScalar(k);
    root.position.copy(this.tilePos(x,y));
    this.sync();
    if(hero.owner===0)appear(0);
    if(hero.owner===0)await this.engine.tween(.28,k=>appear(easeInOut(k)));
    root.scale.copy(scale);
  }

  /** Animates one step of a hero between neighbouring tiles. */
  async animateStep(hero: MapHero, fx: number, fy: number, tx: number, ty: number, durationScale = 1): Promise<void> {
    const node = this.heroNode(hero);
    const map=this.game.state.map;
    const moored = this.nodes.get('boat'+(ty*map.w+tx));
    if (moored) moored.obj.visible = false;
    if (hero.owner===0 && levelAt(map,ty)!==this.level) this.focus(tx,ty,true);
    const { w } = this.game.state.map;
    const ex = this.game.human.explored;
    node.x = tx;
    node.y = ty;
    node.obj.userData.tile = { x: tx, y: ty };
    const visible = ex[fy * w + fx] || ex[ty * w + tx];
    if (!durationScale || levelAt(map,ty)!==this.level || levelAt(map,fy)!==levelAt(map,ty) || !visible) {
      if (this.follow === node.obj) this.follow = null;
      node.obj.position.copy(this.tilePos(tx, ty));
      node.obj.visible = !!ex[ty*w+tx] && levelAt(map,ty)===this.level;
      if (hero.owner===0) this.sync();
      return;
    }
    node.obj.visible = true;
    this.moving.add(hero.id);
    if (node.rig && node.rig.state !== 'walk') node.rig.play('walk');
    node.walkUntil = this.time + 0.4;
    node.obj.rotation.y = Math.atan2(tx - fx, ty - fy);
    this.follow = node.obj;
    const diag = fx !== tx && fy !== ty;
    await this.engine.tween((diag ? 0.2 : 0.15) * durationScale, (k) => {
      const x = lerp(fx, tx, k) + 0.5,
        z = lerp(fy, ty, k) + 0.5;
      node.obj.position.set(x, Math.max(-.18,this.heightAt(x, z)), z);
    });
    node.walkUntil = this.time + 0.12;
    this.moving.delete(hero.id);
    if (!ex[ty*w+tx] && this.follow === node.obj) this.follow = null;
    if (hero.owner===0 && map.levels) this.sync();
    else this.updateFog();
  }

  // A separate model can replay even a hero who died later in the turn.
  // Never relocate live heroes, invoke game actions or expose unseen steps.
  async replay(trails: EnemyTrail[], signal: AbortSignal, announce: (index: number) => void) {
    const { w } = this.game.state.map;
    const { target, yaw, pitch, dist } = this.cam;
    const origin = target.clone();
    const point = (tile: number) => ({ x: tile % w, y: Math.floor(tile / w) });
    try {
      for (const [i, trail] of trails.entries()) {
        if (signal.aborted) break;
        const { heroId, owner, defId, tiles } = trail;
        const start = point(tiles[0]);
        this.replayMarker = { heroId, owner, ...start };
        const actor = { id: -1, owner, defId, ...start };
        const node = this.heroNode(actor);
        node.obj.position.copy(this.tilePos(start.x, start.y));
        this.focus(start.x, start.y, true);
        this.updateFog();
        announce(i);
        await this.engine.wait(.3);
        for (const tile of tiles.slice(1)) {
          if (signal.aborted) break;
          const { x, y } = actor;
          Object.assign(actor, point(tile));
          await this.animateStep(actor, x, y, actor.x, actor.y, 1.3);
          this.replayMarker.x = actor.x;
          this.replayMarker.y = actor.y;
        }
        if (!signal.aborted) await this.engine.wait(.35);
      }
    } finally {
      this.replayMarker = null;
      const node = this.nodes.get('h-1');
      if (node) this.removeNode(node);
      this.nodes.delete('h-1');
      this.focus(origin.x - .5, origin.z - .5, true);
      Object.assign(this.cam, { yaw, pitch, dist });
      target.copy(origin);
      this.updateFog();
    }
  }

  private heroNode(h: MapHero) {
    const {map,players}=this.game.state;
    const sea=map.terrain[h.y*map.w+h.x]===T_WATER;
    return this.ensure('h'+h.id,h.owner+(sea?'ship':h.defId),h.x,h.y,()=>{
      const color=players[h.owner].color;
      if (sea) {
        const obj=sailingShip(color);
        obj.castShadow=true;
        obj.rotation.order='YXZ';
        obj.userData.anim=(t:number)=>{obj.rotation.z=.06*Math.sin(2*t);obj.rotation.x=.035*Math.cos(2.3*t);};
        return {obj};
      }
      const rig=new Rig(heroSpec(HEROES[h.defId],color));
      rig.root.scale.setScalar(.92);
      rig.root.rotation.y=.94;
      return {obj:rig.root,rig};
    });
  }

  private targetAt(x: number, y: number) {
    const tile = y * this.game.state.map.w + x;
    if (!this.game.human.explored[tile] || this.game.townAt(x, y)) return;
    const hero = this.game.heroAt(x, y);
    const object = this.game.objAt(x, y);
    if (hero) return this.nodes.get('h' + hero.id);
    if (object) return this.nodes.get('o' + object.id);
    return this.nodes.get('boat' + tile) ?? this.nodes.get('site' + tile);
  }

  private highlightTarget(node?: Node) {
    if (node === this.highlighted) return;
    for (const restore of this.restoreTarget) restore();
    this.restoreTarget.length = 0;
    this.highlighted = node;
    // Scenery and rigs share materials across the map. Only tint this instance.
    node?.obj.traverse(part => {
      if (!(part instanceof THREE.Mesh || part instanceof THREE.Sprite)) return;
      const original = part.material;
      if (!(original instanceof THREE.MeshStandardMaterial || original instanceof THREE.SpriteMaterial)) return;
      const lit = original.clone();
      if (lit instanceof THREE.SpriteMaterial) lit.color = this.targetTint;
      else lit.emissive = this.targetLight;
      part.material = lit;
      this.restoreTarget.push(() => {
        part.material = original;
        lit.dispose();
      });
    });
  }

  showPath(path: PathStep[] | null, stepsToday: number) {
    for (const m of this.markers) m.visible = false;
    this.destinationMarker = undefined;
    const end = path?.at(-1);
    const target = end && levelAt(this.game.state.map, end.y) === this.level ? this.targetAt(end.x, end.y) : undefined;
    this.highlightTarget(target);
    if (!path) return;
    let shown = 0;
    path.forEach((st, i) => {
      if(levelAt(this.game.state.map,st.y)!==this.level) return;
      if (st.door && !this.game.human.explored[st.y*this.game.state.map.w+st.x]) return;
      const last = i === path.length - 1;
      if (last && target) return;
      let m = this.markers[shown++];
      if (!m) {
        m = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0),
          new THREE.MeshBasicMaterial({ transparent: true, opacity: .54, depthWrite: false }));
        this.markers.push(m);
        this.markerGroup.add(m);
      }
      const open = last && !this.game.townAt(st.x, st.y);
      if (open) this.destinationMarker = m;
      m.visible = true;
      m.rotation.y = 0;
      const map = this.game.state.map;
      const sea = map.terrain[st.y * map.w + st.x] === T_WATER;
      m.position.copy(this.tilePos(st.x, st.y, open ? 0.5 : sea ? 0.32 : 0.22));
      m.scale.setScalar(open ? 2.1 : sea ? 1.35 : 1);
      const material = m.material as THREE.MeshBasicMaterial;
      material.opacity = sea ? .8 : .54;
      material.color.setHex(i < stepsToday ? 0x6dff5a : 0xffb547);
    });
  }

  toast(text: string, x: number, y: number, color = '#ffe680') {
    if (!this.game.human.explored[y * this.game.state.map.w + x]) return;
    floatText(this.engine, this.scene, text, this.tilePos(x, y, 1.3), color, 0.38);
  }

  // ---------- camera ----------

  focus(x: number, y: number, instant = false) {
    this.follow = null;
    const revision = ++this.focusRevision;
    const map=this.game.state.map, next=levelAt(map,y);
    if(next!==this.level) {
      this.level=next;
      this.cam.bounds.minZ=next*map.w+2;
      this.cam.bounds.maxZ=(next+1)*map.w-2;
      this.terrain.material = next ? (this.cavern ??= caveMaterial(this.tide)) : this.surface;
      this.sun.color.setHex(next ? 0xc9defe : 0xffedcd);
      this.sun.intensity = next ? 2.35 : 3.12;
      this.scene.environmentIntensity = next ? .25 : .44;
      this.updateFog(true);
      instant=true;
    }
    const to = new THREE.Vector3(x + 0.5, 0, y + 0.5);
    if (instant) {
      this.cam.target.copy(to);
      return;
    }
    const from = this.cam.target.clone();
    this.engine.tween(0.45, (k) => {
      if (revision === this.focusRevision && !this.follow) this.cam.target.lerpVectors(from, to, easeInOut(k));
    });
  }

  /** Release map-specific buffers when switching campaigns. Model assets are shared. */
  dispose() {
    this.sun.shadow.dispose();
    this.terrain.material = this.surface;
    this.cavern?.dispose();
    this.drift?.geometry.dispose();
    this.drift?.material.dispose();
    for (const batch of this.decorMeshes) batch.dispose();
    for (const node of this.nodes.values()) this.removeNode(node);
    this.nodes.clear();
    for (const mesh of [...this.scene.children, ...this.markers]) {
      if (!(mesh instanceof THREE.Mesh) || mesh instanceof THREE.InstancedMesh) continue;
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }

  // ---------- input ----------

  private pick(e: PointerEvent): { x: number; y: number } | null {
    const { w, h } = this.game.state.map;
    const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const ex = this.game.human.explored;
    const hits = this.raycaster.intersectObjects(this.objects.children, true);
    for (const hit of hits) {
      let o: THREE.Object3D | null = hit.object;
      while (o && !o.userData.tile) o = o.parent;
      if (!o || !o.visible || !hit.object.visible) continue;
      const t = o.userData.tile as { x: number; y: number };
      // A mounted hero can cover the sail when the beach faces the camera.
      // Let the player click through their selected rider to the moored boat.
      if (o.userData.key === 'h'+this.selectedHero) {
        const boat = hits.find(h => h.object.visible && h.object.userData.key?.startsWith('boat'));
        if (boat) return boat.object.userData.tile;
      }
      // A town model covers six tiles: report the one under the cursor.
      if ((o.userData.key as string).startsWith('t')) {
        const x = clamp(Math.floor(hit.point.x), 0, w - 1),
          y = clamp(Math.floor(hit.point.z), 0, h - 1);
        if (Math.abs(hit.point.x - t.x - 0.5) < 0.52 && hit.point.z >= t.y - 0.28) return t;
        return this.game.townCovering(x, y) ? { x, y } : t;
      }
      return t;
    }
    const hit = this.raycaster.intersectObject(this.terrain)[0];
    if (!hit) return null;
    const x = clamp(Math.floor(hit.point.x), 0, w - 1),
      y = clamp(Math.floor(hit.point.z), 0, h - 1);
    return ex[y * w + x] && levelAt(this.game.state.map,y)===this.level ? { x, y } : null;
  }

  onPointerDown(e: PointerEvent) {
    this.cam.pointerDown(e);
    if (e.button === 2) {
      const t = this.pick(e);
      if (t) this.onTileClick(t.x, t.y, e);
    }
  }

  onPointerMove(e: PointerEvent) {
    this.cam.pointerMove(e);
    if (e.buttons) {
      if (e.buttons & 6) {
        this.follow = null;
        this.onPointerLeave();
      }
      return;
    }
    const t = this.pick(e);
    if (t) this.onTileHover(t.x, t.y);
    else this.onPointerLeave();
  }

  onPointerLeave() {
    this.onTileHover(-1, -1);
  }

  onPointerUp() {
    this.cam.pointerUp();
  }

  onClick(e: PointerEvent) {
    if (e.button !== 0) return;
    const t = this.pick(e);
    if (this.onTravelClick) this.onTravelClick(t);
    else if (t) this.onTileClick(t.x, t.y, e);
  }

  onWheel(e: WheelEvent) {
    this.cam.wheel(e);
  }

  // ---------- frame ----------

  update(dt: number) {
    this.time += dt;
    const keys = this.engine.keys;
    if (!this.replayMarker && this.engine.inputEnabled()) {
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
    const lift = clamp((9 - this.cam.dist) * 0.15, 0, 0.68);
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
    this.ring.visible = !!sel?.obj.visible;
    if (sel) {
      this.ring.position.copy(sel.obj.position);
      this.ring.position.y += 0.07;
      const s = 1 + Math.sin(this.time * 4) * 0.06;
      this.ring.scale.set(s, s, 1);
    }
    if (this.destinationMarker) this.destinationMarker.rotation.y = this.time * 2;
    if (this.highlighted) {
      const pulse = .5 + .5 * Math.sin(this.time * 3.5);
      this.targetLight.setHex(0xffbc41).multiplyScalar(.27 + .32 * pulse);
      this.targetTint.setRGB(1.7 + pulse, 1.35 + .65 * pulse, 1);
    }
  }
}
