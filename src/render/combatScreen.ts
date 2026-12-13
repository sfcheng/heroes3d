import * as THREE from 'three';
import { CombatEffects } from './combatEffects';
import { lerp, type Rng } from '../core/util';
import { ABILITY_TEXT } from '../data/creatures';
import { HEROES } from '../data/heroes';
import { EFFECT_NAMES, SPELLS, type SpellDef } from '../data/spells';
import { openSpellbook } from '../ui/spellbook';
import { spellIcon } from '../ui/illustrations';
import {
  CH,
  Combat,
  CW,
  unitHp,
  unitName,
  type Actor,
  type BattleResult,
  type BattleSetup,
  type CEvent,
  type CUnit,
  type Hit,
} from '../game/combat';
import { aiAct } from '../game/combatAI';
import { heroStat, maxMana } from '../game/rules';
import { NEUTRAL_COLOR, PLAYER_COLORS, T_DIRT, T_ROAD, T_SAND } from '../game/types';
import { isSfx, sfx, type Sfx } from '../ui/audio';
import { attacks, meleeCursor, spellCursor, type CombatCursor } from '../ui/combatCursors';
import { contactSound, strikeSound, type StrikeSound } from '../ui/strikeSounds';
import { dialog, h, hex, uiRoot } from '../ui/dom';
import { disposeSprite, floatText, OrbitCam, textSprite, type Engine, type View } from './engine';
import { BAKED_MATERIAL, heroSpec, mat, Rig, rockGeometry, treeGeometry } from './models';
import { groundMaterial, repeatUVs } from './textures';
import { foliage, leaves } from './foliage';
import { sky as daylight } from './daylight';
import { creaturePortrait, heroPortrait } from './portraits';

interface UnitView {
  u: CUnit;
  holder: THREE.Group;
  rig: Rig;
  label: THREE.Sprite | null;
  shown: number;
  fall?: { time: number; contact: number; fade: number; materials?: THREE.Material[] };
}

type Hover =
  | { kind: 'move'; x: number; y: number }
  | { kind: 'attack'; target: CUnit; x: number; y: number; angle: number }
  | { kind: 'shoot'; target: CUnit }
  | { kind: 'heroAttack'; target: CUnit }
  | { kind: 'cast'; x: number; y: number };

type PointerPosition = Pick<PointerEvent, 'clientX' | 'clientY'>;

function shotType(id: string) {
  if (id === 'priest') return 'magic';
  if (id === 'succubus') return 'dark';
  return 'ranged';
}

const SIDE_BG = ['rgba(34,70,150,0.92)', 'rgba(150,34,34,0.92)'];
const GROUND: Record<number, number> = { [T_DIRT]: 0xe1d8d2, [T_ROAD]: 0xf5ebd7, [T_SAND]: 0xfffaea };

/** One tactical battle: scene, animation and the player's controls. */
export class CombatScreen implements View {
  scene = new THREE.Scene();
  cam = new OrbitCam();
  camera = this.cam.camera;

  private engine: Engine;
  private c: Combat;
  private humanSide: number;
  private colors: number[];
  private units = new Map<number, UnitView>();
  private heroRigs: (Rig | null)[] = [null, null];
  private tiles: THREE.Mesh[] = [];
  private fx = new CombatEffects(this.camera);
  private unitGroup = new THREE.Group();
  private marker: THREE.Mesh;
  private raycaster = new THREE.Raycaster();
  private time = 0;

  private current: Actor | null = null;
  private pending: { actor: Actor; resolve: (ev: CEvent[]) => void } | null = null;
  private reach: Map<number, { cost: number; prev: number }> = new Map();
  private spell: SpellDef | null = null;
  private hover: Hover | null = null;
  private hoverUnit: CUnit | null = null;
  private pointer: PointerPosition | null = null;
  private cursor = 'default';
  private auto = false;

  private el: HTMLElement;
  private barEl: HTMLElement;
  private logEl: HTMLElement;
  private infoEl: HTMLElement;
  private sideEls: HTMLElement[] = [];
  private btns: Record<string, HTMLButtonElement> = {};

