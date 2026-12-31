import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { OrbitCam } from '../src/render/engine';
import { strikeCamera } from '../src/render/strikeCamera';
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
for (const id of ['longbow', 'sharpshooter']) {
  const { c, a, t } = field(id, 'griffin');
  const elite = id === 'sharpshooter';
  assert.deepEqual([a.def.hp, a.def.minDmg, a.def.maxDmg], elite ? [12, 6, 8] : [8, 3, 5]);
  a.x = 0;
  t.x = 10;
  assert.equal(c.longRange(a, t), !elite);
  const ammo = a.shots;
  const shot = Math.round(c.damage(a, t, { ranged: true }, 'avg'));
  assert.equal(c.forecast(a, t).damage, 2 * shot);
  assert.equal(a.shots, ammo);
  const hits = c.shoot(a, t).filter(e => e.t === 'strike');
  assert.equal(hits.length, 2);
  assert.equal(a.shots, ammo - 2);
  assert.equal(unitHp(t), t.start * t.def.hp - hits[0].dmg - hits[1].dmg);
  a.shots = 1;
  assert.equal(c.forecast(a, t).shots, 1);
  assert.equal(c.shoot(a, t).filter(e => e.t === 'strike').length, 1);
  assert.equal(a.shots, 0);
  assert.deepEqual(c.shoot(a, t), []);
  a.shots = 2;
  t.count = t.hp = 1;
  assert.equal(c.shoot(a, t).filter(e => e.t === 'strike').length, 1);
  assert(t.dead && a.shots === 1);

  const melee = field(id, 'griffin');
  melee.a.x = 4;
  assert(!melee.c.canShoot(melee.a));
  const strikes = melee.c.attack(melee.a, melee.t, 4, 4).filter(e => e.t === 'strike' && !e.retaliation);
  assert.equal(strikes.length, 1);
  assert.equal(melee.a.shots, ammo);
}

{
  const c = new Combat({
    ...setup('marksman'),
    def: { hero: null, owner: 1, name: 'Red', army: [
      {id:'peasant', n:1}, {id:'griffin', n:10}, {id:'peasant', n:12}, {id:'imp', n:6},
    ] },
  }, { s: 29 });
  c.runes.clear();
  c.obstacles.clear();
  const [a, ally, front, large, back, off] = c.units;
  for (const [i, x] of [0, 2, 4, 6, 10, 9].entries()) Object.assign(c.units[i], {x, y:4});
  off.y = 3;
  back.y = 5; // The aim point is halfway down the two-row griffin.
  const before = c.rng.s;
  const line = c.piercingLine(a, large)!;
  assert.deepEqual(line.targets.map(t => t.unit.uid), [front.uid, large.uid, back.uid]);
  assert.equal(c.rng.s, before);
  const shots = a.shots;
  const events = c.shoot(a, large);
  const hits = events.filter(e => e.t === 'strike');
  assert.deepEqual(hits.map(e => e.uid), [front.uid, large.uid, back.uid]);
  assert(hits.every(e => e.ranged && e.bolt));
  assert(front.dead && back.dead && ally.count === ally.start && off.count === off.start);
  assert.equal(a.shots, shots - 1);
}
{
  const { c, a, t } = field('marksman');
  Object.assign(a, {x:9,y:8});
  Object.assign(t, {x:6,y:5});
  assert.deepEqual(c.piercingLine(a,t)!.cells, Array.from({length:8}, (_,i) => (7-i)*CW+8-i));
  a.x = t.x;
  assert.deepEqual(c.piercingLine(a,t)!.cells, Array.from({length:8}, (_,i) => (7-i)*CW+t.x));
}
for (const trial of trials) {
  const c = trialBattle(trial);
  const actor = c.next([]);
  assert(actor?.kind === 'unit' && actor.unit === c.units[0]);
  const reach = c.reach(actor.unit);
  let wins = 0, misses = 0;
  for (const t of c.units.filter(u => u.side === 1)) {
    if (c.canShoot(actor.unit)) {
      const attempt = trialBattle(trial);
      attempt.shoot(attempt.units[0], attempt.units[c.units.indexOf(t)]);
      if (attempt.winner === 0) wins++;
      else misses++;
      continue;
    }
    for (const spot of c.attackSpots(actor.unit, t, reach)) {
      const attempt = trialBattle(trial);
      const target = attempt.units[c.units.indexOf(t)];
      attempt.attack(attempt.units[0], target, spot.x, spot.y);
      if (attempt.winner === 0) wins++;
      else misses++;
    }
  }
  assert(wins && misses, trial.name + ' must have both winning and losing angles');
  if (trial.id === 'bolt') {
    aiAct(c, actor);
    assert.equal(c.winner, 0, 'AI should choose the two-target line');
  }
}
// Both camera cuts must take effect without an animation frame.
for (const aspect of [16 / 9, 390 / 844, 32 / 9]) {
  const cam = new OrbitCam();
  cam.camera.aspect = aspect;
  cam.camera.updateProjectionMatrix();
  cam.target.set(3.25, 0, 7.75);
  cam.yaw = 7.82;
  cam.pitch = .9;
  cam.dist = 24;
  cam.apply();
  cam.camera.updateMatrixWorld();
  const pose = () => [cam.yaw, cam.pitch, cam.dist, ...cam.target, ...cam.camera.matrixWorldInverse.elements];
  const original = pose();
  const fighter = (x: number, z: number) => ({ position: new Vector3(x, 0, z), size: 1, height: 1.2 });
  const pair = [fighter(5, 5), fighter(6, 5)];
  const restoreMelee = strikeCamera(cam, pair, false, false);
  assert(cam.dist < original[2]);
  for (const f of pair) {
    const p = f.position.clone().setY(f.height).project(cam.camera);
    assert(Math.abs(p.x) < 1 && Math.abs(p.y) < 1);
  }
  restoreMelee();
  assert.deepEqual(pose(), original);
  for (const [a, b] of [
    [fighter(0, 5), fighter(11, 5)],
    [fighter(6, 1), fighter(6, 8)],
    [fighter(11, 9), fighter(0, 0)],
    [fighter(2, 2), { ...fighter(4, 3), height: 2.2, size: 2 }],
  ]) {
    const restoreShot = strikeCamera(cam, [a, b], true, false);
    const [left, right] = [a, b].map(f => f.position.clone().project(cam.camera));
    assert(Math.abs(left.y - right.y) < 1e-8, 'Both stacks stand on the same screen line');
    assert(Math.abs(left.x + right.x) < 1e-8 && left.x * right.x < 0, 'Shot is centered between stacks');
    for (const f of [a, b]) {
      const head = f.position.clone().setY(f.height).project(cam.camera);
      assert(Math.abs(head.x) < .9 && Math.abs(head.y) < .8, 'Shooter and target fit the frame');
    }
    restoreShot();
    assert.deepEqual(pose(), original);
  }
  const line = [fighter(0, 5), fighter(2, 5.5), fighter(9, 5)];
  const restoreBolt = strikeCamera(cam, line, true, false, [], { endX: 12, endY: 5 });
  assert.equal(cam.target.x, 4.5, 'Piercing shot includes the shooter and the last impact');
  assert.equal(cam.target.z, 5, 'A grazed stack must not change the camera angle');
  for (const f of line) assert(Math.abs(f.position.clone().project(cam.camera).x) < .9);
  restoreBolt();
  assert.deepEqual(pose(), original);
}
console.log('Tactics passed · terrain, flanks, forecasts, springs, AI, quick combat, trials and attack camera');
