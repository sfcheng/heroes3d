import { eventKinds, HISTORY_LIMIT } from './chronicle';
import { BEACON_NAMES, dominion, HOLD_DAYS } from './beacons';
import { T_ASH } from './types';
import { buildingsFor, downgradeCapitol, HERO_LIMIT } from '../data/buildings';
import { CREATURES } from '../data/creatures';
import { ARTIFACTS, HEROES, SKILLS } from '../data/heroes';
import { SPELLS } from '../data/spells';
import { contracts, type Contract } from './expeditions';
import { maxMana, maxMove, weekOf, xpForLevel } from './rules';
import { validEquipment, worn } from './relics';
import { habitats } from './sites';
import { tilePassable } from './path';
import {
  ARMY_SLOTS,
  EDICTS,
  FACTIONS,
  RES_IDS,
  STAT_NAMES,
  T_WATER,
  T_STAIRS,
  type Army,
  type GameState,
  type Hero,
} from './types';

export const AUTO_KEY = 'hero3d-save-v1';
export const AUTO_SLOTS = [AUTO_KEY, AUTO_KEY + ':previous', AUTO_KEY + ':older'];
export const SLOT_PREFIX = 'hero3d-slot-v1:';
export const MAX_FILE = 4 * 1024 * 1024;

export interface Destination {
  x: number;
  y: number;
  friendId?: number;
}

export function encodeSave(state: GameState, selected: number | null, routes = new Map<number, Destination>()) {
  return JSON.stringify({ ...state, savedAt: Date.now(), selected, routes: [...routes] });
}

type SaveStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function latestSave(store: SaveStore) {
  for (const key of AUTO_SLOTS) {
    const raw = store.getItem(key);
    if (!raw) continue;
    const saved = decodeSave(raw);
    if (saved) return { ...saved, recovered: key !== AUTO_KEY };
  }
  return null;
}

// Keep the original key compatible with older clients. Storage.setItem is
// atomic per key. Commit the new snapshot first and rotate only on success.
export function writeAutosave(store: SaveStore, raw: string) {
  const previous = store.getItem(AUTO_KEY);
  const [, recent, older] = AUTO_SLOTS;
  const validPrevious = previous && decodeSave(previous);
  // An unchanged quick save followed by End Turn should not evict a turn.
  if (validPrevious && previous.replace(/,"savedAt":\d+/, '') === raw.replace(/,"savedAt":\d+/, '')) return;
  try {
    store.setItem(AUTO_KEY, raw);
  } catch (error) {
    if (!(error instanceof Error) || error.name !== 'QuotaExceededError' || !validPrevious) throw error;
    // Never delete a named slot or the last playable turn to make space.
    store.removeItem(older);
    try {
      store.setItem(AUTO_KEY, raw);
    } catch (retry) {
      if (!(retry instanceof Error) || retry.name !== 'QuotaExceededError') throw retry;
      store.removeItem(recent);
      store.setItem(AUTO_KEY, raw);
    }
  }
  if (!validPrevious) return;
  try {
    const backup = store.getItem(recent);
    if (backup && decodeSave(backup)) store.setItem(older, backup);
  } catch {
    /* A full browser can still retain the most recent turn. */
  }
  try {
    store.setItem(recent, previous);
  } catch {
    /* The primary autosave is already committed. */
  }
}

