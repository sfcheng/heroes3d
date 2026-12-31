import { pick, rnd, rndInt, shuffle, type Rng } from '../core/util';
import { buildingDef, buildingsFor, downgradeCapitol, fortificationLevel, HERO_COST, HERO_LIMIT, marketRate } from '../data/buildings';
import { BASE_CREATURES, CREATURES, promotionCost } from '../data/creatures';
import { ARTIFACTS, CLASS_WEIGHTS, HERO_DEFS, HEROES, MAX_SKILLS, SKILL_LIST } from '../data/heroes';
import { GUILD_RANKS, maxSpellLevel, SCHOOLS, SPELL_LIST, SPELLS, TRAVEL_SPELLS } from '../data/spells';
import { aiTurn } from './ai';
import { guardArmy, guardName, musterWarbands, spoils } from './warbands';
import { decree, rareResource, STUDY_MANA, TRADE_GOLD } from './edicts';
import { objective, payContract, offers } from './expeditions';
import { deliverCaravans } from './caravans';
import { chronicle } from './chronicle';
import { MINE_NAMES } from './atlas';
import { acquireArtifacts } from './relics';
import { beaconName, TRIBUTE, updateDominion } from './beacons';
import { awardPrize, markPrize, prizeLabel } from './hunt';
import type { BattleResult, BattleSetup } from './combat';
import { autoResolve } from './combatAI';
import { generateMap, type Scenario } from './mapgen';
import { berth, DOOR_COST, landingAllowed, findPath, stepCost, tilePassable, type PathStep } from './path';
import { habitatGrowth, shrineRestriction } from './sites';
import { levelAt, T_CAVERN, T_WATER } from './types';
import {
  addToArmy, armyCount, BOAT_COST, canAfford, copyArmy, earnedXp, emptyArmy, heroStat, maxAffordable, maxMana, maxMove, pay, weekOf, xpForLevel,
} from './rules';
import {
  FACTIONS, FACTION_NAMES, PLAYER_COLORS, playerColorName, RES_IDS, RES_NAMES, STAT_NAMES,
  type FactionId, type GameState, type Hero, type MapObj, type Player, type ResId, type Resources,
  type StatId, type Town, type Army,
} from './types';

export const VISION = 5;

export interface LevelUp {
  level: number;
  stat: StatId;
  choices: string[];
}

export interface GameHooks {
  /** Animate one step of a hero. */
  heroStep?(hero: Hero, fx: number, fy: number, tx: number, ty: number, door?: boolean): Promise<void>;
  visitSite?(hero: Hero, site: MapObj): Promise<void>;
  /** Play out a battle in which the human takes part. */
  battle?(setup: BattleSetup): Promise<BattleResult>;
  chest?(hero: Hero, gold: number, xp: number): Promise<'gold' | 'xp'>;
  spoils?(reward: ReturnType<typeof spoils>): Promise<'gold' | 'rescue'>;
  artifactFound?(hero: Hero, id: string): Promise<void>;
  confirmBoat?(hero: Hero): Promise<boolean>;
  levelUp?(hero: Hero, lu: LevelUp): Promise<string>;
  /** Important news that should interrupt the player. */
  message?(title: string, text: string): Promise<void>;
  /** Minor news shown in the log and floating above the map. */
  toast?(text: string, x?: number, y?: number, cue?: 'pickup' | 'experience' | 'levelUp' | 'click'): void;
  townVisit?(hero: Hero, town: Town): Promise<void>;
  meetHero?(hero: Hero, friend: Hero): Promise<void>;
  enemyTurn?(player: Player): void | Promise<void>;
  changed?(): void;
  gameOver?(winner: number): void;
}

export type NewGameOpts = ({ scenario: Scenario } | { seed: number }) & {
  startingSeat?: number;
  /** 0 easy, 1 normal, 2 hard. */
  difficulty: number;
  heroId?: string;
  faction?: FactionId;
}

const TOWN_NAMES: Record<FactionId, string[]> = {
  haven: ['Stonehaven', 'Brightmoor', 'Kingsreach'],
  inferno: ['Ur-Hekal', 'Ashgate', 'Cindermaw'],
  sylvan: ['Silverleaf', 'Greenbough', 'Thornwatch'],
  necropolis: ['Hollowspire', 'Gravenhold', 'Blackveil'],
  academy: ['Azure Court', 'Meridian', 'Starfall'],
};

export class Game {
  state: GameState;
  hooks: GameHooks = {};

  constructor(state: GameState) {
    this.state = state;
    state.stats ??= {
      fromDay: state.day,
      battles: 0,
      victories: 0,
      defeated: 0,
      lost: 0,
      captured: 0,
      mines: 0,
      built: 0,
      recruited: 0,
    };
  }

  get stats() {
    return this.state.stats!;
  }

  static create(o: NewGameOpts): Game {
    const seed = 'scenario' in o ? o.scenario.seed : o.seed;
    const rng: Rng = { s: seed | 0 };
    const gen = generateMap(rng, [0.7, 1, 1.35][o.difficulty], 'scenario' in o ? o.scenario : undefined);
    const seat=o.startingSeat??0;
    if (!Number.isInteger(seat) || !gen.towns[seat]) throw new RangeError('Unknown starting town');
    // Swap locations after generation. Resources, roads and RNG remain identical.
    if (seat) [gen.towns[0],gen.towns[seat]]=[gen.towns[seat],gen.towns[0]];
    const res = (m: number): Resources => ({
      gold: Math.round(10000 * m),
      wood: Math.round(20 * m),
      ore: Math.round(20 * m),
      mercury: Math.round(5 * m),
      sulfur: Math.round(5 * m),
      crystal: Math.round(5 * m),
      gems: Math.round(5 * m),
    });
    const n = gen.map.w * gen.map.h;
    const mk = (id: number, name: string, faction: FactionId, ai: boolean, m: number, inc: number): Player => ({
      id,
      name,
      color: PLAYER_COLORS[id],
      faction,
      ai,
      res: res(m),
      alive: true,
      explored: new Array(n).fill(0),
      fled: [],
      noTownDays: 0,
      incomeMult: inc,
    });
    const faction = o.faction ?? HEROES[o.heroId ?? '']?.faction ?? 'haven';
    const rivals = shuffle(
      { s: seed ^ 0x417e9d },
      FACTIONS.filter((f) => f !== faction),
    );
    const s: GameState = {
      version: 1,
      seed,
      difficulty: o.difficulty,
      ...(seat ? {startingSeat:seat} : {}),
      rng,
      day: 1,
      map: gen.map,
      players: gen.towns.map((_, id) =>
        id === 0
          ? mk(0, 'You', faction, false, [1.5, 1, 0.7][o.difficulty], 1)
          : mk(
              id,
              FACTION_NAMES[rivals[id - 1]],
              rivals[id - 1],
              true,
              [0.7, 0.9, 1.3][o.difficulty],
              [0.65, 0.85, 1.4][o.difficulty],
            ),
      ),
      heroes: [],
      towns: [],
      objects: [],
      current: 0,
      nextId: 1,
      winner: null,
      usedHeroes: [],
    };
    for (const ob of gen.objects) s.objects.push({ ...ob, id: s.nextId++ });
    musterWarbands(s);
    const g = new Game(s);
    s.players.forEach((p, i) => {
      const pos = gen.towns[i];
      const town: Town = {
        id: s.nextId++,
        name: TOWN_NAMES[p.faction][Math.floor(i / 2)],
        faction: p.faction,
        owner: p.id,
        x: pos.x,
        y: pos.y,
        buildings: ['hall1', 'tavern', 'dwell1'],
        built: false,
        avail: {},
        garrison: emptyArmy(),
        spells: g.rollGuild(),
      };
      s.towns.push(town);
      g.grow(town);
      const defs = HERO_DEFS.filter((d) => d.faction === p.faction && !s.usedHeroes.includes(d.id));
      const def = (i === 0 && defs.find((d) => d.id === o.heroId)) || (i === 0 ? defs[0] : pick(rng, defs));
      g.spawnHero(def.id, p.id, pos.x, pos.y);
      g.reveal(p.id, pos.x, pos.y - 1, VISION + 2);
      for (const o of s.objects) if (o.type === 'beacon') g.reveal(p.id, o.x, o.y, 2);
    });
    for(const city of gen.freeCities??[]) {
      const deep=city.y>=s.map.w;
      const garrison=emptyArmy();
      for(const tier of [2,deep?4:3]) {
        const unit=BASE_CREATURES.find(c=>c.faction===city.faction && c.tier===tier)!;
        garrison[tier-1]={id:unit.id,n:Math.ceil((deep?2350:1350)*[.7,1,1.35][o.difficulty]/unit.power)};
      }
      const town:Town={...city,id:s.nextId++,owner:-1,garrison,avail:{},built:false,spells:g.rollGuild(),
        buildings:['hall1','tavern','dwell1','dwell2',...(deep?['fort','guild1']:['market'])]};
      s.towns.push(town);
      g.grow(town);
    }
    g.advanceHunt();
    return g;
  }

