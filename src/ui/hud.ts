import type { App } from '../app';
import { CREATURES } from '../data/creatures';
import { ARTIFACTS } from '../data/heroes';
import { dateOf, heroPower, heroStat, maxMana, maxMove, quantityWord, weekOf } from '../game/rules';
import {
  D_TREE, NEUTRAL_COLOR, RES_IDS, RES_NAMES, STAT_NAMES, T_DIRT, T_MOUNTAIN, T_ROAD, T_SAND, T_WATER,
} from '../game/types';
import { heroPortrait } from '../render/portraits';
import { mineIcon, spellIcon, upgradeIcon } from './illustrations';
import { openSpellbook } from './spellbook';
import { armyRow, h, hex, resIcon, uiRoot } from './dom';

const MINE_NAMES: Record<string, string> = {
  gold: 'Gold Mine', wood: 'Sawmill', ore: 'Ore Pit', mercury: "Alchemist's Lab",
  sulfur: 'Sulfur Dune', crystal: 'Crystal Cavern', gems: 'Gem Pond',
};

/** One-line description of whatever stands on a map tile, for the hover tooltip. */
export function describeTile(app: App, x: number, y: number): string | null {
  const g = app.game, s = g.state;
  const hero = g.heroAt(x, y);
  const sel = app.hero;
  if (hero) {
    const owner = s.players[hero.owner];
    if (sel && hero !== sel && hero.owner === sel.owner)
      return `<b>${hero.name}</b><br>⇄ ${g.canMeet(sel, hero) ? 'Exchange troops' : 'Meet to exchange troops'}`;
    if (hero.owner === 0) return `<b>${hero.name}</b><br>Level ${hero.level} ${hero.cls}`;
    const ratio = sel ? heroPower(hero) / Math.max(1, heroPower(sel)) : 1;
    return `<b>${hero.name}</b> (${owner.name})<br>Level ${hero.level} ${hero.cls}<br>Threat: ${threat(ratio)}`;
  }
  const town = g.townCovering(x, y);
  if (town) {
    const owner = town.owner >= 0 ? s.players[town.owner].name : 'Neutral';
    return `<b>${town.name}</b><br>${town.faction === 'haven' ? 'Haven' : 'Inferno'} town (${owner})`;
  }
  const o = g.objAt(x, y);
  if (!o) return null;
  switch (o.type) {
    case 'monster': {
      const c = CREATURES[o.creature!];
      const ratio = sel ? (c.power * o.count!) / Math.max(1, heroPower(sel)) : 1;
      return `<b>${quantityWord(o.count!)} ${c.plural}</b><br>Threat: ${threat(ratio)}`;
    }
    case 'resource': return `<b>${RES_NAMES[o.res!]}</b>`;
    case 'chest': return '<b>Treasure Chest</b><br>Gold or experience';
    case 'mine': {
      const owner = (o.owner ?? -1) >= 0 ? s.players[o.owner!].name : 'Unclaimed';
      const res = o.res!;
      const amount = res === 'gold' ? 1000 : res === 'wood' || res === 'ore' ? 2 : 1;
      return `<div class="mine-tip">${mineIcon(res)}<div><b>${MINE_NAMES[res]}</b>
        <div>${resIcon(res)}+${amount} / day</div><small>${owner}</small></div></div>`;
    }
    case 'artifact': return `<b>${ARTIFACTS[o.artifact!].name}</b><br>${ARTIFACTS[o.artifact!].desc}`;
    case 'statStone': return `<b>Stone of ${STAT_NAMES[o.stat!]}</b><br>+1 ${STAT_NAMES[o.stat!]}${sel?.visited.includes(o.id) ? '<br><i>Already visited</i>' : ''}`;
    case 'learnStone': return `<b>Learning Stone</b><br>+1000 experience${sel?.visited.includes(o.id) ? '<br><i>Already visited</i>' : ''}`;
    case 'well': return '<b>Magic Well</b><br>Restores all mana';
    case 'windmill': return `<b>Windmill</b><br>Free resources every week${o.week === weekOf(s.day) ? '<br><i>Already visited this week</i>' : ''}`;
  }
}

