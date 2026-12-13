import { pick, rnd, rndInt, shuffle, type Rng } from '../core/util';
import { buildingDef, buildingsFor, HERO_COST, MARKET } from '../data/buildings';
import { CREATURES } from '../data/creatures';
import { ARTIFACTS, CLASS_WEIGHTS, HERO_DEFS, HEROES, MAX_SKILLS, SKILL_LIST } from '../data/heroes';
import { SPELL_LIST, SPELLS } from '../data/spells';
import { aiTurn } from './ai';
import type { BattleResult, BattleSetup } from './combat';
import { autoResolve } from './combatAI';
import { generateMap, type Scenario } from './mapgen';
import { findPath, tilePassable, type PathStep } from './path';
import {
  addToArmy, armyCount, canAfford, copyArmy, emptyArmy, heroStat, maxAffordable, maxMana, maxMove, pay, splitStack, weekOf, xpForLevel,
} from './rules';
import {
  PLAYER_COLORS, RES_IDS, RES_NAMES, STAT_NAMES,
  type FactionId, type GameState, type Hero, type MapObj, type Player, type ResId, type Resources,
  type StatId, type Town,
} from './types';

export const VISION = 5;

export interface LevelUp {
  level: number;
  stat: StatId;
  choices: string[];
}

export interface GameHooks {
  /** Animate one step of a hero. */
  heroStep?(hero: Hero, fx: number, fy: number, tx: number, ty: number): Promise<void>;
  /** Play out a battle in which the human takes part. */
  battle?(setup: BattleSetup): Promise<BattleResult>;
  chest?(hero: Hero, gold: number, xp: number): Promise<'gold' | 'xp'>;
  levelUp?(hero: Hero, lu: LevelUp): Promise<string>;
  /** Important news that should interrupt the player. */
  message?(title: string, text: string): Promise<void>;
  /** Minor news shown in the log and floating above the map. */
  toast?(text: string, x?: number, y?: number): void;
  townVisit?(hero: Hero, town: Town): Promise<void>;
  meetHero?(hero: Hero, friend: Hero): Promise<void>;
  enemyTurn?(player: Player): void;
  changed?(): void;
  gameOver?(winner: number): void;
}

export type NewGameOpts = ({ scenario: Scenario } | { seed: number }) & {
  /** 0 easy, 1 normal, 2 hard. */
  difficulty: number;
  heroId?: string;
}

const TOWN_NAMES: Record<FactionId, string[]> = {
  haven: ['Stonehaven', 'Brightmoor', 'Kingsreach'],
  inferno: ['Ur-Hekal', 'Ashgate', 'Cindermaw'],
};

export class Game {
  state: GameState;
  hooks: GameHooks = {};

  constructor(state: GameState) {
    this.state = state;
  }

  static create(o: NewGameOpts): Game {
    const seed = 'scenario' in o ? o.scenario.seed : o.seed;
    const rng: Rng = { s: seed | 0 };
    const gen = generateMap(rng, [0.7, 1, 1.35][o.difficulty], 'scenario' in o ? o.scenario : undefined);
    const res = (m: number): Resources => ({
      gold: Math.round(10000 * m), wood: Math.round(20 * m), ore: Math.round(20 * m),
      mercury: Math.round(5 * m), sulfur: Math.round(5 * m), crystal: Math.round(5 * m), gems: Math.round(5 * m),
    });
    const n = gen.map.w * gen.map.h;
    const mk = (id: number, name: string, faction: FactionId, ai: boolean, m: number, inc: number): Player => ({
      id, name, color: PLAYER_COLORS[id], faction, ai, res: res(m), alive: true,
      explored: new Array(n).fill(0), fled: [], noTownDays: 0, incomeMult: inc,
    });
    const s: GameState = {
      version: 1, seed, difficulty: o.difficulty, rng, day: 1, map: gen.map,
      players: gen.towns.map((_, id) => id === 0
        ? mk(0, 'You', 'haven', false, [1.5, 1, 0.7][o.difficulty], 1)
        : mk(id, ['Inferno', 'Greenward', 'Violet Court'][id - 1], id % 2 ? 'inferno' : 'haven', true,
          [0.7, 0.9, 1.3][o.difficulty], [0.65, 0.85, 1.4][o.difficulty])),
      heroes: [], towns: [], objects: [], current: 0, nextId: 1, winner: null, usedHeroes: [],
    };
    for (const ob of gen.objects) s.objects.push({ ...ob, id: s.nextId++ });
    const g = new Game(s);
    s.players.forEach((p, i) => {
      const pos = gen.towns[i];
      const town: Town = {
        id: s.nextId++, name: TOWN_NAMES[p.faction][Math.floor(i / 2)], faction: p.faction, owner: p.id, x: pos.x, y: pos.y,
        buildings: ['hall1', 'tavern', 'dwell1'], built: false, avail: {}, garrison: emptyArmy(),
        spells: g.rollGuild(),
      };
      s.towns.push(town);
      g.grow(town);
      const defs = HERO_DEFS.filter((d) => d.faction === p.faction && !s.usedHeroes.includes(d.id));
      const def = (i === 0 && defs.find((d) => d.id === o.heroId)) || (i === 0 ? defs[0] : pick(rng, defs));
      g.spawnHero(def.id, p.id, pos.x, pos.y);
      g.reveal(p.id, pos.x, pos.y - 1, VISION + 2);
    });
    return g;
  }

