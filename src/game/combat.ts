import { MinHeap, rnd, type Rng } from '../core/util';
import { CREATURES, SERAPH_HEAL_HP, type CreatureDef } from '../data/creatures';
import { EFFECT_NAMES, SPELLS, spellValue, stoneDefense, type SpellDef } from '../data/spells';
import { emptyArmy, heroLuck, heroMorale, heroStat } from './rules';
import { T_ASH, T_CAVERN, T_LAVA, T_MARSH, T_SAND, T_SNOW, T_WATER, type Army, type Hero } from './types';

export const CW = 12;
export const CH = 10;
export type Rune = 'blade' | 'ward' | 'spring';
export const FLANK = 30, BLADE = 25, WARD = 35, SPRING = 20;
type StrikeOptions = { ranged?: boolean; moved?: number; flank?: boolean; retaliation?: boolean };

function fieldRunes(terrain: number): [Rune, Rune] {
  switch (terrain) {
    case T_ASH: case T_LAVA: case T_SAND: case T_CAVERN: return ['blade', 'ward'];
    case T_MARSH: case T_WATER: case T_SNOW: return ['ward', 'spring'];
    default: return ['spring', 'blade'];
  }
}

export interface BattleSide {
  hero: Hero | null;
  army: Army;
  owner: number;
  name: string;
  /** Campaign snapshot. Combat and previews never write to a player's treasury. */
  gold?: number;
  ai?: boolean;
  lastStand?: boolean;
}

export interface BattleSetup {
  att: BattleSide;
  def: BattleSide;
  terrain: number;
  town: boolean;
  fortification?: number;
  deployment?: Deployment;
}

export interface Deployment {
  side: number;
  slots: Record<number, { x: number; y: number }>;
}

export interface BattleResult {
  winner: number;
  armies: [Army, Army];
  losses: [Record<string, number>, Record<string, number>];
  xp: [number, number];
  /** Side that retreated, or -1. */
  fled: number;
  /** Paid by the losing side only when the campaign commits this result. */
  surrenderGold?: number;
}

export interface Effect {
  id: string;
  turns: number;
  power: number;
}

export interface CUnit {
  size: number;
  waited: boolean;
  uid: number;
  side: number;
  slot: number;
  def: CreatureDef;
  count: number;
  start: number;
  /** Hit points of the top creature of the stack. */
  hp: number;
  x: number;
  y: number;
  atb: number;
  shots: number;
  retaliated: boolean;
  defending: boolean;
  effects: Effect[];
  dead: boolean;
  morale: number;
  luck: number;
}

export type Actor = { kind: 'unit'; unit: CUnit } | { kind: 'hero'; side: number };

// Heroes have negative keys so they share the same queue as creature stacks.
const actorKey = (a: Actor) => a.kind === 'hero' ? -1 - a.side : a.unit.uid;
type Initiative = { actor: Actor; init: number; atb: number };
type Round = { number: number; acted: Set<number>; waiting: number[]; bonus?: number };

export interface Hit {
  uid: number;
  dmg: number;
  killed: number;
  left: number;
  dead: boolean;
}

const hitSummary = (dmg: number, killed: number) =>
  `${dmg} damage${killed ? `, ${killed} lost` : ''}.`;

export const WALL = 7;
export const GATE = 2;
export function gaps(a: {x:number; y:number; size:number}, b: {x:number; y:number; size?:number}) {
  const gap = (p: number, q: number) => Math.max(0, q - p - a.size + 1, p - q - (b.size ?? 1) + 1);
  return [gap(a.x,b.x), gap(a.y,b.y)];
}
export const touches = (a: CUnit, b: {x:number; y:number; size?:number}) => Math.max(...gaps(a,b)) <= 1;

export type CEvent =
  | { t: 'bombard'; section: number; broken: boolean; remaining: number }
  | ({ t: 'tower'; section: number } & Hit)
  | { t: 'move'; uid: number; path: { x: number; y: number }[]; fly: boolean }
  | ({ t: 'strike'; from: number; ranged: boolean; lucky: boolean; retaliation: boolean; bolt?: BoltImpact } & Hit)
  | ({ t: 'heroStrike'; side: number } & Hit)
  | { t: 'spell'; side: number; spell: string; x: number; y: number; hits: Hit[] }
  | { t: 'buff'; uid: number; effect: string; on: boolean }
  | { t: 'heal'; uid: number; amount: number; left: number; raised: number; from?: number; spring?: number }
  | { t: 'morale'; uid: number; good: boolean }
  | { t: 'note'; uid: number; text: string }
  | { t: 'log'; text: string };

interface BoltImpact { endX: number; endY: number; fraction: number }

const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const HERO_INIT = 10;
const OPPOSITE: Record<string, string> = { haste: 'slow', slow: 'haste', bless: 'curse', curse: 'bless' };

export const unitName = (u: CUnit) => (u.count === 1 ? u.def.name : u.def.plural);
export const unitHp = (u: CUnit) => (u.dead ? 0 : (u.count - 1) * u.def.hp + u.hp);

export class Combat {
  setup: BattleSetup;
  rng: Rng;
  units: CUnit[] = [];
  heroes: (Hero | null)[];
  heroAtb = [0, 0];
  private round: Round = { number: 1, acted: new Set(), waiting: [] };
  get roundNumber() { return this.round.number; }
  get extraAction() { return this.bonusActive; }
  private bonusActive = false;
  private heroWaited = [false, false];
  private graceUsed = new Set<CUnit>();
  fort: number;
  walls: number[] = [];
  readonly wallCapacity: readonly number[];
  siegeTarget = GATE;
  private siegeTime = 0;
  obstacles = new Set<number>();
  readonly runes = new Map<number, Rune>();
  over = false;
  winner = -1;
  fled = -1;
  private surrenderGold?: number;