function threat(ratio: number) {
  return ratio < 0.3 ? 'Trivial' : ratio < 0.7 ? 'Low' : ratio < 1.1 ? 'Moderate' : ratio < 1.8 ? 'High' : 'Deadly';
}

/** The adventure map interface: resources, minimap, hero and town lists, action buttons. */
export class Hud {
  private app: App;
  private el: HTMLElement;
  private resEl: HTMLElement;
  private dateEl: HTMLElement;
  private heroList: HTMLElement;
  private townList: HTMLElement;
  private panel: HTMLElement;
  private logEl: HTMLElement;
  private bannerEl: HTMLElement;
  private tipEl: HTMLElement;
  private mini: HTMLCanvasElement;
  private terrainLayer = document.createElement('canvas');
  private terrainStamp = -1;
  private buttons: Record<string, HTMLButtonElement> = {};

  constructor(app: App) {
    this.app = app;
    this.el = h('div', 'hud');
    this.el.style.display = 'none';

    const top = h('div', 'topbar');
    this.resEl = h('div', 'resources');
    this.dateEl = h('div', 'date');
    const menu = h('button', 'btn small', 'Menu');
    menu.onclick = () => app.openMenu();
    const book = h('button', 'btn small book-link', spellIcon('book')+'Spellbook');
    book.title = 'Open spellbook (S)';
    book.onclick = () => { if (app.hero) openSpellbook(app.hero); };
    this.buttons.book = book;
    top.append(this.resEl, this.dateEl, book, menu);

    const side = h('div', 'side');
    this.mini = h('canvas', 'minimap');
    this.mini.width = this.mini.height = 192;
    const jump = (e: PointerEvent) => {
      const r = this.mini.getBoundingClientRect();
      const { w, h: mh } = app.game.state.map;
      app.adv.focus(((e.clientX - r.left) / r.width) * w - 0.5, ((e.clientY - r.top) / r.height) * mh - 0.5, true);
    };
    this.mini.onpointerdown = (e) => {
      this.mini.setPointerCapture(e.pointerId);
      jump(e);
    };
    this.mini.onpointermove = (e) => {
      if (e.buttons & 1) jump(e);
    };
    this.heroList = h('div', 'hero-list');
    this.townList = h('div', 'town-list');
    this.panel = h('div', 'hero-panel');
    const actions = h('div', 'actions');
    const mk = (id: string, label: string, title: string, fn: () => void) => {
      const b = h('button', 'btn', label);
      b.title = title;
      b.onclick = fn;
      this.buttons[id] = b;
      actions.append(b);
    };
    mk('move', 'Move<kbd>M</kbd>', 'Move to target (M / Space)', () => app.moveSelected());
    this.buttons.move.setAttribute('aria-keyshortcuts', 'M Space');
    mk('next', 'Next hero', 'Select the next hero (N)', () => app.nextHero());
    mk('hero', 'Hero', 'Open the hero screen (H)', () => app.hero && app.openHero(app.hero));
    mk('end', 'End turn<kbd>E</kbd>', 'End the day (E / Enter)', () => app.endTurn());
    this.buttons.end.setAttribute('aria-keyshortcuts', 'E Enter');
    this.buttons.end.classList.add('primary');
    side.append(this.mini, this.heroList, this.townList, this.panel, actions);

    this.logEl = h('div', 'log');
    this.bannerEl = h('div', 'banner');
    this.bannerEl.style.display = 'none';
    this.tipEl = h('div', 'tooltip');
    this.tipEl.style.display = 'none';
    this.el.append(top, side, this.logEl, this.bannerEl, this.tipEl);
    uiRoot().append(this.el);
    setInterval(() => {
      if (this.el.style.display !== 'none' && this.app.game) this.drawMinimap();
    }, 150);
  }