  // ---------- lookups ----------

  get human(): Player {
    return this.state.players[0];
  }
  isHuman(pid: number) {
    return pid >= 0 && !this.state.players[pid].ai;
  }
  heroesOf(pid: number) {
    return this.state.heroes.filter((h) => h.owner === pid);
  }
  townsOf(pid: number) {
    return this.state.towns.filter((t) => t.owner === pid);
  }
  heroAt(x: number, y: number) {
    return this.state.heroes.find((h) => h.x === x && h.y === y);
  }
  visitingHero(town: Town) {
    const hero = this.heroAt(town.x, town.y);
    return hero && hero.owner === town.owner ? hero : null;
  }
  objAt(x: number, y: number) {
    return this.state.objects.find((o) => o.x === x && o.y === y);
  }
  townAt(x: number, y: number) {
    return this.state.towns.find((t) => t.x === x && t.y === y);
  }
  /** Town whose gate or walls cover the tile. */
  townCovering(x: number, y: number) {
    return this.state.towns.find((t) => Math.abs(x - t.x) <= 1 && y <= t.y && y >= t.y - 2);
  }
  monsterNear(x: number, y: number) {
    return this.state.objects.find(
      (o) => o.type === 'monster' && Math.abs(o.x - x) <= 1 && Math.abs(o.y - y) <= 1 && !(o.x === x && o.y === y),
    );
  }
  hasBuilding(t: Town, id: string) {
    return t.buildings.includes(id);
  }
  guildLevel(t: Town) {
    return t.buildings.includes('guild3') ? 3 : t.buildings.includes('guild2') ? 2 : t.buildings.includes('guild1') ? 1 : 0;
  }

  // ---------- setup helpers ----------

  private rollGuild(): string[][] {
    const r = this.state.rng;
    const lvl = (l: number, n: number) => shuffle(r, SPELL_LIST.filter((s) => s.level === l).map((s) => s.id)).slice(0, n);
    return [lvl(1, 3), lvl(2, 2), lvl(3, 2)];
  }

  spawnHero(defId: string, owner: number, x: number, y: number): Hero {
    const s = this.state, d = HEROES[defId];
    const h: Hero = {
      id: s.nextId++, defId, name: d.name, cls: d.cls, faction: d.faction, owner, x, y,
      atk: d.stats[0], def: d.stats[1], sp: d.stats[2], kn: d.stats[3],
      level: 1, xp: 0, mana: 0, move: 0, army: emptyArmy(), spells: [...d.spells],
      skills: { [d.skill]: 1 }, artifacts: [], visited: [],
    };
    d.army.forEach(([id, lo, hi], i) => (h.army[i] = { id, n: rndInt(s.rng, lo, hi) }));
    h.mana = maxMana(h);
    h.move = maxMove(h);
    s.heroes.push(h);
    s.usedHeroes.push(defId);
    return h;
  }

  /** Adds a week's worth of creatures to a town's dwellings. */
  grow(t: Town) {
    const mult = t.buildings.includes('castle') ? 2 : t.buildings.includes('citadel') ? 1.5 : 1;
    for (const b of buildingsFor(t.faction)) {
      if (b.creature && t.buildings.includes(b.id)) {
        t.avail[b.creature] = (t.avail[b.creature] ?? 0) + Math.round(CREATURES[b.creature].growth * mult);
      }
    }
  }