const integer = (n: unknown, min = 0, max = Number.MAX_SAFE_INTEGER) =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max;
const known = (table: object, id: unknown) => typeof id === 'string' && Object.hasOwn(table, id);
const label = (s: unknown) => typeof s === 'string' && s.length <= 120 && !/[<>"&]/.test(s);
const list = <T>(a: T[], check: (item: T) => boolean) => Array.isArray(a) && a.every(check);
const army = (a: Army) =>
  a.length === ARMY_SLOTS && list(a, (s) => s === null || (known(CREATURES, s.id) && integer(s.n, 1)));
const spells = (a: string[]) => list(a, (id) => known(SPELLS, id));
const faction = (f: string) => FACTIONS.some((id) => id === f);

// Files come from outside the game. Check the board, object references and
// display strings before creating any renderers or replacing a running game.
function valid(s: GameState) {
  if (
    s.version !== 1 ||
    !integer(s.day, 1) ||
    !integer(s.seed, -Number.MAX_SAFE_INTEGER) ||
    !integer(s.difficulty, 0, 2) ||
    !integer(s.rng.s, -2147483648, 2147483647) ||
    s.current !== 0 ||
    s.winner !== null ||
    !integer(s.nextId, 1)
  )
    return false;
  if (s.stats !== undefined) {
    const v = s.stats;
    if (
      !integer(v.fromDay, 1, s.day) ||
      !integer(v.victories, 0, v.battles) ||
      ![v.battles, v.lost, v.defeated, v.captured, v.built, v.mines, v.recruited].every((n) => integer(n))
    )
      return false;
  }
  const { w, h, terrain, decor, tileH, name } = s.map;
  const levels = s.map.levels;
  if (!integer(w, 1, 160) || !integer(h, 1, levels === 2 ? 320 : 160) || (name !== undefined && !label(name)))
    return false;
  if (levels !== undefined && ((levels !== 1 && levels !== 2) || h !== w * levels)) return false;
  const tiles = (a: number[], max: number) => a.length === w * h && list(a, (n) => integer(n, 0, max));
  if (
    !tiles(terrain, levels ? T_STAIRS : T_ASH) ||
    (s.boats !== undefined &&
      (!levels ||
        !list(s.boats, (i) => integer(i, 0, w * w - 1) && terrain[i] === T_WATER) ||
        new Set(s.boats).size !== s.boats.length)) ||
    terrain.some((t, i) => t === T_STAIRS && (levels !== 2 || terrain[(i + w * w) % terrain.length] !== T_STAIRS)) ||
    !tiles(decor, 3) ||
    tileH.length !== w * h ||
    !list(tileH, (n) => Number.isFinite(n) && Math.abs(n) < 100)
  )
    return false;
  if (
    !integer(s.players.length, 2, 4) ||
    s.heroes.length > s.players.length * HERO_LIMIT ||
    !integer(s.towns.length, 1, 16) ||
    s.objects.length > w * h
  )
    return false;
  const owner = (n: number) => integer(n, 0, s.players.length - 1);
  if (s.startingSeat!==undefined && !owner(s.startingSeat)) return false;
  if (s.chronicle!==undefined && (s.chronicle.length>HISTORY_LIMIT || !list(s.chronicle,e=>
    eventKinds.includes(e.kind) && integer(e.day,1,s.day) && label(e.title) && label(e.detail) &&
    integer(e.x,0,w-1) && integer(e.y,0,h-1)))) return false;
  if (s.lastEnemyMoves !== undefined) {
    let total = 0;
    if (!list(s.lastEnemyMoves, trail => {
      if (!integer(trail.heroId, 1, s.nextId - 1) || !owner(trail.owner) || !trail.owner ||
          !known(HEROES, trail.defId) || !Array.isArray(trail.tiles) || !trail.tiles.length) return false;
      total += trail.tiles.length;
      return total <= 4096 && trail.tiles.every((tile, i) => {
        if (!integer(tile, 0, w*h - 1) || !s.players[0].explored[tile]) return false;
        if (!i) return true;
        const prev = trail.tiles[i-1];
        return Math.floor(prev/(w*w)) === Math.floor(tile/(w*w)) &&
          Math.max(Math.abs(tile%w - prev%w), Math.abs(Math.floor(tile/w) - Math.floor(prev/w))) === 1;
      });
    })) return false;
  }
  const ids = new Set<number>();
  const placed = ({ id, x, y }: { id: number; x: number; y: number }) => {
    if (!integer(id, 1, s.nextId - 1) || ids.has(id) || !integer(x, 0, w - 1) || !integer(y, 0, h - 1)) return false;
    ids.add(id);
    return true;
  };
  const hero = (a: Hero) =>
    placed(a) &&
    owner(a.owner) &&
    known(HEROES, a.defId) &&
    label(a.name) &&
    label(a.cls) &&
    faction(a.faction) &&
    army(a.army) &&
    spells(a.spells) &&
    list(a.artifacts, (id) => known(ARTIFACTS, id)) &&
    (a.equipped===undefined || (Array.isArray(a.equipped) && validEquipment(a.artifacts,a.equipped))) &&
    list(a.visited, (n) => integer(n)) &&
    [a.atk, a.def, a.sp, a.kn, a.mana, a.move, a.xp].every((n) => Number.isFinite(n) && n >= 0) &&
    integer(a.level, 1) &&
    a.xp < xpForLevel(a.level + 1) &&
    Object.entries(a.skills).every(([id, n]) => known(SKILLS, id) && integer(n, 0, 3));
  if (
    !list(s.usedHeroes, (id) => known(HEROES, id)) ||
    !list(
      s.players,
      (p) =>
        s.players[p.id] === p &&
        owner(p.id) &&
        label(p.name) &&
        faction(p.faction) &&
        integer(p.color) &&
        p.ai === (p.id !== 0) &&
        typeof p.alive === 'boolean' &&
        Number.isFinite(p.incomeMult) &&
        integer(p.noTownDays) &&
        (p.contracts === undefined || (p.contracts !== null && typeof p.contracts === 'object' &&
          !Array.isArray(p.contracts) && Object.entries(p.contracts).every(([id,w]) =>
            contracts.includes(id as Contract) && integer(w,0,weekOf(s.day))))) &&
        (p.edict === undefined || EDICTS.includes(p.edict)) &&
        (p.edictWeek === undefined || integer(p.edictWeek,0,weekOf(s.day))) &&
        (p.pendingEdict === undefined || (EDICTS.includes(p.pendingEdict) && p.edictWeek !== weekOf(s.day))) &&
        tiles(p.explored, 1) &&
        list(p.fled, hero) &&
        RES_IDS.every((k) => integer(p.res[k])),
    )
  )
    return false;
  if (
    !list(
      s.towns,
      (t) =>
        placed(t) &&
        (t.owner===-1 || owner(t.owner)) &&
        label(t.name) &&
        faction(t.faction) &&
        army(t.garrison) &&
        typeof t.built === 'boolean' &&
        t.buildings.includes('hall1') &&
        list(t.buildings, (id) => buildingsFor(t.faction).some((b) => b.id === id &&
          (!b.upgrade || b.requires.every(required=>t.buildings.includes(required))))) &&
        t.spells.length === 3 &&
        list(t.spells, spells) &&
        Object.entries(t.avail).every(([id, n]) => known(CREATURES, id) && !CREATURES[id].baseId && integer(n)),
    )
  )
    return false;
  if (s.caravans !== undefined && !list(s.caravans,c=>
    owner(c.owner) && integer(c.arrival,1,s.day+10) &&
    s.towns.some(t=>t.id===c.origin) && s.towns.some(t=>t.id===c.destination) &&
    Array.isArray(c.cargo) && integer(c.cargo.length,1,7) &&
    c.cargo.every(stack=>known(CREATURES,stack.id) && integer(stack.n,1))
  )) return false;
  if (
    !list(
      s.heroes,
      (a) =>
        hero(a) &&
        a.army.some(Boolean) &&
        (a.stationedAt === undefined ||
          s.towns.some((t) => t.id === a.stationedAt && t.owner === a.owner && t.x === a.x && t.y === a.y)),
    )
  )
    return false;
  if (s.players.some(p => s.heroes.filter(hero => hero.owner === p.id).length > HERO_LIMIT)) return false;
  const doors = new Map<number,GameState['objects'][number]>();
  const validObjects = list(s.objects, (o) => {
    if (!placed(o)) return false;
    switch (o.type) {
      case 'door': {
        const at=o.y*w+o.x;
        if (!integer(o.link,0,w*h-1) || o.link===at || doors.has(at) ||
            !tilePassable(s.map,at) || terrain[at]===T_WATER || terrain[at]===T_STAIRS ||
            !['both','entrance','exit'].includes(o.doorMode!)) return false;
        doors.set(at,o);
        return true;
      }
      case 'market': return true;
      case 'shrine': return known(SPELLS,o.spell);
      case 'habitat': return known(habitats,o.creature) && integer(o.count);
      case 'monster':
        return known(CREATURES, o.creature) && integer(o.count, 1) &&
          (o.escort === undefined || (o.escort.length <= 2 &&
            list(o.escort, t => known(CREATURES,t.id) && integer(t.n,1))));
      case 'beacon':
        return integer(o.beacon,0,BEACON_NAMES.length-1) && (o.owner === -1 || owner(o.owner!));
      case 'mine':
        return RES_IDS.includes(o.res!) && (o.owner === -1 || owner(o.owner!));
      case 'resource':
        return RES_IDS.includes(o.res!) && integer(o.amount, 1);
      case 'artifact':
        return known(ARTIFACTS, o.artifact);
      case 'statStone':
        return known(STAT_NAMES, o.stat);
      case 'chest':
        return integer(o.amount, 1) && (o.prize === undefined || integer(o.prize,1,3));
      case 'windmill':
        return integer(o.week, -1);
      case 'learnStone':
      case 'well':
        return true;
      default:
        return false;
    }
  });
  if (!validObjects) return false;
  const {sites, leader} = dominion(s);
  if (s.objects.filter(o=>o.prize !== undefined).length > 1 || s.objects.some(o=>o.prize !== undefined && o.type !== 'chest')) return false;
  if (sites.length && (![3,5].includes(sites.length) || new Set(sites.map(o => o.beacon)).size !== sites.length)) return false;
  if (s.dominion !== undefined && (!s.dominion || !leader || s.dominion.owner !== leader.id ||
      !integer(s.dominion.days,0,HOLD_DAYS-1))) return false;
  if (leader && !s.dominion) return false;
  for (const [at,door] of doors) {
    const other=doors.get(door.link!);
    const expected=door.doorMode==='both'?'both':door.doorMode==='entrance'?'exit':'entrance';
    if (!other || other.link!==at || other.doorMode!==expected) return false;
  }
  return true;
}

export function decodeSave(raw: string) {
  try {
    if (raw.length > MAX_FILE) return null;
    const { savedAt, selected, routes, ...state } = JSON.parse(raw);
    const game = state as GameState;
    if (!valid(game)) return null;
    // Older saves stacked every carried artifact. Keep all copies and
    // fit the first item in each slot, including heroes waiting in taverns.
    for(const hero of [...game.heroes,...game.players.flatMap(p=>p.fled)]) {
      if(hero.equipped===undefined && hero.artifacts.length) {
        hero.equipped=worn(hero);
        if(hero.equipped.length<hero.artifacts.length) {
          hero.move=Math.min(hero.move,maxMove(hero));
          hero.mana=Math.min(hero.mana,maxMana(hero));
        }
      }
    }
    // Legacy campaigns could have several Capitols. Retain the first per owner in save order.
    const capitals = new Set<number>();
    for (const town of game.towns) {
      if (!town.buildings.includes('hall4')) continue;
      if (capitals.has(town.owner)) downgradeCapitol(town);
      capitals.add(town.owner);
    }
    // Only restore destinations. Terrain, guards and movement can change between days.
    const destinations = new Map<number, Destination>();
    const own = (id: number) => game.heroes.some((h) => h.id === id && h.owner === 0 && h.stationedAt === undefined);
    if (Array.isArray(routes))
      for (const entry of routes) {
        if (!Array.isArray(entry)) continue;
        const [id, d] = entry;
        if (!own(id) || !d || !integer(d.x, 0, game.map.w - 1) || !integer(d.y, 0, game.map.h - 1)) continue;
        if (d.friendId !== undefined && !own(d.friendId)) continue;
        destinations.set(id, { x: d.x, y: d.y, friendId: d.friendId });
      }
    return {
      state: game,
      destinations,
      savedAt: integer(savedAt, 1, 8640000000000000) ? savedAt : 0,
      selected: integer(selected, 1) ? selected : null,
    };
  } catch {
    return null;
  }
}
