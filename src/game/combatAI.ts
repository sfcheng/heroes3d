import { SPELLS } from '../data/spells';
import { Combat, CW, gaps, unitHp, type Actor, type BattleResult, type BattleSetup, type CEvent, type CUnit } from './combat';
import type { Rng } from '../core/util';

/** Value of dealing `dmg` to a stack, measured in destroyed army power. */
function worth(t: CUnit, dmg: number) {
  const v = (Math.min(dmg, unitHp(t)) / t.def.hp) * t.def.power;
  return t.def.shots > 0 ? v * 1.3 : v;
}

const dist = (a: Pick<CUnit, 'x'|'y'|'size'>, b: CUnit) => {
  const [dx,dy] = gaps(a,b);
  return Math.max(dx, dy) + 0.5 * Math.min(dx, dy);
};

function heroAct(c: Combat, side: number): CEvent[] {
  const h = c.heroes[side]!;
  const foes = c.units.filter((u) => !u.dead && u.side !== side);
  const mine = c.units.filter((u) => !u.dead && u.side === side);
  let best = -1;
  let act: () => CEvent[] = () => c.heroWait(side);

  const heroDmg = c.heroDamage(side);
  for (const e of foes) {
    const v = worth(e, heroDmg);
    if (v > best) {
      best = v;
      act = () => c.heroAttack(side, e);
    }
  }
  for (const id of h.spells) {
    const s = SPELLS[id];
    if (!s || h.mana < s.mana) continue;
    if (s.kind === 'damage') {
      for (const e of foes) {
        const v = worth(e, c.spellPower(side, s, e));
        if (v > best) {
          best = v;
          act = () => c.cast(side, id, e.x, e.y);
        }
      }
    } else if (s.kind === 'area') {
      for (const e of foes) {
        let v = 0;
        for (const u of c.areaTargets(e.x, e.y)) {
          const w = worth(u, c.spellPower(side, s, u));
          v += u.side === side ? -1.5 * w : w;
        }
        if (v > best) {
          best = v;
          act = () => c.cast(side, id, e.x, e.y);
        }
      }
    } else if (s.kind === 'heal') {
      for (const u of mine) {
        if (!c.validTarget(side, s, u.x, u.y)) continue;
        const cap = (s.revive ? u.start : u.count) * u.def.hp;
        const v = (Math.min(c.spellPower(side, s), cap - unitHp(u)) / u.def.hp) * u.def.power * 0.9;
        if (v > best) {
          best = v;
          act = () => c.cast(side, id, u.x, u.y);
        }
      }
    } else if (s.effect) {
      const pool = s.kind === 'buff' ? mine : foes;
      for (const u of pool) {
        if (c.has(u, s.effect)) continue;
        const v = u.def.power * u.count * 0.12;
        if (v > best) {
          best = v;
          act = () => c.cast(side, id, u.x, u.y);
        }
      }
    }
  }
  return act();
}

/** Chooses and performs an action for whoever is about to act. */
export function aiAct(c: Combat, a: Actor): CEvent[] {
  if (a.kind === 'hero') return heroAct(c, a.side);
  const u = a.unit;
  const foes = c.units.filter((e) => !e.dead && e.side !== u.side);
  if (!foes.length) return c.defend(u);

  if (c.canShoot(u)) {
    let best = foes[0], bs = -1;
    for (const e of foes) {
      const v = worth(e, c.damage(u, e, { ranged: true }, 'avg'));
      if (v > bs) {
        bs = v;
        best = e;
      }
    }
    return c.shoot(u, best);
  }

  const reach = c.reach(u);
  let target: CUnit | null = null;
  let spot = { x: u.x, y: u.y, cost: 0 };
  let bs = -Infinity;
  for (const e of foes) {
    const spots = c.attackSpots(u, e, reach);
    if (!spots.length) continue;
    // Jousters want the longest run-up, everyone else the shortest walk.
    const joust = u.def.abilities.includes('jousting');
    spots.sort((p, q) => (joust ? q.cost - p.cost : p.cost - q.cost));
    const dealt = worth(e, c.damage(u, e, { moved: spots[0].cost }, 'avg'));
    const canHitBack = c.canRetaliate(u,e);
    const taken = canHitBack ? worth(u, c.damage(e, u, {}, 'avg')) * 0.4 : 0;
    for (const candidate of spots) {
      const extra = c.breathTarget(u, e, candidate.x, candidate.y);
      const splash = extra ? worth(extra, c.damage(u, extra, {}, 'avg')) * (extra.side === u.side ? -1.5 : 1) : 0;
      const v = dealt - taken + splash;
      if (v > bs) {
        bs = v;
        target = e;
        spot = candidate;
      }
      if (!u.def.abilities.includes('breath')) break;
    }
  }
  const power = c.gracePower(u);
  if (power) {
    // Save the single charge for a meaningful recovery or a chance to restore a fallen stack.
    let ally: CUnit | undefined;
    let value = 0;
    for (const t of c.units) {
      const heal = c.gracePreview(u, t);
      if (!heal || (!t.dead && heal.amount < power / 2 && !heal.raised)) continue;
      const score = heal.amount / t.def.hp * t.def.power * (t.dead ? 1.25 : 1);
      if (score > value) {
        value = score;
        ally = t;
      }
    }
    if (ally && value > bs) return c.divineGrace(u, ally);
  }
  if (target) return c.attack(u, target, spot.x, spot.y);

  // Nothing in range: close the distance, preferring enemy shooters.
  let goal = foes[0], gd = Infinity;
  for (const e of foes) {
    const d = dist(u, e) - (e.def.shots > 0 ? 2 : 0);
    if (d < gd) {
      gd = d;
      goal = e;
    }
  }
  let bx = -1, by = -1, bd = dist(u, goal);
  for (const [i, r] of reach) {
    const x = i % CW, y = (i / CW) | 0;
    const d = dist({ x, y, size:u.size }, goal) + r.cost * 0.01;
    if (d < bd) {
      bd = d;
      bx = x;
      by = y;
    }
  }
  return bx >= 0 ? c.move(u, bx, by) : c.defend(u);
}