  reveal(pid: number, cx: number, cy: number, r: number) {
    const { w, h } = this.state.map;
    const ex = this.state.players[pid].explored;
    for (let y = Math.max(0, cy - r); y <= Math.min(h - 1, cy + r); y++) {
      for (let x = Math.max(0, cx - r); x <= Math.min(w - 1, cx + r); x++) {
        if (Math.hypot(x - cx, y - cy) <= r + 0.5) ex[y * w + x] = 1;
      }
    }
  }

  // ---------- movement and interaction ----------

  path(hero: Hero, tx: number, ty: number): PathStep[] | null {
    return findPath(this.state, hero, tx, ty);
  }

  alive(hero: Hero) {
    return this.state.heroes.includes(hero);
  }

  canMeet(hero: Hero, friend: Hero) {
    if (hero.owner !== friend.owner || !this.alive(hero) || !this.alive(friend)) return false;
    const dx = Math.abs(hero.x - friend.x), dy = Math.abs(hero.y - friend.y);
    if (Math.max(dx, dy) !== 1) return false;
    const map = this.state.map;
    return !dx || !dy || (tilePassable(map, hero.y * map.w + friend.x) && tilePassable(map, friend.y * map.w + hero.x));
  }

  /** Walks a hero along a path until it ends, the hero runs out of movement, or something happens. */
  async moveHero(hero: Hero, path: PathStep[]): Promise<void> {
    const s = this.state;
    for (const st of path) {
      if (!this.alive(hero) || s.winner !== null) break;
      const obj = this.objAt(st.x, st.y);
      const other = this.heroAt(st.x, st.y);
      const town = this.townAt(st.x, st.y);
      if (other && other.owner === hero.owner) {
        if (this.isHuman(hero.owner) && this.canMeet(hero, other)) await this.hooks.meetHero?.(hero, other);
        break;
      }
      // A meeting marker must never become a free step if the friend left.
      if (st.cost === 0) break;
      if (obj || other || (town && town.owner !== hero.owner)) {
        if (hero.move <= 0) break;
        hero.move = Math.max(0, hero.move - st.cost);
        if (obj) await this.interact(hero, obj);
        else if (town && town.owner !== hero.owner) await this.assaultTown(hero, town, other ?? null);
        else if (other) await this.attackHero(hero, other);
        break;
      }
      if (hero.move < st.cost) break;
      const fx = hero.x, fy = hero.y;
      hero.move -= st.cost;
      hero.x = st.x;
      hero.y = st.y;
      this.reveal(hero.owner, st.x, st.y, VISION);
      await this.hooks.heroStep?.(hero, fx, fy, st.x, st.y);
      if (town) {
        await this.visitTown(hero, town);
        break;
      }
      const m = this.monsterNear(st.x, st.y);
      if (m) {
        await this.fightMonster(hero, m);
        break;
      }
    }
    this.hooks.changed?.();
  }

  private say(hero: Hero, text: string, x?: number, y?: number) {
    if (this.isHuman(hero.owner)) this.hooks.toast?.(text, x ?? hero.x, y ?? hero.y);
  }

  private removeObj(o: MapObj) {
    const i = this.state.objects.indexOf(o);
    if (i >= 0) this.state.objects.splice(i, 1);
  }

