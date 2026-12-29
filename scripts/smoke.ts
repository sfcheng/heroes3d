/**
 * Headless smoke test for the game rules: generates maps, plays AI-vs-AI
 * campaigns and stress-tests the battle engine. Run with `npm run smoke`.
 */
import { existsSync } from 'node:fs';
import { buildingDef, buildingsFor, fortificationLevel, HERO_COST, marketRate } from '../src/data/buildings';
import { plans, plotOf, street } from '../src/render/townPlans';
import { CREATURE_LIST, CREATURES } from '../src/data/creatures';
import { contactSound, strikeSound } from '../src/ui/strikeSounds';
import { mapAction } from '../src/ui/adventureCursors';
import { CLASS_WEIGHTS, HERO_DEFS, HEROES } from '../src/data/heroes';
import { FACTIONS } from '../src/game/types';
import { aiTurn } from '../src/game/ai';
import { autoResolve, previewBattle } from '../src/game/combatAI';
import { Combat, CW, GATE, WALL, unitHp, type CEvent } from '../src/game/combat';
import { Game } from '../src/game/game';
import { castTravel, travelTargets } from '../src/game/travelMagic';
import { SCHOOLS, SPELL_LIST, SPELLS, spellDesc } from '../src/data/spells';
import { decodeSave, encodeSave } from '../src/game/saves';
import { MAPS, type Scenario } from '../src/game/mapgen';
import { flood, tilePassable } from '../src/game/path';
import { armyPower, earnedXp, emptyArmy, heroPower, quantityWord, scoutArmy, transferTroops, xpForLevel } from '../src/game/rules';
import { RES_IDS, T_MOUNTAIN, T_WATER, T_PORT, T_STAIRS, T_SAND, T_SNOW, T_MARSH, T_ASH,
  T_LAVA, T_CAVERN } from '../src/game/types';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error('ASSERT: ' + msg);
}

function printMap(g: Game) {
  const { w, h, terrain, decor } = g.state.map;
  const rows: string[] = [];
  for (let y = 0; y < h; y++) {
    let row = '';
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const o = g.objAt(x, y);
      row += g.townAt(x, y) ? 'T'
        : g.heroAt(x, y) ? 'H'
        : o ? (o.type === 'monster' ? 'm' : o.type === 'mine' ? 'M' : o.type === 'artifact' ? 'a' : 'o')
        : decor[i] === 3 ? '#'
        : terrain[i] === T_WATER ? '~'
        : terrain[i] === T_MOUNTAIN ? '^'
        : decor[i] ? 't'
        : terrain[i] === 4 ? '=' : '.';
    }
    rows.push(row);
  }
  console.log(rows.join('\n'));
}

async function checkWisdom() {
  const g = Game.create({ scenario: MAPS[0], difficulty: 1 });
  const town = g.townsOf(0)[0], hero = g.visitingHero(town)!;
  town.buildings.push('guild1','guild2','guild3','guild4','guild5');
  hero.skills = { wisdom: 1 };
  g.learnSpells(hero, town);
  assert(earnedXp(hero,100) === 115 && hero.spells.every(id => SPELLS[id].level <= 2), 'Enlightenment is separate from Wisdom');
  for (let rank = 1; rank <= 3; rank++) {
    hero.level = 3 * rank - 1;
    hero.xp = xpForLevel(hero.level + 1) - 1;
    g.hooks.levelUp = async (_, level) => {
      assert(level.choices.includes('spellWisdom'), 'missing Wisdom choice');
      return 'spellWisdom';
    };
    await g.grantXp(hero, 1);
    assert(hero.skills.spellWisdom === rank && earnedXp(hero,100) === 115, 'Wisdom rank');
    assert(hero.spells.every(id => SPELLS[id].level <= rank + 2), 'Wisdom limit');
    assert(g.guildSpells(town,rank + 2).every(id => hero.spells.includes(id)), 'learn at the gate on rank up');
  }
  const saved = decodeSave(encodeSave(g.state,hero.id))!;
  assert(saved.state.heroes.find(h => h.id === hero.id)?.skills.spellWisdom === 3, 'Wisdom save');
  delete hero.skills.spellWisdom;
  const old = decodeSave(encodeSave(g.state, hero.id))!;
  const legacy = old.state.heroes.find(h => h.id === hero.id)!;
  g.learnSpells(legacy,town);
  assert(legacy.spells.includes('fly') && earnedXp(legacy,100) === 115, 'preserve previously learned spells');
}

function checkTravelMagic() {
  const g = Game.create({scenario: MAPS.find(m => m.id === 'corsair')!, difficulty: 1});
  const s = g.state, h = g.heroesOf(0)[0], town = g.townsOf(0)[0];
  const {w, terrain, decor} = s.map;
  const cast = (id: string, x: number, y: number) => castTravel(g,h,id,x,y);
  const x = h.x, y = h.y, origin = y*w+x;
  assert(!cast('fly',x+1,y), 'unlearned flight');
  h.skills.spellWisdom = 3;
  town.buildings.push('guild1','guild2','guild3');
  g.learnSpells(h,town);
  assert(g.guildLevel(town) === 3 && !['townPortal','fly','dimensionDoor'].some(id => h.spells.includes(id)), 'advanced travel before guild IV');
  const stock = { ...g.human.res };
  for (const id of RES_IDS) g.human.res[id] = 10000;
  assert(!g.build(town,'guild5'), 'guild V without IV');
  assert(g.build(town,'guild4') && g.guildLevel(town) === 4, 'build guild IV');
  assert(h.spells.includes('townPortal') && !h.spells.includes('fly') && !h.spells.includes('dimensionDoor'), 'guild IV travel');
  assert(!g.build(town,'guild5'), 'two guild upgrades in one day');
  town.built = false;
  assert(g.build(town,'guild5') && g.guildLevel(town) === 5, 'build guild V');
  Object.assign(g.human.res, stock);
  assert(g.learnSpells(h,town).length === 0, 'guild spells duplicated');
  const saved = decodeSave(encodeSave(s,h.id));
  assert(saved && SPELL_LIST.filter(p => p.kind === 'travel').every(p => saved.state.heroes[0].spells.includes(p.id)), 'travel save');
  h.mana = 100;
  h.move = 1600;
  h.sp = 2;
  s.objects = [];
  for (let i=1; i<=9; i++) {
    terrain[origin+i] = i < 4 ? T_WATER : T_SAND;
    decor[origin+i] = 0;
    g.human.explored[origin+i] = 1;
  }
  assert(!cast('townPortal',x,y) && !cast('dimensionDoor',x+1,y), 'occupied gate or sea landing');
  assert(!cast('dimensionDoor',x+8,y) && !cast('waterWalk',x+5,y), 'range and shoreline limits');
  assert(h.mana === 100 && h.move === 1600, 'invalid cast was charged');
  assert(cast('waterWalk',x+4,y) && !s.boats?.length && h.x === x+4, 'water walk landing');
  assert(Number(h.move) === 1400 && Number(h.mana) === 92, 'water walking cost');
  s.boats = [origin+1];
  assert(cast('summonBoat',x+3,y) && s.boats.length === 1 && s.boats[0] === origin+3, 'summon an existing boat');
  assert(!travelTargets(g,h,'summonBoat').length, 'already beside boat');
  terrain[origin+5] = T_MOUNTAIN;
  assert(!cast('fly',x+5,y) && cast('fly',x+6,y), 'fly over mountain only');
  g.human.explored[origin+9] = 0;
  assert(!cast('dimensionDoor',x+9,y), 'unexplored landing');
  h.skills.airMagic = 1;
  assert(cast('dimensionDoor',x+7,y), 'teleport');
  const before = Number(h.move);
  h.skills.earthMagic = 3;
  assert(cast('townPortal',x,y) && h.move === before-200, 'expert portal cost');
  h.x = x+2;
  const lower = s.towns.find(t => t.y >= w)!;
  lower.owner = 0;
  assert(!cast('townPortal',lower.x,lower.y), 'blocked underground gate');
  g.heroAt(lower.x,lower.y)!.x++;
  assert(cast('townPortal',lower.x,lower.y) && s.boats.includes(origin+2), 'portal from sea leaves boat');
  h.mana = 0;
  assert(!travelTargets(g,h,'fly').length, 'insufficient mana');
}

