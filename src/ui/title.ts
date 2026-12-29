import type { App } from '../app';
import { latestSave } from '../game/saves';
import { FACTION_NAMES } from '../game/types';
import { sfx } from './audio';
import './menu.css';

const crest = `<svg class="crest" viewBox="0 0 220 62" fill="none" stroke="currentColor" aria-hidden="true">
  <path d="M0 39h74l9 6h12m30 0h12l9-6h74M28 34h46l6 5h12m36 0h12l6-5h46"/>
  <path fill="currentColor" d="M75 39l5-3 5 3-5 3zm60 0 5-3 5 3-5 3zM110 2l4 10-4 5-4-5z"/>
  <path stroke-width="2" d="M88 20l13 10 9-13 9 13 13-10-8 21H96zM97 45h26l-13 12z"/>
  <path d="M110 28l4 6-4 5-4-5zM89 47l21 14 21-14"/>
</svg>`;

function lastGame() {
  try {
    return latestSave(localStorage);
  } catch {
    return null;
  }
}

// Keep the first screen independent of Three, terrain and the portrait atlases.
// Work is started by a player gesture. Keep the current screen intact on failure.
export function showMainMenu(getApp: () => Promise<App>) {
  const root = document.createElement('main');
  const status = document.createElement('div');
  status.className = 'realm-status';
  status.setAttribute('role', 'status');
  document.getElementById('ui')!.append(root);
  async function prepare<T>(label: string, run: () => Promise<T>) {
    if (root.inert) return;
    const previous = document.activeElement;
    root.inert = true;
    status.textContent = label;
    status.classList.remove('failed');
    root.after(status);
    try {
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const result = await run();
      status.remove();
      return result;
    } catch (error) {
      console.error(error);
      status.classList.add('failed');
      status.textContent =
        error instanceof Error && /webgl/i.test(error.message)
          ? 'Graphics unavailable. Enable WebGL 2 and hardware acceleration, then reload.'
          : error instanceof Error && error.message === 'Could not restore campaign.'
            ? 'Could not restore this save. Try an earlier save from Load Game.'
            : 'Could not load the game. Check your connection and reload.';
      // Stay in the title library on unsupported devices. Players can still
      // download their existing saves and open them on another computer.
      const back = document.createElement('button');
      back.className = 'btn primary';
      back.textContent = 'Back to menu';
      back.onclick = () => {
        root.inert = false;
        home();
        root.querySelector('button')?.focus();
      };
      const retry = document.createElement('button');
      retry.className = 'btn small';
      retry.textContent = 'Reload';
      retry.onclick = () => location.reload();
      status.append(back, retry);
      status.onkeydown = (event) => {
        if (event.key === 'Escape') back.click();
      };
      back.focus();
    } finally {
      if (!status.isConnected) {
        root.inert = false;
        if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
      }
    }
  }
  function home() {
    status.remove();
    root.className = 'campaign';
    root.onkeydown = null;
    const title = document.createElement('section');
    title.className = 'campaign-title';
    title.innerHTML = `${crest}<h1>Realms <i>of</i> Valor</h1>`;
    const button = (name: string, cls: string, fn: () => void) => {
      const b = document.createElement('button');
      b.className = cls;
      b.textContent = name;
      b.onclick = () => {
        sfx('click');
        fn();
      };
      title.append(b);
      return b;
    };
    const saved = lastGame();
    if (saved) {
      const resume = button('Continue', 'realm-action gilded', () =>
        prepare('Resuming…', async () => {
          const app = await getApp();
          if (app.loadGame()) root.remove();
          else home();
        }),
      );
      const meta = document.createElement('small');
      resume.setAttribute('aria-label', 'Continue');
      meta.id = 'resume-meta';
      resume.setAttribute('aria-describedby', meta.id);
      const { map, players, day } = saved.state;
      meta.textContent = [map.name ?? 'Campaign', FACTION_NAMES[players[0].faction], 'Day ' + day].join(' · ');
      resume.append(meta);
    }
    button('New Game', saved ? 'realm-action' : 'realm-action gilded', async () => {
      const menu = await prepare('Preparing campaign…', () => import('./menu'));
      if (!menu) return;
      menu.showSetup(root, home, (options) =>
        prepare('Entering ' + options.scenario.name + '…', async () => {
          const app = await getApp();
          app.newGame(options);
          root.remove();
        }),
      );
    });
    const load = button('Load Game', 'realm-action', async () => {
      const ready = await prepare('Opening saves…', () => import('./saves'));
      if (!ready) return;
      title.hidden = true;
      const raw = await ready.saveDialog('title');
      title.hidden = false;
      load.focus();
      if (!raw) return;
      await prepare('Loading game…', async () => {
        const app = await getApp();
        if (!app.loadGame(raw)) throw Error('Could not restore campaign.');
        root.remove();
      });
    });
    const arena = button('Battle Arena','realm-action',async () => {
      const ready = await prepare('Preparing the arena…', () => Promise.all([getApp(), import('./arena')]));
      if (!ready) return;
      const [app, menu] = ready;
      root.style.display = 'none';
      try {
        await menu.playArena(app);
      } finally {
        root.style.display = '';
        arena.focus();
      }
    });
    const trials = button('Battle Trials', 'realm-action', async () => {
      const ready = await prepare('Preparing trials…', () => Promise.all([getApp(), import('./trials')]));
      if (!ready) return;
      const [app, menu] = ready;
      root.style.display = 'none';
      try {
        await menu.playTrials(app);
      } finally {
        root.style.display = '';
        trials.focus();
      }
    });
    button('How to play', 'realm-help', async () => {
      const menu = await prepare('Opening guide…', () => import('./guide'));
      if (menu) await menu.showControls();
    });
    button('Settings', 'realm-help', async () => {
      const menu = await prepare('Opening settings…', () => import('./settings'));
      if (menu) await menu.settings();
    });
    root.replaceChildren(title);
    root.scrollTop = 0;
  }
  home();
}
