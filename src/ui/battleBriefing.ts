import type { Rng } from '../core/util';
import { Combat, type BattleSetup, type BattleSide, type BattleResult } from '../game/combat';
import { T_WATER } from '../game/types';
import { deploymentBoard } from './deployment';
import { quickBattle } from '../game/combatAI';
import { confirmWithdrawal, surrenderOffer, withdrawalSummary } from './withdrawal';
import { armyPower, earnedXp, heroPower } from '../game/rules';
import { armyRow, dialog, h } from './dom';
import { sfx } from './audio';

function force(side: BattleSide, ours: boolean, lost?: Record<string, number>) {
  const row = h('div', 'brief-force');
  const title = h('strong', ours ? 'ok' : 'err');
  title.textContent = side.name;
  row.append(title, h('small', '', lost ? ' · Losses' : ours ? ' · Your army' : ' · Enemy'));
  const units = lost ? Object.entries(lost).map(([id, n]) => ({ id, n })) : side.army.filter(Boolean);
  if (units.length) row.append(armyRow(units));
  else row.append(h('div', 'ok', 'No losses'));
  return row;
}

/** The encounter is already committed. Only accepting a preview spends campaign resources. */
export async function battleBriefing(setup: BattleSetup, side: number, rng: Rng): Promise<BattleResult | null> {
  const ours = side ? setup.def : setup.att,
    enemy = side ? setup.att : setup.def;
  const power = (s: BattleSide) => (s.hero ? heroPower(s.hero) : armyPower(s.army));
  const share = power(ours) / Math.max(1, power(ours) + power(enemy));
  const opening = new Combat(setup, { ...rng });
  const body = deploymentBoard(opening, side, share);
  const kind = setup.town ? 'Siege' : setup.terrain === T_WATER ? 'Naval battle' : 'Field battle';
  type Choice = 'fight' | 'quick' | 'flee' | 'surrender';
  let choice: Choice;
  while (true) {
    choice = await dialog<Choice>({
      title: side ? 'Under attack · ' + kind : kind,
      body,
      buttons: [
        { label: 'Fight', value: 'fight', primary: true },
        { label: 'Quick battle', value: 'quick' },
        ...(ours.hero ? [
          { label: 'Flee', value: 'flee' as const },
          { label: 'Surrender', value: 'surrender' as const },
        ] : []),
      ],
    });
    if (choice === 'fight' || choice === 'quick') break;
    if (await confirmWithdrawal(opening, side, choice)) return opening.result();
  }
  setup.deployment = opening.formation(side);
  if (choice === 'fight') return null;
  const preview = await quickBattle(setup, rng, surrenderOffer);
  if (preview.result.surrenderGold) {
    sfx('win');
    return preview.accept();
  }
  const { losses, winner, xp, fled } = preview.result;
  const won = winner === side;
  const report = h('div', 'brief');
  const summary = withdrawalSummary(setup, preview.result, side);
  if (summary) report.append(h('div', 'withdrawal-result', summary));
  report.append(force(ours, true, losses[side]), force(enemy, false, losses[1 - side]));
  if (ours.hero) {
    const mana = ours.hero.mana - preview.mana[side]!;
    const reward = won ? '+' + earnedXp(ours.hero, xp[side]) + ' XP' : fled === side ? 'Hero retreats' : 'Hero lost';
    report.append(h('div', won ? 'ok' : 'err', reward + (mana ? ' · −' + mana + ' mana' : '')));
  }
  const accept = await dialog({
    title: won ? 'Quick battle · Victory' : 'Quick battle · Defeat',
    body: report,
    buttons: [
      { label: 'Fight manually', value: false, primary: !won },
      { label: won ? 'Accept victory' : 'Accept defeat', value: true, primary: won },
    ],
  });
  if (!accept) return null;
  sfx(won ? 'win' : 'lose');
  return preview.accept();
}