  show(v: boolean) {
    this.el.style.display = v ? 'block' : 'none';
    if (!v) this.tooltip(null, 0, 0);
  }

  setMode(mode: 'map' | 'town') {
    this.el.classList.toggle('in-town', mode === 'town');
    this.tooltip(null, 0, 0);
  }

  resetCampaign() {
    this.logEl.replaceChildren();
    this.terrainStamp = -1;
    this.banner(null);
  }

  log(text: string) {
    const line = h('div', '', text);
    this.logEl.append(line);
    while (this.logEl.children.length > 6) this.logEl.firstElementChild!.remove();
    setTimeout(() => line.classList.add('fade'), 6000);
    setTimeout(() => line.remove(), 9000);
  }

  banner(text: string | null) {
    this.bannerEl.style.display = text ? 'block' : 'none';
    if (text) this.bannerEl.textContent = text;
  }

  tooltip(html: string | null, x: number, y: number) {
    if (!html) {
      this.tipEl.style.display = 'none';
      return;
    }
    this.tipEl.innerHTML = html;
    this.tipEl.style.display = 'block';
    this.tipEl.style.left = `${Math.min(x + 18, window.innerWidth - 240)}px`;
    this.tipEl.style.top = `${Math.min(y + 18, window.innerHeight - 90)}px`;
  }

  update() {
    const app = this.app, g = app.game;
    if (!g) return;
    const s = g.state, p = g.human;
    const inc = g.income(p);
    this.resEl.innerHTML = RES_IDS.map((k) =>
      `<span class="res-item" title="${RES_NAMES[k]}: +${inc[k]} per day">${resIcon(k)}${p.res[k]}${k === 'gold' ? `<small>+${inc[k]}</small>` : ''}</span>`).join('');
    const d = dateOf(s.day);
    this.dateEl.textContent = `Month ${d.month} · Week ${d.week} · Day ${d.day}`;

    const sel = app.hero;
    this.heroList.innerHTML = '';
    for (const hero of g.heroesOf(0)) {
      const card = h('div', 'card' + (hero === sel ? ' selected' : ''));
      card.title = `${hero.name} - level ${hero.level} ${hero.cls}`;
      const mv = Math.round((hero.move / maxMove(hero)) * 100);
      const mn = Math.round((hero.mana / Math.max(1, maxMana(hero))) * 100);
      card.innerHTML = `<img src="${heroPortrait(hero.defId, p.color)}" alt="">
        <div class="bars"><i class="bar move"><b style="height:${mv}%"></b></i><i class="bar mana"><b style="height:${mn}%"></b></i></div>`;
      card.onclick = () => (hero === app.hero ? app.openHero(hero) : app.select(hero));
      this.heroList.append(card);
    }
    this.townList.innerHTML = '';
    for (const t of g.townsOf(0)) {
      const card = h('div', 'card town', `<div class="castle"></div><span>${t.name}</span>${t.built ? '' : '<em title="You can still build here today">!</em>'}`);
      card.title = `${t.name} - open the town screen (T)`;
      card.onclick = () => app.openTown(t);
      this.townList.append(card);
    }

    this.panel.innerHTML = '';
    if (sel) {
      const xpNext = 500 * sel.level * (sel.level + 1);
      this.panel.innerHTML = `
        <div class="hp-head"><b>${sel.name}</b><small>Level ${sel.level} ${sel.cls} · ${sel.xp}/${xpNext} xp</small></div>
        <div class="stats">
          <span title="Attack">${upgradeIcon('atk')}${heroStat(sel, 'atk')}</span>
          <span title="Defense">${upgradeIcon('def')}${heroStat(sel, 'def')}</span>
          <span title="Spellpower">${upgradeIcon('sp')}${heroStat(sel, 'sp')}</span>
          <span title="Knowledge">${upgradeIcon('kn')}${heroStat(sel, 'kn')}</span>
        </div>
        <div class="meter" title="Movement left today"><b class="move" style="width:${(sel.move / maxMove(sel)) * 100}%"></b><span>Move ${Math.floor(sel.move / 100)}/${Math.floor(maxMove(sel) / 100)}</span></div>
        <div class="meter" title="Mana"><b class="mana" style="width:${(sel.mana / Math.max(1, maxMana(sel))) * 100}%"></b><span>Mana ${sel.mana}/${maxMana(sel)}</span></div>`;
      this.panel.append(armyRow(sel.army, () => app.openHero(sel)));
    } else {
      this.panel.innerHTML = '<div class="muted">No hero selected.<br>Hire one in a town tavern.</div>';
    }
    this.buttons.move.disabled = app.busy || !app.hasPlan();
    this.buttons.next.disabled = app.busy || g.heroesOf(0).length < 2;
    this.buttons.hero.disabled = !sel;
    this.buttons.book.disabled = app.busy || !sel;
    this.buttons.end.disabled = app.busy;
    this.drawMinimap();
  }