function checkElementalMagic() {
  const g = Game.create({ seed: 7, difficulty: 1 });
  const hero = g.heroesOf(0)[0];
  hero.sp = 2;
  hero.spells = SPELL_LIST.map(s => s.id);
  const c = new Combat({
    att: { hero, army: [{ id: 'archer', n: 20 }], owner: 0, name: 'Caster' },
    def: { hero: null, army: [{ id: 'footman', n: 100 }], owner: 1, name: 'Target' },
    terrain: 0, town: false,
  }, g.state.rng);
  for (const school of Object.keys(SCHOOLS)) {
    for (const rank of [0, 1, 2, 3]) {
      hero.skills = { [school]: rank };
      for (const spell of SPELL_LIST) {
        if (spell.kind === 'travel') continue;
        const expected = Math.round(spell.base + spell.perSp * (2 + (spell.school === school ? rank * 2 : 0)));
        assert(c.spellPower(0, spell) === expected, school + ' scaling ' + spell.id);
      }
    }
  }
  hero.skills = { fireMagic: 2, waterMagic: 1, earthMagic: 3, airMagic: 1, sorcery: 1 };
  const saved = decodeSave(encodeSave(g.state, hero.id));
  assert(saved?.state.heroes[0].skills.earthMagic === 3, 'school rank persisted');
  const [friend, enemy] = c.units;
  const damage = c.spellPower(0, SPELLS.fireball, enemy);
  assert(damage === 98 && spellDesc(SPELLS.fireball, hero.sp, hero.skills).includes('98 damage'), 'fire and sorcery');
  assert(c.spellPower(0, SPELLS.heal) === 73, 'water healing');
  c.cast(0, 'stoneskin', friend.x, friend.y);
  assert(friend.effects.some(e => e.id === 'stoneskin' && e.turns === 7 && e.power === 12), 'earth defense and duration');
}

async function checkTravelPause() {
  const g = Game.create({ scenario: MAPS[0], difficulty: 1 });
  const hero = g.heroesOf(0)[0];
  const start = { x: hero.x, y: hero.y, move: hero.move };
  const friend = g.spawnHero('isolde', 0, hero.x + 2, hero.y + 1);
  const path = g.path(hero, friend.x, friend.y)!;
  const travel = new AbortController();
  g.hooks.heroStep = async () => travel.abort();
  g.hooks.meetHero = async () => { throw new Error('Reached cancelled meeting'); };
  await g.moveHero(hero, path, false, travel.signal);
  assert(hero.x === path[0].x && hero.y === path[0].y, 'pause at completed step');
  assert(hero.move === start.move - path[0].cost, 'pause only charges completed step');
  const back = g.path(hero, start.x, start.y);
  assert(back?.length, 'new destination from pause');
  await g.moveHero(hero, back);
  assert(hero.x === start.x && hero.y === start.y, 'resume toward replacement destination');
}

async function checkMeetings() {
  const g = Game.create({ scenario: MAPS[0], difficulty: 1 });
  const a = g.heroesOf(0)[0];
  const b = g.spawnHero('isolde', 0, a.x + 2, a.y + 1);
  const start = { x: a.x, y: a.y };
  let met = false;
  g.hooks.meetHero = async (visitor, friend) => {
    assert(visitor === a && friend === b, 'wrong meeting participants');
    met = true;
  };
  const path = g.path(a, b.x, b.y)!;
  assert(path.length >= 2 && path.at(-1)!.cost === 0, 'meeting should stop short of the friend');
  a.move = 0;
  await g.moveHero(a, path);
  assert(!met && a.x === start.x && a.y === start.y, 'out-of-range exchange');
  a.move = path.at(-1)!.total;
  await g.moveHero(a, path);
  assert(met && g.canMeet(a, b) && a.move === 0, 'meeting missed on last movement point');
  assert(!g.canMeet(a, a), 'hero met itself');
  b.owner = 1;
  assert(!g.canMeet(a, b), 'enemy exchange');
  b.owner = 0;
  a.army = emptyArmy();
  b.army = emptyArmy();
  a.army[0] = { id: 'archer', n: 7 };
  b.army[0] = { id: 'peasant', n: 5 };
  const send = (i: number, j: number, n: number) => transferTroops(a.army, i, b.army, j, n);
  const before = JSON.stringify([a.army, b.army]);
  assert(send(0, 1, 7) && send(0, 0, 4) && send(0, 1, 8) && send(0, 1, 0), 'invalid exchange allowed');
  assert(before === JSON.stringify([a.army, b.army]), 'rejected exchange mutated the armies');
  assert(!send(0, 1, 3) && !send(0, 1, 2), 'split or merge failed');
  assert(a.army[0].n === 2 && b.army[1]?.n === 5, 'wrong split counts');
  assert(!send(0, 0, 2) && b.army[0].id === 'archer' && a.army[0].id === 'peasant', 'stack swap failed');
  assert(!transferTroops(b.army, 1, a.army, 6, 5) && !b.army[1] && a.army[6]?.n === 5, 'reverse transfer failed');
}

