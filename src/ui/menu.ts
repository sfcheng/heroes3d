import type { App } from '../app';
import { HERO_DEFS, SKILLS } from '../data/heroes';
import { MAPS, type Scenario } from '../game/mapgen';
import { mapPreview } from './mapPreview';
import { PLAYER_COLORS } from '../game/types';
import { heroPortrait } from '../render/portraits';
import { isMuted, setMuted, sfx } from './audio';
import { confirmDialog, dialog, h, uiRoot } from './dom';

const CONTROLS = `
  <table class="controls">
    <tr><td>Left click</td><td>Select a hero, plan a route. Click the destination again to travel.</td></tr>
    <tr><td>Friendly hero</td><td>Click to meet and exchange troops. Use portraits to switch heroes.</td></tr>
    <tr><td>Right click / Shift+F10</td><td>Inspect an upgrade</td></tr>
    <tr><td>Right drag / Q, R</td><td>Rotate the map (Q, E in battle)</td></tr>
    <tr><td>Mouse wheel</td><td>Zoom</td></tr>
    <tr><td>W A S D / arrows / middle drag</td><td>Scroll the map</td></tr>
    <tr><td>M / Space</td><td>Move to target</td></tr>
    <tr><td>E / Enter</td><td>End turn</td></tr>
    <tr><td>N, H, T, C</td><td>Next hero, hero screen, town screen, centre on hero</td></tr>
    <tr><td>S</td><td>Open the selected hero's spellbook.</td></tr>
    <tr><td>In battle</td><td>Click to move, attack or shoot. W wait, D defend, S spellbook, A auto-combat.</td></tr>
  </table>
  <p class="muted">Capture every enemy town and defeat every enemy hero to win. A player with no town for seven days is eliminated.</p>`;

export const showControls = () =>
  dialog<void>({ title: 'How to play', body: CONTROLS, wide: true, buttons: [{ label: 'Close', value: undefined, primary: true }] });

/** Title screen with new game options. */
export function showMainMenu(app: App) {
  const el = h('div', 'main-menu');
  const box = h('div', 'menu-box');
  el.append(box);
  let heroId = HERO_DEFS[0].id;
  let scenario: Scenario = MAPS[0];
  let difficulty = 1;

  function render() {
    box.innerHTML = `
      <h1>Realms of Valor</h1>
      <h3>Choose a map</h3>`;
    const maps = h('div', 'map-choice');
    for (const map of MAPS) {
      const card = h('button', 'map-option');
      card.setAttribute('aria-pressed', String(scenario === map));
      const preview = mapPreview(map);
      card.append(preview, h('b', '', map.name), h('small', '', `${map.size} × ${map.size} · ${preview.dataset.rivals} AI`));
      card.onclick = () => {
        scenario = map;
        sfx('click');
        for (const option of maps.children) option.setAttribute('aria-pressed', String(option === card));
      };
      maps.append(card);
    }
    box.append(maps, h('h3', '', 'Choose your hero'));
    const heroes = h('div', 'hero-choice');
    for (const d of HERO_DEFS.filter((x) => x.faction === 'haven')) {
      const card = h('button', 'hc' + (d.id === heroId ? ' selected' : ''));
      card.title = d.bio;
      card.setAttribute('aria-pressed', String(d.id === heroId));
      card.innerHTML = `<img src="${heroPortrait(d.id, PLAYER_COLORS[0])}" alt=""><b>${d.name}</b><small>${SKILLS[d.skill].name}</small>`;
      card.onclick = () => {
        heroId = d.id;
        sfx('click');
        render();
      };
      heroes.append(card);
    }
    box.append(heroes);

    box.append(h('h3', '', 'Difficulty'));
    const diff = h('div', 'diff');
    ['Easy', 'Normal', 'Hard'].forEach((name, i) => {
      const b = h('button', 'tab' + (i === difficulty ? ' active' : ''), name);
      b.onclick = () => {
        difficulty = i;
        sfx('click');
        render();
      };
      diff.append(b);
    });
    box.append(diff);

    const row = h('div', 'menu-buttons');
    const start = h('button', 'btn primary big', 'New game');
    start.onclick = () => {
      sfx('click');
      el.remove();
      app.newGame({ scenario, difficulty, heroId });
    };
    row.append(start);
    if (app.hasSave()) {
      const cont = h('button', 'btn big', 'Continue');
      cont.onclick = () => {
        sfx('click');
        if (app.loadGame()) el.remove();
      };
      row.append(cont);
    }
    const help = h('button', 'btn big', 'How to play');
    help.onclick = () => showControls();
    row.append(help);
    box.append(row);
  }
  render();
  uiRoot().append(el);
}

/** In-game menu. */
export async function showGameMenu(app: App) {
  const choice = await dialog<string>({
    title: app.game.state.map.name ?? 'Menu',
    body: '<p class="muted">The game is saved automatically at the start of every day.</p>',
    buttons: [
      { label: 'Resume', value: 'resume', primary: true },
      { label: 'Save game', value: 'save' },
      { label: 'How to play', value: 'help' },
      { label: isMuted() ? 'Sound: off' : 'Sound: on', value: 'sound' },
      { label: 'Quit to title', value: 'quit' },
    ],
  });
  if (choice === 'save') {
    app.save();
    app.hud.log('Game saved.');
  } else if (choice === 'help') await showControls();
  else if (choice === 'sound') {
    setMuted(!isMuted());
    await showGameMenu(app);
  } else if (choice === 'quit') {
    if (await confirmDialog('Quit to title', 'Save the game before leaving?', 'Save and quit', 'Quit without saving')) app.save();
    app.quitToTitle();
  }
}
