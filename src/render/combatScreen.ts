import * as THREE from 'three';
import { CombatEffects } from './combatEffects';
import { strikeCamera } from './strikeCamera';
import { lerp } from '../core/util';
import { ABILITY_TEXT } from '../data/creatures';
import { HEROES } from '../data/heroes';
import { EFFECT_NAMES, SPELLS, type SpellDef } from '../data/spells';
import { openSpellbook } from '../ui/spellbook';
import { showControls } from '../ui/guide';
import { runes } from '../ui/runes';
import { attackCloseUps, battleSpeed } from '../core/preferences';
import { spellIcon } from '../ui/illustrations';
import {
  CH,
  Combat,
  CW,
  WALL, GATE,
  FLANK, type Rune,
  unitHp,
  unitName,
  type Actor,
  type BattleResult,
  type CEvent,
  type CUnit,
  type Hit,
} from '../game/combat';
import { aiAct, withdrawal } from '../game/combatAI';
import { BattleLedger } from '../game/ledger';
import { battleReport } from '../ui/battleReport';
import { confirmWithdrawal, surrenderOffer, withdrawalSummary } from '../ui/withdrawal';
import { earnedXp, heroStat, maxMana } from '../game/rules';
import { NEUTRAL_COLOR, PLAYER_COLORS, T_DIRT, T_ROAD, T_SAND } from '../game/types';
import { isSfx, sfx, type Sfx } from '../ui/audio';
import { attacks, meleeCursor, spellCursor, type CombatCursor } from '../ui/combatCursors';
import { contactSound, strikeSound, type StrikeSound } from '../ui/strikeSounds';
import { bindDetails, confirmDialog, dialog, h, hex, inspectCreature, uiRoot } from '../ui/dom';
import { inspectOnHold } from '../ui/dialog';
import { disposeSprite, floatText, OrbitCam, textSprite, type Engine, type View } from './engine';
import { siegeCart, moatBanks, BAKED_MATERIAL, heroSpec, mat, Rig, rockGeometry, treeGeometry } from './models';
import { rampart } from './rampart';
import { groundMaterial, repeatUVs } from './textures';
import { caveMaterial } from './caveMaterial';
import { foliage, leaves } from './foliage';
import { sky as daylight, seaMaterial } from './daylight';
import { basaltGeometry, battleDeck } from './models';
import { caveArena, caveFormation, cavernStone } from './caveScenery';
import { T_WATER, T_CAVERN, T_ASH, T_MARSH, T_SNOW } from '../game/types';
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
  | { kind: 'wall'; x: number; y: number }
  | { kind: 'move'; x: number; y: number }
  | { kind: 'attack'; target: CUnit; x: number; y: number; angle: number }
  | { kind: 'shoot'; target: CUnit }
  | { kind: 'heroAttack'; target: CUnit }
  | { kind: 'cast'; x: number; y: number };

type PointerPosition = Pick<PointerEvent, 'clientX' | 'clientY'>;

function shotType(id: string) {
  if (['priest','mage','druid','titan'].includes(id)) return 'magic';
  if (id === 'succubus' || id === 'lich') return 'dark';
  return 'ranged';
}

