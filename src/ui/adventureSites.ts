import type { App } from '../app';
import { CREATURES } from '../data/creatures';
import { habitats, habitatGrowth } from '../game/sites';
import type { Hero, MapObj } from '../game/types';
import { armyRow, costHtml, creatureButton, dialog, h } from './dom';
import { marketPanel } from './market';
import { sfx } from './audio';

export async function visitSite(app: App, hero: Hero, site: MapObj) {
  const g = app.game;
  const close = [{ label: 'Close', value: undefined }];
  if (site.type === 'market') {
    const panel = marketPanel(
      g.human,
      (from, to, n) => g.tradeAtMarket(hero, site, from, to, n),
      () => app.hud.update(),
    );
    return dialog<void>({ title: 'Marketplace', body: panel(), buttons: close, escape: undefined, wide: true });
  }
  const id = site.creature!,
    c = CREATURES[id],
    body = h('div', 'wild-recruit');
  function render() {
    const max = g.wildLimit(hero, site);
    const row = h('div', 'rcard');
    row.append(
      creatureButton(id),
      h(
        'div',
        'binfo',
        `<b>${c.plural}</b> · Tier ${c.tier}
       <div>Available <b>${site.count}</b> · +${habitatGrowth(id)}/week</div>
       ${costHtml(c.cost, g.human.res)} each`,
      ),
    );
    const slider = h('input');
    slider.type = 'range';
    slider.min = max ? '1' : '0';
    slider.max = String(max);
    slider.value = String(max);
    slider.setAttribute('aria-label', 'Recruit ' + c.plural);
    const offer = h('button', 'btn primary');
    const sync = () => {
      const n = slider.valueAsNumber;
      offer.innerHTML = n
        ? 'Recruit ' + n + ' · ' + costHtml(c.cost, undefined, n)
        : !site.count
          ? 'Returns next week'
          : !hero.army.some((a) => !a || a.id === id)
            ? 'Army full'
            : 'Need resources';
    };
    offer.disabled = slider.disabled = !max;
    slider.oninput = sync;
    offer.onclick = () => {
      if (!g.hireWild(hero, site, slider.valueAsNumber)) return;
      sfx('pickup');
      app.hud.update();
      render();
      body.querySelector('button')?.focus();
    };
    sync();
    body.replaceChildren(row, slider, offer, h('b', '', hero.name), armyRow(hero.army));
  }
  render();
  return dialog<void>({ title: habitats[id], body, buttons: close, escape: undefined });
}