/** Only a campaign AI can withdraw. Auto-play never spends a human player's gold. */
export function withdrawal(c: Combat, side: number): 'flee' | 'offer' | null {
  const us = side === 0 ? c.setup.att : c.setup.def;
  const enemy = side === 0 ? c.setup.def : c.setup.att;
  if (c.over || !us.ai || !us.hero || us.lastStand) return null;
  let ours = 0, starting = 0, theirs = 0;
  for (const u of c.units) {
    const strength = u.count * u.def.power;
    if (u.side === side) {
      starting += u.start * u.def.power;
      ours += strength;
    } else theirs += strength;
  }
  // Try fighting first unless outmatched six to one. Hold fortified positions longer.
  const defence = side === 1 && c.setup.town ? 1 + c.fort * 0.25 : 1;
  if (ours * defence * (ours > starting * 0.65 ? 6 : 3) > theirs) return null;
  const price = c.surrenderCost(side);
  if (enemy.ai === false && price >= 150 && price <= (us.gold ?? 0)) return 'offer';
  return 'flee';
}

/** Pause on the AI's actual activation. A refusal resumes that turn and rules out another request. */
function* simulate(c: Combat): Generator<number, BattleResult, boolean> {
  let refused = false;
  for (let n = 0; n < 4000 && !c.over; n++) {
    const a = c.next([]);
    if (!a) break;
    const side = a.kind === 'unit' ? a.unit.side : a.side;
    const choice = !refused && withdrawal(c, side);
    if (choice === 'flee' && c.flee(side)) break;
    if (choice === 'offer') {
      if ((yield side) && c.surrender(side)) break;
      refused = true;
    }
    aiAct(c, a);
  }
  if (!c.over) c.flee(0); // stalemate: the attacker gives up
  return c.result();
}

/** Headless battles cannot accept an offer on a player's behalf. */
function resolveWithoutOffers(c: Combat) {
  const battle = simulate(c);
  let step = battle.next();
  while (!step.done) step = battle.next(false);
  return step.value;
}

export function autoResolve(setup: BattleSetup, rng: Rng): BattleResult {
  return resolveWithoutOffers(new Combat(setup, rng));
}

/** Only accepting a preview commits mana and opening rolls. Gold settles in Game.battle. */
function forecast(setup: BattleSetup, rng: Rng) {
  const copy = structuredClone(setup);
  const rolls = { ...rng };
  const combat = new Combat(copy, rolls);
  const finish = (result: BattleResult) => {
    const mana = [copy.att.hero?.mana, copy.def.hero?.mana];
    return {
      result, mana,
      accept() {
        rng.s = rolls.s;
        if (setup.att.hero) setup.att.hero.mana = mana[0]!;
        if (setup.def.hero) setup.def.hero.mana = mana[1]!;
        return result;
      },
    };
  };
  return { combat, finish };
}

export function previewBattle(setup: BattleSetup, rng: Rng) {
  const { combat, finish } = forecast(setup, rng);
  return finish(resolveWithoutOffers(combat));
}

export async function quickBattle(setup: BattleSetup, rng: Rng, decide: (c: Combat, side: number) => Promise<boolean>) {
  const { combat, finish } = forecast(setup, rng);
  const battle = simulate(combat);
  let step = battle.next();
  while (!step.done) step = battle.next(await decide(combat, step.value));
  return finish(step.value);
}