  constructor(setup: BattleSetup, rng: Rng) {
    this.setup = setup;
    this.fort = setup.town ? setup.fortification ?? 1 : 0;
    const masonry = [2,3,3,4][this.fort];
    const gate = this.fort===3 ? 3 : 2;
    this.wallCapacity = setup.town ? [this.fort>=2?4:masonry,masonry,gate,masonry,masonry] : [];
    this.walls = [...this.wallCapacity];
    this.rng = rng;
    this.heroes = [setup.att.hero, setup.def.hero];
    [setup.att, setup.def].forEach((sd, side) => {
      const stacks = sd.army.map((s, slot) => ({ s, slot })).filter((e) => e.s && e.s.n > 0);
      const sizes = stacks.map(({ s }) => CREATURES[s!.id].abilities.includes('large') ? 2 : 1);
      let row = 0, depth = 0;
      stacks.forEach((e, i) => {
        const size = sizes[i];
        if (row + size > CH) { depth += 2; row = 0; }
        const free = Math.max(0, CH - row - sizes.slice(i).reduce<number>((a, b) => a + b, 0));
        if (stacks.length === 1) row = 4;
        else if (i) row += Math.round(free / (stacks.length - i));
        const def = CREATURES[e.s!.id];
        this.units.push({
          uid: this.units.length,
          side,
          slot: e.slot,
          def,
          count: e.s!.n,
          start: e.s!.n,
          hp: def.hp,
          size, waited: false,
          x: side === 0 ? depth : CW - depth - size,
          y: row,
          atb: rnd(rng) * 0.25,
          shots: def.shots,
          retaliated: false,
          defending: false,
          effects: [],
          dead: false,
          morale: sd.hero ? heroMorale(sd.hero) : 0,
          luck: sd.hero ? heroLuck(sd.hero) : 0,
        });
        row += size;
      });
      this.heroAtb[side] = rnd(rng) * 0.25;
    });
    if (!setup.town) {
      const n = Math.floor(rnd(rng) * 4);
      for (let k = 0; k < n; k++) {
        this.obstacles.add((1 + Math.floor(rnd(rng) * (CH - 2))) * CW + 4 + Math.floor(rnd(rng) * (CW - 8)));
      }
      // Each army has the same choice of lanes. Keep the two pairs far
      // enough apart that even a large creature can hold only one rune.
      fieldRunes(setup.terrain).forEach((kind, lane) => {
        const offset = (setup.terrain + n + lane) % 3;
        for (let k = 0; k < 4; k++) {
          const row = (1 + offset + k) % 4;
          const i = (lane ? CH - 1 - row : row) * CW + 4;
          const j = CW * CH - 1 - i;
          if (this.obstacles.has(i) || this.obstacles.has(j)) continue;
          this.runes.set(i, kind);
          this.runes.set(j, kind);
          break;
        }
      });
    }
    if (setup.deployment) this.deploy(setup.deployment);
    this.checkOver();
  }

  formation(side: number): Deployment {
    const slots: Deployment['slots'] = {};
    for (const u of this.units) if (u.side === side) slots[u.slot] = { x: u.x, y: u.y };
    return { side, slots };
  }

  /** Use the rear two files, plus the second rank if the army cannot fit in ten rows. */
  deploymentDepth(side: number) {
    return this.units.reduce((n, u) => n + (u.side === side ? u.size : 0), 0) > CH ? 4 : 2;
  }

  /** Validate the complete arrangement before changing any stack. No RNG or army reordering. */
  deploy({ side, slots }: Deployment, preview = false) {
    if (side !== 0 && side !== 1) return false;
    const depth = this.deploymentDepth(side);
    const from = side ? CW - depth : 0;
    const troops = this.units.filter(u => u.side === side);
    const occupied = new Set(this.obstacles);
    for (const u of troops) {
      const point = slots[u.slot];
      if (!point || !Number.isInteger(point.x) || !Number.isInteger(point.y)) return false;
      const {x,y} = point;
      if (x < from || x + u.size > from + depth || y < 0 || y + u.size > CH) return false;
      for (let j = y; j < y + u.size; j++) for (let i = x; i < x + u.size; i++) {
        const index = j * CW + i;
        if (occupied.has(index) || (i === WALL && this.walls[j >> 1])) return false;
        occupied.add(index);
      }
    }
    if (!preview) for (const u of troops) {
      u.x = slots[u.slot].x;
      u.y = slots[u.slot].y;
    }
    return true;
  }

  // ---------- queries ----------

  unitAt(x: number, y: number): CUnit | undefined {
    return this.units.find((u) => !u.dead && x >= u.x && x < u.x + u.size && y >= u.y && y < u.y + u.size);
  }

  fits(x: number, y: number, u: CUnit) {
    for (let j = y; j < y + u.size; j++)
      for (let i = x; i < x + u.size; i++)
        if (this.blocked(i,j,u)) return false;
    return true;
  }

  blocked(x: number, y: number, self?: CUnit): boolean {
    if (x < 0 || y < 0 || x >= CW || y >= CH) return true;
    if (x === WALL && this.walls[y >> 1] && !(self?.side === 1 && (y >> 1) === GATE)) return true;
    if (this.obstacles.has(y * CW + x)) return true;
    const u = this.unitAt(x, y);
    return !!u && u !== self;
  }

  has(u: CUnit, effect: string) {
    return u.effects.some((e) => e.id === effect);
  }

  private eff(u: CUnit, effect: string) {
    return u.effects.find((e) => e.id === effect)?.power ?? 0;
  }