const SIDE_BG = ['rgba(34,70,150,0.92)', 'rgba(150,34,34,0.92)'];
const GROUND: Record<number, number> = { [T_DIRT]: 0xe1d8d2, [T_ROAD]: 0xf5ebd7, [T_SAND]: 0xffdb7a,
  [T_ASH]:0xc5bab5, [T_SNOW]:0xd6e1f4, [T_MARSH]:0xb6c7ae, [T_CAVERN]:0x7667a2 };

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
  private hoverRune?: Rune;
  private seals = new Map<number, THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>>();
  private pointer: PointerPosition | null = null;
  private cursor = 'default';
  private auto = false;
  private inCloseUp = false;
  private ramparts: THREE.Mesh[] = [];
  private defenses: ReturnType<typeof rampart>[] = [];
  private catapult?: ReturnType<typeof siegeCart>;
  private siegeProps: THREE.Mesh[] = [];
  private tide = {value:0};
  private fieldMaterial: THREE.Material;
  private snow?: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;

  private el: HTMLElement;
  private barEl: HTMLElement;
  private logEl: HTMLElement;
  private turnStatus = h('div','turn-status');
  private infoEl: HTMLElement;
  private sideEls: HTMLElement[] = [];
  private btns: Record<string, HTMLButtonElement> = {};

  private trial = false;
  private resolving = false;
  readonly ledger:BattleLedger;

  constructor(engine: Engine, combat: Combat, humanSide: number) {
    this.ledger = new BattleLedger(combat);
    const setup = combat.setup;
    this.engine = engine;
    engine.canvas.addEventListener('pointerleave', this.leaveField);
    engine.canvas.addEventListener('pointercancel', this.leaveField);
    this.humanSide = humanSide;
    this.c = combat;
    this.colors = [setup.att.owner, setup.def.owner].map((o) => (o >= 0 ? PLAYER_COLORS[o] : NEUTRAL_COLOR));

    // ----- scene -----
    const cavern = setup.terrain===T_CAVERN;
    const winter = setup.terrain === T_SNOW;
    const sky = cavern ? 0x101429 : winter ? 0xd9e4f4 : 0x9cc8ee;
    this.scene.background = new THREE.Color(sky);
    this.scene.fog = new THREE.Fog(sky, cavern ? 17 : winter ? 19 : 38, cavern ? 39 : winter ? 49 : 95);
    if (winter && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const particles = new THREE.BufferGeometry();
      const points = new Float32Array(420 * 3);
      for (let i = 0; i < points.length; i += 3) {
        points[i] = Math.random() * 26 - 7;
        points[i + 1] = Math.random() * 7;
        points[i + 2] = Math.random() * 22 - 6;
      }
      particles.setAttribute('position', new THREE.BufferAttribute(points, 3));
      const flake = document.createElement('canvas');
      flake.width = flake.height = 32;
      const ctx = flake.getContext('2d')!;
      const fade = ctx.createRadialGradient(16, 16, 2, 16, 16, 16);
      fade.addColorStop(0, '#fff');
      fade.addColorStop(1, '#fff0');
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, 32, 32);
      this.snow = new THREE.Points(particles, new THREE.PointsMaterial({
        map: new THREE.CanvasTexture(flake), size: .085, opacity: .82, transparent: true, depthWrite: false,
      }));
      this.scene.add(this.snow);
    }
    this.scene.environment = daylight;
    this.scene.environmentIntensity = cavern ? .29 : .46;
    this.scene.add(new THREE.HemisphereLight(0xe0f0ff, 0x82674d, 0.75));
    const sun = new THREE.DirectionalLight(cavern ? 0xc9defe : 0xffedcf, cavern ? 2.5 : 3.18);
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

    const naval=setup.terrain===T_WATER;
    const groundColor = GROUND[setup.terrain] ?? 0xffffff;
    const meadow = groundColor === 0xffffff;
    const groundGeo = new THREE.CircleGeometry(110, 48);
    repeatUVs(groundGeo, 220 / 4.2, 220 / 4.2);
    groundGeo.computeTangents();
    const groundMat = this.fieldMaterial = naval ? seaMaterial(this.tide)
      : cavern ? caveMaterial(this.tide,false)
      : groundMaterial(groundColor, meadow, setup.terrain === T_ROAD, setup.terrain === T_ASH,
          winter ? 'snow' : setup.terrain === T_MARSH ? 'marsh' : undefined);
    if (naval) {
      groundGeo.rotateX(-Math.PI/2);
      const n=groundGeo.attributes.position.count;
      groundGeo.setAttribute('floorY',new THREE.BufferAttribute(new Float32Array(n).fill(-1),1));
      groundGeo.setAttribute('exploration',new THREE.BufferAttribute(new Float32Array(n).fill(1),1));
      const tint=new THREE.Color(0x197991), colors=new Float32Array(n*3);
      for(let i=0;i<n;i++) tint.toArray(colors,i*3);
      groundGeo.setAttribute('color',new THREE.BufferAttribute(colors,3));
    }
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = naval ? 0 : -Math.PI / 2;
    ground.position.set(CW / 2, naval ? -.63 : -0.01, CH / 2);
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
    if (!naval) this.scene.add(board);
    this.siegeProps.push(board,ground);

    const lines: number[] = [];
    for (let x = 0; x <= CW; x++) lines.push(x, 0.012, 0, x, 0.012, CH);
    for (let y = 0; y <= CH; y++) lines.push(0, 0.012, y, CW, 0.012, y);
    const grid = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines, 3)),
      new THREE.LineBasicMaterial({ color: cavern ? 0x040711 : 0x13200d, transparent: true, opacity: 0.52 }),
    );
    this.scene.add(grid);

    const icons = new Map<Rune, THREE.Texture>();
    for (const [i, kind] of this.c.runes) {
      const map = icons.get(kind) ?? new THREE.TextureLoader().load(runes[kind].icon);
      icons.set(kind, map);
      map.colorSpace = THREE.SRGBColorSpace;
      const seal = new THREE.Mesh(new THREE.PlaneGeometry(.98, .98),
        new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
      seal.rotation.x = -Math.PI / 2;
      seal.position.set(i % CW + .5, .035, Math.floor(i / CW) + .5);
      seal.renderOrder = 1;
      this.scene.add(seal);
      this.seals.set(i, seal);
    }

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

    if (naval) {
      const deck=battleDeck(CW,CH,this.colors);
      this.scene.add(deck);
      this.siegeProps.push(deck);
    } else if (cavern) caveArena(this.scene,CW,CH);
    else this.dress(setup.town, meadow);
    this.defenses = this.c.wallCapacity.map((capacity,section)=>
      rampart(section===GATE,this.c.fort,this.colors[1],this.c.hasTower(section),capacity));
    this.ramparts = this.defenses.map(({body:wall}, section) => {
      wall.position.set(WALL + 0.5, 0, section * 2 + 1);
      this.scene.add(wall);
      return wall;
    });
    if (setup.town) {
      const {cart,arm} = this.catapult = siegeCart(this.colors[0]);
      cart.position.set(-1.28,0,7.4);
      cart.rotation.y = 0.31;
      this.siegeProps.push(cart,arm);
      this.scene.add(cart);
    }
    if (this.c.fort >= 2) {
      for (const z of [2,8]) {
        const water = new THREE.Mesh(new THREE.BoxGeometry(0.91,0.02,3.95), mat(0x23667a,{tex:'stone'}));
        water.position.set(WALL - 0.5,0,z);
        const banks = moatBanks();
        banks.position.copy(water.position);
        this.scene.add(water,banks);
        this.siegeProps.push(water,banks);
      }
    }
    for (const i of this.c.obstacles) {
      const r = naval ? new THREE.Mesh(new THREE.BoxGeometry(.62,.62,.62),mat(0xa46d37,{tex:'wood'})) :
        cavern ? new THREE.Mesh(caveFormation(i%2 ? 'prism' : 'amethyst'),cavernStone) :
        new THREE.Mesh(setup.terrain===T_ASH ? basaltGeometry(1+i%2) : rockGeometry(), BAKED_MATERIAL);
      if(naval) this.siegeProps.push(r);
      r.castShadow = true;
      r.scale.setScalar(1.25);
      r.rotation.y = i * 1.7;
      r.position.set((i % CW) + 0.42, naval ? .39 : 0, ((i / CW) | 0) + 0.45);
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
    this.turnStatus.setAttribute('role','status');
    top.append(this.turnStatus);
    [setup.att, setup.def].forEach((sd, side) => {
      const e = h('div', `combat-side side${side}`);
      e.style.borderColor = hex(this.colors[side]);
      this.sideEls.push(e);
      top.append(e);
    });
    const bottom = h('div', 'combat-bottom');
    this.logEl = h('div', 'combat-log');
    this.logEl.setAttribute('role', 'log');
    this.logEl.setAttribute('aria-label', 'Battle history');
    this.logEl.tabIndex = 0;
    this.barEl = h('div', 'combat-bar');
    const buttons = h('div', 'combat-buttons');
    const mk = (id: string, label: string, title: string, fn: () => void) => {
      const b = h('button', 'btn', label);
      b.title = title;
      b.onclick = fn;
      this.btns[id] = b;
      buttons.append(b);
    };
    mk('wait', 'Wait', 'Act at the end of this round (W)', () => this.doWait());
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
    mk('grace', spellIcon('resurrect') + 'Heal <span></span><kbd>H</kbd>', ABILITY_TEXT.divineGrace, () => this.chooseGrace());
    this.btns.grace.classList.add('book-link', 'primary');
    this.btns.grace.setAttribute('aria-keyshortcuts', 'H');
    this.btns.grace.setAttribute('aria-haspopup', 'dialog');
    bindDetails(this.btns.grace, () => inspectCreature('seraph'));
    mk('auto', 'Auto', 'Let the computer fight for you (A)', () => this.toggleAuto());
    this.btns.auto.setAttribute('aria-pressed','false');
    for (const [name,key] of [['spell','S'],['auto','A']]) {
      this.btns[name].setAttribute('aria-keyshortcuts',key);
      this.btns[name].append(h('kbd','',key));
    }
    mk('flee', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 3 1 12l9 9v-6h9v-6h-9zM20 3h3v18h-3z"/></svg>Flee',
      'Lose all troops and rehire the hero at a friendly tavern.', () => this.leaveBattle('flee'));
    mk('surrender', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 2h2v20H3zm3 2c6-5 10 4 16-1v11c-6 5-10-4-16 1z"/></svg>Surrender',
      'Pay gold to keep surviving troops.', () => this.leaveBattle('surrender'));
    for (const b of [this.btns.flee, this.btns.surrender]) {
      b.classList.add('withdraw-command');
      b.setAttribute('aria-haspopup', 'dialog');
      b.hidden = !this.c.heroes[humanSide];
    }
    mk('speed', '', 'Change animation speed', () => this.cycleSpeed());
    mk('camera', `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
      <path d="M2 7h5l2-3h6l2 3h5v13H2Z"/><circle cx="12" cy="13" r="4"/><path d="M18 10h2"/>
    </svg>`, '', () => {
      attackCloseUps.set(attackCloseUps.get() === 'On' ? 'Off' : 'On');
      this.refreshCameraButton();
    });
    this.btns.camera.classList.add('attack-camera');
    this.btns.camera.setAttribute('aria-label', 'Attack close-ups');
    this.refreshCameraButton();
    const viewControls = h('div', 'battle-view-controls');
    viewControls.append(this.btns.speed, this.btns.camera);
    buttons.append(viewControls);
    mk('resolve', 'Finish', 'Resolve remaining turns from here', async () => {
      const turn = this.pending;
      if (!turn || this.trial || !(await dialog({
        title:'Finish battle?', body:'The computer will play both sides from here. Losses and mana spent will count.',
        escape:false,buttons:[{label:'Keep fighting',value:false,primary:true},{label:'Finish',value:true}],
      })) || turn !== this.pending) return;
      this.resolving = true;
      this.commit(aiAct(this.c,turn.actor));
    });
    bottom.append(this.logEl, this.barEl, buttons);
    this.infoEl = h('div', 'combat-info');
    this.el.append(top, this.infoEl, bottom);
    uiRoot().append(this.el);
    this.refreshSpeedButton();
    this.refresh();
    this.say(`${setup.att.name} attacks ${setup.def.name}.`);
    if (setup.town) this.say(humanSide ? 'Siege · Defend the gate' : 'Siege · Click a wall to aim bombardment');
  }

  // ---------- setup helpers ----------

  private dress(town: boolean, meadow: boolean) {
    const barren=this.c.setup.terrain===T_ASH;
    const winter = this.c.setup.terrain === T_SNOW;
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
      const kind = barren || Math.random() < 0.12 ? 2 : winter ? 1 : Math.random() < 0.6 ? 0 : 1;
      lists[kind].push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(x, 0, z),
          q.setFromAxisAngle(up, Math.random() * 6),
          new THREE.Vector3(s, s, s),
        ),
      );
    }
    for (let k = 0; k < (barren || winter ? 0 : meadow ? 2400 : 630); k++) {
      const x = Math.random() * (CW + 16) - 8,
        z = Math.random() * (CH + 16) - 8;
      const inside = x > 0 && x < CW && z > 0 && z < CH;
      if (inside && (!meadow || Math.random() < 0.55)) continue;
      const s = (0.51 + Math.random() * 1.45) * (inside ? 0.36 : 1);
      lists[k % 7 === 0 ? 4 : 3].push(
        new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, k), new THREE.Vector3(s, s, s)),
      );
    }
    const rocks = barren ? basaltGeometry(2) : rockGeometry();
    const geos = [treeGeometry(0), treeGeometry(1), rocks, foliage(2), foliage(3)];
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
      const hill = new THREE.Mesh(new THREE.IcosahedronGeometry(14 + (k % 3) * 5, 1), mat(winter ? 0xd9e4f4 : k % 2 ? 0x4f8a45 : 0x5a8f52));
      hill.scale.y = 0.35 + (k % 4) * 0.08;
      hill.position.set(CW / 2 + Math.cos(a) * 62, -2, CH / 2 + Math.sin(a) * 58);
      this.siegeProps.push(hill);
      this.scene.add(hill);
    }
  }

  private tilePos(x: number, y: number, lift = 0) {
    return new THREE.Vector3(x + 0.5, lift, y + 0.5);
  }

  private stackPos(u: CUnit, x = u.x, y = u.y, lift = 0) {
    return new THREE.Vector3(x + u.size / 2, lift, y + u.size / 2);
  }

  private facing(side: number) {
    return side === 0 ? Math.PI / 2 : -Math.PI / 2;
  }

  private addUnit(u: CUnit) {
    const rig = new Rig(u.def.model, this.c.isFlyer(u));
    rig.root.rotation.y = this.facing(u.side);
    // Shrink the biggest creatures a little so they do not bury their neighbours.
    if (u.size === 2) rig.root.scale.setScalar(u.def.id === 'dragon' ? 0.7 : 1.05);
    else if (rig.height > 1.4) rig.root.scale.setScalar((1.4 + (rig.height - 1.4) * 0.4) / rig.height);
    const holder = new THREE.Group();
    holder.position.copy(this.stackPos(u));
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

  async playTrial(name: string, hint: string): Promise<'solved' | 'missed' | 'exit'> {
    const prev = this.engine.view;
    this.trial = true;
    this.cam.dist *= .74;
    this.engine.setView(this);
    try {
      this.el.classList.add('trial');
      const controls = this.btns.auto.parentElement!;
      const tip = h('button', 'btn', 'Hint');
      tip.onclick = () => { this.logEl.textContent = hint; };
      const exit = h('button', 'btn', 'Exit');
      exit.onclick = () => this.commit([]);
      controls.replaceChildren(tip, exit);
      this.logEl.textContent = this.c.units[0].def.abilities.includes('piercingShot')
        ? 'Defeat all enemies with one bolt. Aim to preview the firing line.'
        : 'Defeat all enemies in one action. Aim at different sides of a target.';
      this.current = this.c.next([])!;
      const turn = this.playerTurn(this.current);
      this.turnStatus.innerHTML = `<small>One action</small><strong>${name}</strong>`;
      const events = await turn;
      if (!events.length) return 'exit';
      controls.hidden = true;
      this.clearTiles();
      await this.play(events);
      return this.c.winner === this.humanSide ? 'solved' : 'missed';
    } finally {
      this.el.remove();
      this.engine.setView(prev);
      this.dispose();
    }
  }

  async run(arena = false): Promise<BattleResult> {
    const prev = this.engine.view;
    this.engine.setView(this);
    const c = this.c;
    if (arena) {
      this.btns.surrender.hidden = true;
      const exit = this.btns.flee;
      exit.textContent = 'Exit';
      exit.title = 'Return to the arena';
      exit.onclick = async () => {
        if (!this.pending || !(await confirmDialog('Exit duel?', 'This duel will not be scored.', 'Exit', 'Resume'))) return;
        if (c.flee(this.humanSide)) this.commit([]);
      };
    }
    const enemy = 1 - this.humanSide;
    let refused = false;
    let skipped = 0;
    while (!c.over) {
      const pre: CEvent[] = [];
      const actor = c.next(pre);
      this.ledger.add(pre);
      if (!this.resolving) await this.play(pre);
      if (!actor) break;
      this.current = actor;
      if (!this.resolving) this.refresh();
      const side = actor.kind === 'unit' ? actor.unit.side : actor.side;
      // Reassess between actions, even when several friendly stacks act in a row.
      const choice = !refused && withdrawal(c, enemy);
      if (choice === 'offer') {
        await this.engine.wait(0.3);
        if (await surrenderOffer(c, enemy) && c.surrender(enemy)) break;
        refused = true;
      }
      let ev: CEvent[];
      if (side === this.humanSide && !this.auto && !this.resolving) ev = await this.playerTurn(actor);
      else {
        if (!this.resolving) await this.engine.wait(0.3);
        if (side === enemy && choice === 'flee' && c.flee(enemy)) break;
        ev = aiAct(c, actor);
      }
      this.ledger.add(ev);
      if (!this.resolving) {
        this.clearTiles();
        await this.play(ev);
      } else if (++skipped >= 4000 && !c.over) {
        // Extremely rare stalemates must not hang the browser.
        if (!c.flee(0)) {
          c.over = true;
          c.winner = 1;
        }
      }
    }
    this.current = null;
    this.marker.visible = false;
    this.refresh();
    const result = c.result();
    if (!arena || result.fled < 0) {
      if (!this.resolving) await this.engine.wait(0.94);
      if (!arena) await this.showResult(result);
    }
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
    if (!this.c.canWait(p.actor)) return;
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
    this.btns.auto.setAttribute('aria-pressed',String(this.auto));
    if (this.auto && this.pending) this.commit(aiAct(this.c, this.pending.actor));
  }

  private async leaveBattle(action: 'flee' | 'surrender') {
    if (this.pending && await confirmWithdrawal(this.c, this.humanSide, action)) this.commit([]);
  }

  private cycleSpeed() {
    this.engine.speed = this.engine.speed >= 4 ? 1 : this.engine.speed * 2;
    battleSpeed.set(this.engine.speed === 4 ? '4' : this.engine.speed === 2 ? '2' : '1');
    this.refreshSpeedButton();
  }

  private refreshSpeedButton() {
    this.btns.speed.innerHTML = `<span class="speed-label">Speed </span>${this.engine.speed}×`;
  }

  private refreshCameraButton() {
    const enabled = attackCloseUps.get() === 'On';
    this.btns.camera.classList.toggle('active', enabled);
    this.btns.camera.setAttribute('aria-pressed', String(enabled));
    this.btns.camera.title = `Attack close-ups · ${attackCloseUps.get()}`;
  }

  private async chooseGrace() {
    const turn = this.pending;
    if (turn?.actor.kind !== 'unit') return;
    const caster = turn.actor.unit;
    const power = this.c.gracePower(caster);
    if (!power) return;
    const body = h('div', 'grace-list');
    const header = h('div', 'grace-power', spellIcon('resurrect') +
      `<b>${caster.count} ${unitName(caster)} · ${power} HP</b><small>Once per battle</small>`);
    const info = h('button', 'grace-info', 'ⓘ');
    info.setAttribute('aria-label', 'Inspect Divine Grace');
    info.onclick = () => inspectCreature(caster.def.id);
    header.append(info);
    body.append(header);
    const chosen = await dialog<CUnit | null>({
      title: 'Divine Grace',
      body,
      escape: null,
      buttons: [{ label: 'Cancel', value: null }],
      onOpen: (finish) => {
        for (const t of this.c.units) {
          const heal = this.c.gracePreview(caster, t);
          if (!heal) continue;
          const row = h('button', 'btn grace-target',
            `<img src="${creaturePortrait(t.def.id)}" alt="">
             <span>${t.def.name}<small>${t.dead ? 'Fallen' : t.count} → ${heal.left}</small></span>
             <strong>+${heal.amount} HP${heal.raised ? `<small>+${heal.raised} raised</small>` : ''}</strong>`);
          row.onclick = () => finish(t);
          bindDetails(row, () => inspectCreature(t.def.id));
          body.append(row);
        }
      },
    });
    if (!chosen || turn !== this.pending) return;
    const events = this.c.divineGrace(caster, chosen);
    if (events.length) this.commit(events);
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
    if (e.key === '?' || e.key === 'F1') {
      e.preventDefault();
      if (this.pending) void showControls('Battle');
      return;
    }
    const key = e.key.toLowerCase();
    if (this.trial) {
      if (e.code === 'Escape') this.commit([]);
      return;
    }
    if (key === 'w' || key === 'd' || e.code === 'KeyW' || e.code === 'KeyD') {
      e.preventDefault();
      const wait = key === 'w' || (key !== 'd' && e.code === 'KeyW');
      this.btns[wait ? 'wait' : 'defend'].click();
    } else if (e.code === 'KeyS' || e.code === 'KeyC') this.showBook();
    else if (e.code === 'KeyH') this.btns.grace.click();
    else if (e.code === 'KeyA') this.toggleAuto();
    else if (e.code === 'Escape') {
      this.spell = null;
      this.updateHover();
    }
  }

  // ---------- pointer ----------

  private aimCenter({ u, rig }: UnitView) {
    return this.stackPos(u, u.x, u.y, rig.height * rig.root.scale.y * 0.34);
  }

  private pick(e: PointerPosition, inspect=false) {
    const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(ndc, this.camera);
    const ray = this.raycaster.ray;
    const point = new THREE.Vector3();
    if (!ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), point)) return null;
    const x = Math.floor(point.x), y = Math.floor(point.z);
    // Area spells aim at the floor. Animated wings and the anchor corner of a
    // large creature must never shift an entire line of targets by one square.
    if (!inspect && this.spell?.kind==='area') {
      return x>=0 && y>=0 && x<CW && y<CH ? {x,y,pointer:e} : null;
    }
    for (const hit of this.raycaster.intersectObjects(this.unitGroup.children, true)) {
      let o: THREE.Object3D | null = hit.object;
      while (o && o.userData.uid === undefined) o = o.parent;
      const uv = o ? this.units.get(o.userData.uid) : undefined;
      if (uv && !uv.u.dead) return { x: uv.u.x, y: uv.u.y, pointer: e };
    }
    if (!this.humanSide && !this.spell && this.ramparts.length) {
      const wall = this.raycaster.intersectObjects(this.ramparts, false)[0];
      if (wall) {
        const section = this.ramparts.findIndex(m => m === wall.object);
        if (this.c.walls[section]) return { x: WALL, y: section * 2, pointer: e };
      }
    }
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
    if (!target && !side && t.x === WALL && c.walls[t.y >> 1]) return { kind: 'wall', x: t.x, y: t.y };
    if (p.actor.kind === 'hero') return target && target.side !== side ? { kind: 'heroAttack', target } : null;
    const u = p.actor.unit;
    if (target && target.side !== u.side) {
      if (c.canShoot(u)) return { kind: 'shoot', target };
      const spots = c.attackSpots(u, target, this.reach);
      if (!spots.length) return null;
      // Aim around the visible stack, not the ground behind its head. Compare
      // projected directions so diagonals remain selectable at any camera yaw.
      const center = this.aimCenter(this.units.get(target.uid)!).project(this.camera);
      const foot = this.stackPos(target).project(this.camera);
      const w = window.innerWidth / 2,
        h = window.innerHeight / 2;
      const dx = t.pointer.clientX - (1 + center.x) * w;
      const dy = t.pointer.clientY - (1 - center.y) * h;
      const centered = Math.hypot(dx, dy) < 6;
      let best = spots[0],
        score = -Infinity,
        angle = 0;
      for (const s of spots) {
        const origin = this.stackPos(u, s.x, s.y).project(this.camera);
        const sx = (origin.x - foot.x) * w,
          sy = (foot.y - origin.y) * h;
        let alignment = (dx * sx + dy * sy) / Math.hypot(sx, sy);
        if (centered && this.trial) alignment = -s.cost;
        else if (centered) {
          // A central click favours a safe, strong opening. Aim off-centre to override.
          const f = c.forecast(u, target, s);
          const extra = c.breathTarget(u, target, s.x, s.y);
          alignment = (extra?.side === u.side ? -1e8 : 0) + f.damage - f.counter + (f.heal?.amount ?? 0) - s.cost * .01;
        }
        if (alignment > score) {
          score = alignment;
          best = s;
          angle = Math.atan2(-sy, -sx);
        }
      }
      return { kind: 'attack', target, x: best.x, y: best.y, angle };
    }
    if (!target) {
      // Edge cells also select a legal landing, even at the right and bottom borders.
      for (let dy = 0; dy < u.size; dy++) for (let dx = 0; dx < u.size; dx++) {
        const x = t.x - dx, y = t.y - dy;
        if (x >= 0 && y >= 0 && this.reach.has(y * CW + x)) return { kind: 'move', x, y };
      }
    }
    return null;
  }

  onPointerDown(e: PointerEvent) {
    if (this.inCloseUp) return;
    this.cam.pointerDown(e);
    if (e.button === 2) {
      const tile = this.pick(e,true);
      const unit = tile && this.c.unitAt(tile.x, tile.y);
      if (unit) inspectOnHold(e, () => inspectCreature(unit.def.id));
    }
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
      case 'shoot': {
        if (actor.kind !== 'unit') return null;
        const kind = shotType(actor.unit.def.baseId ?? actor.unit.def.id);
        return kind === 'ranged' && this.c.longRange(actor.unit, this.hover.target) ? attacks.distant : attacks[kind];
      }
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
    const previousRune = this.hoverRune;
    this.hoverRune = t ? this.c.runes.get(t.y * CW + t.x) : undefined;
    this.hoverUnit = t ? (this.c.unitAt(t.x, t.y) ?? null) : null;
    const next = this.resolveHover(t);
    this.hover = next;
    const icon = this.attackIcon();
    this.setCursor(icon?.css ?? (next?.kind === 'wall' ? 'crosshair' : next?.kind === 'move' ? 'pointer' : this.spell && t ? 'not-allowed' : 'default'));
    // Avoid rebuilding the forecast and tiles on every pixel of mouse travel.
    // A different approach square can change damage even on the same stack.
    if (
      !force &&
      previousUnit === this.hoverUnit &&
      previousRune === this.hoverRune &&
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
    if (!this.inCloseUp) this.cam.wheel(e);
  }

  onClick(e: PointerEvent) {
    if (e.button !== 0 || !this.pending) return;
    // Commit the displayed forecast. A fresh mesh raycast between idle poses
    // can otherwise hit a different stack at exactly the same screen position.
    const displayed = e.pointerType!=='touch' && this.pointer &&
      this.pointer.clientX===e.clientX && this.pointer.clientY===e.clientY;
    const hv = displayed ? this.hover : this.resolveHover(this.pick(e));
    if (!hv) return;
    const p = this.pending,
      c = this.c;
    if (hv.kind === 'wall') {
      c.siegeTarget = hv.y >> 1;
      this.updateHover();
      this.say('Bombardment target selected.');
      return;
    }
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

  private tint(x: number, y: number, color: number, opacity: number, size = 1) {
    if (size === 2) {
      this.tint(x+1,y,color,opacity);
      this.tint(x,y+1,color,opacity);
      this.tint(x+1,y+1,color,opacity);
    }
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
      const snow = c.setup.terrain === T_SNOW;
      for (const i of this.reach.keys()) this.tint(i % CW, (i / CW) | 0, snow ? 0x1069af : 0x8fd0ff, snow ? .32 : .2, u.size);
      this.tint(u.x, u.y, 0xffe680, 0.4, u.size);
      const shooting = c.canShoot(u);
      for (const e of c.units) {
        if (e.dead || e.side === u.side) continue;
        if (shooting && c.longRange(u, e)) this.tint(e.x, e.y, 0xffaf32, 0.42, e.size);
        else if (shooting || c.attackSpots(u, e, this.reach).length) this.tint(e.x, e.y, 0xff5040, 0.28, e.size);
      }
    } else {
      for (const e of c.units) if (!e.dead && e.side !== this.humanSide) this.tint(e.x, e.y, 0xff5040, 0.28, e.size);
    }
    const hv = this.hover;
    if (!this.humanSide && c.walls[c.siegeTarget]) {
      for (const i of [0,1]) this.tint(WALL,c.siegeTarget*2+i,0xff9031,0.46);
    }
    if (!hv) return;
    if (hv.kind === 'wall') {
      for (const i of [0,1]) this.tint(WALL,(hv.y >> 1)*2+i,0xffcf54,0.75);
      return;
    }
    const size = p.actor.kind === 'unit' ? p.actor.unit.size : 1;
    if (hv.kind === 'move') this.tint(hv.x, hv.y, 0xffffff, 0.5, size);
    else if (hv.kind === 'attack') {
      this.tint(hv.x, hv.y, 0xffe680, 0.6, size);
      this.tint(hv.target.x, hv.target.y, 0xff3020, 0.6, hv.target.size);
      if (p.actor.kind === 'unit') {
        const ally = c.flankingAlly(p.actor.unit, hv.target, hv.x, hv.y);
        if (ally) this.tint(ally.x, ally.y, 0x39ffce, .8, ally.size);
        const extra = c.breathTarget(p.actor.unit, hv.target, hv.x, hv.y);
        if (extra) this.tint(extra.x, extra.y, extra.side === this.humanSide ? 0xff9933 : 0xff3020, 0.65, extra.size);
      }
    } else if (hv.kind === 'shoot' || hv.kind === 'heroAttack') {
      const line = hv.kind === 'shoot' && p.actor.kind === 'unit' && c.piercingLine(p.actor.unit, hv.target);
      if (line) {
        for (const i of line.cells) this.tint(i % CW, Math.floor(i / CW), 0xffd262, .42);
        for (const {unit} of line.targets) this.tint(unit.x, unit.y, 0xff6828, .67, unit.size);
      }
      this.tint(hv.target.x, hv.target.y, 0xff3020, 0.6, hv.target.size);
    }
    else if (hv.kind === 'cast') {
      const s = this.spell!;
      const target = c.unitAt(hv.x,hv.y);
      if (s.kind === 'area') {
        for (const i of c.blastCells(s, hv.x, hv.y)) {
          const x = i % CW, y = Math.floor(i / CW);
          this.tint(x,y,c.unitAt(x,y)?.side === this.humanSide ? 0xff3020 : s.color, .62);
        }
        if (s.id === 'sunburst' && target) this.tint(target.x,target.y,0x52ffac,.5,target.size);
      } else if (s.kind==='heal' && target) {
        for(const {target:t} of c.spellHealing(this.humanSide,s,target)) this.tint(t.x,t.y,s.color,.72,t.size);
      } else if (s.id === 'chain') {
        c.spellHits(this.humanSide,s,hv.x,hv.y).forEach(({target:t},i) =>
          this.tint(t.x,t.y,s.color,.84-i*.15,t.size));
      } else if (target) this.tint(target.x,target.y,s.color,0.6,target.size);
    }
  }

  private showInfo(icon: CombatCursor | null = null) {
    const u = this.hoverUnit;
    const c = this.c, p = this.pending, hv = this.hover;
    const casualties = (t: CUnit, damage: number) => t.count - Math.max(0, Math.ceil((unitHp(t) - damage) / t.def.hp));
    const hit = (t: CUnit, damage: number) => `${damage} damage · ${casualties(t, damage)} lost`;
    this.infoEl.classList.toggle('at-left', (this.pointer?.clientX ?? 0) > innerWidth / 2);
    if (hv?.kind==='cast' && this.spell?.kind==='heal') {
      const heals=c.spellHealing(this.humanSide,this.spell,c.unitAt(hv.x,hv.y)!);
      this.infoEl.innerHTML='<b>'+this.spell.name+'</b>'+heals.map(({target,amount,raised})=>
        `<div class="predict"><img src="${creaturePortrait(target.def.id)}" alt="">
        <div>${unitName(target)}<small>+${amount} HP${raised?' · '+raised+' raised':''}</small></div></div>`).join('');
      this.infoEl.style.display='block';
      return;
    }
    if (this.hover?.kind === 'cast' && (this.spell?.kind === 'area' || this.spell?.id === 'chain')) {
      const spell = this.spell;
      const hits = c.spellHits(this.humanSide,spell,this.hover.x,this.hover.y);
      const safe = spell.id === 'sunburst' && c.unitAt(this.hover.x,this.hover.y);
      this.infoEl.innerHTML = '<b>' + spell.name + '</b>' + (safe ? '<div>Safe · ' + unitName(safe) + '</div>' : '') + (hits.length ? hits.map(({target,damage},i) => {
        const ally = target.side === this.humanSide;
        return `<div class="predict ${ally ? 'err' : ''}"><img src="${creaturePortrait(target.def.id)}" alt="">
          <div>${ally ? '⚠ Friendly fire' : (spell.id === 'chain' ? (i+1)+' · ' : '') + unitName(target)}<small>${hit(target, damage)}</small></div></div>`;
      }).join('') : '<div>No targets</div>');
      this.infoEl.style.display = 'block';
      return;
    }
    if (this.hover?.kind === 'wall') {
      const section = this.hover.y >> 1;
      const name = this.c.hasTower(section) ? 'Tower' : section === GATE ? 'Gate' : 'Wall';
      const hits = this.c.walls[section];
      const capacity=this.c.wallCapacity[section];
      this.infoEl.innerHTML = `<b>${name} · ${hits}/${capacity}</b> <span style="color:#efbd69">${'◆'.repeat(hits)}${'◇'.repeat(capacity-hits)}</span><br>◎ ${section === this.c.siegeTarget ? 'Targeted' : 'Target bombardment'}`;
      this.infoEl.style.display = 'block';
      return;
    }
    if (!u || u.dead) {
      const mover = p?.actor.kind === 'unit' && hv?.kind === 'move' ? p.actor.unit : null;
      const kind = mover && hv?.kind === 'move' ? c.runeAt(hv.x, hv.y, mover.size)?.kind : this.hoverRune;
      if (kind && p && !this.spell) {
        const r = runes[kind];
        const heal = mover && hv?.kind === 'move' && c.springAt(mover, hv.x, hv.y);
        const detail = heal ? `+${heal.amount} HP · ${heal.raised} raised` : r.detail;
        this.infoEl.innerHTML = `<div class="info-head rune-head"><img src="${r.icon}" alt="">
          <div><b>${r.name}</b><br>${r.stat}</div></div><small>${detail}</small>`;
        this.infoEl.style.display = 'block';
        return;
      }
      this.infoEl.style.display = 'none';
      return;
    }
    const d = u.def;
    let forecast = '';
    let effectsText = '';
    const held = c.runeAt(u.x, u.y, u.size)?.kind;
    if (p && hv && (hv.kind === 'attack' || hv.kind === 'shoot') && p.actor.kind === 'unit' && hv.target === u) {
      const a = p.actor.unit;
      const f = c.forecast(a, u, hv.kind === 'attack' ? { x: hv.x, y: hv.y, cost: this.reach.get(hv.y * CW + hv.x)?.cost ?? 0 } : undefined);
      const lo = Math.round(c.damage(f.a, u, f.options, 'min')), hi = Math.round(c.damage(f.a, u, f.options, 'max'));
      const range = (l: number, h: number) => l === h ? String(l) : l + '–' + h;
      const twice = f.shots === 2 && lo < unitHp(u);
      const hits = twice ? 2 : 1;
      forecast = `<strong>${range(lo, hi)}</strong> ${twice ? 'per shot' : 'damage'} · <strong>${range(casualties(u, lo * hits), casualties(u, hi * hits))}</strong> lost`;
      if (twice) effectsText += '<span>Double Shot · ' + (hi >= unitHp(u) ? 'Up to 2 arrows' : '2 arrows') + '</span>';
      else if (f.shots === 1 && a.def.abilities.includes('doubleShot')) effectsText += '<span>Last arrow</span>';
      if (hv.kind === 'attack') {
        if (a.def.abilities.includes('doubleStrike')) effectsText += '<span>First of two strikes</span>';
        if (f.ally) effectsText += `<span>Flank +${FLANK}% · ${unitName(f.ally)}</span>`;
        else if (c.attackSpots(a, u, this.reach).some(s => c.flankingAlly(a, u, s.x, s.y))) {
          effectsText += '<span>Change angle to flank</span>';
        }
        if (f.heal) effectsText += `<span>Spring +${f.heal.amount} HP · ${f.heal.raised} raised</span>`;
        if (c.runeAt(hv.x, hv.y, a.size)?.kind === 'blade') effectsText += `<span>Blade ${runes.blade.stat}</span>`;
        forecast += !c.canRetaliate(a,u) || lo >= unitHp(u) ? '<br>No retaliation'
          : f.counter ? `<br><em>Return ~${f.counter} · ~${f.losses} lost</em>` : '<br>May retaliate';
        const extra = c.breathTarget(a,u,hv.x,hv.y);
        if (extra) {
          const dmg = Math.round(c.damage(f.a, extra, {}, 'avg'));
          effectsText += `<span class="${extra.side === a.side ? 'err' : ''}">${extra.side === a.side ? '⚠ Friendly fire' : 'Breath'} · ${unitName(extra)} · ~${casualties(extra, dmg)} lost</span>`;
        }
      }
      if (hv.kind === 'shoot' && c.longRange(a, u)) {
        forecast = '<strong style="color:#ffbf61">↓ Distance −50%</strong><br>' + forecast;
      }
      const line = hv.kind === 'shoot' && c.piercingLine(a, u);
      if (line) {
        effectsText += `<span>Piercing Shot · ${line.targets.length} ${line.targets.length === 1 ? 'target' : 'targets'}</span>`;
        for (const {unit} of line.targets) {
          if (unit === u) continue;
          const damage = c.forecast(a, unit).damage;
          effectsText += `<span>${unitName(unit)} · ~${damage} dmg · ~${casualties(unit, damage)} lost</span>`;
        }
      }
    } else if (p && hv && hv.kind === 'heroAttack' && hv.target === u) {
      forecast = hit(u, c.heroDamage(this.humanSide));
    } else if (hv?.kind === 'cast' && this.spell && (this.spell.kind === 'damage' || this.spell.kind === 'area')) {
      forecast = hit(u, c.spellPower(this.humanSide, this.spell, u));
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
      ${extra}
      <div class="tactical-effects">${effectsText}${held && held !== 'spring' ? `<span class="held">${runes[held].name} · ${runes[held].stat}</span>` : ''}</div>
      <table>
        <tr><td>Attack</td><td>${c.attackValue(u)}</td><td>Defense</td><td>${+c.defenseValue(u).toFixed(1)}</td></tr>
        <tr><td>Damage</td><td>${d.minDmg}-${d.maxDmg}</td><td>Health</td><td>${u.hp}/${d.hp}</td></tr>
        <tr><td>Speed</td><td>${d.speed}</td><td>Initiative</td><td>${Math.round(c.initOf(u) * 10) / 10}</td></tr>
        ${d.shots ? `<tr><td>Shots</td><td>${u.shots}</td><td></td><td></td></tr>` : ''}
      </table>
      <ul>${abilities}${effects}</ul>`;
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
      const tile = h('div','turn',`<img src="${src}" alt="">${n}`);
      tile.style.borderColor = hex(this.colors[side]);
      const name = a.kind==='unit' ? a.unit.count + ' ' + unitName(a.unit) : c.heroes[a.side]!.name;
      tile.setAttribute('aria-label',(side === this.humanSide ? 'Ally · ' : 'Enemy · ') + name);
      if (a.kind === 'unit' && this.pending) {
        const u = a.unit;
        tile.tabIndex = 0;
        tile.onmouseenter = tile.onfocus = () => {
          if (!this.pending) return;
          this.hover = null;
          this.hoverUnit = u;
          this.showInfo();
          this.paintTiles();
          this.tint(u.x,u.y,0xffdf77,0.78,u.size);
        };
        tile.onmouseleave = tile.onblur = () => { if (this.pending) this.updateHover(); };
      } else tile.title = name;
      return tile;
    };
    this.barEl.replaceChildren();
    this.turnStatus.hidden = !this.current || c.over;
    if (this.current) {
      const a = this.current;
      const now = h('div','turn-now');
      now.append(pic(a));
      this.barEl.append(now);
      const side = a.kind === 'unit' ? a.unit.side : a.side;
      const phase = side !== this.humanSide ? 'Enemy' : this.auto ? 'Auto' : this.pending ? 'Your turn' : 'Acting';
      const label = c.extraAction ? 'High morale' : a.kind === 'unit' && a.unit.waited ? 'After wait' : phase;
      const name = a.kind === 'unit' ? unitName(a.unit) : c.heroes[a.side]!.name;
      this.turnStatus.classList.toggle('enemy',side !== this.humanSide);
      this.turnStatus.innerHTML = `<small>Round ${c.roundNumber} · ${label}</small><strong>${name}</strong>`;
    }
    if (!this.trial && !c.over) for (const a of c.preview(9, this.current)) this.barEl.append(pic(a));

    [c.setup.att, c.setup.def].forEach((sd, side) => {
      const hero = c.heroes[side];
      this.sideEls[side].innerHTML = hero
        ? `<img src="${heroPortrait(hero.defId, this.colors[side])}" alt=""><div><b>${hero.name}</b><small>Level ${hero.level} ${hero.cls}</small><small>Atk ${heroStat(hero, 'atk')} · Def ${heroStat(hero, 'def')} · Sp ${heroStat(hero, 'sp')} · Mana ${hero.mana}/${maxMana(hero)}</small></div>`
        : `<div><b>${sd.name}</b><small>No hero</small></div>`;
    });

    const p = this.pending;
    const mine = !!p;
    this.btns.wait.disabled = !mine || !c.canWait(p!.actor);
    this.btns.resolve.disabled = !mine;
    this.btns.defend.disabled = !mine || p!.actor.kind !== 'unit';
    this.btns.spell.disabled = !mine || p!.actor.kind !== 'hero';
    const seraph = p?.actor.kind === 'unit' && p.actor.unit.def.abilities.includes('divineGrace') ? p.actor.unit : null;
    this.btns.spell.hidden = !!seraph;
    this.btns.grace.hidden = !seraph;
    this.btns.grace.disabled = !seraph || !c.units.some((u) => c.gracePreview(seraph, u));
    if (seraph) {
      const power = c.gracePower(seraph);
      this.btns.grace.querySelector('span')!.textContent = power ? '1/1' : '0/1';
      this.btns.grace.title = !power ? 'Divine Grace · Used' : this.btns.grace.disabled
        ? 'No wounded allies' : `Divine Grace · ${power} HP · Once per battle`;
    }
    this.btns.flee.disabled = !mine || !c.heroes[this.humanSide];
    this.btns.surrender.disabled = this.btns.flee.disabled;
    this.btns.surrender.title = `Keep survivors · ${c.surrenderCost(this.humanSide).toLocaleString('en-US')} gold`;

    const a = this.current;
    this.marker.visible = !!a && !c.over;
    if (a) {
      if (a.kind === 'unit') this.marker.position.copy(this.stackPos(a.unit)).setY(0.03);
      else this.marker.position.copy(this.heroRigs[a.side]!.root.position).setY(0.03);
      (this.marker.material as THREE.MeshBasicMaterial).color.setHex(
        (a.kind === 'unit' ? a.unit.side : a.side) === this.humanSide ? 0xffe680 : 0xff7060,
      );
    }
    // The next player turn resolves the stored pointer against the new board.
    this.hover = null;
    if (!this.pending) this.hoverUnit = null;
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
    const strikes = attackCloseUps.get() === 'On' ? events.filter(e => e.t === 'strike') : [];
    if (strikes.length) {
      // Let movement finish first. Retaliations, second strikes and piercing
      // hits share one shot, ending before any morale or subsequent action.
      const first = events.indexOf(strikes[0]);
      const end = events.indexOf(strikes[strikes.length - 1]) + 1;
      await this.playEvents(events.slice(0, first));
      const actors = new Set([strikes[0].from, ...strikes.map(e => e.uid)]);
      const bounds = ({ holder, rig, u }: UnitView) => ({
        position: holder.position,
        // Rig height estimates the head. Leave room for raised wings as well.
        height: (rig.height + (rig.spec.wings?.span ?? 0) * rig.spec.scale * .35) * rig.root.scale.y,
        size: u.size,
      });
      const participants = [...actors].map(uid => this.units.get(uid)!);
      const fighters = participants.map(bounds);
      const nearby = [...this.units.values()].filter(v => !actors.has(v.u.uid) && v.holder.parent && !v.fall);
      this.cam.pointerUp();
      const restoreCamera = strikeCamera(this.cam, fighters, strikes[0].ranged, !!this.c.setup.town, nearby.map(bounds), strikes[0].bolt);
      // Face the shooter during the cut, even for shots along a column of the board.
      const defenders = strikes[0].ranged ? participants.slice(1) : [];
      const facings = defenders.map(v => v.rig.root.rotation.y);
      // Fitting long shots on portrait screens can put both stacks beyond the fog line.
      const fog = this.scene.fog;
      if (fog instanceof THREE.Fog && this.cam.dist + 2 > fog.near) {
        const near = this.cam.dist + 2;
        this.scene.fog = new THREE.Fog(fog.color, near, near + fog.far - fog.near);
      }
      this.inCloseUp = true;
      try {
        for (const v of defenders) this.faceTarget(v.rig, fighters[0].position.clone().sub(v.holder.position));
        await this.playEvents(events.slice(first, end));
      } finally {
        defenders.forEach((v, i) => {
          if (!v.u.dead) v.rig.root.rotation.y = facings[i];
        });
        this.scene.fog = fog;
        restoreCamera();
        this.inCloseUp = false;
      }
      await this.playEvents(events.slice(end));
    } else await this.playEvents(events);
    this.refresh();
  }

  private async playEvents(events: CEvent[]) {
    // A single action can contain several impacts from the same projectile.
    const bolts = events.filter((e): e is Extract<CEvent, {t:'strike'}> => e.t === 'strike' && !!e.bolt);
    for (const e of events) {
      switch (e.t) {
        case 'log':
          this.say(e.text);
          break;
        case 'bombard': {
          const wall = this.ramparts[e.section];
          const {arm,cart,load}=this.catapult!;
          const capacity=this.c.wallCapacity[e.section];
          const at=wall.position.clone().setY(.42+.54*e.remaining/capacity);
          at.x-=.2;
          at.z+=e.remaining===capacity-1 ? -.13 : .24;
          const yaw=Math.atan2(cart.position.z-at.z,at.x-cart.position.x), start=cart.rotation.y;
          this.sound('rock',cart.position,.83);
          await this.engine.tween(.29,k=>{
            cart.rotation.y=lerp(start,yaw,1-(1-k)**3);
            arm.rotation.z=.48-1.64*k**3;
          });
          const from=load.getWorldPosition(new THREE.Vector3());
          load.visible=false;
          const stone=new THREE.Mesh(new THREE.DodecahedronGeometry(.215,1),mat(0x615348));
          stone.castShadow=true;
          stone.position.copy(from);
          this.scene.add(stone);
          const travel=from.distanceTo(at)*.072;
          await this.engine.tween(travel,k=>{
            arm.rotation.z=-1.16-.39*Math.sin(k*15)*Math.exp(-k*5);
            stone.position.lerpVectors(from,at,k);
            stone.position.y+=15*travel*travel*k*(1-k);
            stone.rotation.set(3*k,0,-8*k);
          });
          this.scene.remove(stone);
          stone.geometry.dispose();
          this.sound('boom',at,e.broken?1:.76,{pitch:e.broken ? .82 : 1.08});
          this.sound('rock',at,.67,{delay:.13,pitch:.74});
          this.fx.bombard(at,e.broken,e.section===GATE || !this.c.fort);
          const collapse=this.defenses[e.section].strike(e.remaining);
          floatText(this.engine,this.scene,e.broken?'Breach!':e.remaining+' / '+capacity,
            at.clone().setY(1.47),e.broken?'#ffb561':'#fff2c6',.5);
          await this.engine.tween(e.broken?1.12:.84,k=>{
            collapse(k);
            arm.rotation.z=lerp(-1.16,.48,k*k*(3-2*k));
          });
          load.visible=true;
          break;
        }
        case 'tower': {
          const from = this.ramparts[e.section].position.clone().setY(1.7);
          const at = this.centerOf(this.units.get(e.uid)!);
          this.sound('arrow',from,0.9);
          await this.engine.wait(this.fx.attack(from,at,'archer',3));
          this.fx.impact(at,'archer');
          this.sound('arrowHit',at,1);
          await this.applyHit(e,false,from,null);
          break;
        }
        case 'move':
          await this.animMove(e.uid, e.path, e.fly);
          break;
        case 'strike':
          if (!e.bolt) await this.animStrike(e);
          else if (e === bolts[0]) await this.animPiercingShot(bolts);
          break;
        case 'heroStrike': {
          const target = this.units.get(e.uid);
          if (!target) break;
          const rig = this.heroRigs[e.side]!;
          const hero = HEROES[this.c.heroes[e.side]!.defId];
          const faction = hero.faction === 'inferno' || hero.faction === 'necropolis' ? 'inferno' : 'haven';
          const at = this.centerOf(target);
          this.faceTarget(rig, at);
          rig.play('attack');
          this.sound('charge', rig.root.position, 0.67);
          this.fx.charge(() => this.hand(rig), hero.colors[1], 0.265);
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
          if (e.spring !== undefined) {
            const seal = this.seals.get(e.spring);
            if (seal) seal.visible = false;
            const at = this.stackPos(this.units.get(e.uid)!.u).setY(.55);
            this.sound('heal', at);
            await this.engine.wait(this.fx.spell(at, at, SPELLS.heal));
          }
          if (e.from !== undefined) await this.animGrace(e.from, e.uid, e.raised === e.left);
          const uv = this.units.get(e.uid);
          if (uv) {
            if (e.from===undefined && e.spring===undefined) this.fx.restore(this.centerOf(uv));
            this.float(uv, `+${e.amount} HP${e.raised ? ` · +${e.raised} raised` : ''}`, '#7dff9a');
            this.setLabel(uv, e.left);
          }
          await this.engine.wait(0.35);
          break;
        }
        case 'morale': {
          const uv = this.units.get(e.uid);
          if (uv) this.float(uv, e.good ? 'High morale! +1 action' : 'Low morale', e.good ? '#ffe680' : '#b0b0b0');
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
  }

  private float(uv: UnitView, text: string, color: string) {
    floatText(this.engine, this.scene, text, uv.holder.position.clone().setY(uv.rig.height + 0.35), color, 0.5);
  }

  /** Keep both numbers together and legible at every camera zoom, even after the stack falls. */
  private floatHit(uv: UnitView, hit: Hit, lucky: boolean) {
    const label = h('div', lucky ? 'combat-hit lucky' : 'combat-hit', `${lucky ? 'Lucky! ' : ''}−${hit.dmg}`);
    // The battle history already announces this hit to screen readers.
    label.setAttribute('aria-hidden', 'true');
    if (hit.killed > 0) {
      label.append(h('span', 'hit-loss', `<svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd">
        <path d="M12 1C5.9 1 2 5.1 2 11c0 4.1 1.9 6.2 5 7v4h2.5v-3h1.6v3h1.8v-3h1.6v3H17v-4c3.1-.8 5-2.9 5-7C22 5.1 18.1 1 12 1Z
          M5 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0M13 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0M12 13l-2 4h4Z"/>
      </svg>−${hit.killed}`));
    }
    const anchor = uv.holder.position.clone().setY(uv.rig.height * uv.rig.root.scale.y);
    const screen = new THREE.Vector3();
    this.el.append(label);
    const rise = (k: number) => {
      screen.copy(anchor).project(this.camera);
      const x = (1 + screen.x) * window.innerWidth / 2;
      const y = (1 - screen.y) * window.innerHeight / 2 - 4 - 64 * k;
      label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      label.style.opacity = String(Math.min(1, (1 - k) * 3));
    };
    rise(0);
    this.engine.tween(1.4 * Math.sqrt(this.engine.speed), rise).then(() => label.remove());
  }

  private async animMove(uid: number, path: { x: number; y: number }[], fly: boolean) {
    const uv = this.units.get(uid);
    if (!uv) return;
    this.marker.visible = false;
    uv.rig.play('walk');
    for (const step of path) {
      const from = uv.holder.position.clone(),
        to = this.stackPos(uv.u, step.x, step.y);
      const d = from.distanceTo(to);
      if (!fly && uv.rig.spec.kind === 'quad' && uv.rig.spec.head === 'horse') this.sound('step', from, 0.8);
      uv.rig.root.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
      await this.engine.tween(fly ? 0.18 + d * 0.07 : d * 0.13, (k) => {
        uv.holder.position.lerpVectors(from, to, k);
        if (fly) uv.holder.position.y = Math.sin(k * Math.PI) * (this.c.setup.town ? 2.5 : Math.min(1.2, d * 0.25));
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
    this.floatHit(uv, hit, lucky);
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

  private async animPiercingShot(hits: Extract<CEvent, {t:'strike'}>[]) {
    const a = this.units.get(hits[0].from)!;
    const { endX, endY } = hits[0].bolt!;
    const end = new THREE.Vector3(endX, .58, endY);
    const strike = strikeSound(a.rig.spec, true);
    this.marker.visible = false;
    this.faceTarget(a.rig, end.clone().sub(a.holder.position));
    a.rig.play('attack');
    await this.engine.wait(.24);
    const from = this.hand(a.rig, true);
    const travel = this.fx.piercingBolt(from, end);
    this.sound(strike.motion, from, 1, { to: end, travel });
    this.sound('flyby', from, .7, { to: end, travel });
    await Promise.all(hits.map(async hit => {
      await this.engine.wait(travel * hit.bolt!.fraction);
      this.fx.impact(this.centerOf(this.units.get(hit.uid)!), 'archer', hit.lucky);
      await this.applyHit(hit, hit.lucky, a.holder.position, strike);
    }));
    a.rig.root.rotation.y = this.facing(a.u.side);
  }

  private async animStrike(e: Extract<CEvent, { t: 'strike' }>) {
    const a = this.units.get(e.from),
      t = this.units.get(e.uid);
    if (!a || !t) return;
    this.marker.visible = false;
    const dir = Math.atan2(t.holder.position.x - a.holder.position.x, t.holder.position.z - a.holder.position.z);
    a.rig.root.rotation.y = dir;
    const id = a.u.def.baseId ?? a.u.def.id;
    const strike = strikeSound(a.rig.spec, e.ranged);
    const caster = e.ranged && shotType(id) !== 'ranged';
    a.rig.play(caster ? 'cast' : 'attack');
    if (e.ranged) {
      const at = this.centerOf(t);
      const windup = caster ? 0.35 : 0.24;
      if (caster) this.fx.charge(() => this.hand(a.rig, true), shotType(id) === 'magic' ? 0xffcb52 : 0xff43ad, windup);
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

  private async animGrace(from: number, uid: number, fallen: boolean) {
    const caster = this.units.get(from)!;
    const target = this.units.get(uid)!;
    const at = this.stackPos(target.u).setY(0.65);
    const rig = caster.rig;
    if (caster !== target) {
      const delta = at.clone().sub(caster.holder.position);
      rig.root.rotation.y = Math.atan2(delta.x, delta.z);
    }
    rig.play('cast');
    this.sound('charge', caster.holder.position);
    this.fx.charge(() => this.hand(rig, true), SPELLS.resurrect.color, 0.35);
    await this.engine.wait(0.35);
    this.sound('resurrect', at);
    await this.engine.wait(this.fx.spell(this.hand(rig, true), at, SPELLS.resurrect));
    rig.root.rotation.y = this.facing(caster.u.side);
    if (fallen) {
      // Replace the death pose even if the old model is still fading.
      this.unitGroup.remove(target.holder);
      target.fall?.materials?.forEach((m) => m.dispose());
      this.addUnit(target.u);
    }
  }

  private async animSpell(side: number, s: SpellDef, x: number, y: number, hits: Hit[]) {
    const rig = this.heroRigs[side]!;
    const unit = this.units.get(this.c.unitAt(x,y)?.uid ?? -1);
    const victim = hits.length && s.kind === 'damage' ? this.units.get(hits[0].uid) : unit;
    const at = victim && s.kind !== 'area' ? this.centerOf(victim) : this.tilePos(x, y, 0.61);
    this.faceTarget(rig, at);
    rig.play('cast');
    this.sound('charge', rig.root.position);
    this.fx.charge(() => this.hand(rig, true), s.color, 0.35);
    await this.engine.wait(0.35);
    const from = this.hand(rig, true);
    const travel = this.fx.spell(from, at, s);
    if (s.id === 'fireball' || s.id === 'sunburst') this.sound('inferno', from, 0.71, { to: at, travel });
    else if (s.id === 'arrow') this.sound('arrow', from, 1, { to: at, travel });
    else if (s.id === 'tide') this.sound('resurrect', at);
    else if (s.id !== 'bolt' && isSfx(s.id)) this.sound(s.id, at);
    await this.engine.wait(travel);
    rig.root.rotation.y = this.facing(side);
    if (s.kind === 'damage' || s.kind === 'area') {
      if (s.id === 'chain') {
        let prior: THREE.Vector3 | undefined;
        for (const hit of hits) {
          const point = this.centerOf(this.units.get(hit.uid)!);
          this.fx.lightning(point, prior);
          this.sound('bolt', point, prior ? .42 : 1);
          void this.applyHit(hit, false, prior ?? point.clone().setY(5), null);
          prior = point;
          await this.engine.wait(.15);
        }
        await this.engine.wait(.3);
        return;
      }
      if (s.id === 'fault') {
        this.sound('boom',at);
        for (const i of this.c.blastCells(s,x,y)) {
          const row=Math.floor(i/CW);
          this.fx.rupture(this.tilePos(x,row,.14),Math.abs(row-y)*.05);
        }
      } else if (s.id === 'sunburst') {
        this.sound('fireball', at);
        for (const i of this.c.blastCells(s,x,y)) this.fx.flare(this.tilePos(i%CW,Math.floor(i/CW),.2));
      } else {
        if (s.id === 'bolt' || s.id === 'fireball') this.sound(s.id, at);
        else this.sound('boom', at, s.id === 'meteor' ? 1 : 0.64);
        this.fx.spellImpact(at, s.id);
      }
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
    sfx(won ? 'battleVictory' : 'lose');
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
    const summary = withdrawalSummary(this.c.setup, r, this.humanSide);
    const body = `
      <p class="withdrawal-result">${summary || (won ? 'The enemy has been defeated.' : 'Your army has been destroyed.')}</p>
      <div class="losses"><b>${names[this.humanSide]} lost</b><div class="army">${list(this.humanSide)}</div></div>
      <div class="losses"><b>${names[1 - this.humanSide]} lost</b><div class="army">${list(1 - this.humanSide)}</div></div>
      ${won && hero ? `<p>${hero.name} gains <b>${earnedXp(hero,r.xp[this.humanSide])}</b> experience.</p>` : ''}
      ${battleReport(this.ledger,this.humanSide,this.c.roundNumber)}`;
    await dialog<void>({
      title: won ? 'Victory!' : r.surrenderGold ? 'Surrender' : r.fled >= 0 ? 'Retreat' : 'Defeat',
      body,
      buttons: [{ label: 'Continue', value: undefined, primary: true }],
    });
  }

  private dispose() {
    this.snow?.geometry.dispose();
    this.snow?.material.map?.dispose();
    this.snow?.material.dispose();
    const textures = new Set<THREE.Texture>();
    for (const seal of this.seals.values()) {
      if (seal.material.map) textures.add(seal.material.map);
      seal.geometry.dispose();
      seal.material.dispose();
    }
    for (const texture of textures) texture.dispose();
    this.fieldMaterial.dispose();
    for (const prop of [...this.ramparts,...this.siegeProps]) prop.geometry.dispose();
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
      if (o instanceof THREE.DirectionalLight) o.shadow.dispose();
      if (o instanceof THREE.LineSegments) {
        o.geometry.dispose();
        if (!Array.isArray(o.material)) o.material.dispose();
      }
    });
    this.marker.geometry.dispose();
    (this.marker.material as THREE.Material).dispose();
    for (const t of this.tiles) {
      t.geometry.dispose();
      (t.material as THREE.Material).dispose();
    }
  }

  update(dt: number) {
    this.tide.value+=dt;
    this.time += dt;
    if (this.snow) {
      const points = this.snow.geometry.attributes.position;
      for (let i = 0; i < points.count; i++) {
        const y = points.getY(i) - dt * (.62 + (i % 11) * .045);
        const x = points.getX(i) + dt * (.18 + .36 * Math.sin(this.time + i));
        points.setXY(i, x > 19 ? x - 26 : x, y < 0 ? y + 7 : y);
      }
      points.needsUpdate = true;
    }
    for (const [i, seal] of this.seals) seal.material.opacity = .91 + .09 * Math.sin(this.time * 2.6 + i);
    const keys = this.engine.keys;
    if (!this.inCloseUp && this.engine.inputEnabled()) {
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
    if (this.pending && this.pointer && (x !== pos.x || y !== pos.y || z !== pos.z || resized)) this.updateHover(false);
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
        const height = Math.min(0.3, Math.max(0.119, this.cam.dist * 0.022));
        const width = uv.label.userData.aspect * height;
        const offset = Math.max(0, Math.min(.28, .44 - width / 2));
        uv.label.position.x = (left ? -1 : 1) * (offset + (.97 - offset) * margin);
        uv.label.scale.set(width, height, 1);
      }
    }
    for (const r of this.heroRigs) r?.update(dt * this.engine.speed);
    if (this.c.walls[GATE]) {
      const gate = this.ramparts[GATE];
      const open = [...this.units.values()].some(v => !v.u.dead && v.u.side &&
        Math.abs(v.holder.position.x - WALL - 0.5) < v.u.size / 2 + 0.48 &&
        Math.abs(v.holder.position.z - 5) < v.u.size / 2 + 1);
      gate.position.y = lerp(gate.position.y, open ? -1.5 : 0, Math.min(1,dt*18));
    }
    this.fx.update(dt * this.engine.speed);
    if (this.marker.visible) {
      const s = 1 + Math.sin(this.time * 5) * 0.07;
      const size = this.current?.kind === 'unit' ? this.current.unit.size : 1;
      this.marker.scale.set(s * size, s * size, 1);
    }
  }
}