function checkRecruitment() {
  const g = Game.create({ scenario: MAPS[0], difficulty: 1 });
  for (const t of g.state.towns) {
    g.state.current = t.owner;
    const hero = g.visitingHero(t)!;
    const id = Object.keys(t.avail)[0];
    const stock = t.avail[id];
    const wallet = g.state.players[t.owner].res;
    const before = JSON.stringify([wallet, t.avail, t.garrison, hero.army]);
    hero.owner = 1 - t.owner;
    assert(g.recruitAll(t) === 0, 'enemy visitor unlocked recruitment');
    hero.owner = t.owner;
    assert(before === JSON.stringify([wallet, t.avail, t.garrison, hero.army]), 'blocked purchase changed state');
    const count = () => hero.army.find((st) => st?.id === id)?.n ?? 0;
    const start = count(), gold = wallet.gold;
    const plan = g.recruitmentPlan(t);
    assert(plan.total === stock && plan.cost.gold === stock * CREATURES[id].cost.gold! &&
      JSON.stringify([wallet, t.avail, t.garrison, hero.army]) === before, 'recruit preview differs or spent funds');
    assert(g.recruit(t, id, 1) === 1 && count() === start + 1, 'visitor did not receive troops');
    assert(g.recruitAll(t) === stock - 1 && count() === start + stock, 'bulk recruitment');
    assert(t.avail[id] === 0 && t.garrison.every((st) => !st), 'recruits went to the garrison');
    assert(wallet.gold === gold - stock * CREATURES[id].cost.gold!, 'incorrect recruitment price');
  }

  const remote = Game.create({ scenario: MAPS[0], difficulty: 1 });
  const town = remote.townsOf(0)[0], hero = remote.visitingHero(town)!;
  const id = Object.keys(town.avail)[0], price = CREATURES[id].cost.gold!;
  const stock = town.avail[id], gold = remote.human.res.gold;
  const original = JSON.stringify(hero.army);
  hero.y++;
  assert(!remote.recruitAll(remote.townsOf(1)[0]), 'recruited in rival town');
  assert(remote.recruitLimit(town, id) === stock, 'empty garrison cannot recruit');
  assert(remote.recruit(town, id, 1) === 1, 'single garrison recruit');
  const plan = remote.recruitmentPlan(town);
  assert(plan.total === stock - 1 && plan.cost.gold === price * (stock - 1), 'garrison preview');
  assert(town.garrison[0]?.n === 1 && remote.human.res.gold === gold - price, 'preview spent funds');
  assert(remote.recruitAll(town) === stock - 1 && !remote.recruitAll(town), 'bulk garrison recruitment');
  assert(town.garrison[0]?.id === id && town.garrison[0].n === stock && !town.avail[id], 'garrison stack merge');
  assert(remote.human.res.gold === gold - price * stock && remote.stats.recruited === stock, 'garrison costs');
  assert(JSON.stringify(hero.army) === original, 'remote hero received recruits');
  const saved = decodeSave(encodeSave(remote.state, null));
  assert(saved?.state.towns.find((t) => t.id === town.id)?.garrison[0]?.n === stock, 'saved garrison');
  hero.y--;
  const previous = hero.army.find((s) => s?.id === id)?.n ?? 0;
  assert(remote.changeGuard(town), 'station hero with new garrison');
  town.avail[id] = 1;
  assert(remote.recruitAll(town) === 1 && hero.army.find((s) => s?.id === id)?.n === previous + stock + 1,
    'stationed hero did not receive troops');
}

async function checkRivals() {
  const g = Game.create({ scenario: MAPS[6], difficulty: 1 });
  const turns: number[] = [];
  g.hooks.enemyTurn = (p) => { turns.push(p.id); };
  await g.endTurn();
  assert(turns.join() === '1,2,3' && g.state.current === 0 && g.state.day === 2, 'AI turn order');
  const news: string[] = [];
  g.hooks.message = async (_, text) => { news.push(text); };
  g.hooks.gameOver = () => news.push('Game over');
  for (const id of [2, 1, 3]) {
    g.state.heroes = g.state.heroes.filter((h) => h.owner !== id);
    await g.checkEnd();
    assert(g.state.players[id].alive, 'a player with a town is still alive');
    for (const town of g.townsOf(id)) town.owner = 0;
    await g.checkEnd();
    assert(g.state.winner === (id === 3 ? 0 : null), 'victory requires eliminating every rival');
  }
  assert(news.join('|') === 'The Green player is defeated.|The Red player is defeated.|The Purple player is defeated.|Game over',
    'each elimination announced once before game over');

  const exile = Game.create({ scenario: MAPS[6], difficulty: 1 });
  news.length = 0;
  exile.hooks.message = async (_, text) => { news.push(text); };
  for (const town of exile.state.towns) town.owner = 3;
  for (const p of exile.state.players) p.noTownDays = 6;
  await exile.checkEnd();
  assert(!news.length, 'townless heroes still have time to capture a town');
  exile.human.noTownDays = exile.state.players[1].noTownDays = 7;
  await exile.checkEnd();
  await exile.checkEnd();
  assert(news.join('|') === 'The Blue player is defeated.|The Red player is defeated.', 'simultaneous eliminations');
}

function checkScouting() {
  for (const [low, high, label] of [
    [1, 4, 'A few'], [5, 9, 'Several'], [10, 19, 'A pack of'], [20, 49, 'Lots of'],
    [50, 99, 'A horde of'], [100, 249, 'A throng of'], [250, 499, 'A swarm of'],
    [500, 999, 'Zounds of'], [1000, 10000, 'A legion of'],
  ] as const) {
    assert(quantityWord(low) === label && quantityWord(high) === label, 'scouting range ' + label);
  }
  const army = [null, {id:'archer', n:3}, {id:'archer', n:15}, null, {id:'seraph', n:21}];
  const report = scoutArmy(army);
  assert(JSON.stringify(report) === JSON.stringify([
    {id:'archer', quantity:'A few'}, {id:'archer', quantity:'A pack of'}, {id:'seraph', quantity:'Lots of'},
  ]), 'scouting must preserve occupied stacks without exposing exact counts');
}

function checkMapCursors() {
  const g = Game.create({ scenario: MAPS.find(m => m.id === 'frost')!, difficulty: 1 });
  const s = g.state, hero = g.heroesOf(0)[0];
  const x = hero.x - 3, y = hero.y;
  const action = () => mapAction(g, x, y);
  const guard = { id: 2, type: 'monster', creature: 'wolf', count: 3, x: x-1, y } as const;
  s.objects = [];
  assert(action() === 'move', 'open road cursor');
  s.objects.push(guard);
  assert(action() === 'guarded' && mapAction(g,x-1,y) === 'battle', 'guarded approach cursor');
  s.objects = [{ id: 1, type: 'artifact', artifact: 'gauntlets', x, y }];
  assert(action() === 'pickup', 'artifact cursor');
  s.objects.push(guard);
  assert(action() === 'guarded', 'guard overrides artifact cursor');
  s.objects = [{ id: 1, type: 'mine', owner: -1, res: 'ore', x, y }];
  assert(action() === 'claim', 'neutral mine cursor');
  s.objects[0].owner = 1;
  assert(action() === 'claim', 'rival mine cursor');
  s.objects.push(guard);
  assert(action() === 'guarded', 'guard overrides mine cursor');
  s.objects.pop();
  s.objects[0].owner = hero.owner;
  assert(action() === 'none', 'cannot claim own mine');
  s.objects = [];
  s.map.terrain[y*s.map.w+x] = T_LAVA;
  assert(action() === 'blocked', 'lava cursor');
  s.map.terrain[y*s.map.w+x] = T_WATER;
  assert(action() === 'sail', 'sea cursor');
  g.human.explored[y*s.map.w+x] = 0;
  assert(action() === 'none', 'cursor revealed hidden terrain');
}

function checkCaveRoutes(g: Game) {
  const { map, objects } = g.state;
  const { terrain, w, name } = map;
  const offset = w*w;
  const below = terrain.slice(offset);
  const gates = below.flatMap((t,i) => t===T_STAIRS ? [offset+i] : []);
  assert(gates.length === 8 && gates.every(i => terrain[i-offset]===T_STAIRS), name+' missing paired stair');
  assert(below.includes(T_WATER) && below.includes(T_LAVA), name+' missing pools or lava');
  // Check the lower level alone. A normal global flood can take a shortcut
  // upstairs, masking an isolated passage or an inaccessible reward.
  const queue = [gates[0]];
  const seen = new Set(queue);
  for (let k=0; k<queue.length; k++) {
    const i = queue[k];
    for (const j of [i-1,i+1,i-w,i+w]) {
      if (j<offset || j>=terrain.length || Math.abs(i%w-j%w)>1) continue;
      if (!seen.has(j) && tilePassable(map,j)) {
        seen.add(j);
        queue.push(j);
      }
    }
  }
  for (let i=offset; i<terrain.length; i++) {
    if (terrain[i]===T_WATER || terrain[i]===T_LAVA) assert(!tilePassable(map,i), name+' passable pool');
    if (tilePassable(map,i)) assert(seen.has(i), name+' disconnected cave floor at '+i);
  }
  for (const obj of objects) {
    if (obj.y>=w) assert(seen.has(obj.y*w+obj.x), name+' isolated underground site');
  }
  console.log(name+' · '+seen.size+' connected cave tiles · '+gates.length+' stairways');
}