  initOf(u: CUnit) {
    return u.def.initiative * (this.has(u, 'haste') ? 1.3 : 1) * (this.has(u, 'slow') ? 0.7 : 1);
  }

  isFlyer(u: CUnit) {
    return u.def.abilities.includes('flyer');
  }

  /** Tiles the unit can move to this turn, keyed by tile index. */
  reach(u: CUnit): Map<number, { cost: number; prev: number }> {
    const out = new Map<number, { cost: number; prev: number }>();
    const start = u.y * CW + u.x;
    const sp = u.def.speed + 1e-6;
    if (this.isFlyer(u)) {
      for (let y = 0; y < CH; y++) {
        for (let x = 0; x < CW; x++) {
          if (!this.fits(x, y, u)) continue;
          const dx = Math.abs(x - u.x), dy = Math.abs(y - u.y);
          const d = Math.max(dx, dy) + 0.5 * Math.min(dx, dy);
          if (d > 0 && d <= sp) out.set(y * CW + x, { cost: d, prev: start });
        }
      }
      return out;
    }
    const cost = new Float32Array(CW * CH).fill(Infinity);
    const prev = new Int32Array(CW * CH).fill(-1);
    const heap = new MinHeap();
    cost[start] = 0;
    heap.push(start, 0);
    while (heap.size) {
      const c = heap.pop();
      const cx = c % CW, cy = (c / CW) | 0;
      for (const [dx, dy] of DIRS8) {
        const nx = cx + dx, ny = cy + dy;
        if (!this.fits(nx, ny, u)) continue;
        const moat = this.fort >= 2 && !u.side && dx > 0 && nx + u.size === WALL && (ny < 4 || ny + u.size > 6);
        const nc = cost[c] + (dx && dy ? 1.5 : 1) + (moat ? 2 : 0);
        if (nc > sp) continue;
        const ni = ny * CW + nx;
        if (nc < cost[ni]) {
          cost[ni] = nc;
          prev[ni] = c;
          heap.push(ni, nc);
        }
      }
    }
    for (let i = 0; i < CW * CH; i++) {
      if (i !== start && cost[i] < Infinity) out.set(i, { cost: cost[i], prev: prev[i] });
    }
    return out;
  }

  pathTo(u: CUnit, x: number, y: number, reach: Map<number, { cost: number; prev: number }>) {
    if (this.isFlyer(u)) return [{ x, y }];
    const start = u.y * CW + u.x;
    const out: { x: number; y: number }[] = [];
    for (let i = y * CW + x; i !== start && i >= 0; i = reach.get(i)?.prev ?? -1) {
      out.push({ x: i % CW, y: (i / CW) | 0 });
    }
    return out.reverse();
  }

  /** Tiles from which the unit can hit the target in melee this turn. */
  attackSpots(u: CUnit, t: CUnit, reach: Map<number, { cost: number; prev: number }>) {
    const out: { x: number; y: number; cost: number }[] = [];
    for (let y = t.y - u.size; y <= t.y + t.size; y++) {
      for (let x = t.x - u.size; x <= t.x + t.size; x++) {
        if (x < 0 || y < 0 || x + u.size > CW || y + u.size > CH) continue;
        if (x === u.x && y === u.y) out.push({x,y,cost:0});
        else {
          const r = reach.get(y * CW + x);
          if (r) out.push({x,y,cost:r.cost});
        }
      }
    }
    return out;
  }

  canShoot(u: CUnit) {
    if (u.shots <= 0) return false;
    return !this.units.some(
      (e) => !e.dead && e.side !== u.side && touches(e,u),
    );
  }

  longRange(a: CUnit, t: CUnit) {
    return !a.def.abilities.includes('trueAim') && Math.hypot(...gaps(a, t)) > 6;
  }

  canRetaliate(attacker: CUnit, target: CUnit) {
    return !target.dead && !attacker.def.abilities.includes('noRetaliation') &&
      (!target.retaliated || target.def.abilities.includes('unlimitedRetaliation'));
  }

  attackValue(u: CUnit) {
    const h = this.heroes[u.side];
    return u.def.attack + (h ? heroStat(h, 'atk') : 0);
  }

  defenseValue(u: CUnit) {
    const h = this.heroes[u.side];
    const base = u.def.defense + (h ? heroStat(h, 'def') : 0) + this.eff(u, 'stoneskin');
    return u.defending ? base * 1.3 : base;
  }

  areaTargets(x: number, y: number) {
    return this.units.filter(u => !u.dead && touches(u, {x,y}));
  }

  // Use the same footprint for targeting, tactical highlights, AI and actual hits.
  blastCells(s: SpellDef, x: number, y: number) {
    const cells: number[] = [];
    if (s.id === 'fault') {
      for (let j=Math.max(0,y-2); j<=Math.min(CH-1,y+2); j++) cells.push(j*CW+x);
      return cells;
    }
    const safe = s.id === 'sunburst' ? this.unitAt(x, y) : undefined;
    const r = s.id === 'sunburst' ? 2 : 1;
    for (let j = Math.max(0, y-r); j <= Math.min(CH-1, y+r); j++) {
      for (let i = Math.max(0, x-r); i <= Math.min(CW-1, x+r); i++) {
        if (r === 2 && (Math.abs(x-i)+Math.abs(y-j) > r || (i === x && j === y) ||
          (safe && this.unitAt(i,j) === safe))) continue;
        cells.push(j*CW+i);
      }
    }
    return cells;
  }

