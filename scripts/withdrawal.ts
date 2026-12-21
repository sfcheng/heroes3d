import assert from 'node:assert/strict';
import { Combat, type BattleSetup } from '../src/game/combat';
import { autoResolve, previewBattle, withdrawal } from '../src/game/combatAI';
import { Game } from '../src/game/game';
import { MAPS } from '../src/game/mapgen';
import { armyCount, emptyArmy } from '../src/game/rules';
import { decodeSave, encodeSave } from '../src/game/saves';
import { HERO_COST } from '../src/data/buildings';

const create = () => Game.create({ scenario: MAPS[0], difficulty: 1, faction: 'haven' });

for (const flee of [true, false]) {
  const g = create();
  const us = g.heroesOf(0)[0], them = g.heroesOf(1)[0];
  us.army = emptyArmy();
  us.army[0] = { id: 'peasant', n: 5 };
  us.army[5] = { id: 'archer', n: 8 };
  us.skills.luck = 2;
  const skills = { ...us.skills };
  const price = Math.ceil((3 * 15 + 8 * 50) / 2);
  g.human.res.gold = flee ? HERO_COST : price;
  const enemyGold = g.state.players[1].res.gold;
  g.hooks.battle = async setup => {
    const c = new Combat(setup, g.state.rng);
    if (!flee) assert.equal(c.surrender(0), false, 'cannot pay full starting ransom');
    c.units[0].count -= 2;
    assert.equal(c.surrenderCost(0), price);
    assert(flee ? c.flee(0) : c.surrender(0));
    assert(!c.flee(0) && !c.surrender(0), 'battle already decided');
    const result = c.result();
    assert.equal(result.losses[0].peasant, flee ? 5 : 2);
    assert.equal(result.losses[0].archer, flee ? 8 : undefined);
    assert.equal(result.xp[1], 40, 'only actual kills grant experience');
    return result;
  };
  assert.equal(await g.attackHero(us, them), false);
  assert(!g.alive(us));
  assert.equal(g.human.res.gold, flee ? HERO_COST : 0);
  assert.equal(g.state.players[1].res.gold, enemyGold + (flee ? 0 : price));
  assert.equal(armyCount(us.army), flee ? 0 : 11);

  const loaded = new Game(decodeSave(encodeSave(g.state, null))!.state);
  const home = loaded.townsOf(0)[0];
  const second = loaded.townsOf(1)[0];
  second.owner = 0;
  const offer = loaded.tavernOffers(second)[0];
  assert.equal(loaded.tavernOffers(home)[0].hero, offer.hero);
  assert.equal(offer.hero?.id, us.id);
  const returned = loaded.hire(second, offer)!;
  assert.deepEqual(returned.skills, skills);
  assert.equal(loaded.human.res.gold, 0);
  assert(!loaded.hire(home, offer));
  if (flee) assert.deepEqual(returned.army[0], loaded.returningStack(second));
  else assert.deepEqual(returned.army, us.army);
}

// An enemy willing to pay can only surrender after switching to live combat.
for (const accept of [false, true]) {
  const g = create();
  const us = g.heroesOf(0)[0], them = g.heroesOf(1)[0];
  us.army = emptyArmy();
  us.army[0] = { id: 'peasant', n: 1500 };
  them.army = emptyArmy();
  them.army[0] = { id: 'archer', n: 12 };
  g.state.players[1].res.gold = 300;
  const before = g.human.res.gold;
  g.hooks.battle = async (setup: BattleSetup) => {
    const seed = g.state.rng.s;
    const snapshot = structuredClone(setup);
    const preview = previewBattle(setup, g.state.rng);
    assert.equal(preview.result.surrenderGold, undefined);
    assert.equal(g.state.rng.s, seed);
    assert.equal(g.human.res.gold, before);
    assert.deepEqual(setup, snapshot);
    assert.deepEqual(preview.result, autoResolve(snapshot, {s: seed}));
    if (!accept) return preview.accept();
    const live = new Combat(setup, g.state.rng);
    assert.equal(withdrawal(live, 0), 'offer');
    assert.equal(live.surrenderCost(0), 300);
    assert(live.surrender(0));
    return live.result();
  };
  assert.equal(await g.attackHero(them, us), false);
  assert.equal(g.human.res.gold, before + (accept ? 300 : 0));
  assert.equal(g.state.players[1].res.gold, accept ? 0 : 300);
  assert.equal(g.state.players[1].fled.length, accept ? 1 : 0);
  if (accept) assert.equal(armyCount(them.army), 12);
}

{
  const g = create();
  const us = g.heroesOf(0)[0], them = g.heroesOf(1)[0];
  them.army = [{ id: 'peasant', n: 1 }];
  g.hooks.battle = async setup => {
    const c = new Combat(setup, g.state.rng);
    assert.equal(withdrawal(c, 1), 'flee');
    assert.equal(withdrawal(c, 0), null);
    return previewBattle(setup, g.state.rng).accept();
  };
  await g.attackHero(us, them);
  assert.equal(g.state.players[1].fled[0], them);
  assert.equal(armyCount(them.army), 0);
}
// A garrison commander can escape a siege to another town, but paying for a
// return is unavailable when losing this town and hero would end the game.
for (const lastStand of [true, false]) {
  const g = create();
  const town = g.townsOf(0)[0], guard = g.visitingHero(town)!, attacker = g.heroesOf(1)[0];
  assert(g.changeGuard(town));
  const backup = g.townsOf(1)[0];
  if (!lastStand) backup.owner = 0;
  const troops = structuredClone(guard.army);
  const before = g.human.res.gold;
  g.hooks.battle = async setup => {
    const c = new Combat(setup, g.state.rng);
    assert(setup.town && setup.def.hero === guard);
    assert.equal(setup.def.lastStand, lastStand);
    assert.equal(c.surrender(1), !lastStand);
    if (lastStand) assert(c.flee(1));
    return c.result();
  };
  await g.assaultTown(attacker, town, null);
  assert.equal(town.owner, 1);
  assert.equal(guard.stationedAt, undefined);
  if (lastStand) {
    assert.equal(g.human.res.gold, before);
    assert.equal(g.state.winner, 1);
  } else {
    assert.deepEqual(g.hire(backup, g.tavernOffers(backup)[0])?.army, troops);
  }
}

console.log('Withdrawal checks passed');