  async interact(hero: Hero, obj: MapObj): Promise<void> {
    const s = this.state, p = s.players[hero.owner];
    if (obj.type !== 'monster') {
      const g = this.monsterNear(obj.x, obj.y);
      if (g && !(await this.fightMonster(hero, g))) return;
      if (!this.alive(hero)) return;
    }
    switch (obj.type) {
      case 'monster':
        await this.fightMonster(hero, obj);
        break;
      case 'resource':
        p.res[obj.res!] += obj.amount!;
        this.say(hero, `+${obj.amount} ${RES_NAMES[obj.res!]}`, obj.x, obj.y);
        this.removeObj(obj);
        break;
      case 'chest': {
        const gold = obj.amount!, xp = gold - 500;
        this.removeObj(obj);
        let choice: 'gold' | 'xp' = p.res.gold < 6000 ? 'gold' : 'xp';
        if (this.isHuman(hero.owner) && this.hooks.chest) choice = await this.hooks.chest(hero, gold, xp);
        if (choice === 'gold') {
          p.res.gold += gold;
          this.say(hero, `+${gold} Gold`);
        } else {
          this.say(hero, `+${xp} Experience`);
          await this.grantXp(hero, xp);
        }
        break;
      }
      case 'artifact': {
        const a = ARTIFACTS[obj.artifact!];
        hero.artifacts.push(a.id);
        this.removeObj(obj);
        if (this.isHuman(hero.owner)) await this.hooks.message?.('Artifact found', `${hero.name} finds the ${a.name}. (${a.desc})`);
        break;
      }
      case 'mine':
        if (obj.owner !== hero.owner) {
          obj.owner = hero.owner;
          this.say(hero, `${obj.res === 'gold' ? 'Gold mine' : RES_NAMES[obj.res!] + ' mine'} captured`, obj.x, obj.y);
        }
        break;
      case 'statStone':
        if (hero.visited.includes(obj.id)) this.say(hero, 'Already visited', obj.x, obj.y);
        else {
          hero.visited.push(obj.id);
          hero[obj.stat!]++;
          if (obj.stat === 'kn') hero.mana += 10;
          this.say(hero, `+1 ${STAT_NAMES[obj.stat!]}`, obj.x, obj.y);
        }
        break;
      case 'learnStone':
        if (hero.visited.includes(obj.id)) this.say(hero, 'Already visited', obj.x, obj.y);
        else {
          hero.visited.push(obj.id);
          this.say(hero, '+1000 Experience', obj.x, obj.y);
          await this.grantXp(hero, 1000);
        }
        break;
      case 'well':
        hero.mana = Math.max(hero.mana, maxMana(hero));
        this.say(hero, 'Mana restored', obj.x, obj.y);
        break;
      case 'windmill':
        if (obj.week === weekOf(s.day)) this.say(hero, 'Come back next week', obj.x, obj.y);
        else {
          obj.week = weekOf(s.day);
          const res = pick(s.rng, RES_IDS);
          const amount = res === 'gold' ? 500 : res === 'wood' || res === 'ore' ? rndInt(s.rng, 3, 6) : rndInt(s.rng, 2, 3);
          p.res[res] += amount;
          this.say(hero, `+${amount} ${RES_NAMES[res]}`, obj.x, obj.y);
        }
        break;
    }
  }

  private async battle(setup: BattleSetup): Promise<BattleResult> {
    const humanIn = this.isHuman(setup.att.owner) || this.isHuman(setup.def.owner);
    const res = humanIn && this.hooks.battle ? await this.hooks.battle(setup) : autoResolve(setup, this.state.rng);
    copyArmy(setup.att.army, res.armies[0]);
    copyArmy(setup.def.army, res.armies[1]);
    const win = res.winner === 0 ? setup.att : setup.def;
    const lose = res.winner === 0 ? setup.def : setup.att;
    if (lose.hero) this.loseHero(lose.hero, res.fled >= 0, win.hero);
    if (win.hero && this.alive(win.hero)) await this.grantXp(win.hero, res.xp[res.winner]);
    return res;
  }

  private loseHero(h: Hero, fled: boolean, victor: Hero | null) {
    const s = this.state;
    const i = s.heroes.indexOf(h);
    if (i >= 0) s.heroes.splice(i, 1);
    if (fled) {
      h.army = emptyArmy();
      s.players[h.owner].fled.push(h);
    } else if (victor) {
      victor.artifacts.push(...h.artifacts);
    }
  }

  /** Returns true when the hero wins. */
  async fightMonster(hero: Hero, m: MapObj): Promise<boolean> {
    const c = CREATURES[m.creature!];
    const army = splitStack(c.id, m.count!);
    const res = await this.battle({
      att: { hero, army: hero.army, owner: hero.owner, name: hero.name },
      def: { hero: null, army, owner: -1, name: c.plural },
      terrain: this.state.map.terrain[m.y * this.state.map.w + m.x],
      town: false,
    });
    if (res.winner === 0) this.removeObj(m);
    else m.count = Math.max(1, armyCount(army));
    this.checkEnd();
    return res.winner === 0;
  }

