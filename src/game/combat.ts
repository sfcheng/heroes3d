import { MinHeap, rnd, type Rng } from '../core/util';
import { CREATURES, type CreatureDef } from '../data/creatures';
import { EFFECT_NAMES, SPELLS, spellValue, type SpellDef } from '../data/spells';
import { emptyArmy, heroLuck, heroMorale, heroStat } from './rules';
import type { Army, Hero } from './types';

export const CW = 12;
export const CH = 10;

export interface BattleSide {
  hero: Hero | null;
  army: Army;
  owner: number;
  name: string;
}

export interface BattleSetup {
  att: BattleSide;
  def: BattleSide;
  terrain: number;
  town: boolean;
}

export interface BattleResult {
  winner: number;
  armies: [Army, Army];
  losses: [Record<string, number>, Record<string, number>];
  xp: [number, number];
  /** Side that retreated, or -1. */
  fled: number;
}

export interface Effect {
  id: string;
  turns: number;
  power: number;
}

export interface CUnit {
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

export interface Hit {
  uid: number;
  dmg: number;
  killed: number;
  left: number;
  dead: boolean;
}

export type CEvent =
  | { t: 'move'; uid: number; path: { x: number; y: number }[]; fly: boolean }
  | ({ t: 'strike'; from: number; ranged: boolean; lucky: boolean; retaliation: boolean } & Hit)
  | ({ t: 'heroStrike'; side: number } & Hit)
  | { t: 'spell'; side: number; spell: string; x: number; y: number; hits: Hit[] }
  | { t: 'buff'; uid: number; effect: string; on: boolean }
  | { t: 'heal'; uid: number; amount: number; left: number }
  | { t: 'morale'; uid: number; good: boolean }
  | { t: 'note'; uid: number; text: string }
  | { t: 'log'; text: string };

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
  obstacles = new Set<number>();
  over = false;
  winner = -1;
  fled = -1;

  constructor(setup: BattleSetup, rng: Rng) {
    this.setup = setup;
    this.rng = rng;
    this.heroes = [setup.att.hero, setup.def.hero];
    [setup.att, setup.def].forEach((sd, side) => {
      const stacks = sd.army.map((s, slot) => ({ s, slot })).filter((e) => e.s && e.s.n > 0);
      stacks.forEach((e, i) => {
        const def = CREATURES[e.s!.id];
        this.units.push({
          uid: this.units.length,
          side,
          slot: e.slot,
          def,
          count: e.s!.n,
          start: e.s!.n,
          hp: def.hp,
          x: side === 0 ? 0 : CW - 1,
          y: stacks.length === 1 ? 4 : Math.round((i * (CH - 1)) / (stacks.length - 1)),
          atb: rnd(rng) * 0.25,
          shots: def.shots,
          retaliated: false,
          defending: false,
          effects: [],
          dead: false,
          morale: sd.hero ? heroMorale(sd.hero) : 0,
          luck: sd.hero ? heroLuck(sd.hero) : 0,
        });
      });
      this.heroAtb[side] = rnd(rng) * 0.25;
    });
    if (!setup.town) {
      const n = Math.floor(rnd(rng) * 4);
      for (let k = 0; k < n; k++) {
        this.obstacles.add((1 + Math.floor(rnd(rng) * (CH - 2))) * CW + 3 + Math.floor(rnd(rng) * (CW - 6)));
      }
    }
    this.checkOver();
  }

  // ---------- queries ----------

  unitAt(x: number, y: number): CUnit | undefined {
    return this.units.find((u) => !u.dead && u.x === x && u.y === y);
  }

  blocked(x: number, y: number, self?: CUnit): boolean {
    if (x < 0 || y < 0 || x >= CW || y >= CH) return true;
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
          if (this.blocked(x, y, u)) continue;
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
        if (this.blocked(nx, ny, u)) continue;
        const nc = cost[c] + (dx && dy ? 1.5 : 1);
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
    for (const [dx, dy] of DIRS8) {
      const x = t.x + dx, y = t.y + dy;
      if (x === u.x && y === u.y) out.push({ x, y, cost: 0 });
      else {
        const r = reach.get(y * CW + x);
        if (r && x >= 0 && y >= 0 && x < CW && y < CH) out.push({ x, y, cost: r.cost });
      }
    }
    return out;
  }

  canShoot(u: CUnit) {
    if (u.shots <= 0) return false;
    return !this.units.some(
      (e) => !e.dead && e.side !== u.side && Math.abs(e.x - u.x) <= 1 && Math.abs(e.y - u.y) <= 1,
    );
  }