  private drawMinimap() {
    const app = this.app, s = app.game.state;
    const { w, h: mh, terrain, decor } = s.map;
    const ex = app.game.human.explored;
    const size = this.mini.width, k = size / w;
    let stamp = 0;
    for (let i = 0; i < ex.length; i++) stamp += ex[i];
    stamp += s.seed * 7919;
    if (stamp !== this.terrainStamp) {
      this.terrainStamp = stamp;
      this.terrainLayer.width = this.terrainLayer.height = size;
      const c = this.terrainLayer.getContext('2d')!;
      c.fillStyle = '#05070c';
      c.fillRect(0, 0, size, size);
      for (let y = 0; y < mh; y++) {
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (!ex[i]) continue;
          const t = terrain[i];
          c.fillStyle = t === T_WATER ? '#2b6ea8' : t === T_MOUNTAIN ? '#8a847c' : t === T_ROAD ? '#c8ad7a'
            : decor[i] === D_TREE ? '#2f6a30' : t === T_SAND ? '#d9c690' : t === T_DIRT ? '#8f7048' : '#4f8f3a';
          c.fillRect(x * k, y * k, k + 0.5, k + 0.5);
        }
      }
    }
    const c = this.mini.getContext('2d')!;
    c.drawImage(this.terrainLayer, 0, 0);
    const color = (owner: number | undefined) => hex((owner ?? -1) >= 0 ? s.players[owner!].color : NEUTRAL_COLOR);
    for (const o of s.objects) {
      if (o.type !== 'mine' || !ex[o.y * w + o.x]) continue;
      c.fillStyle = color(o.owner);
      c.fillRect(o.x * k - 1, o.y * k - 1, k + 2, k + 2);
    }
    for (const t of s.towns) {
      if (!ex[t.y * w + t.x]) continue;
      c.fillStyle = '#ffffff';
      c.fillRect((t.x - 1) * k - 1, (t.y - 2) * k - 1, 3 * k + 2, 2 * k + 2);
      c.fillStyle = color(t.owner);
      c.fillRect((t.x - 1) * k, (t.y - 2) * k, 3 * k, 2 * k);
    }
    for (const hero of s.heroes) {
      if (!ex[hero.y * w + hero.x]) continue;
      c.beginPath();
      c.arc((hero.x + 0.5) * k, (hero.y + 0.5) * k, k * 0.95, 0, Math.PI * 2);
      c.fillStyle = color(hero.owner);
      c.fill();
      c.lineWidth = 1.5;
      c.strokeStyle = hero.id === app.hero?.id ? '#ffe680' : '#ffffff';
      c.stroke();
    }
    const t = app.adv.cam.target, r = app.adv.cam.dist * 0.45;
    c.strokeStyle = 'rgba(255,255,255,0.85)';
    c.lineWidth = 1;
    c.strokeRect((t.x - r) * k, (t.z - r * 0.7) * k, r * 2 * k, r * 1.4 * k);
  }
}