  async attackHero(hero: Hero, target: Hero): Promise<boolean> {
    const res = await this.battle({
      att: { hero, army: hero.army, owner: hero.owner, name: hero.name },
      def: { hero: target, army: target.army, owner: target.owner, name: target.name },
      terrain: this.state.map.terrain[target.y * this.state.map.w + target.x],
      town: false,
    });
    this.checkEnd();
    return res.winner === 0;
  }

  async assaultTown(hero: Hero, town: Town, visiting: Hero | null): Promise<void> {
    const terrain = 0;
    const att = () => ({ hero, army: hero.army, owner: hero.owner, name: hero.name });
    if (visiting) {
      const r = await this.battle({
        att: att(), def: { hero: visiting, army: visiting.army, owner: town.owner, name: visiting.name }, terrain, town: true,
      });
      if (r.winner !== 0) return this.checkEnd();
    }
    if (armyCount(town.garrison) > 0) {
      const r = await this.battle({
        att: att(), def: { hero: null, army: town.garrison, owner: town.owner, name: `${town.name} garrison` }, terrain, town: true,
      });
      if (r.winner !== 0) return this.checkEnd();
    }
    const prev = town.owner;
    town.owner = hero.owner;
    hero.x = town.x;
    hero.y = town.y;
    this.reveal(hero.owner, town.x, town.y - 1, VISION + 2);
    this.checkEnd();
    if (this.isHuman(prev)) await this.hooks.message?.('Town lost', `${hero.name} has captured ${town.name}!`);
    else if (this.isHuman(hero.owner)) await this.hooks.message?.('Town captured', `${town.name} is now yours.`);
  }

  async visitTown(hero: Hero, town: Town): Promise<void> {
    this.learnSpells(hero, town);
    if (this.guildLevel(town) > 0) hero.mana = Math.max(hero.mana, maxMana(hero));
    if (this.isHuman(hero.owner)) await this.hooks.townVisit?.(hero, town);
    else this.mergeGarrison(town, hero);
  }

  learnSpells(hero: Hero, town: Town): string[] {
    const learned: string[] = [];
    for (let l = 0; l < this.guildLevel(town); l++) {
      for (const id of town.spells[l]) {
        if (!hero.spells.includes(id)) {
          hero.spells.push(id);
          learned.push(SPELLS[id].name);
        }
      }
    }
    return learned;
  }

  /** Moves garrison stacks into a hero's army, swapping out weaker stacks when it is full. */
  mergeGarrison(town: Town, hero: Hero) {
    const power = (st: { id: string; n: number }) => CREATURES[st.id].power * st.n;
    for (let i = 0; i < town.garrison.length; i++) {
      const st = town.garrison[i];
      if (!st) continue;
      if (addToArmy(hero.army, st.id, st.n)) {
        town.garrison[i] = null;
        continue;
      }
      let weakest = 0;
      hero.army.forEach((h, k) => {
        if (power(h!) < power(hero.army[weakest]!)) weakest = k;
      });
      if (power(hero.army[weakest]!) < power(st)) {
        town.garrison[i] = hero.army[weakest];
        hero.army[weakest] = st;
      }
    }
  }

  // ---------- experience ----------

  private rollStat(hero: Hero): StatId {
    const w = CLASS_WEIGHTS[hero.cls];
    let roll = rnd(this.state.rng) * (w.atk + w.def + w.sp + w.kn);
    for (const k of ['atk', 'def', 'sp', 'kn'] as StatId[]) {
      roll -= w[k];
      if (roll <= 0) return k;
    }
    return 'kn';
  }

  private skillChoices(hero: Hero): string[] {
    const known = Object.keys(hero.skills);
    const pool = SKILL_LIST.filter((s) => {
      const lvl = hero.skills[s.id] ?? 0;
      return lvl > 0 ? lvl < 3 : known.length < MAX_SKILLS;
    }).map((s) => s.id);
    return shuffle(this.state.rng, pool).slice(0, 2);
  }

  async grantXp(hero: Hero, amount: number): Promise<void> {
    hero.xp += Math.round(amount * (1 + 0.15 * (hero.skills.wisdom ?? 0)));
    while (hero.xp >= xpForLevel(hero.level + 1)) {
      hero.level++;
      const stat = this.rollStat(hero);
      hero[stat]++;
      if (stat === 'kn') hero.mana += 10;
      const choices = this.skillChoices(hero);
      let chosen = choices[0];
      if (choices.length && this.isHuman(hero.owner) && this.hooks.levelUp) {
        chosen = await this.hooks.levelUp(hero, { level: hero.level, stat, choices });
      }
      if (chosen) hero.skills[chosen] = (hero.skills[chosen] ?? 0) + 1;
    }
  }