  constructor(engine: Engine, setup: BattleSetup, rng: Rng, humanSide: number) {
    this.engine = engine;
    engine.canvas.addEventListener('pointerleave', this.leaveField);
    engine.canvas.addEventListener('pointercancel', this.leaveField);
    this.humanSide = humanSide;
    this.c = new Combat(setup, rng);
    this.colors = [setup.att.owner, setup.def.owner].map((o) => (o >= 0 ? PLAYER_COLORS[o] : NEUTRAL_COLOR));

    // ----- scene -----
    const sky = 0x9cc8ee;
    this.scene.background = new THREE.Color(sky);
    this.scene.fog = new THREE.Fog(sky, 38, 95);
    this.scene.environment = daylight;
    this.scene.environmentIntensity = 0.46;
    this.scene.add(new THREE.HemisphereLight(0xe0f0ff, 0x82674d, 0.75));
    const sun = new THREE.DirectionalLight(0xffedcf, 3.18);
    sun.position.set(CW / 2 + 11, 16, CH / 2 + 8);
    sun.target.position.set(CW / 2, 0, CH / 2);
    const backlight = new THREE.DirectionalLight(0xc0deff, 0.94);
    backlight.position.set(-5, 3, -6);
    this.scene.add(backlight);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -13;
    sc.right = sc.top = 13;
    sc.near = 1;
    sc.far = 60;
    sun.shadow.bias = -0.00032;
    sun.shadow.normalBias = 0.013;
    this.scene.add(sun, sun.target);

    const groundColor = GROUND[setup.terrain] ?? 0xffffff;
    const meadow = groundColor === 0xffffff;
    const groundGeo = new THREE.CircleGeometry(110, 48);
    repeatUVs(groundGeo, 220 / 4.2, 220 / 4.2);
    groundGeo.computeTangents();
    const groundMat = groundMaterial(groundColor, meadow, setup.terrain === T_ROAD);
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(CW / 2, -0.01, CH / 2);
    ground.receiveShadow = true;
    this.scene.add(ground);

    const boardGeo = new THREE.PlaneGeometry(CW, CH, CW * 2, CH * 2);
    repeatUVs(boardGeo, CW / 4.2, CH / 4.2);
    const boardUV = boardGeo.attributes.uv;
    for (let i = 0; i < boardUV.count; i++)
      boardUV.setXY(i, boardUV.getX(i) + (110 - CW / 2) / 4.2, boardUV.getY(i) + (110 - CH / 2) / 4.2);
    boardGeo.computeTangents();
    const board = new THREE.Mesh(boardGeo, groundMat);
    board.rotation.x = -Math.PI / 2;
    board.position.set(CW / 2, 0, CH / 2);
    board.receiveShadow = true;
    this.scene.add(board);

    const lines: number[] = [];
    for (let x = 0; x <= CW; x++) lines.push(x, 0.012, 0, x, 0.012, CH);
    for (let y = 0; y <= CH; y++) lines.push(0, 0.012, y, CW, 0.012, y);
    const grid = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines, 3)),
      new THREE.LineBasicMaterial({ color: 0x13200d, transparent: true, opacity: 0.52 }),
    );
    this.scene.add(grid);

    for (let i = 0; i < CW * CH; i++) {
      const t = new THREE.Mesh(
        new THREE.PlaneGeometry(0.94, 0.94),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false }),
      );
      t.rotation.x = -Math.PI / 2;
      t.position.set((i % CW) + 0.5, 0.02, ((i / CW) | 0) + 0.5);
      t.visible = false;
      this.tiles.push(t);
      this.scene.add(t);
    }

    this.dress(setup.town, meadow);
    for (const i of this.c.obstacles) {
      const r = new THREE.Mesh(rockGeometry(), BAKED_MATERIAL);
      r.castShadow = true;
      r.scale.setScalar(1.25);
      r.rotation.y = i * 1.7;
      r.position.set((i % CW) + 0.42, 0, ((i / CW) | 0) + 0.45);
      this.scene.add(r);
    }

    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.5, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffe680,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.visible = false;
    this.scene.add(this.marker, this.unitGroup, this.fx);

    for (const u of this.c.units) this.addUnit(u);
    this.c.heroes.forEach((hero, side) => {
      if (!hero) return;
      const rig = new Rig(heroSpec(HEROES[hero.defId], this.colors[side]));
      rig.root.scale.setScalar(1.1);
      rig.root.position.set(side === 0 ? -1.4 : CW + 1.4, 0, CH / 2);
      rig.root.rotation.y = side === 0 ? Math.PI / 2 : -Math.PI / 2;
      this.heroRigs[side] = rig;
      this.scene.add(rig.root);
    });

    // Pull the camera back on narrow windows so the whole field and both heroes stay in view.
    const halfFov = THREE.MathUtils.degToRad(this.cam.camera.fov / 2);
    const fit = 9.2 / ((window.innerWidth / window.innerHeight) * Math.tan(halfFov));
    this.cam.target.set(CW / 2, 0, CH / 2 + 0.3);
    this.cam.pitch = 0.8;
    this.cam.dist = Math.max(16, fit);
    this.cam.minDist = 3.8;
    this.cam.maxDist = 36;
    this.cam.bounds = { minX: 0, maxX: CW, minZ: 0, maxZ: CH + 2 };

    // ----- interface -----
    this.el = h('div', 'combat');
    const top = h('div', 'combat-top');
    [setup.att, setup.def].forEach((sd, side) => {
      const e = h('div', `combat-side side${side}`);
      e.style.borderColor = hex(this.colors[side]);
      this.sideEls.push(e);
      top.append(e);
    });
    const bottom = h('div', 'combat-bottom');
    this.logEl = h('div', 'combat-log');
    this.barEl = h('div', 'combat-bar');
    const buttons = h('div', 'combat-buttons');
    const mk = (id: string, label: string, title: string, fn: () => void) => {
      const b = h('button', 'btn', label);
      b.title = title;
      b.onclick = fn;
      this.btns[id] = b;
      buttons.append(b);
    };
    mk('wait', 'Wait', 'Act later this round (W)', () => this.doWait());
    mk('defend', 'Defend', 'Skip the turn and gain +30% defense (D)', () => this.doDefend());
    for (const [action, key] of [
      ['wait', 'W'],
      ['defend', 'D'],
    ]) {
      const button = this.btns[action];
      button.setAttribute('aria-keyshortcuts', key);
      button.append(h('kbd', '', key));
    }
    mk('spell', spellIcon('book') + 'Spells', 'Open the spellbook (S)', () => this.showBook());
    this.btns.spell.classList.add('book-link');
    mk('auto', 'Auto', 'Let the computer fight for you (A)', () => this.toggleAuto());
    mk('flee', 'Retreat', 'Flee the battle. The army is lost, the hero can be rehired.', () => this.doFlee());
    mk('speed', 'Speed x1', 'Change animation speed', () => this.cycleSpeed());
    if (!this.c.heroes[humanSide]) this.btns.flee.disabled = true;
    bottom.append(this.logEl, this.barEl, buttons);
    this.infoEl = h('div', 'combat-info');
    this.el.append(top, this.infoEl, bottom);
    uiRoot().append(this.el);
    this.btns.speed.textContent = `Speed x${engine.speed}`;
    this.refresh();
    this.say(`${setup.att.name} attacks ${setup.def.name}.`);
  }

  // ---------- setup helpers ----------

  private dress(town: boolean, meadow: boolean) {
    const lists: THREE.Matrix4[][] = [[], [], [], [], []];
    const q = new THREE.Quaternion(),
      up = new THREE.Vector3(0, 1, 0);
    for (let k = 0; k < 150; k++) {
      const a = Math.random() * Math.PI * 2,
        r = 9 + Math.random() * 30;
      const x = CW / 2 + Math.cos(a) * r * 1.2,
        z = CH / 2 + Math.sin(a) * r;
      if (x > -3.5 && x < CW + 3.5 && z > -2.5 && z < CH + 2.5) continue;
      if (z > CH && Math.abs(x - CW / 2) < 9 && z < CH + 14) continue; // keep the camera's view clear
      const s = 1.4 + Math.random() * 1.6;
      const kind = Math.random() < 0.12 ? 2 : Math.random() < 0.6 ? 0 : 1;
      lists[kind].push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(x, 0, z),
          q.setFromAxisAngle(up, Math.random() * 6),
          new THREE.Vector3(s, s, s),
        ),
      );
    }
    for (let k = 0; k < (meadow ? 2400 : 630); k++) {
      const x = Math.random() * (CW + 16) - 8,
        z = Math.random() * (CH + 16) - 8;
      const inside = x > 0 && x < CW && z > 0 && z < CH;
      if (inside && (!meadow || Math.random() < 0.55)) continue;
      const s = (0.51 + Math.random() * 1.45) * (inside ? 0.36 : 1);
      lists[k % 7 === 0 ? 4 : 3].push(
        new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, k), new THREE.Vector3(s, s, s)),
      );
    }
    const geos = [treeGeometry(0), treeGeometry(1), rockGeometry(), foliage(2), foliage(3)];
    lists.forEach((list, kind) => {
      if (town && kind < 2) list = list.slice(0, list.length / 3);
      if (!list.length) return;
      for (const geometry of kind < 2 ? [geos[kind], foliage(kind)] : [geos[kind]]) {
        const isLeaf = kind >= 3 || geometry !== geos[kind];
        const m = new THREE.InstancedMesh(geometry, isLeaf ? leaves : BAKED_MATERIAL, list.length);
        list.forEach((mx, i) => m.setMatrixAt(i, mx));
        m.castShadow = kind < 3;
        m.receiveShadow = true;
        this.scene.add(m);
      }
    });
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2 + 0.3;
      const hill = new THREE.Mesh(new THREE.IcosahedronGeometry(14 + (k % 3) * 5, 1), mat(k % 2 ? 0x4f8a45 : 0x5a8f52));
      hill.scale.y = 0.35 + (k % 4) * 0.08;
      hill.position.set(CW / 2 + Math.cos(a) * 62, -2, CH / 2 + Math.sin(a) * 58);
      this.scene.add(hill);
    }
  }

  private tilePos(x: number, y: number, lift = 0) {
    return new THREE.Vector3(x + 0.5, lift, y + 0.5);
  }

  private facing(side: number) {
    return side === 0 ? Math.PI / 2 : -Math.PI / 2;
  }

  private addUnit(u: CUnit) {
    const rig = new Rig(u.def.model, this.c.isFlyer(u));
    rig.root.rotation.y = this.facing(u.side);
    // Shrink the biggest creatures a little so they do not bury their neighbours.
    if (rig.height > 1.4) rig.root.scale.setScalar((1.4 + (rig.height - 1.4) * 0.4) / rig.height);
    const holder = new THREE.Group();
    holder.position.copy(this.tilePos(u.x, u.y));
    holder.add(rig.root);
    holder.userData.uid = u.uid;
    this.unitGroup.add(holder);
    const uv: UnitView = { u, holder, rig, label: null, shown: -1 };
    this.units.set(u.uid, uv);
    this.setLabel(uv, u.count);
  }

  private setLabel(uv: UnitView, n: number) {
    if (uv.shown === n) return;
    uv.shown = n;
    if (uv.label) {
      uv.holder.remove(uv.label);
      disposeSprite(uv.label);
      uv.label = null;
    }
    if (n <= 0) return;
    const s = textSprite(String(n), '#ffffff', 44, SIDE_BG[uv.u.side]);
    const hgt = 0.3;
    s.scale.set(s.userData.aspect * hgt, hgt, 1);
    s.position.set(0, 0.13, 0.12);
    uv.holder.add(s);
    uv.label = s;
  }

  // ---------- main loop ----------

  async run(): Promise<BattleResult> {
    const prev = this.engine.view;
    this.engine.setView(this);
    const c = this.c;
    while (!c.over) {
      const pre: CEvent[] = [];
      const actor = c.next(pre);
      await this.play(pre);
      if (!actor) break;
      this.current = actor;
      this.refresh();
      const side = actor.kind === 'unit' ? actor.unit.side : actor.side;
      let ev: CEvent[];
      if (side === this.humanSide && !this.auto) ev = await this.playerTurn(actor);
      else {
        await this.engine.wait(0.3);
        ev = aiAct(c, actor);
      }
      this.clearTiles();
      await this.play(ev);
    }
    this.current = null;
    this.marker.visible = false;
    this.refresh();
    const result = c.result();
    await this.engine.wait(0.94);
    await this.showResult(result);
    this.el.remove();
    this.engine.setView(prev);
    this.dispose();
    return result;
  }

  private playerTurn(actor: Actor): Promise<CEvent[]> {
    return new Promise((resolve) => {
      this.pending = { actor, resolve };
      this.spell = null;
      this.reach = actor.kind === 'unit' ? this.c.reach(actor.unit) : new Map();
      this.refresh();
      this.updateHover();
    });
  }

  private commit(ev: CEvent[]) {
    const p = this.pending;
    if (!p) return;
    this.pending = null;
    this.spell = null;
    this.hover = null;
    this.setCursor('default');
    this.refresh();
    p.resolve(ev);
  }

  // ---------- player commands ----------

  private doWait() {
    const p = this.pending;
    if (!p) return;
    this.commit(p.actor.kind === 'unit' ? this.c.wait(p.actor.unit) : this.c.heroWait(p.actor.side));
  }

  private doDefend() {
    const p = this.pending;
    if (!p || p.actor.kind !== 'unit') return;
    this.commit(this.c.defend(p.actor.unit));
  }

  private toggleAuto() {
    this.auto = !this.auto;
    this.btns.auto.classList.toggle('active', this.auto);
    if (this.auto && this.pending) this.commit(aiAct(this.c, this.pending.actor));
  }

  private async doFlee() {
    if (!this.pending || !this.c.heroes[this.humanSide]) return;
    const ok = await dialog<boolean>({
      title: 'Retreat?',
      body: 'Your hero will escape, but the whole army will be lost.',
      buttons: [
        { label: 'Retreat', value: true },
        { label: 'Keep fighting', value: false, primary: true },
      ],
    });
    if (!ok || !this.pending) return;
    this.c.flee(this.humanSide);
    this.commit([]);
  }

  private cycleSpeed() {
    this.engine.speed = this.engine.speed >= 4 ? 1 : this.engine.speed * 2;
    this.btns.speed.textContent = `Speed x${this.engine.speed}`;
  }

  private showBook() {
    const actor = this.pending?.actor;
    if (actor?.kind !== 'hero') return;
    openSpellbook(this.c.heroes[actor.side]!, (spell) => {
      this.spell = spell;
      this.say(`Choose a target for ${spell.name} (Esc to cancel).`);
      this.updateHover();
    });
  }

  onKey(e: KeyboardEvent, down: boolean) {
    if (!down || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
    const key = e.key.toLowerCase();
    if (key === 'w' || key === 'd' || e.code === 'KeyW' || e.code === 'KeyD') {
      e.preventDefault();
      const wait = key === 'w' || (key !== 'd' && e.code === 'KeyW');
      this.btns[wait ? 'wait' : 'defend'].click();
    } else if (e.code === 'KeyS' || e.code === 'KeyC') this.showBook();
    else if (e.code === 'KeyA') this.toggleAuto();
    else if (e.code === 'Escape') {
      this.spell = null;
      this.updateHover();
    }
  }

  // ---------- pointer ----------

  private aimCenter({ u, rig }: UnitView) {
    return this.tilePos(u.x, u.y, rig.height * rig.root.scale.y * 0.34);
  }

  private pick(e: PointerPosition) {
    const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(ndc, this.camera);
    const ray = this.raycaster.ray;
    const point = new THREE.Vector3();
    if (!ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), point)) return null;
    for (const hit of this.raycaster.intersectObjects(this.unitGroup.children, true)) {
      let o: THREE.Object3D | null = hit.object;
      while (o && o.userData.uid === undefined) o = o.parent;
      const uv = o ? this.units.get(o.userData.uid) : undefined;
      if (uv && !uv.u.dead) return { x: uv.u.x, y: uv.u.y, pointer: e };
    }
    const x = Math.floor(point.x),
      y = Math.floor(point.z);
    // A ray between limbs can hit a vacant tile behind the model. Fill only
    // the central gaps for melee aiming, keeping a direct hit authoritative.
    const actor = this.pending?.actor;
    if (actor?.kind === 'unit' && !this.c.canShoot(actor.unit) && !this.c.unitAt(x, y)) {
      let closest: CUnit | undefined;
      let radiusSq = 0.28 ** 2;
      for (const view of this.units.values()) {
        if (view.u.dead || view.u.side === actor.unit.side) continue;
        const distance = ray.distanceSqToPoint(this.aimCenter(view));
        if (distance < radiusSq) {
          closest = view.u;
          radiusSq = distance;
        }
      }
      if (closest) return { x: closest.x, y: closest.y, pointer: e };
    }
    if (x < 0 || y < 0 || x >= CW || y >= CH) return null;
    return { x, y, pointer: e };
  }

  private resolveHover(t: { x: number; y: number; pointer: PointerPosition } | null): Hover | null {
    const p = this.pending;
    if (!p || !t) return null;
    const c = this.c,
      side = this.humanSide;
    const target = c.unitAt(t.x, t.y);
    if (this.spell) return c.validTarget(side, this.spell, t.x, t.y) ? { kind: 'cast', x: t.x, y: t.y } : null;
    if (p.actor.kind === 'hero') return target && target.side !== side ? { kind: 'heroAttack', target } : null;
    const u = p.actor.unit;
    if (target && target.side !== u.side) {
      if (c.canShoot(u)) return { kind: 'shoot', target };
      const spots = c.attackSpots(u, target, this.reach);
      if (!spots.length) return null;
      // Aim around the visible stack, not the ground behind its head. Compare
      // projected directions so diagonals remain selectable at any camera yaw.
      const center = this.aimCenter(this.units.get(target.uid)!).project(this.camera);
      const foot = this.tilePos(target.x, target.y).project(this.camera);
      const w = window.innerWidth / 2,
        h = window.innerHeight / 2;
      const dx = t.pointer.clientX - (1 + center.x) * w;
      const dy = t.pointer.clientY - (1 - center.y) * h;
      const centered = Math.hypot(dx, dy) < 3;
      let best = spots[0],
        score = -Infinity,
        angle = 0;
      for (const s of spots) {
        const origin = this.tilePos(s.x, s.y).project(this.camera);
        const sx = (origin.x - foot.x) * w,
          sy = (foot.y - origin.y) * h;
        const alignment = centered ? -s.cost : (dx * sx + dy * sy) / Math.hypot(sx, sy);
        if (alignment > score) {
          score = alignment;
          best = s;
          angle = Math.atan2(-sy, -sx);
        }
      }
      return { kind: 'attack', target, x: best.x, y: best.y, angle };
    }
    if (!target && this.reach.has(t.y * CW + t.x)) return { kind: 'move', x: t.x, y: t.y };
    return null;
  }

  onPointerDown(e: PointerEvent) {
    this.cam.pointerDown(e);
    if (e.button === 1 || e.button === 2) {
      this.leaveField();
      this.setCursor('grabbing');
    }
  }

  onPointerMove(e: PointerEvent) {
    this.cam.pointerMove(e);
    if (e.buttons) return;
    this.pointer = { clientX: e.clientX, clientY: e.clientY };
    this.updateHover(false);
  }

  private leaveField = () => {
    this.pointer = null;
    this.updateHover();
  };

  private setCursor(css: string) {
    if (this.cursor === css) return;
    this.cursor = css;
    this.engine.canvas.style.cursor = css;
  }

  // Use the same resolved action as onClick, including blocked shooters,
  // depleted ammunition, spell target restrictions and melee approach tiles.
  private attackIcon() {
    const actor = this.pending?.actor;
    if (!actor) return null;
    switch (this.hover?.kind) {
      case 'attack':
        return meleeCursor(this.hover.angle);
      case 'shoot':
        return actor.kind === 'unit' ? attacks[shotType(actor.unit.def.id)] : null;
      case 'heroAttack':
        return attacks.hero;
      case 'cast':
        return spellCursor(this.spell!);
      default:
        return this.hoverUnit && (this.spell || this.hoverUnit.side !== this.humanSide) ? attacks.blocked : null;
    }
  }

  private updateHover(force = true) {
    const t = this.pointer && this.pick(this.pointer);
    const previous = this.hover;
    const previousUnit = this.hoverUnit;
    this.hoverUnit = t ? (this.c.unitAt(t.x, t.y) ?? null) : null;
    const next = this.resolveHover(t);
    this.hover = next;
    const icon = this.attackIcon();
    this.setCursor(icon?.css ?? (next?.kind === 'move' ? 'pointer' : this.spell && t ? 'not-allowed' : 'default'));
    // Avoid rebuilding the forecast and tiles on every pixel of mouse travel.
    // A different approach square can change damage even on the same stack.
    if (
      !force &&
      previousUnit === this.hoverUnit &&
      previous?.kind === next?.kind &&
      (next?.kind !== 'attack' || (previous?.kind === 'attack' && meleeCursor(previous.angle) === icon)) &&
      (!next || !('x' in next) || (previous && 'x' in previous && previous.x === next.x && previous.y === next.y))
    )
      return;
    this.showInfo(icon);
    this.paintTiles();
  }

  onPointerUp(e: PointerEvent) {
    this.cam.pointerUp();
    if (e.pointerType !== 'touch' && (e.button === 1 || e.button === 2)) this.onPointerMove(e);
  }

  onWheel(e: WheelEvent) {
    this.cam.wheel(e);
  }

  onClick(e: PointerEvent) {
    if (e.button !== 0 || !this.pending) return;
    const hv = (this.hover = this.resolveHover(this.pick(e)));
    if (!hv) return;
    const p = this.pending,
      c = this.c;
    if (hv.kind === 'cast') {
      const ev = c.cast(this.humanSide, this.spell!.id, hv.x, hv.y);
      if (ev.length) this.commit(ev);
    } else if (hv.kind === 'heroAttack') this.commit(c.heroAttack(this.humanSide, hv.target));
    else if (p.actor.kind === 'unit') {
      const u = p.actor.unit;
      if (hv.kind === 'move') this.commit(c.move(u, hv.x, hv.y));
      else if (hv.kind === 'shoot') this.commit(c.shoot(u, hv.target));
      else this.commit(c.attack(u, hv.target, hv.x, hv.y));
    }
  }

  // ---------- highlights and panels ----------

  private tint(x: number, y: number, color: number, opacity: number) {
    if (x < 0 || y < 0 || x >= CW || y >= CH) return;
    const t = this.tiles[y * CW + x];
    t.visible = true;
    const m = t.material as THREE.MeshBasicMaterial;
    m.color.setHex(color);
    m.opacity = opacity;
  }

  private clearTiles() {
    for (const t of this.tiles) t.visible = false;
  }

  private paintTiles() {
    this.clearTiles();
    const p = this.pending;
    if (!p) return;
    const c = this.c;
    if (this.spell) {
      for (let y = 0; y < CH; y++) {
        for (let x = 0; x < CW; x++) {
          if (this.spell.kind !== 'area' && c.validTarget(this.humanSide, this.spell, x, y))
            this.tint(x, y, this.spell.color, 0.3);
        }
      }
    } else if (p.actor.kind === 'unit') {
      const u = p.actor.unit;
      for (const i of this.reach.keys()) this.tint(i % CW, (i / CW) | 0, 0x8fd0ff, 0.2);
      this.tint(u.x, u.y, 0xffe680, 0.4);
      const shooting = c.canShoot(u);
      for (const e of c.units) {
        if (e.dead || e.side === u.side) continue;
        if (shooting || c.attackSpots(u, e, this.reach).length) this.tint(e.x, e.y, 0xff5040, 0.28);
      }
    } else {
      for (const e of c.units) if (!e.dead && e.side !== this.humanSide) this.tint(e.x, e.y, 0xff5040, 0.28);
    }
    const hv = this.hover;
    if (!hv) return;
    if (hv.kind === 'move') this.tint(hv.x, hv.y, 0xffffff, 0.5);
    else if (hv.kind === 'attack') {
      this.tint(hv.x, hv.y, 0xffe680, 0.6);
      this.tint(hv.target.x, hv.target.y, 0xff3020, 0.6);
    } else if (hv.kind === 'shoot' || hv.kind === 'heroAttack') this.tint(hv.target.x, hv.target.y, 0xff3020, 0.6);
    else if (hv.kind === 'cast') {
      const r = this.spell!.kind === 'area' ? 1 : 0;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) this.tint(hv.x + dx, hv.y + dy, this.spell!.color, 0.6);
    }
  }

  private showInfo(icon: CombatCursor | null = null) {
    const u = this.hoverUnit;
    if (!u || u.dead) {
      this.infoEl.style.display = 'none';
      return;
    }
    const c = this.c,
      d = u.def;
    let forecast = '';
    const p = this.pending;
    const hv = this.hover;
    if (p && hv && (hv.kind === 'attack' || hv.kind === 'shoot') && p.actor.kind === 'unit' && hv.target === u) {
      const a = p.actor.unit;
      const moved = hv.kind === 'attack' ? (this.reach.get(hv.y * CW + hv.x)?.cost ?? 0) : 0;
      const dmg = Math.round(c.damage(a, u, { ranged: hv.kind === 'shoot', moved }, 'avg'));
      const kills = Math.min(u.count, Math.floor((dmg + d.hp - u.hp) / d.hp));
      forecast = `~${dmg} damage, ~${kills} killed`;
    } else if (p && hv && hv.kind === 'heroAttack' && hv.target === u) {
      forecast = `${c.heroDamage(this.humanSide)} damage`;
    } else if (hv?.kind === 'cast' && this.spell && (this.spell.kind === 'damage' || this.spell.kind === 'area')) {
      forecast = `${c.spellPower(this.humanSide, this.spell, u)} damage`;
    }
    const label =
      hv?.kind === 'cast' ? this.spell!.name : icon === attacks.blocked && !this.spell ? 'Out of reach' : icon?.label;
    const extra = icon
      ? `<div class="predict"><img src="${icon.src}" alt=""><div>${label}${forecast ? `<small>${forecast}</small>` : ''}</div></div>`
      : '';
    const abilities = [...(d.shots ? ['shooter'] : []), ...d.abilities]
      .map((a) => `<li>${ABILITY_TEXT[a] ?? a}</li>`)
      .join('');
    const effects = u.effects.map((e) => `<li class="fx">${EFFECT_NAMES[e.id]} (${e.turns + 1} turns)</li>`).join('');
    this.infoEl.innerHTML = `
      <div class="info-head"><img src="${creaturePortrait(d.id)}" alt=""><div><b>${u.count} ${unitName(u)}</b><br><small>${u.side === this.humanSide ? 'Your troops' : 'Enemy'}</small></div></div>
      <table>
        <tr><td>Attack</td><td>${d.attack}</td><td>Defense</td><td>${d.defense}${u.defending ? '+' : ''}</td></tr>
        <tr><td>Damage</td><td>${d.minDmg}-${d.maxDmg}</td><td>Health</td><td>${u.hp}/${d.hp}</td></tr>
        <tr><td>Speed</td><td>${d.speed}</td><td>Initiative</td><td>${Math.round(c.initOf(u) * 10) / 10}</td></tr>
        ${d.shots ? `<tr><td>Shots</td><td>${u.shots}</td><td></td><td></td></tr>` : ''}
      </table>
      <ul>${abilities}${effects}</ul>${extra}`;
    this.infoEl.style.display = 'block';
  }

  private say(text: string) {
    const line = h('div', '', text);
    this.logEl.append(line);
    while (this.logEl.children.length > 30) this.logEl.firstElementChild!.remove();
    this.logEl.scrollTop = this.logEl.scrollHeight;
  }

  /** Redraws the initiative bar, hero panels, buttons and the active-unit marker. */
  private refresh() {
    const c = this.c;
    const pic = (a: Actor) => {
      const side = a.kind === 'unit' ? a.unit.side : a.side;
      const src =
        a.kind === 'unit' ? creaturePortrait(a.unit.def.id) : heroPortrait(c.heroes[a.side]!.defId, this.colors[a.side]);
      const n = a.kind === 'unit' ? `<span>${a.unit.count}</span>` : '<span>Hero</span>';
      return `<div class="turn" style="border-color:${hex(this.colors[side])}"><img src="${src}" alt="">${n}</div>`;
    };
    let bar = '';
    if (this.current) bar += `<div class="turn-now">${pic(this.current)}</div>`;
    if (!c.over) for (const a of c.preview(9, this.current)) bar += pic(a);
    this.barEl.innerHTML = bar;

    [c.setup.att, c.setup.def].forEach((sd, side) => {
      const hero = c.heroes[side];
      this.sideEls[side].innerHTML = hero
        ? `<img src="${heroPortrait(hero.defId, this.colors[side])}" alt=""><div><b>${hero.name}</b><small>Level ${hero.level} ${hero.cls}</small><small>Atk ${heroStat(hero, 'atk')} · Def ${heroStat(hero, 'def')} · Sp ${heroStat(hero, 'sp')} · Mana ${hero.mana}/${maxMana(hero)}</small></div>`
        : `<div><b>${sd.name}</b><small>No hero</small></div>`;
    });

    const p = this.pending;
    const mine = !!p;
    this.btns.wait.disabled = !mine;
    this.btns.defend.disabled = !mine || p!.actor.kind !== 'unit';
    this.btns.spell.disabled = !mine || p!.actor.kind !== 'hero';
    this.btns.flee.disabled = !mine || !c.heroes[this.humanSide];

    const a = this.current;
    this.marker.visible = !!a && !c.over;
    if (a) {
      if (a.kind === 'unit') this.marker.position.set(a.unit.x + 0.5, 0.03, a.unit.y + 0.5);
      else this.marker.position.copy(this.heroRigs[a.side]!.root.position).setY(0.03);
      (this.marker.material as THREE.MeshBasicMaterial).color.setHex(
        (a.kind === 'unit' ? a.unit.side : a.side) === this.humanSide ? 0xffe680 : 0xff7060,
      );
    }
    // The next player turn resolves the stored pointer against the new board.
    this.hover = null;
    this.showInfo();
  }

  // ---------- animation ----------

  /** Pan across the current view, including when the player rotates the camera. */
  private sound(
    cue: Sfx,
    from: THREE.Vector3,
    gain = 1,
    options: { to?: THREE.Vector3; travel?: number; delay?: number; pitch?: number } = {},
  ) {
    const pan = (p: THREE.Vector3) => THREE.MathUtils.clamp(p.clone().project(this.camera).x, -1, 1) * 0.72;
    const { to, ...playback } = options;
    sfx(cue, { pan: pan(from), endPan: to && pan(to), ...playback, gain, speed: this.engine.speed });
  }

  private async play(events: CEvent[]) {
    for (const e of events) {
      switch (e.t) {
        case 'log':
          this.say(e.text);
          break;
        case 'move':
          await this.animMove(e.uid, e.path, e.fly);
          break;
        case 'strike':
          await this.animStrike(e);
          break;
        case 'heroStrike': {
          const target = this.units.get(e.uid);
          if (!target) break;
          const rig = this.heroRigs[e.side]!;
          const faction = HEROES[this.c.heroes[e.side]!.defId].faction;
          const at = this.centerOf(target);
          this.faceTarget(rig, at);
          rig.play('attack');
          this.sound('charge', rig.root.position, 0.67);
          this.fx.charge(() => this.hand(rig), faction === 'haven' ? 0xffc451 : 0xff4015, 0.265);
          await this.engine.wait(0.265);
          const from = this.hand(rig);
          const travel = this.fx.attack(from, at, faction);
          this.sound(faction, from, 1, { to: at, travel });
          await this.engine.wait(travel);
          rig.root.rotation.y = this.facing(e.side);
          this.fx.impact(at, faction);
          await this.applyHit(e, false, rig.root.position, strikeSound(rig.spec));
          break;
        }
        case 'spell':
          await this.animSpell(e.side, SPELLS[e.spell], e.x, e.y, e.hits);
          break;
        case 'buff': {
          const uv = this.units.get(e.uid);
          if (uv) this.float(uv, e.on ? EFFECT_NAMES[e.effect] : `${EFFECT_NAMES[e.effect]} fades`, '#d0e8ff');
          await this.engine.wait(0.35);
          break;
        }
        case 'heal': {
          const uv = this.units.get(e.uid);
          if (uv) {
            this.float(uv, `+${e.amount}`, '#7dff9a');
            this.setLabel(uv, e.left);
          }
          await this.engine.wait(0.35);
          break;
        }
        case 'morale': {
          const uv = this.units.get(e.uid);
          if (uv) this.float(uv, e.good ? 'High morale!' : 'Low morale', e.good ? '#ffe680' : '#b0b0b0');
          await this.engine.wait(0.4);
          break;
        }
        case 'note': {
          const uv = this.units.get(e.uid);
          if (uv) this.float(uv, e.text, '#ffffff');
          await this.engine.wait(0.25);
          break;
        }
      }
    }
    this.refresh();
  }

  private float(uv: UnitView, text: string, color: string) {
    floatText(this.engine, this.scene, text, uv.holder.position.clone().setY(uv.rig.height + 0.35), color, 0.5);
  }

  private async animMove(uid: number, path: { x: number; y: number }[], fly: boolean) {
    const uv = this.units.get(uid);
    if (!uv) return;
    this.marker.visible = false;
    uv.rig.play('walk');
    for (const step of path) {
      const from = uv.holder.position.clone(),
        to = this.tilePos(step.x, step.y);
      const d = from.distanceTo(to);
      if (!fly && uv.rig.spec.kind === 'quad' && uv.rig.spec.head === 'horse') this.sound('step', from, 0.8);
      uv.rig.root.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
      await this.engine.tween(fly ? 0.18 + d * 0.07 : d * 0.13, (k) => {
        uv.holder.position.lerpVectors(from, to, k);
        if (fly) uv.holder.position.y = Math.sin(k * Math.PI) * Math.min(1.2, d * 0.25);
      });
    }
    uv.rig.play('idle');
    uv.rig.root.rotation.y = this.facing(uv.u.side);
  }

  private async applyHit(hit: Hit, lucky: boolean, source: THREE.Vector3, strike: StrikeSound | null) {
    const uv = this.units.get(hit.uid);
    if (!uv) return;
    const direction = uv.holder.position.clone().sub(source);
    const loss = hit.dmg / (Math.max(1, hit.left + hit.killed) * uv.u.def.hp);
    const force = 0.74 + 0.44 * Math.sqrt(Math.min(1, loss)) + (lucky ? 0.23 : 0);
    const motion = uv.rig.react(direction, hit.dead, force);
    if (strike) {
      const at = uv.holder.position;
      const surface = contactSound(
        uv.rig.spec,
        uv.u.effects.some((e) => e.id === 'stoneskin'),
      );
      const gain = (lucky ? 1.12 : 1) * (strike.impact === 'boom' ? 0.74 : 1);
      this.sound(strike.impact, at, gain, { pitch: strike.pitch });
      if (surface !== strike.impact) {
        // Offset the short material response slightly so the attack stays distinct.
        const armor = surface === 'plate';
        const layer = armor && Math.random() < 0.4 ? 'hit' : surface;
        this.sound(layer, at, gain * (armor ? 0.7 : 0.54), { delay: 0.009 + Math.random() * 0.012 });
      }
    }
    this.float(uv, `${lucky ? 'Lucky! ' : ''}-${hit.dmg}`, lucky ? '#ffd040' : '#ff6a5a');
    this.setLabel(uv, hit.left);
    if (hit.dead) uv.fall = { time: 0, contact: motion.contact, fade: motion.duration };
    await this.engine.wait(hit.dead ? 0.46 : 0.32);
  }

  private updateFall(uv: UnitView, dt: number) {
    const fall = uv.fall!;
    const previous = fall.time;
    fall.time += dt;
    if (previous < fall.contact && fall.time >= fall.contact) {
      const at = uv.rig.parts.torso.getWorldPosition(new THREE.Vector3()).setY(0);
      this.sound('death', at, 0.79);
      this.fx.landing(at, uv.rig.spec.scale * uv.rig.root.scale.y);
    }
    if (fall.time < fall.fade) return;
    // Rig templates share materials. Only the fallen stack may fade.
    if (!fall.materials) {
      const copies = new Map<THREE.Material, THREE.Material>();
      uv.rig.root.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        let material = copies.get(o.material);
        if (!material) {
          material = (o.material as THREE.Material).clone();
          material.transparent = true;
          material.forceSinglePass = true;
          material.onBeforeCompile = o.material.onBeforeCompile;
          copies.set(o.material, material);
        }
        o.material = material;
        o.castShadow = false;
      });
      fall.materials = [...copies.values()];
    }
    const opacity = 1 - THREE.MathUtils.smoothstep(fall.time, fall.fade, fall.fade + 0.32);
    for (const mat of fall.materials) mat.opacity = opacity;
    if (opacity === 0) {
      this.unitGroup.remove(uv.holder);
      for (const mat of fall.materials) mat.dispose();
      uv.fall = undefined;
    }
  }

  private async animStrike(e: Extract<CEvent, { t: 'strike' }>) {
    const a = this.units.get(e.from),
      t = this.units.get(e.uid);
    if (!a || !t) return;
    this.marker.visible = false;
    const dir = Math.atan2(t.holder.position.x - a.holder.position.x, t.holder.position.z - a.holder.position.z);
    a.rig.root.rotation.y = dir;
    const id = a.u.def.id;
    const strike = strikeSound(a.rig.spec, e.ranged);
    const caster = e.ranged && shotType(id) !== 'ranged';
    a.rig.play(caster ? 'cast' : 'attack');
    if (e.ranged) {
      const at = this.centerOf(t);
      const windup = caster ? 0.35 : 0.24;
      if (caster) this.fx.charge(() => this.hand(a.rig, true), id === 'priest' ? 0xffcb52 : 0xff43ad, windup);
      await this.engine.wait(windup);
      const from = this.hand(a.rig, true);
      const travel = this.fx.attack(from, at, id, a.u.count);
      if (!caster) {
        // The release is short. Layer a quieter pass over the middle of the flight.
        this.sound('flyby', from.clone().lerp(at, 0.32), 0.65, { to: at, travel: travel * 0.68, delay: travel * 0.32 });
      }
      this.sound(strike.motion, from, 1, { to: at, travel });
      await this.engine.wait(travel);
      this.fx.impact(at, id, e.lucky);
    } else {
      // Longer creature sounds start as the attacker winds up. Short swishes
      // peak later, during the forward part of the swing.
      const long = strike.motion === 'snarl' || strike.motion === 'inferno' || strike.motion === 'wingbeat';
      const delay = long ? 0 : 0.13;
      this.sound(strike.motion, a.holder.position, strike.motion === 'inferno' ? 0.72 : 1, {
        to: t.holder.position,
        travel: 0.27 - delay,
        delay,
        pitch: strike.pitch,
      });
      await this.engine.wait(0.27);
    }
    await this.applyHit(e, e.lucky, a.holder.position, strike);
    a.rig.root.rotation.y = this.facing(a.u.side);
  }

  private centerOf(target: UnitView) {
    return target.holder.position.clone().setY(target.rig.height * target.rig.root.scale.y * 0.55);
  }

  private faceTarget(rig: Rig, at: THREE.Vector3) {
    const p = rig.root.position;
    rig.root.rotation.y = Math.atan2(at.x - p.x, at.z - p.z);
  }

  /** Sample the animated joint after windup, including the mount and unit scale. */
  private hand(rig: Rig, left = false) {
    const joint = left ? (rig.parts.riderArmL ?? rig.parts.armL) : (rig.parts.riderArm ?? rig.parts.armR);
    return joint.localToWorld(new THREE.Vector3(0, -0.374, 0.07));
  }

  private async animSpell(side: number, s: SpellDef, x: number, y: number, hits: Hit[]) {
    const rig = this.heroRigs[side]!;
    const unit = [...this.units.values()].find((v) => v.u.x === x && v.u.y === y && !v.u.dead);
    const victim = hits.length === 1 && s.kind === 'damage' ? this.units.get(hits[0].uid) : unit;
    const at = victim && s.kind !== 'area' ? this.centerOf(victim) : this.tilePos(x, y, 0.61);
    this.faceTarget(rig, at);
    rig.play('cast');
    this.sound('charge', rig.root.position);
    this.fx.charge(() => this.hand(rig, true), s.color, 0.35);
    await this.engine.wait(0.35);
    const from = this.hand(rig, true);
    const travel = this.fx.spell(from, at, s);
    if (s.id === 'fireball') this.sound('inferno', from, 0.71, { to: at, travel });
    else if (s.id === 'arrow') this.sound('arrow', from, 1, { to: at, travel });
    else if (s.id !== 'bolt' && isSfx(s.id)) this.sound(s.id, at);
    await this.engine.wait(travel);
    rig.root.rotation.y = this.facing(side);
    if (s.kind === 'damage' || s.kind === 'area') {
      // A spell has one impact at the center, even if several stacks take damage.
      if (s.id === 'bolt' || s.id === 'fireball') this.sound(s.id, at);
      else this.sound('boom', at, s.id === 'meteor' ? 1 : 0.64);
      this.fx.spellImpact(at, s.id);
      // Area hits land on the same frame, even when the selected cell was empty.
      for (const hit of hits) {
        const target = this.units.get(hit.uid)?.holder.position;
        const radial = s.kind === 'area' && target && target.distanceToSquared(at) > 0.75;
        const source = s.id === 'bolt' || s.id === 'meteor' ? at.clone().setY(5) : radial ? at : rig.root.position;
        void this.applyHit(hit, false, source, null);
      }
      await this.engine.wait(0.45);
    }
  }

  private async showResult(r: BattleResult) {
    const won = r.winner === this.humanSide;
    sfx(won ? 'win' : 'lose');
    const names = [this.c.setup.att.name, this.c.setup.def.name];
    const list = (side: number) => {
      const entries = Object.entries(r.losses[side]);
      if (!entries.length) return '<span class="muted">No losses</span>';
      return entries
        .map(
          ([id, n]) => `<div class="slot"><img src="${creaturePortrait(id)}" alt=""><span class="count">${n}</span></div>`,
        )
        .join('');
    };
    const hero = this.c.heroes[this.humanSide];
    const body = `
      <p>${won ? 'The enemy has been defeated.' : r.fled === this.humanSide ? 'Your hero flees the battlefield.' : 'Your army has been destroyed.'}</p>
      <div class="losses"><b>${names[this.humanSide]} lost</b><div class="army">${list(this.humanSide)}</div></div>
      <div class="losses"><b>${names[1 - this.humanSide]} lost</b><div class="army">${list(1 - this.humanSide)}</div></div>
      ${won && hero ? `<p>${hero.name} gains <b>${r.xp[this.humanSide]}</b> experience.</p>` : ''}`;
    await dialog<void>({
      title: won ? 'Victory!' : 'Defeat',
      body,
      buttons: [{ label: 'Continue', value: undefined, primary: true }],
    });
  }

  private dispose() {
    this.fx.dispose();
    this.engine.canvas.removeEventListener('pointerleave', this.leaveField);
    this.engine.canvas.removeEventListener('pointercancel', this.leaveField);
    this.setCursor('default');
    for (const uv of this.units.values()) {
      if (uv.label) disposeSprite(uv.label);
      uv.fall?.materials?.forEach((m) => m.dispose());
    }
    this.scene.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    for (const t of this.tiles) {
      t.geometry.dispose();
      (t.material as THREE.Material).dispose();
    }
  }

  update(dt: number) {
    this.time += dt;
    const keys = this.engine.keys;
    if (this.engine.inputEnabled()) {
      if (keys.has('KeyQ')) this.cam.yaw += dt * 1.2;
      if (keys.has('KeyE')) this.cam.yaw -= dt * 1.2;
      const sp = this.cam.dist * 0.8 * dt;
      if (keys.has('ArrowLeft')) this.cam.pan(-sp, 0);
      if (keys.has('ArrowRight')) this.cam.pan(sp, 0);
      if (keys.has('ArrowUp')) this.cam.pan(0, sp);
      if (keys.has('ArrowDown')) this.cam.pan(0, -sp);
    }
    const { x, y, z } = this.camera.position;
    this.cam.apply();
    // The interface covers the bottom of the window: shift the picture up a little.
    const w = window.innerWidth,
      h = window.innerHeight;
    const resized = this.camera.view?.fullWidth !== w || this.camera.view.fullHeight !== h;
    this.camera.setViewOffset(w, h, 0, Math.round(h * 0.05), w, h);
    const pos = this.camera.position;
    if (this.pointer && (x !== pos.x || y !== pos.y || z !== pos.z || resized)) this.updateHover(false);
    for (const uv of this.units.values()) {
      if (!uv.holder.parent) continue;
      uv.rig.update(dt * this.engine.speed);
      if (uv.fall) this.updateFall(uv, dt * this.engine.speed);
      if (uv.label) {
        // Moving labels closer to the stack in the field keeps them over its
        // own cell. At deployment the margins leave more room for the wings.
        const left = uv.u.side === 0;
        const inset = left ? uv.holder.position.x : CW - uv.holder.position.x;
        const margin = THREE.MathUtils.clamp(1.5 - inset, 0, 1);
        uv.label.position.x = (left ? -1 : 1) * (0.36 + 0.61 * margin);
        const height = Math.min(0.3, Math.max(0.119, this.cam.dist * 0.022));
        uv.label.scale.set(uv.label.userData.aspect * height, height, 1);
      }
    }
    for (const r of this.heroRigs) r?.update(dt * this.engine.speed);
    this.fx.update(dt * this.engine.speed);
    if (this.marker.visible) {
      const s = 1 + Math.sin(this.time * 5) * 0.07;
      this.marker.scale.set(s, s, 1);
    }
  }
}
