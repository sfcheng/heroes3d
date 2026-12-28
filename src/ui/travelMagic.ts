import type { App } from '../app';
import type { SpellDef } from '../data/spells';
import type { Landing } from '../game/travelMagic';
import { levelAt, type Hero } from '../game/types';
import { mapCursors } from './adventureCursors';
import { spellCursor } from './combatCursors';
import { dialog, h, movement, uiRoot } from './dom';
import { spellIcon, townIcon } from './illustrations';

export function chooseLanding(app: App, hero: Hero, spell: SpellDef, targets: Landing[]): Promise<Landing | null> {
  const view = app.adv, map = app.game.state.map;
  if (spell.id === 'townPortal') {
    const list = h('div', 'portal-towns');
    return dialog<Landing | null>({
      title: spell.name, body: list, escape: null, buttons: [{label: 'Cancel', value: null}],
      onOpen: finish => {
        for (const target of targets) {
          const town = target.town!;
          const button = h('button', 'btn', townIcon(town));
          const label = h('b');
          label.textContent = town.name;
          const layer = levelAt(map, town.y) ? 'Underground' : 'Surface';
          button.append(label, h('small', '', layer + ' · ' + movement(target.cost) + ' move'));
          button.onclick = () => finish(target);
          list.append(button);
        }
        list.querySelector('button')?.focus();
      },
    });
  }
  return new Promise(resolve => {
    view.focus(hero.x, hero.y, true);
    const {highlight, clear} = view.markLandings(targets, spell.color);
    const bar = h('div', 'banner replay-bar', spellIcon(spell.id));
    const hint = h('span');
    const cancel = h('button', 'btn small', 'Cancel');
    cancel.title = 'Cancel (Esc)';
    bar.append(hint, cancel);
    uiRoot().append(bar);
    const { onTileClick, onTileHover, onKeyDown } = view;
    const find = (x: number, y: number) => targets.find(t => t.x === x && t.y === y);
    const cursor = spellCursor(spell).css;
    const finish = (target: Landing | null) => {
      Object.assign(view, {onTileClick, onTileHover, onKeyDown});
      app.engine.canvas.style.cursor = mapCursors.move.css;
      bar.remove();
      clear();
      resolve(target);
    };
    cancel.onclick = () => finish(null);
    view.onKeyDown = e => { if (e.code === 'Escape') finish(null); };
    view.onTileHover = (x,y) => {
      const tile = find(x,y);
      highlight(tile ? targets.indexOf(tile) : -1);
      app.engine.canvas.style.cursor = tile ? cursor : 'not-allowed';
      const prompt = spell.id === 'summonBoat' ? 'Choose water' : 'Choose landing';
      hint.textContent = spell.name + ' · ' + (tile?.cost ? movement(tile.cost) + ' move' : prompt);
    };
    view.onTileClick = (x,y,e) => {
      if (e.button === 2) return finish(null);
      const tile = find(x,y);
      if (tile) finish(tile);
    };
    view.onTileHover(-1,-1);
  });
}
