import assert from 'node:assert/strict';
import { Combat, type BattleSetup, CW, CH } from '../src/game/combat';
import { previewBattle, autoResolve } from '../src/game/combatAI';
import { Game } from '../src/game/game';
import { MAPS } from '../src/game/mapgen';
import {
  AUTO_KEY,
  AUTO_SLOTS,
  SLOT_PREFIX,
  decodeSave,
  encodeSave,
  latestSave,
  writeAutosave,
} from '../src/game/saves';
import { findPath, flood, pathTo } from '../src/game/path';
import { HERO_DEFS } from '../src/data/heroes';

const hero = HERO_DEFS[0];
const game = (scenario: (typeof MAPS)[number]) =>
  Game.create({ scenario, faction: hero.faction, heroId: hero.id, difficulty: 1 });

// A conquered Capitol only survives if it is the new owner's first.
for (const ownsCapitol of [true, false]) {
  const campaign = game(MAPS[0]);
  const [home, enemy] = campaign.state.towns;
  const defender = campaign.visitingHero(home)!;
  const invader = campaign.visitingHero(enemy)!;
  for (const t of [home, enemy]) {
    t.buildings.push('hall2', 'market', 'guild1', 'hall3', 'fort', 'citadel');
    campaign.state.players[t.owner].res.gold = 30000;
  }
  assert(campaign.build(home, 'hall4'));
  home.built = false;
  campaign.state.current = invader.owner;
  if (ownsCapitol) assert(campaign.build(enemy, 'hall4'));
  enemy.built = false;
  defender.y++;
  await campaign.assaultTown(invader, home, null);
  assert.equal(home.owner, invader.owner);
  assert.equal(home.buildings.includes('hall4'), !ownsCapitol);
  assert(home.buildings.includes('hall3'));
  const second = ownsCapitol ? home : enemy;
  const funds = campaign.state.players[invader.owner].res.gold;
  assert.equal(campaign.build(second, 'hall4'), false);
  assert.equal(campaign.state.players[invader.owner].res.gold, funds);
  assert.equal(second.built, false);

  invader.x = enemy.x;
  invader.y = enemy.y;
  campaign.state.current = defender.owner;
  await campaign.assaultTown(defender, home, null);
  const saved = decodeSave(encodeSave(campaign.state, defender.id))!;
  const restored = new Game(saved.state);
  const town = restored.townsOf(0)[0];
  assert.equal(town.buildings.includes('hall4'), !ownsCapitol);
  assert.equal(restored.income(restored.human).gold, ownsCapitol ? 2000 : 4000);
  if (ownsCapitol) {
    restored.human.res.gold = 9999;
    assert(!restored.build(town, 'hall4'));
    restored.human.res.gold = 10000;
    assert(restored.build(town, 'hall4'));
    assert.equal(restored.human.res.gold, 0);
    assert.equal(restored.income(restored.human).gold, 4000);
    assert(town.built);
    // Simulate a save made before the one-Capitol rule.
    restored.state.towns[1].owner = 0;
    const legacy = decodeSave(encodeSave(restored.state, null))!;
    assert.deepEqual(legacy.state.towns.map((t) => t.buildings.includes('hall4')), [true, false]);
    assert(legacy.state.towns[1].buildings.includes('hall3'));
  }
}
console.log('Capitol capture, recapture, rebuilding and legacy save checks passed.');

const { state } = game(MAPS[0]);
const slots = new Map<string, string>();
let quota = Infinity;
const storage = {
  getItem: (key: string) => slots.get(key) ?? null,
  setItem(key: string, value: string) {
    const used = Array.from(slots).reduce((n, [k, v]) => n + (k === key ? 0 : v.length), 0);
    if (used + value.length > quota) throw new DOMException('Full', 'QuotaExceededError');
    slots.set(key, value);
  },
  removeItem: (key: string) => slots.delete(key),
};
const save = (day: number) => writeAutosave(storage, encodeSave({ ...state, day }, null));
const days = () => AUTO_SLOTS.map((k) => decodeSave(slots.get(k) ?? '')?.state.day);
const named = SLOT_PREFIX + 'My adventure';
slots.set(named, 'never touch this');
for (const day of [1, 2, 3, 4, 4]) save(day);
assert.deepEqual(days(), [4, 3, 2]);
slots.set(AUTO_KEY, 'broken');
assert.equal(latestSave(storage)?.state.day, 3);
assert.equal(latestSave(storage)?.recovered, true);
save(5);
assert.deepEqual(days(), [5, 3, 2]);
quota = slots.get(AUTO_KEY)!.length * 2 + 200;
save(6);
assert.deepEqual(days(), [6, 5, undefined]);
quota = 0;
assert.throws(() => save(7));
assert.equal(latestSave(storage)?.state.day, 6);
assert.equal(slots.get(named), 'never touch this');

