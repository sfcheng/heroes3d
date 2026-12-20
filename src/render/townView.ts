import { TownCamera } from './townCamera';
import { townMaterial } from './townMaterials';
import { garden, scenery } from './factionTowns';
import * as THREE from 'three';
import type { Town } from '../game/types';
import type { View } from './engine';
import { architecture } from './townArchitecture';
import { plans, plotOf, street, type TownPlan } from './townPlans';
import { waterway } from './townGround';
import { factionCreatures } from '../data/creatures';
import { bake, BAKED_MATERIAL, treeGeometry, Rig } from './models';
import { foliage, leaves } from './foliage';
import { sky } from './daylight';
import { groundMaterial, repeatUVs } from './textures';

type Site = { id: string; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; anchor: THREE.Vector3 };
export class TownView implements View {
  scene = new THREE.Scene();
  orbit: TownCamera;
  camera: THREE.PerspectiveCamera;
  sites = new Map<string, Site>();
  onPick = (id: string) => {};
  onHover = (id: string) => {};
  onLayout = (id: string, x: number, y: number) => {};
  enabled = true;
  private ray = new THREE.Raycaster();
  private architecture: ReturnType<typeof architecture>;
  private objects = new THREE.Group();
  private time = 0;
  private plan: TownPlan;
  private routes: THREE.CatmullRomCurve3[];
  private flowTime = { value: 0 };
  private frame = '';
  private glow = '';
  private sun = new THREE.DirectionalLight(0xffe2ad, 3.32);
  private guildLights: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private stream: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private sparks: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private reveal?: {
    site: Site;
    start: number;
    height: number;
    limit: { value: number };
    finish: THREE.MeshStandardMaterial['onBeforeCompile'];
  };
  private orchards = new Map<string, THREE.Group>();
  private owned: THREE.Mesh[] = [];
  private locals: Rig[] = [];
  private reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(
    private town: Town,
    color: number,
    private surface: HTMLElement,
    private area: HTMLElement,
  ) {
    this.plan = plans[town.faction];
    this.orbit = new TownCamera(
      { haven: 0.524, sylvan: 0.576, necropolis: 0.703, inferno: 0.606, academy: 0.602 }[town.faction],
    );
    this.camera = this.orbit.camera;
    this.routes = this.plan.paths.slice(0, 3).map(street);
    const dark = town.faction === 'inferno';
    const [skyColor, fog, groundColor] = {
      haven: [0xc5d9ec, 0xb4c9de, 0xb5ba83],
      inferno: [0xf39764, 0xb75e45, 0x915d53],
      sylvan: [0xffefd1, 0xc1dbc6, 0x84ad61],
      necropolis: [0x877da3, 0x787390, 0x726579],
      academy: [0x9edaff, 0xffedcf, 0xe4c999],
    }[town.faction];
    this.architecture = architecture(town.faction, color);
    this.scene.background = new THREE.Color(skyColor);
    this.scene.environment = sky;
    this.scene.environmentIntensity = 0.44;
    this.scene.fog = new THREE.Fog(fog, 23, 53);
    this.sun.position.set(-11, 16, 7);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.018;
    this.sun.shadow.bias = -0.00018;
    Object.assign(this.sun.shadow.camera, { left: -16, right: 16, bottom: -16, top: 16, near: 1, far: 54 });
    this.sun.shadow.camera.updateProjectionMatrix();
    const night = town.faction === 'necropolis';
    if (night || dark) {
      this.sun.color.setHex(night ? 0xc6caff : 0xffac72);
      this.sun.intensity = night ? 2.16 : 2.67;
      const glow = new THREE.PointLight(night ? 0x64ffdf : 0xff4709, 48, 13);
      glow.position.set(this.plan.landmark[0], 2.35, this.plan.landmark[1]);
      this.scene.add(glow);
    }
    this.scene.add(
      this.objects,
      this.sun,
      new THREE.HemisphereLight(night ? 0xac93dc : 0xe2eeff, dark ? 0xd34921 : 0xad8056, 0.88),
    );
    const ground = new THREE.PlaneGeometry(140, 140);
    repeatUVs(ground, 36, 36);
    const lawn = new THREE.Mesh(
      ground,
      groundMaterial(groundColor, ['haven', 'sylvan'].includes(town.faction), false, dark),
    );
    lawn.rotation.x = -Math.PI / 2;
    lawn.receiveShadow = true;
    const plaza = this.architecture.plaza();
    plaza.material = townMaterial();
    this.owned.push(lawn, plaza);
    const banks = new THREE.Group();
    const river = waterway(town.faction, this.flowTime, banks);
    if (river) this.owned.push(river);
    if (banks.children.length) this.owned.push(bake(banks));
    this.scene.add(...this.owned);
    this.landscape();
    const troops = factionCreatures(town.faction);
    for (const index of [0, dark ? 1 : 2, 0]) {
      const rig = new Rig(troops[index].model);
      rig.root.scale.setScalar(0.61 / rig.height);
      rig.play(this.reduceMotion ? 'idle' : 'walk');
      this.locals.push(rig);
      this.scene.add(rig.root);
    }
    this.guildLights = this.drops(36, dark ? 0xff84ef : 0x75eaff, 0.072);
    this.stream = this.drops(
      90,
      { haven: 0xc2fbff, sylvan: 0xffecab, inferno: 0xff9a42, necropolis: 0x54ffdf, academy: 0xffe49b }[town.faction],
      0.052,
    );
    this.sparks = this.drops(130, 0xffcf4c, 0.083);
    this.sparks.visible = false;
    this.sync();
    this.orbit.bind(
      this.surface,
      () => this.cameraChanged(),
      (e) => this.highlight(e ? this.pick(e) : ''),
      (e) => this.onClick(e),
    );
  }

