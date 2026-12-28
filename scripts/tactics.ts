import assert from 'node:assert/strict';
import { Combat, CW, CH, unitHp, type BattleSetup } from '../src/game/combat';
import { aiAct, autoResolve, previewBattle } from '../src/game/combatAI';
import { trialBattle, trials } from '../src/game/trials';

function setup(id = 'peasant', target = 'peasant'): BattleSetup {
  return {
    att: { hero: null, name: 'Blue', owner: 0, army: [{ id, n: 20 }, { id: 'peasant', n: 5 }] },
    def: { hero: null, name: 'Red', owner: 1, army: [{ id: target, n: 30 }] },
    terrain: 0, town: false,
  };
}
function field(id?: string, target?: string) {
  const c = new Combat(setup(id, target), { s: 124 });
  c.obstacles.clear();
  c.runes.clear();
  const [a, b, t] = c.units;
  Object.assign(a, { x: 2, y: 4 });
  Object.assign(t, { x: 5, y: 4 });
  Object.assign(b, { x: 5 + t.size, y: 4 });
  return { c, a, b, t };
}
for (let terrain = 0; terrain <= 12; terrain++) {
  for (let s = 1; s <= 100; s++) {
    const c = new Combat({ ...setup(), terrain }, { s });
    assert.equal(c.runes.size, 4);
    assert.equal(new Set(c.runes.values()).size, 2);
    for (const [i, kind] of c.runes) {
      assert.equal(c.runes.get(CH * CW - 1 - i), kind);
      assert(!c.obstacles.has(i) && i % CW >= 4 && i % CW < CW - 4);
      for (const j of c.runes.keys()) if (i !== j)
        assert(Math.abs(i % CW - j % CW) > 1 || Math.abs(Math.floor(i / CW) - Math.floor(j / CW)) > 1);
    }
  }
  const rng = { s: 7 };
  const battle = { ...setup('griffin', 'footman'), terrain };
  const preview = previewBattle(battle, rng);
  assert.equal(rng.s, 7);
  const rolls = { ...rng };
  assert.deepEqual(preview.accept(), autoResolve(battle, rolls));
  assert.deepEqual(rng, rolls);
}
assert.equal(new Combat({ ...setup(), town: true }, { s: 1 }).runes.size, 0);

{
  const { c, a, b, t } = field();
  assert(!c.flankingAlly(a, t, 5, 3));
  const before = structuredClone([c.units, c.runes, c.rng]);
  const f = c.forecast(a, t, { x: 4, y: 4, cost: 2 });
  assert.equal(f.ally, b);
  assert.equal(f.damage, 26);
  assert.equal(f.counter, 22);
  assert.equal(f.losses, 7);
  assert.deepEqual([c.units, c.runes, c.rng], before);
  const events = c.attack(a, t, 4, 4);
  assert.deepEqual(events.filter(e => e.t === 'strike').map(e => e.dmg), [f.damage, f.counter]);
  assert.equal(a.count, 20 - f.losses);
}
{
  const { c, a, b, t } = field('griffin', 'griffin');
  assert.equal(c.flankingAlly(a, t, 3, 5), b);
  b.dead = true;
  assert(!c.flankingAlly(a, t, 3, 5));
  a.count = 14;
  c.runes.set(5 * CW + 4, 'spring');
  const f = c.forecast(a, t, { x: 3, y: 4, cost: 1 });
  assert.equal(f.a.count, 18);
  assert.equal(a.count, 14);
  assert.equal(c.runes.size, 1);
  const ev = c.attack(a, t, 3, 4);
  assert(ev[1].t === 'heal' && ev[1].raised === 4);
  assert.equal(c.runes.size, 0);
}
{
  const { c, a, t } = field();
  c.runes.set(4 * CW + 3, 'spring');
  c.move(a, 3, 4);
  assert.equal(c.runes.size, 1);
  a.hp = 1;
  c.move(a, 2, 4);
  c.move(a, 4, 4);
  assert.equal(c.runes.size, 1);
  c.move(a, 3, 4);
  assert.equal(unitHp(a), a.start * a.def.hp);
  assert.equal(c.runes.size, 0);
  c.runes.set(4 * CW + 4, 'blade');
  assert.equal(c.forecast(a, t, { x: 4, y: 4, cost: 1 }).damage, Math.round(26 * 1.25));
  const result = aiAct(c, { kind: 'unit', unit: a });
  assert.equal(a.x, 4);
  assert.equal(a.y, 4);
  assert(result.some(e => e.t === 'strike' && e.dmg === Math.round(26 * 1.25)));
}
{
  const { c, a, t } = field('archer', 'griffin');
  const shot = () => c.damage(a, t, { ranged: true }, 'avg');
  const normal = shot();
  c.runes.set(5 * CW + 6, 'ward');
  assert.equal(shot(), normal * .65);
  const f = c.forecast(a, t);
  assert.equal(f.counter, 0);
  const [event] = c.shoot(a, t);
  assert(event.t === 'strike');
  assert(event.dmg >= Math.round(c.damage(a, t, f.options, 'min')));
  assert(event.dmg <= Math.round(c.damage(a, t, f.options, 'max')));
}
for (const trial of trials) {
  const c = trialBattle(trial);
  const actor = c.next([]);
  assert(actor?.kind === 'unit' && actor.unit === c.units[0]);
  const reach = c.reach(actor.unit);
  let wins = 0, misses = 0;
  for (const t of c.units.filter(u => u.side === 1)) {
    for (const spot of c.attackSpots(actor.unit, t, reach)) {
      const attempt = trialBattle(trial);
      const target = attempt.units[c.units.indexOf(t)];
      attempt.attack(attempt.units[0], target, spot.x, spot.y);
      if (attempt.winner === 0) wins++;
      else misses++;
    }
  }
  assert(wins && misses, trial.name + ' must have both winning and losing angles');
}
console.log('Tactics passed · terrain, flanks, forecasts, springs, AI, quick combat and trials');
