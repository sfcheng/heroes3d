import assert from 'node:assert/strict';
import { Game } from '../src/game/game';
import { MAPS } from '../src/game/mapgen';
import { CREATURES, factionCreatures } from '../src/data/creatures';
import { eliteIds } from '../src/data/promotions';
import { buildingDef, buildingsFor } from '../src/data/buildings';
import { FACTIONS, RES_IDS, type FactionId } from '../src/game/types';
import { decodeSave, encodeSave } from '../src/game/saves';
import { emptyArmy } from '../src/game/rules';
import { Combat, unitHp } from '../src/game/combat';
import { aiAct, autoResolve } from '../src/game/combatAI';
import { plotOf } from '../src/render/townPlans';
import { aiTurn } from '../src/game/ai';

function setup(faction: FactionId = 'haven') {
  const g = Game.create({ scenario: MAPS[0], difficulty: 1, faction }),
    town = g.townsOf(0)[0];
  const hero = g.visitingHero(town)!;
  for (const k of RES_IDS) g.human.res[k] = 250000;
  return { g, town, hero };
}
assert.equal(new Set(eliteIds).size, 35);
for (const [i, f] of FACTIONS.entries()) {
  const { g, town, hero } = setup(f);
  const bases = factionCreatures(f);
  assert.equal(bases.length, 7);
  assert.equal(buildingsFor(f).filter((b) => b.upgrade).length, 7);
  for (const c of bases) {
    const id = 'dwell' + c.tier,
      project = buildingDef(f, id + 'Plus'),
      u = CREATURES[project.upgrade!];
    assert.equal(plotOf(id), plotOf(project.id));
    assert.equal(u.id, eliteIds[i * 7 + c.tier - 1]);
    assert.equal(c.upgradeId, u.id);
    assert.equal(u.baseId, c.id);
    assert.equal(u.tier, c.tier);
    assert(u.attack > c.attack && u.defense > c.defense && u.hp > c.hp && u.power > c.power);
    assert.equal(new Set(u.abilities).size, c.abilities.length + (u.id === 'marksman' ? 2 : 1));
    for (const rank of [c, u]) {
      assert.equal(rank.abilities.includes('noRetaliation'), ['hellhound', 'sprite', 'vampire'].includes(c.id), rank.id);
    }
    assert.notDeepEqual(c.model, u.model);
    if (c.tier !== 1) {
      assert(!g.build(town, project.id));
      town.buildings.push(id);
    }
    hero.army = emptyArmy();
    hero.army[0] = { id: c.id, n: 6 };
    town.avail[c.id] = 9;
    assert(!g.promote(town, hero.army, 0, 1));
    assert(!g.recruit(town, u.id, 1));
    town.built = false;
    const start = g.human.res.gold;
    assert(g.build(town, project.id));
    assert(!g.build(town, project.id));
    assert(town.built);
    assert.equal(g.human.res.gold, start - project.cost.gold!);
    assert.equal(town.avail[c.id], 9);
    const snapshot = () => JSON.stringify([g.human.res, town.avail, hero.army]);
    const old = snapshot();
    const price = u.cost.gold! - c.cost.gold!;
    assert.equal(g.promotion(town, hero.army, 0)?.cost.gold, price);
    for (const n of [-1, 0, NaN, 1.5, 7]) assert(!g.promote(town, hero.army, 0, n));
    assert(!g.promote(town, structuredClone(hero.army), 0, 1));
    hero.x++;
    assert(!g.promote(town, hero.army, 0, 1));
    hero.x--;
    assert.equal(snapshot(), old);
    assert(g.promote(town, hero.army, 0, 2));
    assert(g.promote(town, hero.army, 0, 4));
    assert(!hero.army[0]);
    assert.deepEqual(hero.army[1], { id: u.id, n: 6 });
    assert.equal(g.human.res.gold, start - project.cost.gold! - 6 * price);
    assert.equal(g.recruit(town, c.id, 1), 1);
    assert.equal(g.recruit(town, u.id, 2), 2);
    assert.equal(town.avail[c.id], 6);
    assert.equal(town.avail[u.id], undefined);
    const order = g.recruitmentPlan(town).orders.find((o) => o.id === u.id);
    assert.equal(order?.n, 6);
    assert.equal(g.recruitmentPlan(town, new Set([c.id])).orders.find((o) => o.id === c.id)?.n, 6);
    g.recruitAll(town);
    assert.equal(town.avail[c.id], 0);
    assert.equal(hero.army.find((s) => s?.id === u.id)?.n, 14);
    assert(decodeSave(encodeSave(g.state, hero.id)));
  }
  g.grow(town);
  for (const c of bases) assert.equal(town.avail[c.id], c.growth);
  const side = (owner: number) => ({
    hero: null,
    name: 'test',
    owner,
    army: bases.map((c) => ({ id: c.upgradeId!, n: owner ? 1 : 3 })),
  });
  const battle = { att: side(0), def: side(1), town: false, terrain: 0 };
  assert(
    autoResolve(battle, { s: 13 })
      .armies.flat()
      .every((s) => !s || eliteIds.includes(s.id)),
  );
}
{
  const { g, town, hero } = setup();
  hero.x++;
  assert(!g.visitingHero(town) && !g.townHero(town));
  const army = town.garrison;
  army[0] = { id: 'peasant', n: 5 };
  assert(!g.promote(town, army, 0, 5));
  assert(g.build(town, 'dwell1Plus'));
  const stock = { ...town.avail };
  g.human.res.gold = 50;
  assert(!g.promote(town, hero.army, 0, 1));
  assert(!g.promote(town, army.slice(), 0, 1));
  assert(g.promote(town, army, 0, 2));
  assert.equal(g.human.res.gold, 30);
  assert.deepEqual(army[0], { id: 'peasant', n: 3 });
  assert(g.promote(town, army, 0, 3));
  assert.equal(g.human.res.gold, 0);
  assert.deepEqual(army.filter(Boolean), [{ id: 'levy', n: 5 }]);
  assert.deepEqual(town.avail, stock);
  assert.equal(g.recruitAll(town), 0);
  g.human.res.gold = 50;
  assert.equal(g.recruit(town, 'levy', 1), 1);
  assert.equal(g.recruitAll(town), 1);
  assert.equal(g.human.res.gold, 0);
  assert.equal(town.avail.peasant, stock.peasant - 2);
  assert.deepEqual(army.filter(Boolean), [{ id: 'levy', n: 7 }]);
  g.human.res.gold = 1000;
  army.fill(null);
  for (const [slot, c] of factionCreatures('haven').entries()) army[slot] = { id: c.id, n: 1 };
  assert.equal(g.recruitLimit(town, 'levy'), 0);
  assert.equal(g.recruitAll(town), 0);
  assert.equal(g.recruitAll(town, new Set(['peasant'])), stock.peasant - 2);
  assert.equal(army[0]?.n, stock.peasant - 1);
}
{
  const { g, town, hero } = setup();
  assert(g.build(town, 'dwell1Plus'));
  hero.army = factionCreatures('haven').map((c) => ({ id: c.id, n: 5 }));
  g.human.res.gold = 25;
  assert(!g.promote(town, hero.army, 0, 2));
  assert(!g.promote(town, hero.army, 0, 5));
  assert.equal(g.human.res.gold, 25);
  g.human.res.gold = 1000;
  assert(g.promote(town, hero.army, 0, 5));
  assert.equal(hero.army[0]?.id, 'levy');
  hero.army[6] = null;
  town.garrison[0] = { id: 'peasant', n: 3 };
  assert(g.promote(town, town.garrison, 0, 2));
  assert(g.changeGuard(town));
  assert.equal(g.townHero(town), hero);
  const slot = hero.army.findIndex((s) => s?.id === 'peasant');
  assert(g.promote(town, hero.army, slot, 1));
  assert.equal(hero.army[0]?.n, 8);
  town.buildings = town.buildings.filter((b) => b !== 'dwell1');
  assert(!decodeSave(encodeSave(g.state, hero.id)));
}
{
  const { g, town, hero } = setup();
  town.buildings.push('dwell2', 'dwell3', 'hall2');
  hero.army = [{ id: 'archer', n: 3 }, ...emptyArmy().slice(1)];
  hero.move = 0;
  town.avail.archer = 2;
  await aiTurn(g, g.human);
  assert(town.buildings.includes('dwell2Plus'));
  assert.equal(hero.army[0]?.id, 'marksman');
  assert.equal(hero.army[0]?.n, 5);
}
{
  const side = (id: string) => ({ hero: null, name: id, owner: 0, army: [{ id, n: 20 }] });
  const battle = new Combat({ att: side('marksman'), def: side('dragon'), terrain: 0, town: false }, { s: 1 });
  const [a, b] = battle.units;
  assert(!battle.longRange(a, b));
  const volley = () => battle.forecast(a, b).damage;
  const royalVolley = volley();
  a.def = CREATURES.sharpshooter;
  assert(!battle.longRange(a, b));
  assert(volley() * a.def.growth > royalVolley * CREATURES.marksman.growth, 'Sylvan weekly volley');
  assert.equal(a.def.cost.gold, 95);
  a.def = CREATURES.archer;
  assert(battle.longRange(a, b));
  a.count = 8;
  b.count = 12;
  const hit = () => battle.damage(a, b, {}, 'avg');
  const base = hit();
  for (const ability of ['giantSlayer', 'fury', 'rend', 'piercing']) {
    a.def = { ...a.def, abilities: [ability] };
    assert(hit() > base, ability);
  }
  a.def = CREATURES.archer;
  b.def = { ...b.def, abilities: ['steadfast'] };
  assert(hit() < base);
}
{
  const { hero } = setup();
  const battle = () => new Combat({
    att: { hero, name: hero.name, owner: 0, army: [
      { id: 'seraph', n: 3 }, { id: 'cavalier', n: 5 }, { id: 'angel', n: 1 },
    ] },
    def: { hero: null, name: 'Foes', owner: 1, army: [{ id: 'archer', n: 5000 }] },
    town: false, terrain: 0,
  }, { s: 14 });
  const c = battle();
  const [caster, ally, angel, enemy] = c.units;
  const mana = hero.mana;
  assert.equal(c.gracePower(caster), 300);
  assert.equal(c.gracePower(angel), 0);
  assert(c.canRetaliate(caster, enemy));
  assert.deepEqual(c.divineGrace(caster, ally), []);
  enemy.hp--;
  assert.deepEqual(c.divineGrace(caster, enemy), []);
  caster.count = 2;
  caster.atb = 1;
  caster.morale = 0;
  ally.count = 1;
  ally.hp = 50;
  const preview = c.gracePreview(caster, ally);
  assert.equal(preview?.amount, 200);
  assert.equal(preview?.raised, 2);
  assert.equal(unitHp(ally), 50);
  assert(c.divineGrace(caster, ally).some((e) => e.t === 'heal' && e.raised === 2 && e.left === 3));
  assert.equal(unitHp(ally), 250);
  assert.equal(caster.atb, 0);
  assert.equal(hero.mana, mana);
  assert.deepEqual(c.divineGrace(caster, ally), []);
  assert.equal(c.gracePower(caster), 0);
  assert.equal(c.result().losses[0].cavalier, 2);

  const next = battle();
  const [fresh, fallen, blocker, shooter] = next.units;
  assert.equal(next.gracePower(fresh), 300);
  next.shoot(shooter, fallen);
  assert(fallen.dead);
  blocker.x = fallen.x;
  blocker.y = fallen.y;
  assert(aiAct(next, { kind: 'unit', unit: fresh }).some((e) => e.t === 'heal' && e.raised === 4));
  assert(!fallen.dead && next.fits(fallen.x, fallen.y, fallen));
  assert.equal(next.unitAt(blocker.x, blocker.y), blocker);
  assert.equal(unitHp(fallen), 300);
  assert.equal(next.result().armies[0][1]?.n, 4);
  assert.equal(next.result().losses[0].cavalier, 1);

  const small = battle();
  const [healer, wounded] = small.units;
  wounded.hp -= 9;
  assert.equal(small.gracePreview(healer, wounded)?.amount, 9);
  small.divineGrace(healer, wounded);
  assert.equal(wounded.hp, wounded.def.hp);
  assert.equal(wounded.count, wounded.start);
}
console.log('35 elite recruits, upgrades, combat, AI and save checks passed.');
