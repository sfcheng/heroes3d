import { Combat, CW, type Rune } from './combat';
import { T_ASH, T_GRASS, T_SAND, T_SNOW } from './types';

type Troop = [id: string, count: number, x: number, y: number, original?: number];
export interface Trial {
  id: string;
  name: string;
  hint: string;
  terrain: number;
  allies: Troop[];
  enemies: Troop[];
  rune?: [Rune, number, number];
}

// One action, no luck. Each solution works even at the minimum damage roll.
export const trials: Trial[] = [
  {
    id: 'pincer', name: 'The Pincer', terrain: T_GRASS,
    hint: 'Attack across from the Footmen. Land on the Blade to combine both bonuses.',
    allies: [['peasant', 40, 3, 7], ['footman', 6, 7, 5]],
    enemies: [['imp', 15, 6, 5]],
    rune: ['blade', 5, 5],
  },
  {
    id: 'thaw', name: 'Winter’s End', terrain: T_SNOW,
    hint: 'Approach from above. The Spring restores fallen wolves before the strike.',
    allies: [['timberwolf', 4, 2, 5, 20]],
    enemies: [['imp', 9, 6, 5]],
    rune: ['spring', 6, 4],
  },
  {
    id: 'breath', name: 'Line of Fire', terrain: T_ASH,
    hint: 'Aim along the enemy line. Dragon breath hits the stack behind your target.',
    allies: [['emerald', 1, 1, 4]],
    enemies: [['imp', 18, 6, 4], ['demon', 5, 6, 5]],
  },
  {
    id: 'bolt', name: 'Thread the Needle', terrain: T_SAND,
    hint: 'Aim at the distant demons. The gold line must cross both enemy stacks.',
    allies: [['marksman', 10, 1, 5]],
    enemies: [['imp', 14, 4, 5], ['demon', 4, 9, 4]],
  },
];

export function trialBattle(trial: Trial) {
  const side = (owner: number, troops: Troop[]) => ({
    hero: null, owner, name: owner ? 'Enemy' : 'Your army',
    army: troops.map(([id, n]) => ({ id, n })),
  });
  const c = new Combat({
    att: side(0, trial.allies), def: side(1, trial.enemies), terrain: trial.terrain, town: false,
  }, { s: 91 });
  c.obstacles.clear();
  c.runes.clear();
  if (trial.rune) {
    const [kind, x, y] = trial.rune;
    c.runes.set(y * CW + x, kind);
  }
  for (const u of c.units) {
    const [, n, x, y, original] = (u.side ? trial.enemies : trial.allies)[u.slot];
    Object.assign(u, { x, y, start: original ?? n, atb: u === c.units[0] ? 1 : 0 });
  }
  return c;
}
