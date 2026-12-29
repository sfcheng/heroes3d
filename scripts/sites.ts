import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { Game } from '../src/game/game';
import { MAPS } from '../src/game/mapgen';
import { DOOR_COST, flood, tilePassable } from '../src/game/path';
import { SPELLS } from '../src/data/spells';
import { habitatGrowth, habitats } from '../src/game/sites';
import { decodeSave, encodeSave } from '../src/game/saves';
import { surroundings } from '../src/game/soundscape';
import { FACTIONS, T_WATER, type MapObj } from '../src/game/types';
import { CREATURES } from '../src/data/creatures';
import { marketRate } from '../src/data/buildings';
import { mapAction } from '../src/ui/adventureCursors';

const isSite = (o: MapObj) => ['door', 'market', 'habitat'].includes(o.type);
const kinds = new Set<string>();
for (const scenario of MAPS) {
  const g = Game.create({ scenario, difficulty: 1 }),
    s = g.state,
    { w } = s.map;
  const sites = s.objects.filter(isSite);
  const shrines=s.objects.filter(o=>o.type==='shrine');
  assert(shrines.length>=s.players.length+2,scenario.name);
  assert.equal(new Set(shrines.map(o=>o.spell)).size,shrines.length,scenario.name);
  const routes=flood({...s,objects:s.objects.filter(o=>o.type!=='monster')},s.heroes[0]);
  for(const o of shrines) {
    assert(Number.isFinite(routes.cost[o.y*w+o.x]),scenario.name+' inaccessible shrine '+o.spell);
    assert(SPELLS[o.spell!]);
  }
  const facilities = sites.filter((o) => o.type !== 'door');
  assert.equal(facilities.length, 3 * s.players.length, scenario.name);
  assert.equal(sites.length, facilities.length + 4, scenario.name);
  for (const [i, hero] of s.heroes.entries()) {
    const local = facilities.slice(i * 3, i * 3 + 3);
    assert.deepEqual(
      local.map((o) => o.type),
      ['market', 'habitat', 'habitat'],
    );
    for (const o of local) {
      assert(g.path(hero, o.x, o.y), scenario.name + ' ' + o.type);
      if (o.creature) kinds.add(o.creature);
    }
  }
  for (const o of sites) {
    const t = o.y * w + o.x;
    assert(tilePassable(s.map, t) && s.map.terrain[t] !== T_WATER && !g.monsterNear(o.x, o.y));
    assert.equal(s.objects.filter((other) => other.x === o.x && other.y === o.y).length, 1);
    if (o.type === 'door') assert(g.path(s.heroes[0], o.x, o.y) || s.heroes.some((h) => g.path(h, o.x, o.y)));
  }
  assert(decodeSave(encodeSave(s, null)), scenario.name);
}
assert.deepEqual(kinds, new Set(Object.keys(habitats)));