async function checkVoyages() {
  for (const scenario of MAPS) {
    if (!('levels' in scenario)) continue;
    const g = Game.create({ scenario, difficulty: 1 });
    const s = g.state, { w, h, terrain } = s.map;
    const hero = g.heroesOf(0)[0], x = hero.x, y = hero.y % w;
    const belowStart = hero.y >= w;
    if (belowStart) {
      hero.move = 5000;
      const ascent = g.path(hero,x,y+5);
      assert(ascent && ascent.some(st => st.y >= w), 'underground opening route');
      await g.moveHero(hero, ascent);
      assert(hero.y === y+5, 'reach starting island');
    }
    const tile = (p: { x: number; y: number }) => terrain[p.y * w + p.x];
    assert(w >= 96 && h === w * scenario.levels, scenario.name + ' size');
    if (scenario.levels===2) checkCaveRoutes(g);
    assert([T_SAND, T_SNOW, T_MARSH, T_ASH, T_LAVA].every(t => terrain.includes(t)), scenario.name + ' biomes');
    const sail = g.path(hero, x + 6, y);
    assert(sail && tile(sail.at(-2)!) === T_PORT, 'missing embarkation');
    const res = g.human.res, {gold, wood} = res;
    const berth = y*w+x+6;
    assert(!g.boatAtDock(x+5,y) && g.journey(hero,sail).purchases === 1, 'empty dock');
    assert(!g.buildBoat(hero), 'built away from a dock');
    g.hooks.confirmBoat = async () => false;
    assert(await g.moveHero(hero, sail) === 'needsBoat' && tile(hero) === T_PORT, 'cancelled launch');
    assert(res.gold === gold && res.wood === wood && !s.boats?.length, 'cancel charged resources');
    res.gold = 999;
    assert(!g.buildBoat(hero) && res.wood === wood, 'gold cost');
    res.gold = gold;
    res.wood = 9;
    assert(!g.buildBoat(hero) && res.gold === gold, 'wood cost');
    res.wood = wood;
    assert(g.buildBoat(hero) && !g.buildBoat(hero), 'duplicate construction');
    assert(res.gold === gold-1000 && res.wood === wood-10, 'boat price');
    assert(decodeSave(encodeSave(s,hero.id))?.state.boats?.[0] === berth, 'save at dock');
    assert(!decodeSave(encodeSave({...s, boats:[berth, berth]},hero.id)), 'duplicate mooring');
    assert(!decodeSave(encodeSave({...s, boats:[berth-1]},hero.id)), 'inland mooring');
    await g.moveHero(hero, g.path(hero,x+6,y)!);
    assert(!s.boats?.length && tile(hero) === T_WATER, 'launch did not take boat');
    const afloat = decodeSave(encodeSave(s, hero.id));
    assert(afloat && tile(afloat.state.heroes[0]) === T_WATER, 'save at sea');
    const shore = g.path(hero,x+5,y+1);
    assert(shore?.length === 1 && tile(shore[0]) === T_SAND, 'clear beach landing');
    const obstacle = {type:'chest', id:s.nextId++, x:x+5, y:y+1, amount:1000} as const;
    s.objects.push(obstacle);
    assert(g.path(hero,obstacle.x,obstacle.y)?.length !== 1, 'route lands on object');
    await g.moveHero(hero,shore);
    assert(tile(hero) === T_WATER && !s.boats?.length, 'stale route landed on object');
    s.objects.pop();
    await g.moveHero(hero,shore);
    assert(tile(hero) === T_SAND && s.boats?.[0] === berth, 'missing boat after beach landing');
    assert(g.nearbyBoat(hero)?.x === x+6, 'no boarding action on beach');
    const reboard = g.path(hero,x+6,y)!;
    assert(reboard.length === 1 && g.journey(hero,reboard).purchases === 0, 'return to boat');
    await g.moveHero(hero,reboard);
    assert(tile(hero) === T_WATER && res.gold === gold-1000 && res.wood === wood-10, 'charged to reuse boat');

    s.objects = s.objects.filter(o => o.type !== 'monster');
    const fl = flood(s, hero);
    // The west pier of the volcanic island has an open sea approach on each map.
    const landing = (w/2+7)*w + w/2-9;
    terrain.forEach((t, i) => {
      if (t === T_PORT || t === T_STAIRS) assert(isFinite(fl.cost[i]), scenario.name + ' isolated crossing');
    });
    assert(terrain[landing] === T_PORT, 'missing distant harbor');
    hero.move = 30000;
    const voyage = g.path(hero, landing % w, Math.floor(landing / w))!;
    assert(voyage.slice(0, -1).every(st => tile(st) === T_WATER), 'unexpected landfall');
    await g.moveHero(hero, voyage);
    assert(hero.y * w + hero.x === landing, 'failed to land');
    assert(g.boatAtDock(hero.x, hero.y), 'boat missing at destination harbor');
    if (scenario.levels === 1) continue;

    const exit = y + 5 + w;
    assert(terrain.includes(T_CAVERN) && !!g.human.explored[exit * w + x] === belowStart, 'underground fog');
    const descent = g.path(hero, x, exit)!;
    assert(descent.some((st, i) => st.y >= w && i > 0 && descent[i-1].y === st.y - w &&
      tile(st) === T_STAIRS && tile(descent[i-1]) === T_STAIRS), 'missing paired stair crossing');
    await g.moveHero(hero, descent);
    const below = decodeSave(encodeSave(s, hero.id));
    assert(below?.state.heroes[0].y === exit && g.human.explored[exit * w + x], 'save underground');
    const ascent = g.path(hero, x, y + 5)!;
    assert(ascent.length === 1 && ascent[0].cost === 100, 'return passage');
    await g.moveHero(hero, ascent);
    assert(hero.y === y + 5, 'failed to ascend');
  }
}