  // ---------- towns ----------

  /** Returns why a building cannot be built, or null when it can. */
  buildError(t: Town, id: string): string | null {
    const b = buildingDef(t.faction, id);
    if (t.buildings.includes(id)) return 'Already built';
    const missing = b.requires.filter((r) => !t.buildings.includes(r));
    if (missing.length) return `Requires ${missing.map((r) => buildingDef(t.faction, r).name).join(', ')}`;
    if (t.built) return 'Already built something today';
    if (!canAfford(this.state.players[t.owner].res, b.cost)) return 'Not enough resources';
    return null;
  }

  build(t: Town, id: string): boolean {
    if (this.buildError(t, id)) return false;
    const b = buildingDef(t.faction, id);
    pay(this.state.players[t.owner].res, b.cost);
    t.buildings.push(id);
    t.built = true;
    if (b.creature) t.avail[b.creature] = (t.avail[b.creature] ?? 0) + CREATURES[b.creature].growth;
    const visitor = this.visitingHero(t);
    if (b.guild && visitor) {
      this.learnSpells(visitor, t);
      visitor.mana = Math.max(visitor.mana, maxMana(visitor));
    }
    return true;
  }

  recruitLimit(t: Town, cid: string): number {
    const hero = this.visitingHero(t);
    if (!hero || !hero.army.some((stack) => !stack || stack.id === cid)) return 0;
    return Math.min(t.avail[cid] ?? 0, maxAffordable(this.state.players[t.owner].res, CREATURES[cid].cost));
  }

  /** A remote town view never authorizes a purchase. Only the visitor receives troops. */
  recruit(t: Town, cid: string, n: number): number {
    const hero = this.visitingHero(t);
    if (!hero || !Number.isInteger(n) || n <= 0) return 0;
    n = Math.min(n, this.recruitLimit(t, cid));
    if (!n || !addToArmy(hero.army, cid, n)) return 0;
    pay(this.state.players[t.owner].res, CREATURES[cid].cost, n);
    t.avail[cid] -= n;
    return n;
  }

  recruitAll(t: Town): number {
    let total = 0;
    for (const b of [...buildingsFor(t.faction)].reverse()) {
      if (b.creature && t.buildings.includes(b.id)) total += this.recruit(t, b.creature, t.avail[b.creature] ?? 0);
    }
    return total;
  }

  /** Heroes on offer in the tavern: retreated heroes first, then fresh ones. */
  tavernOffers(p: Player): { hero?: Hero; defId: string }[] {
    const s = this.state;
    const fresh = HERO_DEFS.filter((d) => !s.usedHeroes.includes(d.id))
      .sort((a, b) => Number(b.faction === p.faction) - Number(a.faction === p.faction))
      .slice(0, 2)
      .map((d) => ({ defId: d.id }));
    return [...p.fled.map((h) => ({ hero: h, defId: h.defId })), ...fresh];
  }

  hireError(t: Town): string | null {
    const p = this.state.players[t.owner];
    if (!t.buildings.includes('tavern')) return 'Requires a Tavern';
    if (this.heroesOf(p.id).length >= 4) return 'You cannot lead more than 4 heroes';
    if (p.res.gold < HERO_COST) return 'Not enough gold';
    if (!this.freeSpotNear(t)) return 'No room at the gate';
    return null;
  }

  private freeSpotNear(t: Town) {
    const s = this.state, { w, h } = s.map;
    const spots = [[0, 0], [0, 1], [-1, 1], [1, 1], [-1, 0], [1, 0], [0, 2], [-1, 2], [1, 2]];
    for (const [dx, dy] of spots) {
      const x = t.x + dx, y = t.y + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const i = y * w + x;
      const open = s.map.decor[i] === 0 && s.map.terrain[i] !== 3 && s.map.terrain[i] !== 5;
      if (open && !this.heroAt(x, y) && !this.objAt(x, y) && !this.monsterNear(x, y)) return { x, y };
    }
    return null;
  }