for (const scenario of MAPS) {
  const s = game(scenario).state;
  const h = s.heroes[0];
  const full = flood(s, h);
  for (let i = 0; i < 32; i++) {
    const x = (i * 37 + h.x) % s.map.w,
      y = (i * 17 + h.y) % s.map.h;
    assert.deepEqual(findPath(s, h, x, y), pathTo(full, x, y), scenario.id + ' ' + [x, y]);
  }
}
console.log('Recovery and route checks passed.');

const encounter = game(MAPS[2]);
const [human, enemy] = encounter.state.heroes;

human.army = Array.from({ length: 7 }, () => ({ id: 'griffin', n: 2 }));
enemy.army = [{ id: 'angel', n: 7 }, { id: 'griffin', n: 6 }, { id: 'archer', n: 10 }, null, null, null, null];
const setup: BattleSetup = {
  att: { hero: human, army: human.army, owner: 0, name: human.name },
  def: { hero: enemy, army: enemy.army, owner: 1, name: enemy.name },
  terrain: 0,
  town: true,
  fortification: 3,
};
const rng = { s: 25 };
const board = new Combat(setup, { ...rng });
const original = board.formation(0);
assert.equal(board.deploymentDepth(0), 4);
assert.equal(board.deploymentDepth(1), 2);
assert.ok(board.deploy(original));
for (const [x, y] of [
  [-1, 0],
  [0, CH - 1],
  [0, 2],
  [CW - 2, 0],
  [0.5, 0],
  [0, NaN],
  [3, 2],
]) {
  const invalid = structuredClone(original);
  invalid.slots[0] = { x, y };
  assert.equal(board.deploy(invalid), false);
  assert.deepEqual(board.formation(0), original);
}
const moved = board.formation(1);
moved.slots[0] = { x: CW - 2, y: 2 };
assert.equal(board.deploy(moved, true), true);
assert.notDeepEqual(board.formation(1), moved);
assert.equal(board.deploy(moved), true);
setup.deployment = moved;
assert.deepEqual(new Combat(setup, { ...rng }).formation(1), moved);
const before = structuredClone(setup);
const outcome = previewBattle(setup, rng);
assert.equal(rng.s, 25);
assert.deepEqual(setup, before);
assert.deepEqual(outcome.result, autoResolve(structuredClone(setup), { ...rng }));
assert.equal(encounter.stats.battles, 0);

const current = game(MAPS[0]);
const town = current.state.towns[0];
assert.ok(current.build(town, 'dwell2'));
assert.equal(current.build(town, 'dwell2'), false);
assert.equal(current.stats.built, 1);
const total = current.recruitAll(town);
assert.ok(total > 0);
assert.equal(current.stats.recruited, total);
const monster = current.state.objects.find((o) => o.type === 'monster')!;
monster.count = 1;
monster.creature = 'peasant';
delete monster.escort; // This fixture represents a single undefended peasant.
await current.fightMonster(current.state.heroes[0], monster);
assert.equal(current.stats.battles, 1);
assert.equal(current.stats.defeated, 1);
assert.equal(current.stats.victories, 1);
const encoded = encodeSave(current.state, null);
assert.deepEqual(decodeSave(encoded)?.state.stats, current.stats);
const old = JSON.parse(encoded);
old.stats.victories = 10;
assert.equal(decodeSave(JSON.stringify(old)), null);
delete old.stats;
old.day = 23;
const legacy = new Game(decodeSave(JSON.stringify(old))!.state);
assert.equal(legacy.stats.fromDay, 23);
assert.equal(legacy.stats.battles, 0);
for (const tier of ['fort', 'citadel', 'castle']) {
  town.buildings.push(tier);
  const growth = current.weeklyGrowth(town);
  const previous = { ...town.avail };
  current.grow(town);
  for (const { id, n } of growth) assert.equal(town.avail[id] - (previous[id] ?? 0), n);
}
const line = new Combat(setup, { s: 1 });
const first = line.next([]);
assert.ok(first);
line.preview(30, first);
assert.equal(line.roundNumber, 1, 'preview must not advance the round');
const tail = first.kind === 'unit' ? line.wait(first.unit) : line.heroWait(first.side);
assert.ok(tail.length);
for (let i = 0; i < line.units.length + 1; i++) {
  const next = line.next([]);
  assert.ok(next);
  if (next.kind === 'unit') line.defend(next.unit);
  else
    line.heroAttack(
      next.side,
      line.units.find((u) => u.side !== next.side && !u.dead)!,
    );
}
assert.equal(line.roundNumber, 1);
const lastActor = line.next([]);
assert.ok(lastActor && !line.canWait(lastActor), 'waiting actor goes last and cannot wait again');
assert.equal(line.roundNumber, 1);
line.next([]);
assert.equal(line.roundNumber, 2);
console.log('Deployment, preview, campaign totals and legacy save checks passed.');