function checkMaps() {
  const layouts = new Set<string>();
  for (const scenario of MAPS) {
    const g = Game.create({ scenario, difficulty: 1 });
    const { map, objects, towns } = g.state;
    const seats = ['triad','caldera'].includes(scenario.id) ? 3 : ['basin','delta'].includes(scenario.id) || map.levels ? 4 : 2;
    const starts=towns.filter(t=>t.owner>=0);
    assert(starts.length === seats && towns.length===seats+('frontier' in scenario?8:0) && g.state.players.filter((p) => p.ai).length === seats - 1, scenario.name + ' rivals');
    assert(new Set(g.state.players.map((p) => p.color)).size === seats, 'duplicate player colors');
    assert(new Set(g.state.heroes.map((h) => h.defId)).size === seats, 'duplicate starting hero');
    const geometry = JSON.stringify(map);
    layouts.add(JSON.stringify(map.terrain));
    for (const difficulty of [0, 2]) {
      const other = Game.create({ scenario, difficulty });
      assert(JSON.stringify(other.state.map) === geometry, scenario.name + ' geography changed with difficulty');
    }
    const mines = objects.filter((o) => o.type === 'mine');
    assert(RES_IDS.every((res) => mines.some((o) => o.res === res)), scenario.name + ' missing mine');
    for (const town of starts) {
      const hero = g.visitingHero(town)!;
      const fl = flood(g.state, hero);
      for (const res of ['wood', 'ore']) {
        assert(mines.some((o) => o.res === res && fl.cost[o.y * map.w + o.x] <= hero.move), scenario.name + ' inaccessible ' + res);
      }
    }
    // After the guards fall, a path must exist without removing permanent sites.
    g.state.objects = objects.filter((o) => o.type !== 'monster');
    if ('underground' in scenario) {
      const { w, terrain } = map;
      assert(towns.filter(t => t.y >= w).length === ('frontier' in scenario?6:2), scenario.name + ' underground towns');
      for (const town of starts) {
        const reach = flood(g.state, g.visitingHero(town)!);
        assert(towns.every(t => Number.isFinite(reach.cost[t.y*w+t.x])), scenario.name + ' unreachable rival');
        assert(Number.isFinite(reach.cost[(w+w/2)*w+w/2+1]), scenario.name + ' unreachable vault');
      }
      // A reachable harbor can still be useless if its boat launches into an inland pool.
      const ocean = new Set([0]);
      for (const i of ocean) for (const j of [i-1, i+1, i-w, i+w]) {
        if (j>=0 && j<w*w && Math.abs(j%w-i%w)<=1 && terrain[j]===T_WATER) ocean.add(j);
      }
      const ports = terrain.flatMap((t,i) => t === T_PORT ? [i] : []);
      assert(ports.length === 10 && ports.every(i => ocean.has(i+1) || ocean.has(i-1)), scenario.name + ' landlocked port');
    }
    const fl = flood(g.state, g.visitingHero(towns[0])!);
    if ('frontier' in scenario) {
      const artifacts=objects.filter(o=>o.type==='artifact');
      assert(artifacts.length>=32 && artifacts.every(o=>isFinite(fl.cost[o.y*map.w+o.x])), scenario.name+' relic routes');
      assert(towns.filter(t=>t.owner===-1).every(t=>t.garrison.filter(Boolean).length===2),scenario.name+' garrisons');
      for(const t of starts) for(const res of ['wood','ore'])
        assert(mines.filter(o=>o.res===res).every(o=>Math.hypot(o.x-t.x,o.y-t.y)>=7),scenario.name+' crowded start');
    }
    assert(towns.every((t) => isFinite(fl.cost[t.y * map.w + t.x])), scenario.name + ' disconnected castles');
    assert(mines.every((o) => isFinite(fl.cost[o.y * map.w + o.x])), scenario.name + ' inaccessible mine');
  }
  assert(MAPS.length >= 10 && layouts.size === MAPS.length, 'expected distinct maps');
}

async function checkReplay() {
  const g = Game.create({ seed: 42, difficulty: 1 });
  const s = g.state, enemy = g.heroesOf(1)[0], w = s.map.w;
  const tile = (x: number) => 4 * w + x;
  s.objects = [];
  s.current = 1;
  s.lastEnemyMoves = [];
  enemy.x = 2;
  enemy.y = 4;
  for (let x = 2; x <= 8; x++) {
    s.map.terrain[tile(x)] = T_SAND;
    s.players[0].explored[tile(x)] = [2, 3, 6, 7].includes(x) ? 1 : 0;
  }
  await g.moveHero(enemy, [3, 4, 5, 6, 7, 8].map(x => ({ x, y: 4, cost: 100, total: (x - 2) * 100 })), true);
  s.current = 0;
  const tracks = s.lastEnemyMoves.map(m => m.tiles);
  assert(JSON.stringify(tracks) === JSON.stringify([[tile(2), tile(3)], [tile(6), tile(7)]]), 'replay crossed fog');
  assert(decodeSave(encodeSave(s, null))?.state.lastEnemyMoves?.length === 2, 'enemy replay save');
  s.lastEnemyMoves[0].tiles.push(tile(4));
  assert(!decodeSave(encodeSave(s, null)), 'replay exposed hidden position');
  s.players[0].explored.fill(0);
  await g.endTurn();
  assert(s.lastEnemyMoves.length === 0, 'stale enemy replay');
}

async function campaign(source: number | Scenario, days: number, verbose: boolean) {
  const g = typeof source === 'number' ? Game.create({ seed: source, difficulty: 1 }) : Game.create({ scenario: source, difficulty: 1 });
  const s = g.state;
  if (verbose) printMap(g);

  // Map sanity: the enemy town and most objects must be reachable from the start.
  const hero = g.heroesOf(0)[0];
  const fl = flood(s, hero, () => false);
  const types: Record<string, number> = {};
  for (const o of s.objects) types[o.type] = (types[o.type] ?? 0) + 1;
  assert(s.objects.length > 60, `too few objects: ${s.objects.length}`);
  assert(types.mine >= 8, `too few mines: ${types.mine}`);
  const reachable = s.objects.filter((o) => isFinite(fl.cost[o.y * s.map.w + o.x])).length;
  assert(reachable >= 3, `start area is sealed off: ${reachable} reachable objects`);
  assert(s.objects.some((o) => o.type === 'monster' && isFinite(fl.cost[o.y * s.map.w + o.x])), 'no monster can be attacked');
  if (verbose) console.log('objects', types);

  for (let d = 0; d < days && s.winner === null; d++) {
    await aiTurn(g, s.players[0]); // drive the human seat with the AI too
    await g.endTurn();
    if (s.winner === null) {
      const saved = decodeSave(encodeSave(s, null));
      assert(saved && JSON.stringify(saved.state) === JSON.stringify(s), 'campaign save round trip on day ' + s.day);
    }
    for (const h of s.heroes) {
      assert(h.army.some((st) => st && st.n > 0), `${h.name} walks with an empty army`);
      assert(h.x >= 0 && h.y >= 0 && h.x < s.map.w && h.y < s.map.h, 'hero off the map');
    }
    for (const p of s.players) for (const v of Object.values(p.res)) assert(v >= 0, 'negative resource');
  }
  const sum = s.players.map((p) => {
    const hs = g.heroesOf(p.id);
    return `${p.name}: towns=${g.townsOf(p.id).length} heroes=${hs.map((h) => `${h.name} L${h.level} pow=${Math.round(heroPower(h))}`).join('; ') || '-'} gold=${p.res.gold} mines=${s.objects.filter((o) => o.type === 'mine' && o.owner === p.id).length}`;
  });
  console.log(`${s.map.name ?? 'seed ' + s.seed}: day ${s.day}, winner=${s.winner}, objects left=${s.objects.length}\n  ${sum.join('\n  ')}`);
  return fl;
}