{
  const g=Game.create({scenario:MAPS[0],difficulty:1}),s=g.state;
  const shrine=s.objects.find(o=>o.type==='shrine' && SPELLS[o.spell!].level===4)!;
  for(const h of s.heroes) {
    s.current=h.owner;
    h.skills.spellWisdom=2;
    await g.interact(h,shrine);
    assert(!h.spells.includes(shrine.spell!));
    h.x=shrine.x+(h.owner===0?-1:1);
    h.y=shrine.y;
    h.skills.spellWisdom=1;
    await g.interact(h,shrine);
    assert(!h.spells.includes(shrine.spell!));
    h.skills.spellWisdom=2;
    await g.moveHero(h,g.path(h,shrine.x,shrine.y)!);
    assert(h.spells.includes(shrine.spell!));
    await g.interact(h,shrine);
    assert.equal(h.spells.filter(id=>id===shrine.spell).length,1);
  }
  s.current=0;
  const saved=decodeSave(encodeSave(s,null))!;
  assert(saved.state.heroes.every(h=>h.spells.includes(shrine.spell!)));
  shrine.spell='invalid';
  assert(!decodeSave(encodeSave(s,null)));
}
const create = () => Game.create({ scenario: MAPS[0], difficulty: 1 });
{
  const g = create(),
    s = g.state,
    h = s.heroes[0],
    r = g.human.res;
  const market = s.objects.find((o) => o.type === 'market')!,
    camp = s.objects.find((o) => o.type === 'habitat')!;
  assert(!g.tradeAtMarket(h, market, 'wood', 'ore', 1));
  assert(!g.hireWild(h, camp, 1));
  const visited: MapObj[] = [];
  g.hooks.visitSite = async (_, site) => {
    visited.push(site);
  };
  const walk = async (o: MapObj) => {
    h.move = 5000;
    await g.moveHero(h, g.path(h, o.x, o.y)!);
    assert.equal(visited.at(-1), o);
    assert.equal(mapAction(g, o.x, o.y), o.type);
  };
  await walk(market);
  const { wood, ore } = r,
    rate = marketRate('wood', 'ore');
  assert(g.tradeAtMarket(h, market, 'wood', 'ore', 1));
  assert.equal(r.wood, wood - rate.give);
  assert.equal(r.ore, ore + rate.receive);
  assert(!g.tradeAtMarket(h, market, 'wood', 'ore', Infinity));
  await walk(camp);
  const { gold } = r,
    count = camp.count!,
    id = camp.creature!,
    army = h.army;
  h.army = army.map(() => ({ id: 'wolf', n: 1 }));
  assert.equal(g.hireWild(h, camp, 1), 0);
  h.army = army;
  for (const n of [0, 0.5, count + 1, NaN]) assert.equal(g.hireWild(h, camp, n), 0);
  const total = () => army.reduce((sum, a) => sum + (a?.id === id ? a.n : 0), 0),
    before = total();
  assert.equal(g.hireWild(h, camp, count), count);
  assert.equal(total(), before + count);
  assert.equal(r.gold, gold - count * CREATURES[id].cost.gold!);
  assert.equal(camp.count, 0);
  assert.equal(decodeSave(encodeSave(s, h.id))?.state.objects.find((o) => o.id === camp.id)?.count, 0);
  s.players.forEach((p) => (p.ai = false));
  for (let i = 0; i < 6; i++) await g.endTurn();
  assert.equal(camp.count, 0);
  await g.endTurn();
  assert.equal(camp.count, habitatGrowth(id));
  // Campaign simulations drive the player seat through the same automatic orders as a rival.
  await g.moveHero(h,g.path(h,camp.x,camp.y)!,true);
  assert.equal(camp.count,0);
  assert.deepEqual(visited,[market,camp]);
}
for (const mode of ['both', 'entrance']) {
  const g = create(),
    s = g.state,
    h = s.heroes[0],
    { w } = s.map;
  const gate = s.objects.find((o) => o.doorMode === mode)!,
    exit = g.objAt(gate.link! % w, Math.floor(gate.link! / w))!;
  const index = () => h.y * w + h.x;
  h.x = gate.x;
  h.y = gate.y;
  g.human.explored[index()] = 1;
  g.human.explored[gate.link!] = 0;
  assert(!g.path(h, exit.x, exit.y)?.some((step) => step.door));
  const route = g.doorPath(h, gate)!;
  assert.equal(route.length, 1);
  assert(route[0].door);
  h.move = DOOR_COST - 1;
  await g.moveHero(h, route);
  assert.equal(index(), exit.link);
  h.move = DOOR_COST;
  const rival = s.heroes[1],
    { x, y } = rival;
  rival.x = exit.x;
  rival.y = exit.y;
  assert.equal(g.doorPath(h, gate), null);
  await g.moveHero(h, route);
  assert.equal(index(), exit.link);
  assert.equal(h.move, DOOR_COST);
  rival.x = x;
  rival.y = y;
  await g.moveHero(h, route);
  assert.equal(index(), gate.link);
  assert.equal(h.move, 0);
  assert(g.human.explored[index()]);
  assert.equal(!!g.doorPath(h, exit), mode === 'both');
  const back = g.path(h, gate.x, gate.y);
  assert.equal(!!back?.[0].door, mode === 'both');
  if (mode === 'both') {
    h.move = DOOR_COST;
    await g.moveHero(h, back!);
    assert.equal(index(), exit.link);
  }
  assert(decodeSave(encodeSave(s, h.id)));
  gate.link = exit.link;
  assert.equal(decodeSave(encodeSave(s, h.id)), null);
  s.objects = s.objects.filter((o) => !isSite(o));
  assert(decodeSave(encodeSave(s, h.id)), 'legacy map');
}
{
  const g = create(),
    s = g.state,
    h = s.heroes[0],
    { w, terrain } = s.map;
  const market = s.objects.find((o) => o.type === 'market')!;
  h.x = market.x - 1;
  h.y = market.y;
  g.human.explored.fill(0);
  const hear = () => surroundings(s, h);
  assert(!hear().has('bazaar'));
  g.human.explored.fill(1);
  assert.equal(hear().get('bazaar')?.gain, 1);
  h.x -= 2;
  assert(hear().get('bazaar')!.gain < 1);
  for (const res of ['ore', 'wood']) {
    const mine = s.objects.find((o) => o.type === 'mine' && o.res === res)!;
    h.x = mine.x;
    h.y = mine.y;
    assert(hear().has(res === 'wood' ? 'sawmill' : 'excavation'));
  }
  const shore = terrain.findIndex((t, i) => t !== T_WATER && i % w > 0 && terrain[i - 1] === T_WATER);
  h.x = shore % w;
  h.y = Math.floor(shore / w);
  assert(hear().has('shoreline'));
  h.x--;
  assert(hear().has('rigging') && !hear().has('shoreline'));
}
for (const id of FACTIONS) assert(existsSync('public/music/' + id + '.mp3'), id);
for (const id of ['shoreline', 'rigging', 'bazaar', 'sawmill', 'excavation', 'dimension'])
  assert(existsSync('public/sfx/' + id + '.mp3'), id);
console.log('Adventure sites, travel, sound and save checks passed for ' + MAPS.length + ' maps.');