  damage(a: CUnit, t: CUnit, o: { ranged?: boolean; moved?: number }, mode: 'roll' | 'avg'): number {
    const ah = this.heroes[a.side], th = this.heroes[t.side];
    const A = a.def.attack + (ah ? heroStat(ah, 'atk') : 0);
    let D = t.def.defense + (th ? heroStat(th, 'def') : 0) + this.eff(t, 'stoneskin');
    if (t.defending) D *= 1.3;
    const { minDmg, maxDmg } = a.def;
    const per = this.has(a, 'bless') ? maxDmg
      : this.has(a, 'curse') ? minDmg
      : mode === 'roll' ? minDmg + rnd(this.rng) * (maxDmg - minDmg)
      : (minDmg + maxDmg) / 2;
    let dmg = per * a.count * (A >= D ? 1 + 0.05 * (A - D) : 1 / (1 + 0.05 * (D - A)));
    if (o.ranged) {
      if (Math.hypot(a.x - t.x, a.y - t.y) > 6) dmg *= 0.5;
      if (t.def.abilities.includes('largeShield')) dmg *= 0.5;
      if (ah) dmg *= 1 + 0.12 * (ah.skills.archery ?? 0);
    } else {
      if (a.def.shots > 0 && !a.def.abilities.includes('noMeleePenalty')) dmg *= 0.5;
      if (ah) dmg *= 1 + 0.1 * (ah.skills.offense ?? 0);
      if (o.moved && a.def.abilities.includes('jousting')) dmg *= 1 + 0.05 * o.moved;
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
    let v = spellValue(s, heroStat(h, 'sp'));
    if (s.kind === 'damage' || s.kind === 'area') {
      v *= 1 + 0.15 * (h.skills.sorcery ?? 0);
      if (t && t.def.abilities.includes('magicResist')) v *= 0.5;
    }
    return Math.round(v);
  }

  validTarget(side: number, s: SpellDef, x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= CW || y >= CH) return false;
    if (s.kind === 'area') return true;
    const u = this.unitAt(x, y);
    if (!u) return false;
    if (s.kind === 'damage' || s.kind === 'debuff') return u.side !== side;
    if (s.kind === 'heal') return u.side === side && unitHp(u) < (s.revive ? u.start : u.count) * u.def.hp;
    return u.side === side;
  }

  // ---------- turn order ----------