function battles() {
  const rng = { s: 12345 };
  let fights = 0;
  for (const a of CREATURE_LIST) {
    for (const b of CREATURE_LIST) {
      const na = Math.max(1, Math.round(3000 / a.power)), nb = Math.max(1, Math.round(3000 / b.power));
      const A = emptyArmy(), B = emptyArmy();
      A[0] = { id: a.id, n: na };
      A[1] = { id: 'archer', n: 5 };
      B[0] = { id: b.id, n: nb };
      B[3] = { id: 'succubus', n: 3 };
      const res = autoResolve(
        { att: { hero: null, army: A, owner: -1, name: 'A' }, def: { hero: null, army: B, owner: -1, name: 'B' }, terrain: 0, town: false },
        rng,
      );
      assert(res.winner === 0 || res.winner === 1, 'battle without a winner');
      assert(armyPower(res.armies[1 - res.winner]) === 0 || res.fled >= 0, 'loser kept troops');
      assert(armyPower(res.armies[res.winner]) > 0, 'winner has no troops');
      fights++;
    }
  }
  console.log(`${fights} creature match-ups resolved`);

  // Hero-led battles using every spell.
  const g = Game.create({ seed: 7, difficulty: 1 });
  let attWins = 0, havenWins = 0;
  const N = 80;
  for (let k = 0; k < N; k++) {
    const haven = g.spawnHero(HERO_DEFS[k % 4].id, 0, 1, 1);
    const inferno = g.spawnHero(HERO_DEFS[4 + (k % 4)].id, 1, 2, 2);
    for (const h of [haven, inferno]) {
      h.spells = ['arrow', 'haste', 'slow', 'bless', 'curse', 'stoneskin', 'heal', 'bolt', 'fireball', 'resurrect', 'meteor'];
      h.kn = 6;
      h.sp = 3;
      h.mana = 60;
    }
    const [a, d] = k % 2 ? [inferno, haven] : [haven, inferno];
    const res = autoResolve(
      { att: { hero: a, army: a.army, owner: a.owner, name: a.name }, def: { hero: d, army: d.army, owner: d.owner, name: d.name }, terrain: 0, town: false },
      g.state.rng,
    );
    if (res.winner === 0) attWins++;
    if ((res.winner === 0 ? a : d) === haven) havenWins++;
  }
  console.log(`hero battles: attacker won ${attWins}/${N}, haven won ${havenWins}/${N}`);
}

function strikeSounds() {
  const files = new Set<string>(['flyby', 'hit', 'gallop', 'sailing', 'moor', 'treasure', 'artifact', 'experience', 'levelUp', 'battleVictory']);
  for (const { model, shots, id } of CREATURE_LIST) {
    const melee = strikeSound(model);
    files.add(melee.motion).add(melee.impact).add(contactSound(model, false));
    assert(contactSound(model, true) === 'rock', id + ' Stoneskin sound');
    if (shots) {
      const ranged = strikeSound(model, true);
      assert(ranged.impact !== melee.impact, id + ' needs distinct ranged and melee impacts');
      files.add(ranged.motion).add(ranged.impact);
    }
  }
  const impacts = ['footman', 'cavalier', 'priest', 'succubus', 'devil', 'wolf', 'golem']
    .map((id) => strikeSound(CREATURES[id].model).impact);
  assert(new Set(impacts).size === impacts.length, 'Distinct melee impacts');
  for (const cue of files) {
    assert(existsSync(new URL('../public/sfx/' + cue + '.mp3', import.meta.url)), 'Missing sound cue ' + cue);
  }
}

function checkPlanning() {
  const g = Game.create({scenario: MAPS[0], difficulty: 1});
  const a = g.activeHeroesOf(0)[0], b = g.activeHeroesOf(1)[0];
  const routes = new Map([[a.id, { x:a.x, y:a.y+1 }], [b.id, { x:-1, y:0 }]]);
  const decoded = decodeSave(encodeSave(g.state, a.id, routes));
  assert(decoded?.destinations.size === 1 && decoded.destinations.get(a.id)?.y === a.y+1, 'route save');
  const path = g.path(a,a.x,a.y+1)!;
  assert(path?.length === 1, 'gate exit');
  a.move = path[0].cost - 1;
  assert(g.journey(a,path).days === 1 && g.journey(a,path).today === 0, 'insufficient movement');
  a.move++;
  assert(g.journey(a,path).days === 0 && g.journey(a,path).left === 0, 'exact movement');
  const setup = {
    att: {hero:a, army:a.army, owner:0, name:a.name},
    def: {hero:b, army:b.army, owner:1, name:b.name},
    terrain:0, town:true, fortification:2,
  };
  const before = JSON.stringify(g.state);
  const preview = previewBattle(setup, g.state.rng);
  assert(JSON.stringify(g.state) === before, 'preview changed campaign');
  const clone = structuredClone(setup), rolls = {...g.state.rng};
  const expected = autoResolve(clone, rolls);
  assert(JSON.stringify(preview.accept()) === JSON.stringify(expected) &&
    rolls.s === g.state.rng.s && a.mana === clone.att.hero.mana && b.mana === clone.def.hero.mana, 'preview diverged');

  const battle = new Combat({...setup, town:false,
    att:{...setup.att,army:[{id:'dragon',n:1},{id:'archer',n:25}]},
    def:{...setup.def,army:[{id:'peasant',n:2}]}}, rolls);
  const [dragon, ally, enemy] = battle.units;
  dragon.x = 2; enemy.x = 4; ally.x = 5;
  dragon.y = enemy.y = ally.y = 4;
  assert(battle.breathTarget(dragon,enemy,2,4) === ally, 'friendly fire prediction');
  assert(battle.areaTargets(4,4).length === 3, 'area preview counts a large stack once');
  const hp = unitHp(ally);
  battle.attack(dragon,enemy,2,4);
  assert(unitHp(ally) < hp, 'predicted splash did not land');
}

