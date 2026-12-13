/**
 * Headless smoke test for the game rules: generates maps, plays AI-vs-AI
 * campaigns and stress-tests the battle engine. Run with `npm run smoke`.
 */
import { existsSync } from 'node:fs';
import { CREATURE_LIST, CREATURES } from '../src/data/creatures';
import { contactSound, strikeSound } from '../src/ui/strikeSounds';
import { HERO_DEFS } from '../src/data/heroes';
import { aiTurn } from '../src/game/ai';
import { autoResolve } from '../src/game/combatAI';
import { Game } from '../src/game/game';
import { MAPS, type Scenario } from '../src/game/mapgen';
import { flood } from '../src/game/path';
import { armyPower, emptyArmy, heroPower, transferTroops } from '../src/game/rules';
import { RES_IDS, T_MOUNTAIN, T_WATER } from '../src/game/types';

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
    const hero = g.visitingHero(t)!;
    const id = Object.keys(t.avail)[0];
    const stock = t.avail[id];
    const wallet = g.state.players[t.owner].res;
    const before = JSON.stringify([wallet, t.avail, t.garrison, hero.army]);
    hero.y++;
    assert(g.recruitLimit(t, id) === 0 && g.recruit(t, id, 1) === 0 && g.recruitAll(t) === 0, 'remote recruitment');
    hero.y--;
    hero.owner = 1 - t.owner;
    assert(g.recruitAll(t) === 0, 'enemy visitor unlocked recruitment');
    hero.owner = t.owner;
    assert(before === JSON.stringify([wallet, t.avail, t.garrison, hero.army]), 'blocked purchase changed state');
    const count = () => hero.army.find((st) => st?.id === id)?.n ?? 0;
    const start = count(), gold = wallet.gold;
    assert(g.recruit(t, id, 1) === 1 && count() === start + 1, 'visitor did not receive troops');
    assert(g.recruitAll(t) === stock - 1 && count() === start + stock, 'bulk recruitment');
    assert(t.avail[id] === 0 && t.garrison.every((st) => !st), 'recruits went to the garrison');
    assert(wallet.gold === gold - stock * CREATURES[id].cost.gold!, 'incorrect recruitment price');
  }
}

async function checkRivals() {
  const g = Game.create({ scenario: MAPS[6], difficulty: 1 });
  const turns: number[] = [];
  g.hooks.enemyTurn = (p) => { turns.push(p.id); };
  await g.endTurn();
  assert(turns.join() === '1,2,3' && g.state.current === 0 && g.state.day === 2, 'AI turn order');
  for (const id of [2, 1, 3]) {
    g.state.heroes = g.state.heroes.filter((h) => h.owner !== id);
    for (const town of g.townsOf(id)) town.owner = 0;
    g.checkEnd();
    assert(g.state.winner === (id === 3 ? 0 : null), 'victory requires eliminating every rival');
  }
}

function checkMaps() {
  const layouts = new Set<string>();
  for (const scenario of MAPS) {
    const g = Game.create({ scenario, difficulty: 1 });
    const { map, objects, towns } = g.state;
    const seats = scenario.id === 'triad' ? 3 : scenario.id === 'basin' ? 4 : 2;
    assert(towns.length === seats && g.state.players.filter((p) => p.ai).length === seats - 1, scenario.name + ' rivals');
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
    for (const town of towns) {
      const hero = g.visitingHero(town)!;
      const fl = flood(g.state, hero);
      for (const res of ['wood', 'ore']) {
        assert(mines.some((o) => o.res === res && fl.cost[o.y * map.w + o.x] <= hero.move), scenario.name + ' inaccessible ' + res);
      }
    }
    // After the guards fall, a path must exist without removing permanent sites.
    g.state.objects = objects.filter((o) => o.type !== 'monster');
    const fl = flood(g.state, g.visitingHero(towns[0])!);
    assert(towns.every((t) => isFinite(fl.cost[t.y * map.w + t.x])), scenario.name + ' disconnected castles');
    assert(mines.every((o) => isFinite(fl.cost[o.y * map.w + o.x])), scenario.name + ' inaccessible mine');
  }
  assert(MAPS.length === 7 && layouts.size === MAPS.length, 'expected seven distinct maps');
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
  const files = new Set<string>(['flyby', 'hit']);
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
    assert(existsSync(new URL('../public/sfx/' + cue + '.mp3', import.meta.url)), 'Missing strike cue ' + cue);
  }
}

const verbose = process.argv.includes('-v');
await checkMeetings();
await checkRivals();
checkRecruitment();
checkMaps();
strikeSounds();
battles();
for (const map of MAPS) await campaign(map, 70, false);
for (const seed of [1, 2, 3, 42, 1234, 99999]) await campaign(seed, 70, verbose && seed === 1);
console.log('SMOKE OK');