  private participants() {
    const list: { actor: Actor; init: number; atb: number }[] = [];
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

  private static step(list: { actor: Actor; init: number; atb: number }[]) {
    let best = list[0], bestT = Infinity;
    for (const p of list) {
      const t = Math.max(0, 1 - p.atb) / p.init;
      if (t < bestT - 1e-9 || (Math.abs(t - bestT) <= 1e-9 && p.init > best.init)) {
        best = p;
        bestT = t;
      }
    }
    for (const p of list) p.atb += bestT * p.init;
    best.atb = 1;
    return best;
  }

  /** Advances the initiative bar and returns whoever acts next (null when the battle is over). */
  next(ev: CEvent[]): Actor | null {
    for (let guard = 0; guard < 500; guard++) {
      if (this.checkOver()) return null;
      const list = this.participants();
      const best = Combat.step(list);
      for (const p of list) {
        if (p.actor.kind === 'unit') p.actor.unit.atb = p.atb;
        else this.heroAtb[p.actor.side] = p.atb;
      }
      if (best.actor.kind === 'hero') return best.actor;
      const u = best.actor.unit;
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
    if (current) {
      const cur = list.find((p) =>
        p.actor.kind === current.kind &&
        (p.actor.kind === 'unit' ? p.actor.unit === (current as { unit: CUnit }).unit : p.actor.side === (current as { side: number }).side));
      if (cur) cur.atb = 0;
    }
    if (!list.length) return out;
    for (let k = 0; k < n; k++) {
      const b = Combat.step(list);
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

  private strike(a: CUnit, t: CUnit, ev: CEvent[], o: { ranged?: boolean; moved?: number; retaliation?: boolean }) {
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
      ranged: !!o.ranged, lucky, retaliation: !!o.retaliation,
    });
    ev.push({ t: 'log', text: `${who} ${verb} ${whom} for ${dmg} damage${killed ? `, ${killed} perish` : ''}.` });
  }

  private finish(u: CUnit, ev: CEvent[]) {
    u.atb = 0;
    if (!u.dead && u.morale > 0 && rnd(this.rng) < 0.1 * u.morale) {
      u.atb = 0.5;
      ev.push({ t: 'morale', uid: u.uid, good: true });
      ev.push({ t: 'log', text: `${unitName(u)} are inspired by high morale!` });
    }
    this.checkOver();
  }

  move(u: CUnit, x: number, y: number): CEvent[] {
    const ev: CEvent[] = [];
    const reach = this.reach(u);
    if (reach.has(y * CW + x)) {
      ev.push({ t: 'move', uid: u.uid, path: this.pathTo(u, x, y, reach), fly: this.isFlyer(u) });
      u.x = x;
      u.y = y;
    }
    this.finish(u, ev);
    return ev;
  }

  attack(u: CUnit, t: CUnit, fx: number, fy: number): CEvent[] {
    const ev: CEvent[] = [];
    let moved = 0;
    if (fx !== u.x || fy !== u.y) {
      const reach = this.reach(u);
      const r = reach.get(fy * CW + fx);
      if (!r) return this.defend(u);
      moved = r.cost;
      ev.push({ t: 'move', uid: u.uid, path: this.pathTo(u, fx, fy, reach), fly: this.isFlyer(u) });
      u.x = fx;
      u.y = fy;
    }
    this.strike(u, t, ev, { moved });
    if (u.def.abilities.includes('breath')) {
      const v = this.unitAt(t.x + (t.x - u.x), t.y + (t.y - u.y));
      if (v && v !== u) this.strike(u, v, ev, {});
    }
    if (!t.dead && !u.def.abilities.includes('noRetaliation') &&
      (!t.retaliated || t.def.abilities.includes('unlimitedRetaliation'))) {
      t.retaliated = true;
      this.strike(t, u, ev, { retaliation: true });
    }
    if (!u.dead && !t.dead && u.def.abilities.includes('doubleStrike')) this.strike(u, t, ev, {});
    this.finish(u, ev);
    return ev;
  }

  shoot(u: CUnit, t: CUnit): CEvent[] {
    const ev: CEvent[] = [];
    u.shots--;
    this.strike(u, t, ev, { ranged: true });
    this.finish(u, ev);
    return ev;
  }

  wait(u: CUnit): CEvent[] {
    u.atb = 0.5;
    return [{ t: 'note', uid: u.uid, text: 'Wait' }];
  }

  defend(u: CUnit): CEvent[] {
    const ev: CEvent[] = [{ t: 'note', uid: u.uid, text: 'Defend' }];
    u.defending = true;
    this.finish(u, ev);
    return ev;
  }

  heroWait(side: number): CEvent[] {
    this.heroAtb[side] = 0.5;
    return [];
  }

  heroAttack(side: number, t: CUnit): CEvent[] {
    const ev: CEvent[] = [];
    const dmg = this.heroDamage(side);
    const whom = unitName(t);
    const killed = this.hurt(t, dmg);
    ev.push({ t: 'heroStrike', side, uid: t.uid, dmg, killed, left: t.count, dead: t.dead });
    ev.push({ t: 'log', text: `${this.heroes[side]!.name} strikes ${whom} for ${dmg} damage${killed ? `, ${killed} perish` : ''}.` });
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
    this.heroAtb[side] = 0;
    const hits: Hit[] = [];
    ev.push({ t: 'spell', side, spell: s.id, x, y, hits });
    ev.push({ t: 'log', text: `${h.name} casts ${s.name}.` });
    const zap = (t: CUnit) => {
      const dmg = this.spellPower(side, s, t);
      const whom = unitName(t);
      const killed = this.hurt(t, dmg);
      hits.push({ uid: t.uid, dmg, killed, left: t.count, dead: t.dead });
      ev.push({ t: 'log', text: `${s.name} hits ${whom} for ${dmg} damage${killed ? `, ${killed} perish` : ''}.` });
    };
    const target = this.unitAt(x, y);
    if (s.kind === 'damage') zap(target!);
    else if (s.kind === 'area') {
      for (const u of this.units) {
        if (!u.dead && Math.abs(u.x - x) <= 1 && Math.abs(u.y - y) <= 1) zap(u);
      }
    } else if (s.kind === 'heal') {
      const t = target!;
      const cap = (s.revive ? t.start : t.count) * t.def.hp;
      const total = Math.min(cap, unitHp(t) + this.spellPower(side, s));
      const amount = total - unitHp(t);
      t.count = Math.ceil(total / t.def.hp);
      t.hp = total - (t.count - 1) * t.def.hp;
      ev.push({ t: 'heal', uid: t.uid, amount, left: t.count });
    } else if (s.effect) {
      const t = target!;
      const sp = heroStat(h, 'sp');
      t.effects = t.effects.filter((e) => e.id !== s.effect && e.id !== OPPOSITE[s.effect!]);
      t.effects.push({ id: s.effect, turns: Math.round(s.base + s.perSp * sp), power: s.effect === 'stoneskin' ? 4 + sp : 1 });
      ev.push({ t: 'buff', uid: t.uid, effect: s.effect, on: true });
      ev.push({ t: 'log', text: `${unitName(t)} are affected by ${EFFECT_NAMES[s.effect]}.` });
    }
    this.checkOver();
    return ev;
  }

  flee(side: number) {
    this.over = true;
    this.winner = 1 - side;
    this.fled = side;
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
    };
  }
}