function checkMarketAndTurns() {
  const g = Game.create({ scenario: MAPS[0], difficulty: 1 });
  const town = g.townsOf(0)[0], wallet = g.human.res;
  assert(!g.trade(town, 'wood', 'ore'), 'missing market');
  town.buildings.push('market');
  for (const from of RES_IDS) for (const to of RES_IDS) {
    if (from === to) continue;
    for (const id of RES_IDS) wallet[id] = 10000;
    const rate = marketRate(from, to);
    assert(g.trade(town, from, to, 2) && RES_IDS.every(id =>
      wallet[id] === 10000 + (id === from ? -2 * rate.give : id === to ? 2 * rate.receive : 0)),
      'trade ' + from + ' to ' + to);
  }
  wallet.wood = 7;
  const before = JSON.stringify(wallet);
  assert(!g.trade(town, 'wood', 'gems') && !g.trade(town, 'wood', 'wood') &&
    !g.trade(town, 'wood', 'ore', 0.5) && JSON.stringify(wallet) === before, 'invalid exchange');

  const setup = {
    att: { hero: g.heroesOf(0)[0], army: [{id:'archer', n:8}], owner:0, name:'A' },
    def: { hero:null, army:[{id:'footman', n:100},{id:'peasant', n:100}], owner:1, name:'B' },
    terrain:0, town:false,
  };
  const c = new Combat(setup, g.state.rng);
  const [a, b, d] = c.units;
  a.morale = 0;
  a.atb = 1;
  b.atb = 0.99;
  const first = c.next([]);
  assert(first?.kind === 'unit' && first.unit === a && c.wait(a).length && !c.wait(a).length, 'wait once');
  const second = c.next([]);
  assert(second?.kind === 'unit' && second.unit === b && c.wait(b).length, 'second waiter');
  const order = c.preview(4);
  assert(order.slice(0,2).some(p => p.kind === 'hero') && order.slice(0,2).some(p => p.kind === 'unit' && p.unit === d) &&
    order[2].kind === 'unit' && order[2].unit === a && order[3].kind === 'unit' && order[3].unit === b, 'wait order');
  for (const expected of order) {
    const actual = c.next([]);
    assert(actual && (expected.kind === 'hero' ? actual.kind === 'hero' :
      actual.kind === 'unit' && actual.unit === expected.unit), 'preview mismatch');
    if (actual.kind === 'hero') c.heroAttack(0, d);
    else {
      if (actual.unit !== d) assert(!c.canWait(actual), 'wait twice');
      c.defend(actual.unit);
    }
  }
  assert(!a.waited && !b.waited, 'wait did not reset');

  const battle = new Combat(setup, g.state.rng);
  const [archer, target] = battle.units;
  archer.x = 0;
  target.y = archer.y;
  target.x = 6;
  const full = battle.damage(archer, target, {ranged:true}, 'avg');
  assert(!battle.longRange(archer, target), 'distance at six');
  target.x++;
  assert(battle.longRange(archer, target) && battle.damage(archer, target, {ranged:true}, 'avg') === full / 2, 'long shot');
  archer.atb = 1;
  archer.morale = 10; // Force the morale roll to succeed.
  const shots = archer.shots;
  const turn = battle.next([]);
  assert(turn?.kind === 'unit' && turn.unit === archer, 'archer start');
  battle.shoot(archer, target);
  const predicted = battle.preview(1)[0], bonus = battle.next([]);
  assert(predicted.kind === 'unit' && predicted.unit === archer && bonus?.kind === 'unit' &&
    bonus.unit === archer && !battle.canWait(bonus), 'immediate morale action');
  battle.shoot(archer, target);
  const after = battle.next([]);
  assert(archer.shots === shots - 2 && after && (after.kind !== 'unit' || after.unit !== archer), 'morale chain');

  // A strike reports actual casualties even with a wounded top unit or excess damage.
  const impacts = new Combat(setup, { s: 42 });
  const [shooter, victim] = impacts.units;
  shooter.luck = shooter.morale = 0;
  for (const [count, hp, expected] of [[1, victim.def.hp, 0], [1, 1, 1], [5000, victim.def.hp, 99]]) {
    shooter.count = count;
    victim.hp = hp;
    const events = impacts.shoot(shooter, victim);
    const hit = events.find((e) => e.t === 'strike');
    assert(hit && hit.killed === expected && hit.left === victim.count, 'incorrect casualties on hit');
    const summary = hit.dmg + ' damage' + (expected ? ', ' + expected + ' lost' : '') + '.';
    assert(events.some((e) => e.t === 'log' && e.text.endsWith(summary)), 'missing hit details in battle history');
  }
}

async function checkSieges() {
  const g = Game.create({ scenario: MAPS[0], difficulty: 1 });
  const town = g.townsOf(0)[0], guard = g.visitingHero(town)!;
  town.buildings.push('fort', 'citadel', 'castle');
  town.garrison[0] = { id: 'dragon', n: 3 };
  assert(g.changeGuard(town) && g.townHero(town) === guard, 'station commander');
  assert(!g.heroAt(town.x, town.y) && !g.activeHeroesOf(0).includes(guard), 'gate still occupied');
  assert(guard.army.some(s => s?.id === 'dragon' && s.n === 3), 'lost garrison');
  const guest = g.spawnHero('isolde', 0, town.x, town.y + 1);
  await g.moveHero(guest, g.path(guest, town.x, town.y)!);
  assert(g.visitingHero(town) === guest, 'walk to occupied town');
  const legacy = decodeSave(JSON.stringify(g.state));
  assert(legacy, 'existing v1 autosave rejected');
  const savedGame = decodeSave(encodeSave(g.state, guest.id));
  assert(savedGame?.selected === guest.id, 'selected hero missing');
  assert(!decodeSave('invalid') && !decodeSave('{"version":1}') &&
    !decodeSave(JSON.stringify({...g.state, version:2})) &&
    !decodeSave(JSON.stringify({...g.state,map:{...g.state.map,terrain:[]}})), 'invalid save accepted');
  const loaded = new Game(savedGame.state);
  const saved = loaded.townsOf(0)[0];
  assert(JSON.stringify(loaded.townHero(saved)?.army) === JSON.stringify(guard.army) &&
    JSON.stringify(loaded.visitingHero(saved)?.army) === JSON.stringify(guest.army), 'town save round trip');
  assert(g.changeGuard(town) && g.visitingHero(town) === guard && g.townHero(town) === guest, 'swap commanders');
  const attacker = g.heroesOf(1)[0];
  attacker.army = [{ id: 'dragon', n: 500 }];
  const fights: boolean[] = [];
  g.hooks.battle = async setup => {
    fights.push(setup.town);
    if (setup.town) assert(setup.def.hero === guest && setup.fortification === 3, 'wrong defender');
    return autoResolve(setup, g.state.rng);
  };
  await g.assaultTown(attacker, town, guard);
  assert(fights.join() === 'false,true' && town.owner === 1 && g.visitingHero(town) === attacker, 'siege capture');

  const side = (owner: number) => ({ hero: null, owner, name: 'Test',
    army: Array.from({ length: 7 }, () => ({ id: 'cavalier', n: 20 })) });
  const setup = { att: side(0), def: side(1), terrain: 0, town: true, fortification: 3 };
  const c = new Combat(setup, g.state.rng);
  const order = c.preview(5);
  assert(new Set(order.map(a => a.kind === 'unit' && a.unit.uid)).size === 5, 'initiative repeats a stack');
  for (const u of c.units) {
    for (const dx of [0, 1]) for (const dy of [0, 1]) {
      assert(c.unitAt(u.x + dx, u.y + dy) === u && u.x + dx < CW, 'large deployment overlaps');
    }
  }
  const u = c.units[0];
  assert(!c.fits(WALL - 1, 4, u), 'footprint crosses closed gate');
  const events: CEvent[] = [];
  for (let i = 0; i < 120 && c.walls[GATE]; i++) {
    const a = c.next(events);
    if (a?.kind === 'unit') c.defend(a.unit);
  }
  assert(c.fits(WALL - 1, 4, u) && events.some(e => e.t === 'tower'), 'siege did not progress');
  for(const fortification of [0,1,2,3]) {
    const siege=new Combat({...setup,fortification},{s:123});
    const target=fortification>=2 ? 0 : 1;
    siege.siegeTarget=target;
    const hits=siege.walls[target];
    assert(hits>=2 && siege.walls[GATE]>=2,'single-shot wall');
    let landed=0;
    for(let i=0;i<180 && siege.walls[target];i++) {
      const volley:CEvent[]=[];
      const actor=siege.next(volley);
      if(actor?.kind==='unit') siege.defend(actor.unit);
      for(const e of volley) if(e.t==='bombard') {
        landed++;
        assert(e.section===target && e.remaining===hits-landed && e.broken===(landed===hits),'siege durability');
        assert(siege.blocked(WALL,target*2,siege.units[0])===!e.broken,'premature breach');
        if(fortification>=2) assert(siege.hasTower(target)===!e.broken,'tower stopped early');
      }
    }
    assert(landed===hits && siege.siegeTarget===GATE,'failed to retarget after breach');
  }
  const duel = new Combat({ ...setup, town: false, att: {...side(0), army: side(0).army.slice(0,1)},
    def: {...side(1), army: side(1).army.slice(0,1)} }, g.state.rng);
  duel.obstacles.clear();
  const [a, b] = duel.units;
  duel.obstacles.add((a.y + 1) * CW + 2);
  assert(!duel.reach(a).has(a.y * CW + 1), 'obstacle under trailing corner');
  duel.obstacles.clear();
  b.x = 2;
  assert(duel.attackSpots(a,b,duel.reach(a)).some(s => !s.cost), 'large edge melee');
  const hp = unitHp(b);
  duel.attack(a,b,a.x,a.y);
  assert(unitHp(b) < hp && b.retaliated, 'large retaliation');
  const flying = new Combat({ ...setup, att: { ...side(0), army: [{ id: 'dragon', n: 2 }] },
    def: { ...side(1), army: [{ id: 'archer', n: 20 }] } }, g.state.rng);
  const [dragon, archers] = flying.units;
  dragon.x = 5;
  const land = flying.reach(dragon);
  assert(land.has(4 * CW + 8) && !land.has(4 * CW + WALL), 'fly over wall, land outside wall');
  dragon.x = 9;
  assert(!flying.canShoot(archers), 'adjacent large creature did not block shooting');
}