  spellHits(side: number, s: SpellDef, x: number, y: number) {
    const first = this.unitAt(x, y);
    const targets: CUnit[] = [];
    if (s.kind === 'area') {
      for (const cell of this.blastCells(s, x, y)) {
        const u = this.unitAt(cell % CW, Math.floor(cell / CW));
        if (u && !targets.includes(u)) targets.push(u);
      }
    } else if (s.kind === 'damage' && first && first.side !== side) {
      targets.push(first);
      while (s.id === 'chain' && targets.length < 4) {
        const last = targets[targets.length - 1];
        let nearest: CUnit | undefined;
        let best = 4;
        for (const u of this.units) {
          if (u.dead || u.side === side || targets.includes(u)) continue;
          const d = Math.hypot(...gaps(last, u));
          if (d < best || (d === best && (!nearest || u.uid < nearest.uid))) {
            nearest = u;
            best = d;
          }
        }
        if (!nearest) break;
        targets.push(nearest);
      }
    }
    return targets.map((target, i) => ({
      target, damage: s.id === 'chain' ? Math.round(this.spellPower(side,s,target) * 7**i / 10**i)
        : this.spellPower(side,s,target),
    }));
  }

  breathTarget(a: CUnit, t: CUnit, x: number, y: number) {
    if (!a.def.abilities.includes('breath')) return;
    const beyond = (p:number, q:number) => p + a.size <= q ? q + t.size : p >= q + t.size ? q - 1 : Math.max(p,q);
    const v = this.unitAt(beyond(x,t.x), beyond(y,t.y));
    return v === a ? undefined : v;
  }

