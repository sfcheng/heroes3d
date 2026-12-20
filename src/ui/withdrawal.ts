import { HERO_COST } from '../data/buildings';
import type { BattleResult, BattleSetup, Combat } from '../game/combat';
import { heroPortrait } from '../render/portraits';
import { armyRow, dialog, h, resIcon } from './dom';
import './withdrawal.css';

const amount = (gold: number) => gold.toLocaleString('en-US');
const coins = (gold: number) => resIcon('gold') + amount(gold);

function terms(c: Combat, side: number, message: string, price: string) {
  const hero = c.heroes[side]!;
  const body = h('div', 'withdrawal');
  const head = h('div', 'withdrawal-hero');
  const name = h('strong');
  name.textContent = hero.name;
  const portrait = h('img');
  portrait.src = heroPortrait(hero.defId, 0);
  portrait.alt = '';
  head.append(portrait, name, h('b', '', price));
  body.append(head, h('p', '', message));
  const stacks = c.units.filter(u => u.side === side && !u.dead).map(u => ({ id: u.def.id, n: u.count }));
  body.append(armyRow(stacks));
  return body;
}

/** No campaign funds or troops change until the confirmed battle result is applied. */
export async function confirmWithdrawal(c: Combat, side: number, action: 'flee' | 'surrender') {
  if (c.over || !c.heroes[side]) return false;
  const team = side === 0 ? c.setup.att : c.setup.def;
  const surrender = action === 'surrender';
  const cost = c.surrenderCost(side);
  const gold = team.gold ?? 0;
  const effect = surrender ? 'Keep your skills and surviving troops. Return free at any friendly tavern.'
    : 'Lose all troops. Keep your skills and rehire at any friendly tavern.';
  const price = surrender ? 'Pay ' + coins(cost) : 'Rehire ' + coins(HERO_COST);
  const body = terms(c, side,
    team.lastStand ? '<span class="err">Leaving this battle ends your campaign.</span>' : effect,
    team.lastStand ? 'Last stand' : price);
  if (surrender && !team.lastStand) {
    body.append(h('div', gold < cost ? 'err' : 'muted',
      gold < cost ? 'Short ' + coins(cost - gold) : 'Treasury ' + coins(gold) + ' → ' + amount(gold - cost)));
  }
  const canPay = !surrender || (!team.lastStand && gold >= cost);
  const ok = await dialog<boolean>({
    title: surrender ? 'Surrender?' : 'Flee?',
    body, escape: false,
    buttons: [
      { label: surrender ? 'Pay ' + coins(cost) : 'Flee', value: true, disabled: !canPay },
      { label: 'Keep fighting', value: false, primary: true },
    ],
  });
  return ok && (surrender ? c.surrender(side) : c.flee(side));
}

/** The AI cannot conclude a surrender until the player chooses Accept. */
export function surrenderOffer(c: Combat, side: number) {
  const price = coins(c.surrenderCost(side));
  return dialog<boolean>({
    title: 'Surrender offer',
    body: terms(c, side, 'You win the battle and receive the gold. The enemy keeps these troops.', '+' + price),
    escape: false,
    buttons: [
      { label: 'Accept +' + price, value: true },
      { label: 'Refuse', value: false, primary: true },
    ],
  });
}

export function withdrawalSummary(setup: BattleSetup, result: BattleResult, side: number) {
  const won = result.winner === side;
  const loser = result.winner === 0 ? setup.def : setup.att;
  if (result.surrenderGold) {
    return won ? 'Enemy surrendered · +' + coins(result.surrenderGold)
      : 'Surrendered · −' + coins(result.surrenderGold) + '<br>Return free at a friendly tavern.';
  }
  if (result.fled >= 0) {
    if (won) return 'The enemy fled.';
    return loser.lastStand ? 'Your hero fled.' : 'Your hero fled. Rehire at a friendly tavern.';
  }
  return '';
}