function checkFactions() {
  const campaign = Game.create({ scenario: MAPS[0], difficulty: 1 });
  for (const player of campaign.state.players) {
    const town = campaign.townsOf(player.id)[0];
    player.res.gold = 50000;
    for (let n = 1; n < 6; n++) {
      const hero = campaign.hire(town, campaign.tavernOffers(town)[0]);
      assert(hero, 'hire hero ' + (n + 1));
      hero.y = town.y + 3;
      hero.x = town.x + n - 3;
    }
    const gold = player.res.gold;
    assert(campaign.hireError(town) === 'Hero limit reached', 'six heroes per side');
    assert(!campaign.hire(town, campaign.tavernOffers(town)[0]) && player.res.gold === gold, 'seventh hero rejected');
  }
  assert(decodeSave(encodeSave(campaign.state, null)), 'save six heroes per side');
  const defenses = ['fort', 'citadel', 'castle'];
  assert(fortificationLevel([]) === 0, 'unfortified town');
  for (const [i, id] of defenses.entries()) {
    assert(!plotOf(id) && fortificationLevel(defenses.slice(0, i + 1)) === i + 1, 'exterior defense ' + id);
  }
  const layouts = new Set<string>();
  for (const f of FACTIONS) {
    const { plots, paths } = plans[f];
    for (const { id } of buildingsFor(f)) {
      const key = plotOf(id);
      assert(defenses.includes(id) ? !key : key && plots[key], f + ' missing plot for ' + id);
    }
    const sites = Object.values(plots);
    assert(sites.every(([x, z], i) => sites.slice(i + 1).every(([u, v]) => Math.hypot(x-u, z-v) > 2.7)), f + ' plots overlap');
    assert(paths.length >= 3 && paths.every(points => street(points).getLength() > 0), f + ' broken street');
    layouts.add(JSON.stringify([plots.hall, plots.tavern, plots.dwell1].map(([x,z])=>[x,z])));
  }
  assert(layouts.size === FACTIONS.length, 'repeated starting town layout');
  assert(FACTIONS.length === 5 && Object.keys(HEROES).length === 50, 'five distinct rosters');
  for (const faction of FACTIONS) {
    const defs = HERO_DEFS.filter((d) => d.faction === faction);
    assert(defs.length === 10, faction + ' roster size');
    for (let tier = 1; tier <= 7; tier++) {
      const troop = CREATURES[buildingDef(faction, 'dwell' + tier).creature!];
      assert(troop.tier === tier && troop.faction === faction, 'wrong dwelling ' + faction);
    }
    for (const d of defs) {
      const g = Game.create({ scenario: MAPS[0], difficulty: 1, faction, heroId: d.id });
      const t = g.state.towns[0], h = g.heroesOf(0)[0];
      assert(h.defId === d.id && CLASS_WEIGHTS[h.cls] && t.faction === faction && g.human.faction === faction, 'start ' + d.id);
      assert(h.army.every((stack) => !stack || CREATURES[stack.id].faction === faction), 'army ' + d.id);
      const seed = g.state.rng.s;
      const offers = g.tavernOffers(t);
      const ids = offers.map((o) => o.defId);
      assert(ids.length === 3 && new Set(ids).size === 3 && ids.every((id) => !g.state.usedHeroes.includes(id)), 'duplicate offer');
      assert(ids.filter((id) => HEROES[id].faction === faction).length === 2, 'two locals');
      assert(seed === g.state.rng.s, 'tavern changed game RNG');
      const saved = decodeSave(encodeSave(g.state, h.id));
      assert(saved && saved.selected === h.id, 'save ' + d.id);
      const restored = new Game(saved.state);
      assert(restored.tavernOffers(saved.state.towns[0]).map(o=>o.defId).join() === ids.join(), 'tavern changed after load');
    }
    const g = Game.create({ scenario: MAPS[0], difficulty: 1, faction });
    const t = g.state.towns[0], other = g.state.towns[1];
    const offers = g.tavernOffers(t);
    const visitor = offers.find(o => HEROES[o.defId].faction !== faction)!;
    const gold = g.human.res.gold;
    const recruit = g.hire(t, visitor)!;
    assert(recruit?.defId === visitor.defId, 'hire visitor');
    for (const [id, lo, hi] of HEROES[visitor.defId].army) {
      const stack = recruit.army.find(s => s?.id === id);
      assert(stack && stack.n >= lo && stack.n <= hi, 'tavern starting army range');
    }
    assert(!g.hire(t, visitor) && g.human.res.gold === gold - HERO_COST, 'stale offer cost');
    const week1 = g.tavernOffers(t).map(o => o.defId);
    assert(!week1.includes(visitor.defId), 'visitor offered twice');
    g.state.day = 7;
    assert(g.tavernOffers(t).map(o=>o.defId).join() === week1.join(), 'early refresh');
    g.state.day = 8;
    assert(g.tavernOffers(t).map(o=>o.defId).join() !== week1.join(), 'weekly refresh');
    other.owner = 0;
    assert(g.tavernOffers(other).filter(o => HEROES[o.defId].faction === other.faction).length === 2, 'captured tavern');
    g.state.usedHeroes.push(...defs.map(d=>d.id).filter(id=>!g.state.usedHeroes.includes(id)));
    assert(g.tavernOffers(t).length === 3 && g.tavernOffers(t).every(o=>HEROES[o.defId].faction !== faction), 'local pool exhausted');
    g.state.heroes.splice(g.state.heroes.indexOf(recruit), 1);
    recruit.army = emptyArmy();
    g.human.fled.push(recruit);
    g.human.res.gold = HERO_COST;
    const preview = g.returningStack(t);
    assert(preview.id === buildingDef(t.faction, 'dwell1').creature && preview.n === 10, 'returning hero preview');
    const rehire = g.hire(t, g.tavernOffers(t)[0]);
    assert(rehire === recruit && rehire.army[0]?.id === preview.id && rehire.army[0].n === preview.n &&
      rehire.army.filter(Boolean).length === 1 && !g.human.res.gold, 'rehire matches preview');
  }
}

checkFactions();
checkPlanning();
checkMarketAndTurns();
await checkSieges();
await checkReplay();
const verbose = process.argv.includes('-v');
await checkWisdom();
checkTravelMagic();
checkElementalMagic();
await checkTravelPause();
await checkMeetings();
await checkRivals();
checkRecruitment();
checkScouting();
checkMapCursors();
await checkVoyages();
checkMaps();
strikeSounds();
battles();
for (const map of MAPS) await campaign(map, 70, false);
for (const seed of [1, 2, 3, 42, 1234, 99999]) await campaign(seed, 70, verbose && seed === 1);
console.log('SMOKE OK');
