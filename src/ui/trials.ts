import type { App } from '../app';
import { battleSpeed } from '../core/preferences';
import { trials, trialBattle } from '../game/trials';
import { CombatScreen } from '../render/combatScreen';
import { creaturePortrait } from '../render/portraits';
import { prepareSounds, sfx } from './audio';
import { dialog, h } from './dialog';
import './trials.css';

const completed = new Set<string>();
const key = (id: string) => 'valor.trial.' + id;

async function chooseTrial() {
  const body = h('div', 'trial-list');
  body.append(h('div', '', 'Defeat all enemies in one action'));
  const buttons = trials.map((t, i) => {
    const badge = completed.has(t.id) ? '<strong aria-label="Completed">★</strong>' : '';
    const card = h('button', 'trial-card', `<img alt="" src="${creaturePortrait(t.allies[0][0])}">
      <span><small>Trial 0${i + 1}</small>${t.name}</span>${badge}`);
    body.append(card);
    return card;
  });
  return dialog<number>({
    title: 'Battle Trials', body, escape: -1, buttons: [{ label: 'Back', value: -1 }],
    onOpen(finish) {
      buttons.forEach((button, i) => { button.onclick = () => finish(i); });
      const next = trials.findIndex(t => !completed.has(t.id));
      buttons[Math.max(0, next)].focus();
    },
  });
}

export async function playTrials(app: App) {
  app.hud.show(false);
  const engine = app.engine;
  const speed = engine.speed;
  engine.speed = Number(battleSpeed.get());
  try {
    try {
      for (const t of trials) if (localStorage.getItem(key(t.id)) === '1') completed.add(t.id);
    } catch { /* Badges still work for this session. */ }
    let index = await chooseTrial();
    while (index >= 0) {
      const trial = trials[index];
      prepareSounds('battle');
      const screen = new CombatScreen(engine, trialBattle(trial), 0);
      const result = await screen.playTrial(trial.name, trial.hint);
      if (result !== 'exit') {
        const won = result === 'solved';
        if (won) {
          completed.add(trial.id);
          try { localStorage.setItem(key(trial.id), '1'); } catch { /* Session only. */ }
          sfx('battleVictory');
        }
        const next = trials.findIndex(t => !completed.has(t.id));
        const choice = await dialog<number>({
          title: won ? '★ ' + trial.name : 'Try another angle',
          body: h('div', 'trial-summary', won ? `${completed.size} / ${trials.length} trials mastered` : trial.hint),
          escape: -1,
          buttons: [
            ...(won && next >= 0 ? [{ label: 'Next trial', value: next, primary: true }] : []),
            { label: won ? 'Replay' : 'Retry', value: index, primary: !won },
            { label: 'Trials', value: -1, primary: won && next < 0 },
          ],
        });
        if (choice >= 0) {
          index = choice;
          continue;
        }
      }
      index = await chooseTrial();
    }
  } finally {
    engine.speed = speed;
    engine.canvas.style.cursor = 'default';
    engine.renderer.clear();
  }
}