  private drops(n: number, color: number, size: number) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const drops = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color, size, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    drops.frustumCulled = false;
    this.scene.add(drops);
    return drops;
  }

  private landscape() {
    let seed = 732;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const plant = (parent: THREE.Object3D, kind: number, trees: number[][]) => {
      if (!trees.length) return;
      const geo = kind < 2 ? [treeGeometry(kind), foliage(kind)] : [foliage(kind)];
      for (const geom of geo) {
        const batch = new THREE.InstancedMesh(
          geom,
          geom === geo[0] && kind < 2 ? BAKED_MATERIAL : leaves,
          trees.length,
        );
        trees.forEach(([x, z, s], i) => {
          const mx = new THREE.Matrix4().makeRotationY(i * 2.4);
          mx.scale(new THREE.Vector3(s, s, s)).setPosition(x, 0, z);
          batch.setMatrixAt(i, mx);
        });
        batch.castShadow = kind < 2;
        batch.receiveShadow = true;
        parent.add(batch);
      }
    };
    const faction = this.town.faction;
    const { plots, trees, channel } = this.plan;
    const banks = channel ? street(channel.course).getSpacedPoints(120) : [];
    const onWater = (x: number, z: number) =>
      channel && banks.some((p) => Math.hypot(p.x - x, p.z - z) < channel.width * 0.5 + 0.46);
    if (faction !== 'haven') {
      const wild = scenery(faction, true),
        vacant = scenery(faction, false),
        low = garden(faction);
      this.owned.push(wild, vacant, low);
      const groves =
        faction === 'sylvan'
          ? ['guild', 'dwell5']
          : faction === 'academy'
            ? ['guild', 'dwell7', 'market', 'dwell3', 'dwell6']
            : ['guild', 'dwell5', 'dwell3'];
      for (const [name, [x, z]] of Object.entries(plots)) {
        if (name === 'hall') continue;
        const grove = new THREE.Group();
        const cluster = (groves.includes(name) ? vacant : low).clone();
        cluster.rotation.y = random() * 1.6 - 0.8;
        cluster.scale.setScalar(0.68 + random() * 0.45);
        cluster.position.set(random() * 0.44 - 0.22, 0, random() * 0.5 - 0.25);
        grove.position.set(x, 0, z);
        grove.add(cluster);
        this.orchards.set(name, grove);
        this.scene.add(grove);
      }
      // Surround the playable plots without intercepting building clicks.
      const matrices: THREE.Matrix4[] = [];
      const place = (x: number, z: number, scale: number) => {
        if (onWater(x, z)) return;
        const m = new THREE.Matrix4().makeRotationY(random() * 6);
        m.scale(new THREE.Vector3(scale, scale * (0.78 + 0.42 * random()), scale)).setPosition(x, 0, z);
        matrices.push(m);
      };
      const count = faction === 'sylvan' ? 10 : 17;
      for (let i = 0; i < count; i++)
        place((i * 38) / count - 18 + random() * 1.36, -9.4 - random() * 5, 0.59 + random() * 1.26);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 7; i++) place(s * (12.41 + random() * 2), i * 2.76 - 7, 0.53 + random() * 0.75);
      }
      for (const [x, z] of trees) place(x, z, 0.4 + random() * 0.27);
      const cluster = new THREE.InstancedMesh(wild.geometry, BAKED_MATERIAL, matrices.length);
      matrices.forEach((m, i) => cluster.setMatrixAt(i, m));
      cluster.castShadow = cluster.receiveShadow = true;
      this.scene.add(cluster);
      for (const crowns of wild.children) {
        if (!(crowns instanceof THREE.InstancedMesh)) continue;
        const forest = new THREE.InstancedMesh(crowns.geometry, crowns.material, matrices.length * crowns.count);
        const tip = new THREE.Matrix4();
        matrices.forEach((matrix, i) => {
          for (let j = 0; j < crowns.count; j++) {
            crowns.getMatrixAt(j, tip);
            forest.setMatrixAt(i * crowns.count + j, tip.premultiply(matrix));
          }
        });
        forest.castShadow = forest.receiveShadow = true;
        this.scene.add(forest);
        crowns.dispose();
      }
    }
    if (faction === 'haven' || faction === 'sylvan') {
      // A wooded valley and scattered groves among the plots.
      for (let kind = 0; kind < 2; kind++) {
        const grove = [];
        for (let i = 0; i < 220; i++) {
          const x = random() * 66 - 33,
            z = 10 - random() * 45;
          if ((Math.abs(x) < 11.4 && z > -8.6) || onWater(x, z)) continue;
          grove.push([x, z, 1.2 + random() * 2.33]);
        }
        if (faction === 'sylvan') {
          for (const [x, z] of trees) grove.push([x + kind * 0.38, z - 0.36 * kind, 0.82 + random() * 0.62]);
        } else
          for (const s of [-1, 1]) {
            for (const [x, z] of [
              [2.83, -3.4],
              [3.32, 0.04],
              [9.16, 0.39],
              [8.97, 6.6],
              [5.25, 6.8],
              [8.9, 2.56],
              [2.66, 7.08],
            ]) {
              grove.push([x * s + kind * 0.54, z - kind * 0.58, (kind ? 0.84 : 1.34) * (0.8 + random() * 0.49)]);
            }
          }
        plant(this.scene, kind, grove);
      }
      if (faction === 'haven')
        for (const [name, [x, z]] of Object.entries(plots)) {
          if (name === 'hall') continue;
          const orchard = new THREE.Group();
          this.orchards.set(name, orchard);
          plant(orchard, 1, [
            [x - 0.74, z - 0.65, 1.51],
            [x + 0.4, z - 0.57, 1.22],
            [x + 0.81, z + 0.31, 0.94],
          ]);
          plant(
            orchard,
            3,
            Array.from({ length: 50 }, () => [x + random() * 2.5 - 1.25, z + random() * 2 - 1, 0.45 + random() * 0.61]),
          );
          this.scene.add(orchard);
        }
      for (const side of [-1, 1]) {
        const fringe = [];
        for (let i = 0; i < 70; i++) {
          const x = side * (2.8 + random() * 11),
            z = 10.8 + random() * 14;
          if (!onWater(x, z)) fringe.push([x, z, 0.74 + random() * 1.24]);
        }
        plant(this.scene, 1, fringe);
      }
      const meadow = [];
      const trails = this.plan.paths.flatMap((path) => street(path).getSpacedPoints(36));
      for (let i = 0; i < 1950; i++) {
        const x = random() * 25 - 12.5,
          z = random() * 23 - 8;
        if (faction === 'sylvan') {
          if (onWater(x, z) || trails.some((p) => Math.hypot(x - p.x, z - p.z) < 0.78)) continue;
        } else if (
          Math.abs(x) < 1.19 ||
          Math.abs(z - 1.42) < 1.08 ||
          Math.abs(z + 1.45 + Math.abs(x) * 0.11) < 1.22 ||
          Math.abs(Math.abs(x) - 4.1 - (z - 2) * 0.45) < 1.12
        )
          continue;
        meadow.push([x, z, 0.25 + 0.42 * random()]);
      }
      plant(this.scene, 3, meadow);
    }
    const houses = {
      haven: ['dwell1', 'dwell5'],
      sylvan: ['dwell5', 'dwell2'],
      inferno: ['dwell3', 'dwell4'],
      academy: ['dwell2', 'dwell4'],
      necropolis: ['dwell2', 'dwell4'],
    }[faction].map((id) => this.architecture.building(id));
    for (const house of houses) house.material = townMaterial();
    this.owned.push(...houses);
    for (let i = 0; i < 18; i++) {
      const x = ((i % 9) - 4) * 4.12 + random() - 0.5,
        z = -13.2 - Math.floor(i / 9) * 5.8 - random() * 3;
      if (onWater(x, z)) continue;
      const cottage = houses[i % 4 ? 0 : 1].clone();
      cottage.position.set(x, 0, z);
      cottage.scale.setScalar(0.73 + random() * 0.52);
      cottage.rotation.y = random() - 0.5;
      this.scene.add(cottage);
    }
    // Continue the settlement around the camera when orbiting.
    for (const s of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const side = i < 6;
        const x = s * (side ? 17 + random() * 2 : 4 + (i - 6) * 4.5);
        const z = side ? -10 + i * 4.7 : 16 + random() * 3;
        if (onWater(x, z)) continue;
        const cottage = houses[i % 2].clone();
        cottage.position.set(x, 0, z);
        cottage.rotation.y = (side ? (-s * Math.PI) / 2 : Math.PI) + random() * 0.6 - 0.3;
        cottage.scale.setScalar(0.72 + random() * 0.43);
        this.scene.add(cottage);
      }
    }
    for (let i = 0; i < 23; i++) {
      const mass = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1, 2),
        new THREE.MeshStandardMaterial({ color: i % 2 ? 0x596a60 : 0x54606a, flatShading: true }),
      );
      mass.position.set(i * 5 - 55, -3, -37 - random() * 21);
      mass.scale.set(6 + random() * 9, 8 + random() * 12, 11);
      this.owned.push(mass);
      this.scene.add(mass);
    }
  }

  sync(built?: string) {
    const ids = new Map<keyof TownPlan['plots'], string>();
    for (const id of this.town.buildings) {
      const key = plotOf(id);
      if (key) ids.set(key, id);
    }
    for (const [key, id] of ids) {
      const old = this.sites.get(key);
      if (old?.id === id) continue;
      const [x, z, yaw, elevation = 0] = this.plan.plots[key];
      const model = this.architecture.building(id);
      model.position.set(x, elevation, z);
      model.rotation.y = yaw;
      model.userData.id = id;
      const mesh = model as Site['mesh'];
      mesh.material = townMaterial();
      mesh.castShadow = true;
      if (old) {
        this.objects.remove(old.mesh);
        for (const child of old.mesh.children) if (child instanceof THREE.InstancedMesh) child.dispose();
        old.mesh.geometry.dispose();
        old.mesh.material.dispose();
      }
      const orchard = this.orchards.get(key);
      if (orchard) orchard.visible = false;
      const anchor = new THREE.Vector3(
        x,
        elevation + (key === 'hall' ? 0.6 : key === 'guild' || key === 'dwell4' ? 1.01 : 0.12),
        z,
      );
      const site = { id, mesh, anchor };
      this.sites.set(key, site);
      this.objects.add(mesh);
      if (id === built && !this.reduceMotion) this.construct(site);
    }
    this.frame = '';
  }

  private construct(site: Site) {
    const { geometry, material } = site.mesh;
    geometry.computeBoundingBox();
    const height = geometry.boundingBox!.max.y;
    const limit = { value: 0 };
    // Cut through the actual mesh from foundation to finial; a narrow gold
    // edge lights up the masonry as it is revealed.
    const finish = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      finish.call(material, shader, renderer);
      shader.uniforms.limit = limit;
      shader.vertexShader =
        'varying float rise;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n rise=position.y;');
      shader.fragmentShader =
        'varying float rise;uniform float limit;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          'if (rise>limit) discard; outgoingLight += vec3(2.4,1.15,0.24)*(1.0-smoothstep(0.0,0.22,limit-rise));\n#include <opaque_fragment>',
        );
    };
    site.mesh.castShadow = false;
    for (const child of site.mesh.children) child.visible = false;
    this.sparks.visible = true;
    this.reveal = { site, start: this.time, height, limit, finish };
  }

  highlight(id: string) {
    if (this.glow === id) return;
    this.glow = id;
    for (const site of this.sites.values()) site.mesh.material.emissive.setHex(site.id === id ? 0x55340a : 0);
    this.surface.style.cursor = id ? 'pointer' : '';
    this.onHover(id);
  }

  private pick(e: PointerEvent) {
    if (!this.enabled) return '';
    this.ray.setFromCamera(
      new THREE.Vector2((2 * e.clientX) / innerWidth - 1, 1 - (2 * e.clientY) / innerHeight),
      this.camera,
    );
    return (this.ray.intersectObjects(this.objects.children, false)[0]?.object.userData.id as string) || '';
  }
  cameraChanged() {
    this.highlight('');
    this.layout();
  }
  onClick(e: PointerEvent) {
    if (e.button !== 0) return;
    const id = this.pick(e);
    if (id) this.onPick(id);
  }

  layout() {
    const area = this.area.getBoundingClientRect();
    const { top, height, width } = area;
    const frame = [top, height, width, innerHeight, this.orbit.state].join();
    if (frame !== this.frame) {
      this.frame = frame;
      this.orbit.frame(area);
      const fog = this.scene.fog as THREE.Fog;
      fog.near = this.orbit.dist;
      fog.far = fog.near + 23;
      const towardCamera = new THREE.Vector3(Math.sin(this.orbit.yaw), 0, Math.cos(this.orbit.yaw));
      for (const [key, { id, anchor }] of this.sites) {
        const offset = key === 'hall' ? 1.88 : 1.12;
        const pt = anchor.clone().addScaledVector(towardCamera, offset).project(this.camera);
        this.onLayout(id, ((1 + pt.x) * innerWidth) / 2, ((1 - pt.y) * innerHeight) / 2 - top);
      }
    }
  }

  update(dt: number) {
    this.time += dt;
    this.layout();
    if (!this.reduceMotion) this.flowTime.value = this.time;
    this.locals.forEach((rig, i) => {
      const route = this.routes[i];
      const phase = (this.reduceMotion ? 0 : this.time) * (1.78 / route.getLength()) + i * 2.15;
      const t = 0.5 + 0.45 * Math.sin(phase);
      const pt = route.getPointAt(t);
      const tangent = route.getTangentAt(t);
      rig.root.position.set(pt.x, 0.077 + Math.max(0, pt.y), pt.z);
      rig.root.rotation.y = Math.atan2(tangent.x, tangent.z) + (Math.cos(phase) < 0 ? Math.PI : 0);
      rig.update(dt);
    });
    const [cx, cz] = this.plan.landmark;
    const stream = this.stream.geometry.attributes.position;
    for (let i = 0; i < stream.count; i++) {
      const t = (this.time * 1.18 + Math.floor(i / 9) * 0.1) % 1,
        a = (i * 6.283185) / 9;
      if (this.town.faction === 'haven') {
        const r = 0.34 + 0.62 * t;
        stream.setXYZ(i, Math.cos(a) * r, 1.1 + 0.88 * t - 1.58 * t * t, cz + Math.sin(a) * r);
      } else {
        const wind = a + t * 3.3,
          r = 0.52 + (0.82 * ((i * 37) % 91)) / 91;
        const y = this.town.faction === 'sylvan' ? 2.3 - 1.9 * t : 0.4 + 2.3 * t;
        stream.setXYZ(i, cx + Math.cos(wind) * r, y, cz + Math.sin(wind) * r);
      }
    }
    stream.needsUpdate = true;
    const guild = this.sites.get('guild');
    this.guildLights.visible = !!guild && guild !== this.reveal?.site;
    if (guild && this.guildLights.visible) {
      const lights = this.guildLights.geometry.attributes.position;
      for (let i = 0; i < lights.count; i++) {
        const a = (i * Math.PI) / 18 + (this.reduceMotion ? 0 : this.time);
        const r = 0.72 + 0.09 * Math.sin(i * 2.4);
        lights.setXYZ(
          i,
          guild.mesh.position.x + Math.cos(a) * r,
          4.3 + 0.55 * Number(guild.id.at(-1)) + 0.26 * Math.sin(a * 2),
          guild.mesh.position.z + Math.sin(a) * r,
        );
      }
      lights.needsUpdate = true;
    }
    if (this.reveal) {
      const { site, start, height, limit } = this.reveal;
      const t = Math.min(1, (this.time - start) / 1.38);
      limit.value = (height + 0.3) * (1 - (1 - t) ** 1.6);
      for (const child of site.mesh.children) child.visible = limit.value > height * 0.9;
      const pos = this.sparks.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const a = i * 2.4,
          k = (i * 0.37 + t * 2) % 1,
          r = 1.1 + k * 0.58;
        pos.setXYZ(
          i,
          site.mesh.position.x + Math.sin(a) * r,
          site.mesh.position.y + limit.value + k * 0.94,
          site.mesh.position.z + Math.cos(a) * r,
        );
      }
      pos.needsUpdate = true;
      this.sparks.material.opacity = Math.min(1, 4 * (1 - t));
      if (t >= 1) {
        this.sparks.visible = false;
        site.mesh.castShadow = true;
        site.mesh.material.onBeforeCompile = this.reveal.finish;
        site.mesh.material.needsUpdate = true;
        this.reveal = undefined;
      }
    }
  }

  dispose() {
    this.sun.shadow.dispose();
    this.surface.style.cursor = 'default';
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) obj.dispose();
    });
    for (const { mesh } of this.sites.values()) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    for (const m of this.owned) {
      for (const child of m.children) if (child instanceof THREE.InstancedMesh) child.dispose();
      m.geometry.dispose();
      if (m.material !== BAKED_MATERIAL && !Array.isArray(m.material)) m.material.dispose();
    }
    for (const m of [this.stream, this.sparks, this.guildLights]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