  runeAt(x: number, y: number, size = 1) {
    for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
      const index = (y + dy) * CW + x + dx;
      const kind = this.runes.get(index);
      if (kind) return { index, kind };
    }
  }

  springAt(u: CUnit, x: number, y: number) {
    const rune = this.runeAt(x, y, u.size);
    if (rune?.kind !== 'spring' || (x === u.x && y === u.y)) return;
    const heal = this.healing(u, Math.ceil(u.start * u.def.hp * SPRING / 100), true);
    if (heal.amount) return { ...heal, index: rune.index };
  }

  private arrive(u: CUnit, x: number, y: number, ev: CEvent[]) {
    const heal = this.springAt(u, x, y);
    u.x = x;
    u.y = y;
    if (!heal) return;
    this.runes.delete(heal.index);
    u.hp = heal.hp;
    u.count = heal.left;
    ev.push({ t: 'heal', uid: u.uid, amount: heal.amount, left: heal.left, raised: heal.raised, spring: heal.index });
    ev.push({ t: 'log', text: `Spring restores ${heal.amount} HP to ${unitName(u)}.` });
  }

  flankingAlly(a: CUnit, t: CUnit, x = a.x, y = a.y) {
    if (a.side === t.side || !touches(t, { x, y, size: a.size })) return;
    // Use the edges of both footprints. An obtuse angle counts, a right angle doesn't.
    const dir = (p: number, size: number, q: number) => p + size <= q ? -1 : p >= q + t.size ? 1 : 0;
    const dx = dir(x, a.size, t.x), dy = dir(y, a.size, t.y);
    return this.units.find(b => !b.dead && b.side === a.side && b.uid !== a.uid && touches(t, b)
      && dx * dir(b.x, b.size, t.x) + dy * dir(b.y, b.size, t.y) < 0);
  }

  private volleySize(u: CUnit) {
    return u.shots >= 2 && u.def.abilities.includes('doubleShot') ? 2 : 1;
  }

  /** Walk the ray through the target's centre to the board edge. At a grid
   * corner, advance both axes so a glancing touch doesn't hit either neighbour. */
  piercingLine(a: CUnit, t: CUnit) {
    if (!a.def.abilities.includes('piercingShot')) return;
    const ox = a.x + a.size / 2, oy = a.y + a.size / 2;
    const dx = t.x + t.size / 2 - ox, dy = t.y + t.size / 2 - oy;
    if (!dx && !dy) return;
    const cells: number[] = [];
    const hits = new Map<CUnit, { enter: number; exit: number }>();
    let enter = 0;
    for (let x = Math.floor(ox), y = Math.floor(oy); x >= 0 && x < CW && y >= 0 && y < CH;) {
      const tx = dx ? (x + Number(dx > 0) - ox) / dx : Infinity;
      const ty = dy ? (y + Number(dy > 0) - oy) / dy : Infinity;
      const exit = Math.min(tx, ty);
      const unit = this.unitAt(x, y);
      if (unit !== a) cells.push(y * CW + x);
      if (unit && unit.side !== a.side) {
        hits.set(unit, { enter: hits.get(unit)?.enter ?? enter, exit });
      }
      if (tx <= ty) x += Math.sign(dx);
      if (ty <= tx) y += Math.sign(dy);
      enter = exit;
    }
    const endX = ox + enter * dx, endY = oy + enter * dy;
    const targets = Array.from(hits, ([unit, span]) => ({
      unit, bolt: { endX, endY, fraction: (span.enter + span.exit) / (2 * enter) },
    }));
    return { cells, targets };
  }

  /** Opening melee blow or ranged volley, without rolling luck or modifying the battle. */
  forecast(u: CUnit, t: CUnit, approach?: { x: number; y: number; cost: number }) {
    const heal = approach && this.springAt(u, approach.x, approach.y);
    const a = approach ? { ...u, x: approach.x, y: approach.y, count: heal?.left ?? u.count, hp: heal?.hp ?? u.hp } : u;
    const ally = approach && this.flankingAlly(a, t);
    const options = { ranged: !approach, moved: approach?.cost, flank: !!ally };
    const perHit = Math.round(this.damage(a, t, options, 'avg'));
    const shots = approach ? 0 : this.volleySize(a);
    const damage = shots === 2 && perHit < unitHp(t) ? perHit * 2 : perHit;
    const defender = { ...t };
    this.hurt(defender, damage);
    const counter = approach && this.canRetaliate(a, defender) ? Math.round(this.damage(defender, a, {}, 'avg')) : 0;
    const losses = this.hurt({ ...a }, counter);
    return { a, ally, options, heal, damage, counter, losses, shots };
  }

  damage(a: CUnit, t: CUnit, o: StrikeOptions, mode: 'roll' | 'avg' | 'min' | 'max'): number {
    const ah = this.heroes[a.side], th = this.heroes[t.side];
    const traits = a.def.abilities;
    const A = this.attackValue(a), D = this.defenseValue(t) * (traits.includes('piercing') ? 0.65 : 1);
    const { minDmg, maxDmg } = a.def;
    const per = this.has(a, 'bless') ? maxDmg
      : this.has(a, 'curse') ? minDmg
      : mode === 'roll' ? minDmg + rnd(this.rng) * (maxDmg - minDmg)
      : mode === 'min' ? minDmg : mode === 'max' ? maxDmg
      : (minDmg + maxDmg) / 2;
    let dmg = per * a.count * (A >= D ? 1 + 0.05 * (A - D) : 1 / (1 + 0.05 * (D - A)));
    if (traits.includes('fury') && unitHp(a)*2 < a.start*a.def.hp) dmg *= 1.25;
    if (traits.includes('giantSlayer') && t.size === 2) dmg *= 1.2;
    if (traits.includes('rend') && unitHp(t) < t.start*t.def.hp) dmg *= 1.25;
    if (!o.ranged && t.def.abilities.includes('steadfast')) dmg *= 0.85;
    if (o.ranged) {
      if (this.runeAt(t.x, t.y, t.size)?.kind === 'ward') dmg *= 1 - WARD / 100;
      if (this.longRange(a, t)) dmg *= 0.5;
      // Stone battlements shelter defenders until their section falls.
      if (this.fort && !a.side && a.x + a.size <= WALL && t.x > WALL && this.walls[t.y >> 1]) dmg *= 0.7;
      if (t.def.abilities.includes('largeShield')) dmg *= 0.5;
      if (ah) dmg *= 1 + 0.12 * (ah.skills.archery ?? 0);
    } else {
      if (a.def.shots > 0 && !a.def.abilities.includes('noMeleePenalty')) dmg *= 0.5;
      if (ah) dmg *= 1 + 0.1 * (ah.skills.offense ?? 0);
      if (o.moved && a.def.abilities.includes('jousting')) dmg *= 1 + 0.05 * o.moved;
      if (o.flank) dmg *= 1 + FLANK / 100;
      if (this.runeAt(a.x, a.y, a.size)?.kind === 'blade') dmg *= 1 + BLADE / 100;
    }
    if (th) dmg *= 1 - 0.08 * (th.skills.defense ?? 0);
    return Math.max(1, dmg);
  }

  heroDamage(side: number) {
    const h = this.heroes[side]!;
    return Math.round((15 + 5 * h.level) * (1 + 0.1 * heroStat(h, 'atk')));
  }

  spellPower(side: number, s: SpellDef, t?: CUnit) {
    const h = this.heroes[side]!;
    return spellValue(s, heroStat(h, 'sp'), h.skills, t?.def.abilities.includes('magicResist'));
  }

  validTarget(side: number, s: SpellDef, x: number, y: number): boolean {
    if (s.kind === 'travel') return false;
    if (x < 0 || y < 0 || x >= CW || y >= CH) return false;
    if (s.kind === 'area') return this.spellHits(side,s,x,y).length > 0;
    const u = this.unitAt(x, y);
    if (!u) return false;
    if (s.kind === 'damage' || s.kind === 'debuff') return u.side !== side;
    if (s.kind === 'heal') return this.spellHealing(side,s,u).length>0;
    return u.side === side;
  }

  // ---------- turn order ----------

  private participants() {
    const list: Initiative[] = [];
    for (const u of this.units) {
      if (!u.dead) list.push({ actor: { kind: 'unit', unit: u }, init: this.initOf(u), atb: u.atb });
    }
    for (let s = 0; s < 2; s++) {
      if (this.heroes[s] && this.fled !== s) {
        list.push({ actor: { kind: 'hero', side: s }, init: HERO_INIT, atb: this.heroAtb[s] });
      }
    }
    return list;
  }

  /** Both the live battle and preview advance this same round scheduler. */
  private static step(list: Initiative[], round: Round) {
    if (round.bonus !== undefined) {
      const best = list.find(p => actorKey(p.actor) === round.bonus);
      round.bonus = undefined;
      if (best) return { best, elapsed: 0, bonus: true };
    }
    let ready = list.filter(p => !round.acted.has(actorKey(p.actor)));
    if (!ready.length) {
      // Waiting moves an activation to the tail without advancing the siege clock.
      while (round.waiting.length) {
        const key = round.waiting.shift();
        const best = list.find(p => actorKey(p.actor) === key);
        if (best) return { best, elapsed: 0, bonus: false };
      }
      round.acted.clear();
      round.number++;
      ready = list;
    }
    let best = ready[0], bestT = Infinity;
    for (const p of ready) {
      const t = Math.max(0, 1 - p.atb) / p.init;
      if (t < bestT - 1e-9 || (Math.abs(t - bestT) <= 1e-9 && p.init > best.init)) {
        best = p;
        bestT = t;
      }
    }
    for (const p of list) p.atb = Math.min(1, p.atb + bestT * p.init);
    best.atb = 1;
    round.acted.add(actorKey(best.actor));
    return { best, elapsed: bestT, bonus: false };
  }

  hasTower(section: number) {
    return !!this.walls[section] && ((this.fort >= 2 && section === 0) || (this.fort === 3 && section === 4));
  }

  // Siege engines act on the same clock as a base-initiative hero.
  private siegeVolley(ev: CEvent[]) {
    const section = [this.siegeTarget,GATE,1,3,0,4].find(i => this.walls[i]);
    if (section === undefined) return;
    const name = this.hasTower(section) ? 'Tower' : section===GATE ? 'Gate' : 'Wall';
    const remaining = --this.walls[section], broken = remaining===0;
    ev.push({t:'bombard',section,broken,remaining});
    ev.push({t:'log',text:name + (broken ? ' breached!' : ' · '+remaining+'/'+this.wallCapacity[section])});
    if (broken) this.siegeTarget = [GATE,1,3,0,4].find(i => this.walls[i]) ?? -1;
    for (const tower of [0,4]) {
      if (!this.hasTower(tower)) continue;
      const target = this.units.filter(u => !u.dead && !u.side).sort((a,b) => b.x - a.x)[0];
      if (!target) break;
      const dmg = 12 + this.fort * 3;
      const killed = this.hurt(target,dmg);
      ev.push({t:'tower',section:tower,uid:target.uid,dmg,killed,left:target.count,dead:target.dead});
      ev.push({t:'log',text:`Tower hits ${target.def.plural} for ${hitSummary(dmg, killed)}`});
    }
  }

  /** Advances the initiative bar and returns whoever acts next (null when the battle is over). */
  next(ev: CEvent[]): Actor | null {
    for (let guard = 0; guard < 500; guard++) {
      if (this.checkOver()) return null;
      const list = this.participants();
      const { best, elapsed, bonus } = Combat.step(list, this.round);
      this.bonusActive = bonus;
      for (const p of list) {
        if (p.actor.kind === 'unit') p.actor.unit.atb = p.atb;
        else this.heroAtb[p.actor.side] = p.atb;
      }
      this.siegeTime += elapsed * HERO_INIT;
      if (this.setup.town && this.siegeTime >= 1) {
        this.siegeTime -= 1;
        this.siegeVolley(ev);
        if (this.checkOver()) return null;
        if (best.actor.kind === 'unit' && best.actor.unit.dead) continue;
      }
      if (best.actor.kind === 'hero') return best.actor;
      const u = best.actor.unit;
      if (u.waited || bonus) return best.actor;
      u.defending = false;
      u.retaliated = false;
      for (const e of u.effects) e.turns--;
      for (const e of u.effects.filter((x) => x.turns < 0)) ev.push({ t: 'buff', uid: u.uid, effect: e.id, on: false });
      u.effects = u.effects.filter((x) => x.turns >= 0);
      if (u.morale < 0 && rnd(this.rng) < 0.1 * -u.morale) {
        u.atb = 0.5;
        ev.push({ t: 'morale', uid: u.uid, good: false });
        ev.push({ t: 'log', text: `${unitName(u)} falter with low morale.` });
        continue;
      }
      return best.actor;
    }
    return null;
  }

  /** Upcoming actors for the initiative bar. */
  preview(n: number, current?: Actor | null): Actor[] {
    const list = this.participants();
    const out: Actor[] = [];
    const round = { ...this.round, acted: new Set(this.round.acted), waiting: [...this.round.waiting] };
    if (current) {
      const key = actorKey(current);
      round.acted.add(key);
      const cur = list.find(p => actorKey(p.actor) === key);
      if (cur) cur.atb = 0;
    }
    if (!list.length) return out;
    for (let k = 0; k < n; k++) {
      const { best: b } = Combat.step(list, round);
      b.atb = 0;
      out.push(b.actor);
    }
    return out;
  }

  // ---------- actions ----------

  private hurt(t: CUnit, dmg: number): number {
    const before = t.count;
    const total = unitHp(t) - dmg;
    if (total <= 0) {
      t.count = 0;
      t.hp = 0;
      t.dead = true;
      t.effects = [];
    } else {
      t.count = Math.ceil(total / t.def.hp);
      t.hp = total - (t.count - 1) * t.def.hp;
    }
    return before - t.count;
  }

  private strike(a: CUnit, t: CUnit, ev: CEvent[], o: StrikeOptions, bolt?: BoltImpact) {
    let dmg = this.damage(a, t, o, 'roll');
    let lucky = false;
    if (a.luck > 0 && rnd(this.rng) < 0.1 * a.luck) {
      dmg *= 2;
      lucky = true;
    }
    dmg = Math.round(dmg);
    const verb = o.retaliation ? 'retaliate against' : o.ranged ? 'shoot' : 'strike';
    const who = unitName(a), whom = unitName(t);
    const killed = this.hurt(t, dmg);
    ev.push({
      t: 'strike', from: a.uid, uid: t.uid, dmg, killed, left: t.count, dead: t.dead,
      ranged: !!o.ranged, lucky, retaliation: !!o.retaliation, bolt,
    });
    ev.push({ t: 'log', text: `${bolt ? 'Piercing Shot · ' : o.flank ? 'Flank! ' : ''}${who} ${verb} ${whom} for ${hitSummary(dmg, killed)}` });
  }

  private finish(u: CUnit, ev: CEvent[]) {
    u.waited = false;
    u.atb = 0;
    if (!this.checkOver() && !this.bonusActive && !u.dead && u.morale > 0 && rnd(this.rng) < 0.1 * u.morale) {
      this.round.bonus = u.uid;
      ev.push({ t: 'morale', uid: u.uid, good: true });
      ev.push({ t: 'log', text: `${unitName(u)} gain an immediate action from high morale!` });
    }
    this.bonusActive = false;
  }

  move(u: CUnit, x: number, y: number): CEvent[] {
    const ev: CEvent[] = [];
    const reach = this.reach(u);
    if (this.fits(x,y,u) && reach.has(y * CW + x)) {
      ev.push({ t: 'move', uid: u.uid, path: this.pathTo(u, x, y, reach), fly: this.isFlyer(u) });
      this.arrive(u, x, y, ev);
    }
    this.finish(u, ev);
    return ev;
  }

  attack(u: CUnit, t: CUnit, fx: number, fy: number): CEvent[] {
    const ev: CEvent[] = [];
    if (!this.fits(fx,fy,u) || !touches(t,{x:fx,y:fy,size:u.size}) || t.dead || t.side === u.side) return [];
    let moved = 0;
    if (fx !== u.x || fy !== u.y) {
      const reach = this.reach(u);
      const r = reach.get(fy * CW + fx);
      if (!r) return this.defend(u);
      moved = r.cost;
      ev.push({ t: 'move', uid: u.uid, path: this.pathTo(u, fx, fy, reach), fly: this.isFlyer(u) });
      this.arrive(u, fx, fy, ev);
    }
    const flank = !!this.flankingAlly(u, t);
    if (flank) ev.push({ t: 'note', uid: u.uid, text: `Flank +${FLANK}%` });
    this.strike(u, t, ev, { moved, flank });
    const secondary = this.breathTarget(u, t, u.x, u.y);
    if (secondary) this.strike(u, secondary, ev, {});
    if (this.canRetaliate(u,t)) {
      t.retaliated = true;
      this.strike(t, u, ev, { retaliation: true });
    }
    if (!u.dead && !t.dead && u.def.abilities.includes('doubleStrike')) this.strike(u, t, ev, { flank: !!this.flankingAlly(u, t) });
    this.finish(u, ev);
    return ev;
  }

  shoot(u: CUnit, t: CUnit): CEvent[] {
    const ev: CEvent[] = [];
    if (!this.canShoot(u) || u.side === t.side || t.dead) return [];
    const shots = this.volleySize(u);
    const line = this.piercingLine(u, t);
    for (let i = 0; i < shots && !t.dead; i++) {
      u.shots--;
      if (line) {
        for (const { unit, bolt } of line.targets) this.strike(u, unit, ev, { ranged: true }, bolt);
      } else this.strike(u, t, ev, { ranged: true });
    }
    this.finish(u, ev);
    return ev;
  }

  gracePower(u: CUnit): number {
    if (this.over || u.dead || !u.def.abilities.includes('divineGrace') || this.graceUsed.has(u) ||
        !this.units.includes(u)) return 0;
    return u.count * SERAPH_HEAL_HP;
  }

  /** A fallen stack may have lost its old footprint. Never raise it across a siege wall. */
  private revivalSpot(t: CUnit) {
    if (this.fits(t.x, t.y, t)) return { x: t.x, y: t.y };
    let best, distance = Infinity;
    for (let y = 0; y <= CH - t.size; y++) {
      for (let x = 0; x <= CW - t.size; x++) {
        if (this.setup.town && (x < WALL) !== (t.x < WALL)) continue;
        const d = (x - t.x) ** 2 + (y - t.y) ** 2;
        if (d < distance && this.fits(x, y, t)) {
          best = { x, y };
          distance = d;
        }
      }
    }
    return best;
  }

  private healing(t: CUnit, power: number, revive: boolean) {
    const hp = unitHp(t);
    const total = Math.min((revive ? t.start : t.count) * t.def.hp, hp + power);
    const left = Math.ceil(total / t.def.hp);
    return { amount: total - hp, left, raised: left - t.count, hp: total - (left - 1) * t.def.hp };
  }

  spellHealing(side:number, s:SpellDef, anchor:CUnit) {
    if (s.kind!=='heal' || anchor.dead || anchor.side!==side) return [];
    const power=this.spellPower(side,s);
    const allies=s.id==='tide' ? this.units.filter(u=>!u.dead && u.side===side && touches(anchor,u)) : [anchor];
    return allies.map(target=>({target,...this.healing(target,power,!!s.revive)})).filter(r=>r.amount>0);
  }

  gracePreview(u: CUnit, t: CUnit) {
    const power = this.gracePower(u);
    if (!power || t.side !== u.side || !this.units.includes(t)) return;
    const heal = this.healing(t, power, true);
    if (!heal.amount) return;
    const spot = t.dead ? this.revivalSpot(t) : { x: t.x, y: t.y };
    if (spot) return { ...heal, ...spot };
  }

  divineGrace(u: CUnit, t: CUnit): CEvent[] {
    const heal = this.gracePreview(u, t);
    if (!heal) return [];
    this.graceUsed.add(u);
    const { x, y, hp, ...result } = heal;
    if (t.dead) {
      t.dead = t.defending = t.retaliated = t.waited = false;
      t.atb = 0;
      this.round.waiting = this.round.waiting.filter((id) => id !== t.uid);
      t.x = x;
      t.y = y;
    }
    t.hp = hp;
    t.count = result.left;
    const ev: CEvent[] = [
      { t: 'heal', uid: t.uid, from: u.uid, ...result },
      { t: 'log', text: `Divine Grace restores ${result.amount} HP to ${unitName(t)}${result.raised ? `, ${result.raised} raised` : ''}.` },
    ];
    this.finish(u, ev);
    return ev;
  }

  canWait(a: Actor) {
    return !this.bonusActive && (a.kind === 'unit' ? !a.unit.dead && !a.unit.waited : !this.heroWaited[a.side]);
  }

  wait(u: CUnit): CEvent[] {
    if (!this.canWait({kind:'unit', unit:u})) return [];
    u.waited = true;
    this.round.acted.add(u.uid);
    this.round.waiting.push(u.uid);
    return [{ t: 'note', uid: u.uid, text: 'Wait' }];
  }

  defend(u: CUnit): CEvent[] {
    const ev: CEvent[] = [{ t: 'note', uid: u.uid, text: 'Defend' }];
    u.defending = true;
    this.finish(u, ev);
    return ev;
  }

  heroWait(side: number): CEvent[] {
    const actor: Actor = {kind:'hero', side};
    if (!this.canWait(actor)) return [];
    this.heroWaited[side] = true;
    this.round.acted.add(actorKey(actor));
    this.round.waiting.push(actorKey(actor));
    return [];
  }

  heroAttack(side: number, t: CUnit): CEvent[] {
    const ev: CEvent[] = [];
    const dmg = this.heroDamage(side);
    const whom = unitName(t);
    const killed = this.hurt(t, dmg);
    ev.push({ t: 'heroStrike', side, uid: t.uid, dmg, killed, left: t.count, dead: t.dead });
    ev.push({ t: 'log', text: `${this.heroes[side]!.name} strikes ${whom} for ${hitSummary(dmg, killed)}` });
    this.heroWaited[side] = false;
    this.heroAtb[side] = 0;
    this.checkOver();
    return ev;
  }

  cast(side: number, spellId: string, x: number, y: number): CEvent[] {
    const h = this.heroes[side]!;
    const s = SPELLS[spellId];
    const ev: CEvent[] = [];
    if (h.mana < s.mana || !this.validTarget(side, s, x, y)) return ev;
    h.mana -= s.mana;
    this.heroWaited[side] = false;
    this.heroAtb[side] = 0;
    const hits: Hit[] = [];
    ev.push({ t: 'spell', side, spell: s.id, x, y, hits });
    ev.push({ t: 'log', text: `${h.name} casts ${s.name}.` });
    const zap = (t: CUnit, dmg: number) => {
      const whom = unitName(t);
      const killed = this.hurt(t, dmg);
      hits.push({ uid: t.uid, dmg, killed, left: t.count, dead: t.dead });
      ev.push({ t: 'log', text: `${s.name} hits ${whom} for ${hitSummary(dmg, killed)}` });
    };
    const target = this.unitAt(x, y);
    if (s.kind === 'damage' || s.kind === 'area') {
      for (const hit of this.spellHits(side, s, x, y)) zap(hit.target, hit.damage);
    } else if (s.kind === 'heal') {
      for (const {target:t,hp,...result} of this.spellHealing(side,s,target!)) {
        t.count = result.left;
        t.hp = hp;
        ev.push({ t: 'heal', uid: t.uid, ...result });
        ev.push({ t: 'log', text: `${unitName(t)} recover ${result.amount} HP · ${result.raised} raised.` });
      }
    } else if (s.effect) {
      const t = target!;
      const sp = heroStat(h, 'sp');
      t.effects = t.effects.filter((e) => e.id !== s.effect && e.id !== OPPOSITE[s.effect!]);
      t.effects.push({ id: s.effect, turns: this.spellPower(side, s), power: s.effect === 'stoneskin' ? stoneDefense(s, sp, h.skills) : 1 });
      ev.push({ t: 'buff', uid: t.uid, effect: s.effect, on: true });
      ev.push({ t: 'log', text: `${unitName(t)} are affected by ${EFFECT_NAMES[s.effect]}.` });
    }
    this.checkOver();
    return ev;
  }

  flee(side: number) {
    if (this.over || !this.heroes[side]) return false;
    this.over = true;
    this.winner = 1 - side;
    this.fled = side;
    return true;
  }

  /** Half the recruitment gold of the surviving stacks, rounded up once. */
  surrenderCost(side: number) {
    const value = this.units.reduce((sum, u) =>
      u.side === side && !u.dead ? sum + u.count * (u.def.cost.gold ?? 0) : sum, 0);
    return Math.max(1, Math.ceil(value / 2));
  }

  surrender(side: number) {
    const team = side === 0 ? this.setup.att : this.setup.def;
    const gold = this.surrenderCost(side);
    if (this.over || !this.heroes[side] || (team.gold ?? 0) < gold || team.lastStand) return false;
    this.over = true;
    this.winner = 1 - side;
    this.surrenderGold = gold;
    return true;
  }

  checkOver(): boolean {
    if (this.over) return true;
    const a = this.units.some((u) => !u.dead && u.side === 0);
    const d = this.units.some((u) => !u.dead && u.side === 1);
    if (a && d) return false;
    this.over = true;
    this.winner = a ? 0 : 1;
    return true;
  }

  result(): BattleResult {
    const armies: [Army, Army] = [emptyArmy(), emptyArmy()];
    const losses: [Record<string, number>, Record<string, number>] = [{}, {}];
    const lost = [0, 0];
    for (const u of this.units) {
      const gone = this.fled === u.side ? u.start : u.start - u.count;
      if (this.fled !== u.side && u.count > 0) armies[u.side][u.slot] = { id: u.def.id, n: u.count };
      if (gone > 0) losses[u.side][u.def.id] = (losses[u.side][u.def.id] ?? 0) + gone;
      lost[u.side] += Math.max(0, u.start - u.count) * u.def.power;
    }
    // Experience is half the army power destroyed.
    return {
      winner: this.winner, armies, losses,
      xp: [Math.round(lost[1] / 2), Math.round(lost[0] / 2)], fled: this.fled,
      surrenderGold: this.surrenderGold,
    };
  }
}