  hire(t: Town, offer: { hero?: Hero; defId: string }): Hero | null {
    if (this.hireError(t)) return null;
    const p = this.state.players[t.owner];
    const spot = this.freeSpotNear(t)!;
    let h: Hero;
    if (offer.hero) {
      h = offer.hero;
      p.fled.splice(p.fled.indexOf(h), 1);
      h.x = spot.x;
      h.y = spot.y;
      const tier1 = buildingDef(t.faction, 'dwell1').creature!;
      h.army = emptyArmy();
      h.army[0] = { id: tier1, n: 10 };
      this.state.heroes.push(h);
    } else {
      h = this.spawnHero(offer.defId, p.id, spot.x, spot.y);
    }
    h.owner = p.id;
    h.move = maxMove(h);
    p.res.gold -= HERO_COST;
    this.reveal(p.id, spot.x, spot.y, VISION);
    if (spot.x === t.x && spot.y === t.y) this.learnSpells(h, t);
    return h;
  }

  trade(p: Player, res: ResId, buy: boolean): boolean {
    if (buy) {
      if (p.res.gold < MARKET.buy[res]) return false;
      p.res.gold -= MARKET.buy[res];
      p.res[res]++;
    } else {
      if (p.res[res] < 1) return false;
      p.res[res]--;
      p.res.gold += MARKET.sell[res];
    }
    return true;
  }

  income(p: Player): Resources {
    const inc: Resources = { gold: 0, wood: 0, ore: 0, mercury: 0, sulfur: 0, crystal: 0, gems: 0 };
    for (const t of this.townsOf(p.id)) {
      let gold = 0;
      for (const b of buildingsFor(t.faction)) if (b.income && t.buildings.includes(b.id)) gold = Math.max(gold, b.income);
      inc.gold += gold;
    }
    for (const o of this.state.objects) {
      if (o.type === 'mine' && o.owner === p.id) inc[o.res!] += o.res === 'gold' ? 1000 : o.res === 'wood' || o.res === 'ore' ? 2 : 1;
    }
    for (const k of RES_IDS) inc[k] = Math.round(inc[k] * (k === 'gold' ? p.incomeMult : 1));
    return inc;
  }

  // ---------- turns ----------

  /** Ends the human's turn: every AI player moves, then a new day dawns. */
  async endTurn(): Promise<void> {
    const s = this.state;
    for (const p of s.players) {
      if (!p.ai || !p.alive || s.winner !== null) continue;
      s.current = p.id;
      this.hooks.enemyTurn?.(p);
      await aiTurn(this, p);
      this.checkEnd();
    }
    s.current = 0;
    if (s.winner === null) this.newDay();
    this.hooks.changed?.();
  }

  private newDay() {
    const s = this.state;
    s.day++;
    const newWeek = (s.day - 1) % 7 === 0;
    for (const p of s.players) {
      if (!p.alive) continue;
      const inc = this.income(p);
      for (const k of RES_IDS) p.res[k] += inc[k];
      p.noTownDays = this.townsOf(p.id).length ? 0 : p.noTownDays + 1;
    }
    for (const h of s.heroes) {
      h.move = maxMove(h);
      h.mana = Math.min(maxMana(h), h.mana + 1 + Math.floor(heroStat(h, 'kn') / 4));
      const t = this.townAt(h.x, h.y);
      if (t && t.owner === h.owner && this.guildLevel(t) > 0) h.mana = Math.max(h.mana, maxMana(h));
    }
    for (const t of s.towns) {
      t.built = false;
      if (newWeek) this.grow(t);
    }
    if (newWeek) {
      for (const o of s.objects) if (o.type === 'monster') o.count = Math.ceil(o.count! * 1.1);
    }
    this.checkEnd();
  }

  checkEnd() {
    const s = this.state;
    if (s.winner !== null) return;
    for (const p of s.players) {
      if (!p.alive) continue;
      const towns = this.townsOf(p.id).length, heroes = this.heroesOf(p.id).length;
      if (towns === 0 && (heroes === 0 || p.noTownDays >= 7)) {
        p.alive = false;
        s.heroes = s.heroes.filter((h) => h.owner !== p.id);
      }
    }
    const alive = s.players.filter((p) => p.alive);
    if (!this.human.alive) s.winner = alive.length ? alive[0].id : 1;
    else if (alive.length === 1) s.winner = 0;
    if (s.winner !== null) this.hooks.gameOver?.(s.winner);
  }
}