  private advanceHunt(previous?:MapObj) {
    const next=markPrize(this.state,previous);
    if(next) for(const p of this.state.players) this.reveal(p.id,next.x,next.y,2);
    return next;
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
  activeHeroesOf(pid: number) {
    return this.heroesOf(pid).filter((h) => h.stationedAt === undefined);
  }

  townHero(t: Town) {
    return this.state.heroes.find((h) => h.owner === t.owner && h.stationedAt === t.id);
  }

  /** The commander owns the garrison while stationed. Keep one army in saves. */
  changeGuard(t: Town): boolean {
    const inside = this.townHero(t),
      gate = this.visitingHero(t);
    if (!inside && !gate) return false;
    if (gate) {
      const combined = structuredClone(gate.army);
      for (const stack of t.garrison) {
        if (stack && !addToArmy(combined, stack.id, stack.n)) return false;
      }
      copyArmy(gate.army, combined);
      t.garrison = emptyArmy();
      gate.stationedAt = t.id;
    }
    if (inside) delete inside.stationedAt;
    this.hooks.changed?.();
    return true;
  }

  townsOf(pid: number) {
    return this.state.towns.filter((t) => t.owner === pid);
  }
  heroAt(x: number, y: number) {
    return this.state.heroes.find((h) => h.stationedAt === undefined && h.x === x && h.y === y);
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
    const map = this.state.map;
    if (map.terrain[y * map.w + x] === T_WATER) return undefined;
    return this.state.objects.find(
      (o) => o.type === 'monster' && Math.abs(o.x - x) <= 1 && Math.abs(o.y - y) <= 1 && !(o.x === x && o.y === y),
    );
  }
  hasBuilding(t: Town, id: string) {
    return t.buildings.includes(id);
  }
  guildLevel(t: Town) {
    for (let level: number = GUILD_RANKS.length; level > 0; level--) {
      if (t.buildings.includes('guild' + level)) return level;
    }
    return 0;
  }

  // ---------- setup helpers ----------

  private rollGuild(): string[][] {
    const r = this.state.rng;
    const lvl = (l: number, n: number) =>
      shuffle(
        r,
        SPELL_LIST.filter((s) => s.kind !== 'travel' && s.level === l).map((s) => s.id),
      ).slice(0, n);
    return [lvl(1, 3), lvl(2, 2), lvl(3, 2)];
  }

  spawnHero(defId: string, owner: number, x: number, y: number): Hero {
    const s = this.state,
      d = HEROES[defId];
    const h: Hero = {
      id: s.nextId++,
      defId,
      name: d.name,
      cls: d.cls,
      faction: d.faction,
      owner,
      x,
      y,
      atk: d.stats[0],
      def: d.stats[1],
      sp: d.stats[2],
      kn: d.stats[3],
      level: 1,
      xp: 0,
      mana: 0,
      move: 0,
      army: emptyArmy(),
      spells: [...d.spells],
      skills: { [d.skill]: 1 },
      artifacts: [],
      visited: [],
    };
    d.army.forEach(([id, lo, hi], i) => (h.army[i] = { id, n: rndInt(s.rng, lo, hi) }));
    h.mana = maxMana(h);
    h.move = maxMove(h);
    s.heroes.push(h);
    if (!s.usedHeroes.includes(defId)) s.usedHeroes.push(defId);
    return h;
  }

  /** Shared by the actual weekly growth, recruitment report and town forecast. */
  weeklyGrowth(t: Town) {
    const mult = t.buildings.includes('castle') ? 2 : t.buildings.includes('citadel') ? 1.5 : 1;
    const stacks: { id: string; n: number }[] = [];
    for (const b of buildingsFor(t.faction)) {
      if (b.creature && t.buildings.includes(b.id)) {
        stacks.push({ id: b.creature, n: Math.round(CREATURES[b.creature].growth * mult) });
      }
    }
    return stacks;
  }

  grow(t: Town) {
    for (const { id, n } of this.weeklyGrowth(t)) t.avail[id] = (t.avail[id] ?? 0) + n;
  }

  reveal(pid: number, cx: number, cy: number, r: number) {
    const { w, h } = this.state.map;
    const ex = this.state.players[pid].explored;
    for (let y = Math.max(0, cy - r); y <= Math.min(h - 1, cy + r); y++) {
      if (levelAt(this.state.map, y) !== levelAt(this.state.map, cy)) continue;
      for (let x = Math.max(0, cx - r); x <= Math.min(w - 1, cx + r); x++) {
        if (Math.hypot(x - cx, y - cy) <= r + 0.5) ex[y * w + x] = 1;
      }
    }
  }

  // ---------- movement and interaction ----------

  boatAtDock(x: number, y: number) {
    const { map, boats } = this.state;
    return !!boats?.includes(berth(map, y * map.w + x));
  }

  nearbyBoat(hero: Hero) {
    const { map, boats } = this.state;
    if (!boats?.length || map.terrain[hero.y * map.w + hero.x] === T_WATER) return null;
    for (const tile of boats) {
      const x = tile % map.w,
        y = Math.floor(tile / map.w);
      if (Math.max(Math.abs(x - hero.x), Math.abs(y - hero.y)) !== 1 || this.heroAt(x, y)) continue;
      const diagonal = x !== hero.x && y !== hero.y;
      if (diagonal && (!tilePassable(map, hero.y * map.w + x) || !tilePassable(map, y * map.w + hero.x))) continue;
      return { x, y, cost: stepCost(map, tile, diagonal) };
    }
    return null;
  }

  berthBlocked(x: number, y: number) {
    const map = this.state.map,
      tile = berth(map, y * map.w + x);
    return tile < 0 || !!this.heroAt(tile % map.w, Math.floor(tile / map.w));
  }

  buildBoat(hero: Hero) {
    const s = this.state,
      tile = hero.y * s.map.w + hero.x;
    const res = s.players[hero.owner].res;
    if (
      this.berthBlocked(hero.x, hero.y) ||
      this.heroAt(hero.x, hero.y) !== hero ||
      this.boatAtDock(hero.x, hero.y) ||
      !canAfford(res, BOAT_COST)
    )
      return false;
    pay(res, BOAT_COST);
    (s.boats ??= []).push(berth(s.map, tile));
    this.hooks.changed?.();
    return true;
  }

  async requestBoat(hero: Hero, automated = false) {
    if (this.berthBlocked(hero.x, hero.y)) return false;
    if (this.boatAtDock(hero.x, hero.y)) return true;
    if (!automated && !(await this.hooks.confirmBoat?.(hero))) return false;
    return this.buildBoat(hero);
  }

  path(hero: Hero, tx: number, ty: number): PathStep[] | null {
    if (hero.stationedAt !== undefined) return null;
    return findPath(this.state, hero, tx, ty);
  }

  /** Plan one leg towards an adventure site, stopping at the first encounter. The relaxed
   * search only selects a waypoint. Every playable step uses the ordinary rules. */
  adventurePath(hero: Hero, x: number, y: number) {
    const direct = this.path(hero,x,y);
    if (direct || hero.stationedAt !== undefined) return direct;
    const site = this.objAt(x,y);
    if (!site || site.type === 'door' || !this.state.players[hero.owner].explored[y*this.state.map.w+x]) return null;
    const s = this.state;
    const objects = s.objects.filter(o => !['monster','chest','resource','artifact'].includes(o.type));
    const way = findPath({...s,objects},hero,x,y);
    if (!way) return null;
    for (const step of way) {
      const on = this.objAt(step.x,step.y);
      if (on && on.type !== 'door') return this.path(hero,on.x,on.y);
      if (this.monsterNear(step.x,step.y)) return this.path(hero,step.x,step.y);
    }
    return null;
  }

  /** Explicit visits work even before the far end has been discovered. */
  doorPath(hero: Hero, door: MapObj): PathStep[] | null {
    if (
      door.type !== 'door' ||
      door.doorMode === 'exit' ||
      door.link === undefined ||
      !this.state.objects.includes(door) ||
      hero.stationedAt !== undefined
    )
      return null;
    const { w } = this.state.map,
      x = door.link % w,
      y = Math.floor(door.link / w);
    if (this.heroAt(x, y) || (this.heroAt(door.x, door.y) && this.heroAt(door.x, door.y) !== hero)) return null;
    const path = hero.x === door.x && hero.y === door.y ? [] : findPath(this.state, hero, door.x, door.y, true);
    if (!path) return null;
    path.push({ x, y, cost: DOOR_COST, total: (path.at(-1)?.total ?? 0) + DOOR_COST, door: true });
    return path;
  }

  /** Interactions use the last fraction of movement. Walking needs the full step. */
  private canStep(hero: Hero, st: PathStep, left: number) {
    if (left >= st.cost) return true;
    const town = this.townAt(st.x, st.y);
    const obj = this.objAt(st.x, st.y);
    return (
      left > 0 && !!((obj && obj.type !== 'door') || this.heroAt(st.x, st.y) || (town && town.owner !== hero.owner))
    );
  }

  journey(hero: Hero, path: PathStep[]) {
    let left = hero.move,
      days = 0,
      today = 0,
      purchases = 0;
    const map = this.state.map;
    let from = hero.y * map.w + hero.x;
    for (const [i, st] of path.entries()) {
      const to = st.y * map.w + st.x;
      if (berth(map, from) === to && !this.state.boats?.includes(to)) purchases++;
      from = to;
      if (!this.canStep(hero, st, left)) {
        left = maxMove(hero);
        days++;
      }
      left = Math.max(0, left - st.cost);
      if (!days) today++;
      // An approaching hero is intercepted one tile before reaching a guard.
      if (i === path.length - 2 && this.monsterNear(st.x, st.y)) {
        // The destination marker represents the fight, not an extra paid step.
        if (!days) today++;
        break;
      }
    }
    return { days, today, left, purchases };
  }

  alive(hero: Hero) {
    return this.state.heroes.includes(hero);
  }

  canMeet(hero: Hero, friend: Hero) {
    if (hero.stationedAt !== undefined || friend.stationedAt !== undefined) return false;
    if (hero.owner !== friend.owner || !this.alive(hero) || !this.alive(friend)) return false;
    const dx = Math.abs(hero.x - friend.x),
      dy = Math.abs(hero.y - friend.y);
    if (Math.max(dx, dy) !== 1) return false;
    const map = this.state.map;
    return (
      !dx || !dy || (tilePassable(map, hero.y * map.w + friend.x) && tilePassable(map, friend.y * map.w + hero.x))
    );
  }

  /** Walks a hero along a path until it ends, the hero runs out of movement, or something happens. */
  async moveHero(hero: Hero, path: PathStep[], automated = false, signal?: AbortSignal): Promise<'needsBoat' | void> {
    if (hero.stationedAt !== undefined) return;
    const s = this.state;
    for (const st of path) {
      // Finish the current tile (including mandatory encounters) before pausing.
      if (signal?.aborted || !this.alive(hero) || s.winner !== null) break;
      const site = this.objAt(st.x, st.y);
      const obj = site?.type === 'door' ? undefined : site;
      const other = this.heroAt(st.x, st.y);
      const town = this.townAt(st.x, st.y);
      if (st.door) {
        const entry = this.objAt(hero.x, hero.y);
        if (
          entry?.type !== 'door' ||
          entry.doorMode === 'exit' ||
          entry.link !== st.y * s.map.w + st.x ||
          site?.type !== 'door' ||
          site.link !== hero.y * s.map.w + hero.x ||
          other ||
          st.cost !== DOOR_COST
        )
          break;
      }
      if (other && other.owner === hero.owner) {
        if (this.isHuman(hero.owner) && this.canMeet(hero, other)) await this.hooks.meetHero?.(hero, other);
        break;
      }
      // A meeting marker must never become a free step if the friend left.
      if (st.cost === 0) break;
      if (!this.canStep(hero, st, hero.move)) break;
      const from = hero.y * s.map.w + hero.x,
        to = st.y * s.map.w + st.x;
      const atSea = s.map.terrain[from] === T_WATER,
        sailing = s.map.terrain[to] === T_WATER;
      if (!atSea && sailing && !s.boats?.includes(to)) {
        if (berth(s.map, from) !== to || !(await this.requestBoat(hero, automated))) {
          this.hooks.changed?.();
          return 'needsBoat';
        }
      }
      if (atSea && !sailing && !landingAllowed(s, from, to, !!(site || other || town))) break;
      if (obj || other || (town && town.owner !== hero.owner)) {
        hero.move = Math.max(0, hero.move - st.cost);
        if (obj) await this.interact(hero, obj, automated);
        else if (town && town.owner !== hero.owner) await this.assaultTown(hero, town, other ?? null);
        else if (other) await this.attackHero(hero, other);
        break;
      }
      const fx = hero.x,
        fy = hero.y;
      // Combat and meetings do not relocate the hero, so transfer the boat
      // only when the actual crossing takes place.
      if (!atSea && sailing) {
        const boat = s.boats?.indexOf(to) ?? -1;
        if (boat < 0) break;
        s.boats!.splice(boat, 1);
      } else if (atSea && !sailing) {
        (s.boats ??= []).push(from);
      }
      hero.move -= st.cost;
      hero.x = st.x;
      hero.y = st.y;
      this.reveal(hero.owner, st.x, st.y, s.map.terrain[st.y * s.map.w + st.x] === T_WATER ? VISION + 3 : VISION);
      await this.heroStep(hero, fx, fy, st.x, st.y, st.door);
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

  private rewardExpedition(hero:Hero,obj:MapObj) {
    const p = this.state.players[hero.owner], id = objective(obj,p);
    if (!id || !payContract(this.state,p,id) || p.ai) return;
    const { name, reward } = offers[id];
    const loot = RES_IDS.filter(k=>reward[k]).map(k=>'+'+reward[k]+' '+RES_NAMES[k]).join(' · ');
    this.hooks.toast?.(name+' · '+loot,hero.x,hero.y,'pickup');
    chronicle(this.state,'contract',obj,name,loot);
  }

  private removeObj(o: MapObj) {
    const i = this.state.objects.indexOf(o);
    if (i >= 0) this.state.objects.splice(i, 1);
  }

  async interact(hero: Hero, obj: MapObj, automated = false): Promise<void> {
    const s = this.state,
      p = s.players[hero.owner];
    if (obj.type !== 'monster') {
      const g = this.monsterNear(obj.x, obj.y);
      if (g && !(await this.fightMonster(hero, g))) return;
      if (!this.alive(hero)) return;
    }
    switch (obj.type) {
      case 'market':
      case 'habitat':
        if (!this.atSite(hero, obj)) return;
        if (!automated && this.isHuman(hero.owner)) await this.hooks.visitSite?.(hero, obj);
        else if (obj.type === 'habitat') this.hireWild(hero, obj, this.wildLimit(hero, obj));
        break;
      case 'monster':
        await this.fightMonster(hero, obj);
        break;
      case 'resource':
        p.res[obj.res!] += obj.amount!;
        this.say(hero, `+${obj.amount} ${RES_NAMES[obj.res!]}`, obj.x, obj.y);
        this.removeObj(obj);
        break;
      case 'chest': {
        if(!s.objects.includes(obj)) return;
        const gold = obj.amount!,
          xp = gold - 500;
        this.removeObj(obj);
        if(obj.prize) {
          awardPrize(s,hero,obj.prize);
          const title='Treasure race '+obj.prize+'/3 · '+playerColorName(p);
          const next=this.advanceHunt(obj);
          chronicle(s,'contract',obj,title,prizeLabel[obj.prize]);
          this.hooks.toast?.(title+' · '+prizeLabel[obj.prize]+(next?' · Next [J]':''));
        }
        let choice: 'gold' | 'xp' = p.res.gold < 6000 ? 'gold' : 'xp';
        if (this.isHuman(hero.owner) && this.hooks.chest) choice = await this.hooks.chest(hero, gold, xp);
        if (choice === 'gold') {
          p.res.gold += gold;
          this.say(hero, `+${gold} Gold`);
        } else {
          await this.grantXp(hero, xp);
        }
        break;
      }
      case 'artifact': {
        const a = ARTIFACTS[obj.artifact!];
        acquireArtifacts(hero,[a.id]);
        if (this.isHuman(hero.owner)) chronicle(s,'relic',obj,a.name,hero.name);
        this.rewardExpedition(hero,obj);
        this.removeObj(obj);
        if (this.isHuman(hero.owner)) await this.hooks.artifactFound?.(hero, a.id);
        break;
      }
      case 'beacon':
        if (obj.owner !== p.id) {
          chronicle(s,this.isHuman(obj.owner!)?'loss':'claim',obj,beaconName(obj),playerColorName(p)+' claimed the beacon');
          obj.owner = p.id;
          updateDominion(s);
          this.hooks.toast?.(playerColorName(p) + ' claimed ' + beaconName(obj), obj.x, obj.y);
        }
        break;
      case 'mine':
        if (obj.owner !== hero.owner) {
          const lost=this.isHuman(obj.owner!);
          if (lost || this.isHuman(hero.owner)) {
            const name=MINE_NAMES[obj.res!];
            if (lost) this.hooks.toast?.(name+' lost · See Journal',obj.x,obj.y,'click');
            chronicle(s,lost?'loss':'claim',obj,name+(lost?' lost':' captured'),playerColorName(p)+' · '+hero.name);
          }
          if (this.isHuman(hero.owner)) this.stats.mines++;
          this.rewardExpedition(hero,obj);
          obj.owner = hero.owner;
          this.say(
            hero,
            MINE_NAMES[obj.res!]+' captured',
            obj.x,
            obj.y,
          );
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
          await this.grantXp(hero, 1000, obj);
        }
        break;
      case 'shrine': {
        if(!this.atSite(hero,obj)) return;
        const id=obj.spell!, reason=shrineRestriction(hero,id);
        if(reason) this.say(hero,reason,obj.x,obj.y);
        else {
          hero.spells.push(id);
          if(this.isHuman(hero.owner)) this.hooks.toast?.('Learned '+SPELLS[id].name,obj.x,obj.y,'experience');
        }
        break;
      }
      case 'well':
        hero.mana = Math.max(hero.mana, maxMana(hero));
        this.say(hero, 'Mana restored', obj.x, obj.y);
        break;
      case 'windmill':
        if (obj.week === weekOf(s.day)) this.say(hero, 'Come back next week', obj.x, obj.y);
        else {
          obj.week = weekOf(s.day);
          const res = pick(s.rng, RES_IDS);
          const amount =
            res === 'gold' ? 500 : res === 'wood' || res === 'ore' ? rndInt(s.rng, 3, 6) : rndInt(s.rng, 2, 3);
          p.res[res] += amount;
          this.say(hero, `+${amount} ${RES_NAMES[res]}`, obj.x, obj.y);
        }
        break;
    }
  }

  private async battle(setup: BattleSetup, site:{x:number;y:number}): Promise<BattleResult> {
    for (const team of [setup.att, setup.def]) {
      const player = this.state.players[team.owner];
      if (!player) continue;
      team.gold = player.res.gold;
      team.ai = player.ai;
      // Leaving the last defended town with no other hero ends the campaign.
      const losingTown = team === setup.def && setup.town;
      team.lastStand = this.townsOf(team.owner).length <= Number(losingTown) && this.heroesOf(team.owner).length === 1;
    }
    const humanIn = this.isHuman(setup.att.owner) || this.isHuman(setup.def.owner);
    const res = humanIn && this.hooks.battle ? await this.hooks.battle(setup) : autoResolve(setup, this.state.rng);
    // Only the committed result counts. A preview may be rejected in favour of manual play.
    if (humanIn) {
      const side = this.isHuman(setup.att.owner) ? 0 : 1;
      const losses = (i: number) => Object.values(res.losses[i]).reduce((n, count) => n + count, 0);
      this.stats.battles++;
      if (side === res.winner) this.stats.victories++;
      this.stats.lost += losses(side);
      this.stats.defeated += losses(1 - side);
      const won=side===res.winner;
      const outcome=won?'Victory':res.surrenderGold?'Surrender':res.fled>=0?'Retreat':'Defeat';
      const opponent=side===0?setup.def:setup.att;
      chronicle(this.state,won?'victory':'defeat',site,outcome+' · '+opponent.name,
        (side===0?setup.att:setup.def).name+' · '+losses(side)+' lost · '+losses(1-side)+' defeated');
    }
    copyArmy(setup.att.army, res.armies[0]);
    copyArmy(setup.def.army, res.armies[1]);
    const win = res.winner === 0 ? setup.att : setup.def;
    const lose = res.winner === 0 ? setup.def : setup.att;
    if (res.surrenderGold) {
      this.state.players[lose.owner].res.gold -= res.surrenderGold;
      if (win.owner >= 0) this.state.players[win.owner].res.gold += res.surrenderGold;
    }
    if (lose.hero) this.loseHero(lose.hero, res.fled >= 0 || !!res.surrenderGold, win.hero);
    if (win.hero && this.alive(win.hero)) await this.grantXp(win.hero, res.xp[res.winner]);
    return res;
  }

  private loseHero(h: Hero, canReturn: boolean, victor: Hero | null) {
    const s = this.state;
    delete h.stationedAt;
    const i = s.heroes.indexOf(h);
    if (i >= 0) s.heroes.splice(i, 1);
    if (canReturn) {
      // The committed result already emptied fleeing armies and preserved paid survivors.
      s.players[h.owner].fled.push(h);
    } else if (victor) {
      acquireArtifacts(victor,h.artifacts);
    }
  }

  /** Returns true when the hero wins. */
  async fightMonster(hero: Hero, m: MapObj): Promise<boolean> {
    if (!this.alive(hero) || !this.state.objects.includes(m) || m.type!=='monster') return false;
    const army = guardArmy(m);
    const res = await this.battle({
      att: { hero, army: hero.army, owner: hero.owner, name: hero.name },
      def: { hero: null, army, owner: -1, name: guardName(m) },
      terrain: this.state.map.terrain[m.y * this.state.map.w + m.x],
      town: false,
    },m);
    if (res.winner === 0) {
      this.removeObj(m);
      this.rewardExpedition(hero,m);
      if (m.escort && this.alive(hero)) {
        const reward = spoils(hero);
        const p = this.state.players[hero.owner];
        const choice = !p.ai && this.hooks.spoils ? await this.hooks.spoils(reward)
          : reward.room && p.res.gold >= 2000 ? 'rescue' : 'gold';
        if (choice === 'rescue' && addToArmy(hero.army,reward.id,reward.n))
          this.say(hero,'+'+reward.n+' '+CREATURES[reward.id].plural);
        else {
          p.res.gold += reward.gold;
          this.say(hero,'+'+reward.gold+' Gold');
        }
      }
    } else if (m.escort) {
      const [lead,...rest] = army.filter(t=>t!==null);
      m.creature=lead.id;
      m.count=lead.n;
      m.escort=rest;
    } else m.count = Math.max(1, armyCount(army));
    await this.checkEnd();
    return res.winner === 0;
  }

  async attackHero(hero: Hero, target: Hero): Promise<boolean> {
    const res = await this.battle({
      att: { hero, army: hero.army, owner: hero.owner, name: hero.name },
      def: { hero: target, army: target.army, owner: target.owner, name: target.name },
      terrain: levelAt(this.state.map, target.y)
        ? T_CAVERN
        : this.state.map.terrain[target.y * this.state.map.w + target.x],
      town: false,
    },target);
    await this.checkEnd();
    return res.winner === 0;
  }

  async assaultTown(hero: Hero, town: Town, visiting: Hero | null): Promise<void> {
    const terrain = this.state.map.terrain[town.y * this.state.map.w + town.x];
    const fortification = fortificationLevel(town.buildings);
    const guard = this.townHero(town) ?? null;
    const army = guard?.army ?? town.garrison;
    const att = () => ({ hero, army: hero.army, owner: hero.owner, name: hero.name });
    if (visiting) {
      const r = await this.battle({
        att: att(),
        def: { hero: visiting, army: visiting.army, owner: town.owner, name: visiting.name },
        terrain,
        town: !armyCount(army),
        fortification,
      },town);
      if (r.winner !== 0) return this.checkEnd();
    }
    if (armyCount(army) > 0) {
      const r = await this.battle({
        att: att(),
        def: { hero: guard, army, owner: town.owner, name: guard?.name ?? `${town.name} garrison` },
        terrain,
        town: true,
        fortification,
      },town);
      if (r.winner !== 0) return this.checkEnd();
    }
    const prev = town.owner;
    const downgrade = town.buildings.includes('hall4') && this.hasCapitol(hero.owner);
    if (downgrade) downgradeCapitol(town);
    if (this.isHuman(hero.owner)) this.stats.captured++;
    const fx = hero.x,
      fy = hero.y;
    town.owner = hero.owner;
    this.state.players[hero.owner].noTownDays = 0;
    hero.x = town.x;
    hero.y = town.y;
    await this.heroStep(hero, fx, fy, town.x, town.y);
    this.reveal(hero.owner, town.x, town.y - 1, VISION + 2);
    const notice = downgrade ? ' Capitol downgraded to City Hall.' : '';
    if (this.isHuman(prev) || this.isHuman(hero.owner)) {
      const lost=this.isHuman(prev);
      chronicle(this.state,lost?'loss':'claim',town,town.name+(lost?' lost':' captured'),hero.name+notice);
    }
    if (this.isHuman(prev)) await this.hooks.message?.('Town lost', `${hero.name} has captured ${town.name}!${notice}`);
    else if (this.isHuman(hero.owner)) await this.hooks.message?.('Town captured', `${town.name} is now yours.${notice}`);
    await this.checkEnd();
    if (this.state.winner === null) await this.visitTown(hero, town);
  }

  async visitTown(hero: Hero, town: Town): Promise<void> {
    this.learnSpells(hero, town);
    if (this.guildLevel(town) > 0) hero.mana = Math.max(hero.mana, maxMana(hero));
    if (this.isHuman(hero.owner)) await this.hooks.townVisit?.(hero, town);
    else this.mergeGarrison(town, hero);
  }

  guildSpells(town: Town, level: number) {
    // Keep existing guild rolls intact, including towns in older saves.
    const travel = TRAVEL_SPELLS.filter(s => s.level === level &&
      (s.id !== 'summonBoat' || this.state.map.levels)).map(s => s.id);
    const combat = level >= 4 ? SPELL_LIST.filter(s => s.level === level && s.kind !== 'travel').map(s => s.id)
      : town.spells[level - 1] ?? [];
    return [...new Set([...combat, ...travel])];
  }

  learnSpells(hero: Hero, town: Town): string[] {
    const learned: string[] = [];
    const level = Math.min(this.guildLevel(town), maxSpellLevel(hero.skills.spellWisdom));
    for (let l = 0; l < level; l++) {
      for (const id of this.guildSpells(town, l + 1)) {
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
      // Only offer a specialization the hero can already use.
      if (s.id in SCHOOLS && !hero.spells.some(id => SPELLS[id].school === s.id)) return false;
      return lvl > 0 ? lvl < 3 : known.length < MAX_SKILLS;
    }).map((s) => s.id);
    const choices = shuffle(this.state.rng, pool).slice(0, 2);
    // Give players a predictable chance to pursue magic before their skill slots fill.
    if (hero.level % 3 === 0 && pool.includes('spellWisdom') && !choices.includes('spellWisdom')) {
      choices[1] = 'spellWisdom';
    }
    return choices;
  }

  async grantXp(hero: Hero, amount: number, source: { x: number; y: number } = hero): Promise<void> {
    const gained = earnedXp(hero, amount);
    hero.xp += gained;
    if (gained > 0 && this.isHuman(hero.owner)) {
      const cue = hero.xp >= xpForLevel(hero.level + 1) ? 'levelUp' : 'experience';
      this.hooks.toast?.(`+${gained} Experience`, source.x, source.y, cue);
    }
    while (hero.xp >= xpForLevel(hero.level + 1)) {
      hero.level++;
      const stat = this.rollStat(hero);
      hero[stat]++;
      if (this.isHuman(hero.owner)) chronicle(this.state,'level',source,hero.name+' · Level '+hero.level,'+1 '+STAT_NAMES[stat]);
      if (stat === 'kn') hero.mana += 10;
      const choices = this.skillChoices(hero);
      let chosen = choices[0];
      if (choices.length && this.isHuman(hero.owner) && this.hooks.levelUp) {
        chosen = await this.hooks.levelUp(hero, { level: hero.level, stat, choices });
      }
      if (chosen) hero.skills[chosen] = (hero.skills[chosen] ?? 0) + 1;
      if (chosen === 'spellWisdom') {
        const town = this.townsOf(hero.owner).find(t => this.townHero(t) === hero || this.visitingHero(t) === hero);
        if (town) this.learnSpells(hero, town);
      }
    }
  }

  // ---------- towns ----------

  private hasCapitol(owner: number) {
    return this.state.towns.some((town) => town.owner === owner && town.buildings.includes('hall4'));
  }

  /** Returns why a building cannot be built, or null when it can. */
  buildError(t: Town, id: string): string | null {
    const b = buildingDef(t.faction, id);
    if (!b || !this.state.towns.includes(t)) return 'Unavailable';
    if (t.buildings.includes(id)) return 'Already built';
    if (id === 'hall4' && this.hasCapitol(t.owner)) return 'Already built in another town';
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
    if (this.isHuman(t.owner)) this.stats.built++;
    t.built = true;
    if (b.creature) t.avail[b.creature] = (t.avail[b.creature] ?? 0) + CREATURES[b.creature].growth;
    for (const visitor of [this.visitingHero(t), this.townHero(t)]) {
      if (!b.guild || !visitor) continue;
      this.learnSpells(visitor, t);
      visitor.mana = Math.max(visitor.mana, maxMana(visitor));
    }
    return true;
  }

  /** Both ranks draw from the original dwelling's single stock. */
  trainedRank(t: Town, base: string): string {
    const c = CREATURES[base];
    return c.upgradeId && c.faction === t.faction && t.buildings.includes(`dwell${c.tier}Plus`)
      ? c.upgradeId
      : base;
  }

  /** Existing troops can train in the local garrison even without a commander. */
  promotion(t: Town, army: Army, slot: number) {
    if (!this.state.towns.includes(t) || t.owner !== this.state.current || this.state.winner !== null) return;
    const gate = this.visitingHero(t),
      commander = this.townHero(t);
    if (army !== gate?.army && army !== (commander?.army ?? t.garrison)) return;
    const stack = army[slot];
    if (!stack || !Number.isInteger(slot)) return;
    const base = CREATURES[stack.id],
      elite = CREATURES[this.trainedRank(t, stack.id)];
    if (elite === base) return;
    const cost = promotionCost(elite);
    const max = Math.min(stack.n, maxAffordable(this.state.players[t.owner].res, cost));
    const wholeOnly = !army.some((s) => !s || s.id === elite.id);
    return { base, elite, cost, count: stack.n, wholeOnly, max: wholeOnly && max < stack.n ? 0 : max };
  }

  promote(t: Town, army: Army, slot: number, n: number): boolean {
    const quote = this.promotion(t, army, slot);
    if (!quote || !Number.isSafeInteger(n) || n < 1 || n > quote.max || (quote.wholeOnly && n !== quote.count))
      return false;
    const { elite, cost, count } = quote;
    if (n === count && !army.some((s) => s?.id === elite.id)) {
      army[slot] = { id: elite.id, n };
    } else {
      if (!addToArmy(army, elite.id, n)) return false;
      if (n === count) army[slot] = null;
      else army[slot]!.n -= n;
    }
    pay(this.state.players[t.owner].res, cost, n);
    return true;
  }

  /** Recruits join the visitor first, then the commander, otherwise the town itself. */
  recruitmentTarget(t: Town) {
    if (!this.state.towns.includes(t) || t.owner !== this.state.current || this.state.winner !== null) return null;
    const gate = this.heroAt(t.x, t.y);
    if (gate && gate.owner !== t.owner) return null;
    return gate ?? this.townHero(t) ?? { name: 'Garrison', army: t.garrison };
  }

  recruitLimit(t: Town, cid: string): number {
    const target = this.recruitmentTarget(t);
    const c = CREATURES[cid];
    if (
      !target ||
      !c ||
      c.faction !== t.faction ||
      !t.buildings.includes('dwell' + c.tier) ||
      (c.baseId && this.trainedRank(t, c.baseId) !== cid) ||
      !target.army.some((stack) => !stack || stack.id === cid)
    )
      return 0;
    return Math.min(t.avail[c.baseId ?? cid] ?? 0, maxAffordable(this.state.players[t.owner].res, c.cost));
  }

  recruit(t: Town, cid: string, n: number): number {
    const target = this.recruitmentTarget(t);
    if (!target || !Number.isInteger(n) || n <= 0) return 0;
    n = Math.min(n, this.recruitLimit(t, cid));
    if (!n || !addToArmy(target.army, cid, n)) return 0;
    pay(this.state.players[t.owner].res, CREATURES[cid].cost, n);
    t.avail[CREATURES[cid].baseId ?? cid] -= n;
    if (this.isHuman(t.owner)) this.stats.recruited += n;
    return n;
  }

  /** Reserve the strongest dwellings first, including shared resources and army slots. */
  recruitmentPlan(t: Town, basic = new Set<string>()) {
    const target = this.recruitmentTarget(t);
    const orders: { id: string; n: number }[] = [];
    const cost: Partial<Resources> = {};
    if (!target) return { orders, cost, total: 0 };
    const wallet = this.state.players[t.owner].res;
    const remaining = { ...wallet };
    const army = emptyArmy();
    copyArmy(army, target.army);
    for (const b of [...buildingsFor(t.faction)].reverse()) {
      if (!b.creature || !t.buildings.includes(b.id)) continue;
      const id = basic.has(b.creature) ? b.creature : this.trainedRank(t, b.creature),
        cost = CREATURES[id].cost;
      const n = Math.min(t.avail[b.creature] ?? 0, maxAffordable(remaining, cost));
      if (n <= 0 || !addToArmy(army, id, n)) continue;
      pay(remaining, cost, n);
      orders.push({ id, n });
    }
    for (const id of RES_IDS) if (wallet[id] !== remaining[id]) cost[id] = wallet[id] - remaining[id];
    return { orders, cost, total: armyCount(orders) };
  }

  recruitAll(t: Town, basic?: Set<string>): number {
    const { orders } = this.recruitmentPlan(t, basic);
    return orders.reduce((sum, order) => sum + this.recruit(t, order.id, order.n), 0);
  }

  /** Heroes on offer in the tavern: retreated heroes first, then fresh ones. */
  tavernOffers(t: Town): { hero?: Hero; defId: string }[] {
    const s = this.state;
    const p = s.players[t.owner];
    // Shuffle before excluding hired heroes so only vacant seats are refilled.
    const rng = { s: s.seed ^ Math.imul(t.id, 0x9e3779b1) ^ Math.imul(weekOf(s.day), 0x85ebca6b) };
    const roster = shuffle(rng,[...HERO_DEFS]);
    let pool = roster.filter(d=>!s.usedHeroes.includes(d.id));
    if (!pool.length) {
      // A long campaign can exhaust all fifty templates. Never strand a player
      // with towns but no hireable heroes, or duplicate an active or returning hero.
      const reserved = new Set([...s.heroes,...s.players.flatMap(p=>p.fled)].map(h=>h.defId));
      pool = roster.filter(d=>!reserved.has(d.id));
    }
    const locals = pool.filter((d) => d.faction === t.faction);
    const visitors = pool.filter((d) => d.faction !== t.faction);
    const fresh = [...locals.slice(0, 2), ...visitors, ...locals.slice(2)]
      .slice(0, 3)
      .map((d) => ({ defId: d.id }));
    return [...p.fled.map((h) => ({ hero: h, defId: h.defId })), ...fresh];
  }

  /** Troops supplied by the local tavern after a retreat. */
  returningStack(t: Town) {
    return { id: buildingDef(t.faction, 'dwell1').creature!, n: 10 };
  }

  hireCost(hero?: Hero) {
    return hero && armyCount(hero.army) ? 0 : HERO_COST;
  }

  hireError(t: Town, hero?: Hero): string | null {
    const p = this.state.players[t.owner];
    if (!t.buildings.includes('tavern')) return 'Requires a Tavern';
    if (this.heroesOf(p.id).length >= HERO_LIMIT) return 'Hero limit reached';
    if (p.res.gold < this.hireCost(hero)) return 'Not enough gold';
    if (!this.freeSpotNear(t)) return 'No room at the gate';
    return null;
  }

  private freeSpotNear(t: Town) {
    const s = this.state,
      { w, h } = s.map;
    const spots = [
      [0, 0],
      [0, 1],
      [-1, 1],
      [1, 1],
      [-1, 0],
      [1, 0],
      [0, 2],
      [-1, 2],
      [1, 2],
    ];
    for (const [dx, dy] of spots) {
      const x = t.x + dx,
        y = t.y + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const i = y * w + x;
      const open = tilePassable(s.map, i) && s.map.terrain[i] !== T_WATER;
      if (open && !this.heroAt(x, y) && !this.objAt(x, y) && !this.monsterNear(x, y)) return { x, y };
    }
    return null;
  }

  hire(t: Town, offer: { hero?: Hero; defId: string }): Hero | null {
    if (this.hireError(t, offer.hero)) return null;
    if (!this.tavernOffers(t).some((o) => o.defId === offer.defId && o.hero === offer.hero)) return null;
    const cost = this.hireCost(offer.hero);
    const p = this.state.players[t.owner];
    const spot = this.freeSpotNear(t)!;
    let h: Hero;
    if (offer.hero) {
      h = offer.hero;
      p.fled.splice(p.fled.indexOf(h), 1);
      h.x = spot.x;
      h.y = spot.y;
      if (!armyCount(h.army)) h.army[0] = this.returningStack(t);
      this.state.heroes.push(h);
    } else {
      h = this.spawnHero(offer.defId, p.id, spot.x, spot.y);
    }
    h.owner = p.id;
    h.move = maxMove(h);
    p.res.gold -= cost;
    this.reveal(p.id, spot.x, spot.y, VISION);
    if (spot.x === t.x && spot.y === t.y) this.learnSpells(h, t);
    return h;
  }

  private atSite(hero: Hero, site: MapObj) {
    return (
      this.alive(hero) &&
      hero.stationedAt === undefined &&
      hero.owner === this.state.current &&
      this.state.objects.includes(site) &&
      Math.max(Math.abs(hero.x - site.x), Math.abs(hero.y - site.y)) === 1 &&
      !this.monsterNear(site.x, site.y) &&
      this.state.winner === null
    );
  }

  wildLimit(hero: Hero, site: MapObj) {
    if (site.type !== 'habitat' || !site.creature || !hero.army.some((a) => !a || a.id === site.creature)) return 0;
    return Math.min(
      site.count ?? 0,
      maxAffordable(this.state.players[hero.owner].res, CREATURES[site.creature].cost),
    );
  }

  hireWild(hero: Hero, site: MapObj, n: number) {
    if (!this.atSite(hero, site) || !Number.isSafeInteger(n) || n <= 0 || n > this.wildLimit(hero, site)) return 0;
    const id = site.creature!;
    if (!addToArmy(hero.army, id, n)) return 0;
    pay(this.state.players[hero.owner].res, CREATURES[id].cost, n);
    site.count! -= n;
    if (this.isHuman(hero.owner)) this.stats.recruited += n;
    return n;
  }

  tradeAtMarket(hero: Hero, site: MapObj, from: ResId, to: ResId, lots: number) {
    return site.type === 'market' && this.atSite(hero, site) && this.exchangeResources(from, to, lots);
  }

  trade(town: Town, from: ResId, to: ResId, lots = 1): boolean {
    return (
      town.buildings.includes('market') &&
      town.owner === this.state.current &&
      this.exchangeResources(from, to, lots)
    );
  }

  private exchangeResources(from: ResId, to: ResId, lots: number) {
    if (from === to || !RES_IDS.includes(from) || !RES_IDS.includes(to) || !Number.isSafeInteger(lots) || lots < 1)
      return false;
    const wallet = this.state.players[this.state.current].res;
    const { give, receive } = marketRate(from, to);
    if (lots > Math.floor(wallet[from] / give) || !Number.isSafeInteger(wallet[to] + lots * receive)) return false;
    wallet[from] -= give * lots;
    wallet[to] += receive * lots;
    return true;
  }

  income(p: Player, day = this.state.day): Resources {
    const inc: Resources = { gold: 0, wood: 0, ore: 0, mercury: 0, sulfur: 0, crystal: 0, gems: 0 };
    for (const t of this.townsOf(p.id)) {
      let gold = 0;
      for (const b of buildingsFor(t.faction))
        if (b.income && t.buildings.includes(b.id)) gold = Math.max(gold, b.income);
      inc.gold += gold;
    }
    for (const o of this.state.objects) {
      if (o.type === 'mine' && o.owner === p.id)
        inc[o.res!] += o.res === 'gold' ? 1000 : o.res === 'wood' || o.res === 'ore' ? 2 : 1;
    }
    for (const k of RES_IDS) inc[k] = Math.round(inc[k] * (k === 'gold' ? p.incomeMult : 1));
    inc.gold += TRIBUTE * this.state.objects.filter(o => o.type === 'beacon' && o.owner === p.id).length;
    const policy = decree(p);
    if (policy === 'works') { inc.wood++; inc.ore++; }
    if (policy === 'trade') inc.gold += TRADE_GOLD;
    if (policy === 'alchemy') inc[rareResource(day)]++;
    return inc;
  }

  // ---------- turns ----------

  private heroStep(hero: Hero, fx: number, fy: number, tx: number, ty: number, door = false) {
    const { current, map, lastEnemyMoves } = this.state;
    if (lastEnemyMoves && current === hero.owner && current !== this.human.id) {
      // Record only what the player could see then. Never join segments through
      // fog, a portal or a change of map layer, even if later fully explored.
      const from = fy * map.w + fx, to = ty * map.w + tx;
      const seen = this.human.explored;
      const start = (tile: number) => {
        const trail = { heroId: hero.id, defId: hero.defId, owner: hero.owner, tiles: [tile] };
        lastEnemyMoves.push(trail);
        return trail;
      };
      let trail = lastEnemyMoves.at(-1);
      if (seen[from] && (trail?.heroId !== hero.id || trail.tiles.at(-1) !== from)) trail = start(from);
      if (seen[to]) {
        if (seen[from] && trail && !door && levelAt(map, fy) === levelAt(map, ty)) trail.tiles.push(to);
        else start(to);
      }
    }
    return this.hooks.heroStep?.(hero, fx, fy, tx, ty, door);
  }

  /** Ends the human's turn: every AI player moves, then a new day dawns. */
  async endTurn(): Promise<void> {
    const s = this.state;
    s.lastEnemyMoves = [];
    for (const p of s.players) {
      if (!p.ai || !p.alive || s.winner !== null) continue;
      s.current = p.id;
      await this.hooks.enemyTurn?.(p);
      await aiTurn(this, p);
      await this.checkEnd();
    }
    s.current = 0;
    if (s.winner === null) await this.newDay();
    this.hooks.changed?.();
  }

  private async newDay() {
    const s = this.state;
    s.day++;
    const newWeek = (s.day - 1) % 7 === 0;
    deliverCaravans(this);
    for (const p of s.players) {
      if (!p.alive) continue;
      if (p.pendingEdict) {
        p.edict = p.pendingEdict;
        p.edictWeek = weekOf(s.day - 1);
        delete p.pendingEdict;
      }
      const inc = this.income(p,s.day-1);
      for (const k of RES_IDS) p.res[k] += inc[k];
      p.noTownDays = this.townsOf(p.id).length ? 0 : p.noTownDays + 1;
    }
    for (const h of s.heroes) {
      h.move = maxMove(h);
      const extra = decree(s.players[h.owner]) === 'study' ? STUDY_MANA : 0;
      h.mana = Math.min(maxMana(h), h.mana + 1 + Math.floor(heroStat(h, 'kn') / 4) + extra);
      const t = this.townAt(h.x, h.y);
      if (t && t.owner === h.owner && this.guildLevel(t) > 0) h.mana = Math.max(h.mana, maxMana(h));
    }
    for (const t of s.towns) {
      t.built = false;
      if (newWeek && t.owner>=0) this.grow(t);
    }
    if (newWeek) {
      for (const o of s.objects) if (o.type === 'monster') {
        o.count = Math.ceil(o.count! * 1.1);
        for (const unit of o.escort ?? []) unit.n = Math.ceil(unit.n*1.1);
      }
      for (const o of s.objects) if (o.type === 'habitat') o.count! += habitatGrowth(o.creature!);
    }
    await this.checkEnd();
    if (s.winner === null && s.dominion) {
      updateDominion(s, true);
      if (s.winner !== null) this.hooks.gameOver?.(s.winner);
    }
  }

  async checkEnd() {
    const s = this.state;
    if (s.winner !== null) return;
    const defeated: Player[] = [];
    for (const p of s.players) {
      if (!p.alive) continue;
      const towns = this.townsOf(p.id).length,
        heroes = this.heroesOf(p.id).length;
      if (towns === 0 && (heroes === 0 || p.noTownDays >= 7)) {
        p.alive = false;
        for (const o of s.objects) if (o.type === 'beacon' && o.owner === p.id) o.owner = -1;
        updateDominion(s);
        defeated.push(p);
        s.heroes = s.heroes.filter((h) => h.owner !== p.id);
      }
    }
    const alive = s.players.filter((p) => p.alive);
    if (!this.human.alive) s.winner = alive.length ? alive[0].id : 1;
    else if (alive.length === 1) s.winner = 0;
    for (const player of defeated) {
      await this.hooks.message?.('Kingdom news', `The ${playerColorName(player)} player is defeated.`);
    }
    if (s.winner !== null) this.hooks.gameOver?.(s.winner);
  }
}
