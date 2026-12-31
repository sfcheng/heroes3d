import type { App } from '../app';
import { dominionPanel, tips } from '../core/preferences';
import { showControls } from './guide';
import { FACTION_NAMES, levelAt, playerColorName, terrainInk, T_CAVERN, T_STAIRS, T_PORT, type EnemyTrail } from '../game/types';
import { scoutingReport, scoutWarband } from './scouting';
import { guardName, monsterPower } from '../game/warbands';
import { mapAction } from './adventureCursors';
import { doorLabel, habitats, habitatGrowth, shrineRestriction } from '../game/sites';
import { GUILD_RANKS, SCHOOLS, SPELLS, spellDesc } from '../data/spells';
import { DOOR_COST } from '../game/path';
import { CREATURES } from '../data/creatures';
import { ARTIFACTS, HEROES, SLOT_NAMES } from '../data/heroes';
import { artifactIcon } from './artifacts';
import { armyPower, BOAT_COST, dateOf, heroPower, heroStat, maxMana, maxMove, quantityWord, weekOf } from '../game/rules';
import {
  D_TREE, NEUTRAL_COLOR, RES_IDS, RES_NAMES, STAT_NAMES, T_DIRT, T_MOUNTAIN, T_ROAD, T_SAND, T_WATER,
} from '../game/types';
import { creaturePortrait, heroPortrait } from '../render/portraits';
import { mineIcon, spellIcon, townIcon, upgradeIcon } from './illustrations';
import { kingdom } from './kingdom';
import { townWatch } from '../game/watch';
import { beaconName, dominion, HOLD_DAYS, TRIBUTE } from '../game/beacons';
import { paintBeacon } from './mapPreview';
import { armyRow, bindDetails, costHtml, dialog, h, hex, movement, resIcon, uiRoot } from './dom';

import { openJournal } from './journal';
import { prizeLabel } from '../game/hunt';
import { MINE_NAMES } from '../game/atlas';
import { atlas } from './atlas';

/** Inspect a map object without selecting it or changing the planned route. */
function describeTile(app: App, x: number, y: number): string | HTMLElement | null {
  const g = app.game, s = g.state;
  const hero = g.heroAt(x, y);
  const sel = app.hero;
  const i = y*s.map.w+x, tile=s.map.terrain[i];
  if (!g.human.explored[i]) return null;
  // A visitor at a hostile gate is still a scoutable hero.
  if (hero && hero.owner !== g.human.id) {
    const risk = sel ? threat(heroPower(hero) / Math.max(1, heroPower(sel))) : null;
    return scoutingReport(hero, s.players[hero.owner], risk);
  }
  const door=g.objAt(x,y);
  if (door?.type==='door' && (!hero || hero===sel)) {
    const link=door.link!, dest=s.map.w;
    const blocked=!!g.heroAt(link%dest,Math.floor(link/dest));
    return '<b>Dimension Door</b><br>'+doorLabel(door)+(door.doorMode==='exit'?'':blocked?' · Blocked':' · '+movement(DOOR_COST)+' move');
  }
  if (tile===T_STAIRS && (!hero || hero===sel)) return '<b>✦ Passage</b><br>'+(y>=s.map.w?'Ascend to surface':'Descend underground');
  if (tile===T_PORT && (!hero || hero===sel)) {
    const status = g.berthBlocked(x,y) ? 'Berth occupied' : g.boatAtDock(x,y) ? 'Boat ready'
      : 'Build a boat · '+costHtml(BOAT_COST, g.human.res);
    return '<b>⚓ Harbor</b><br>'+status;
  }
  if (!hero && s.boats?.includes(i)) return '<b>⚓ Moored boat</b><br>Ready to board';
  const gate = g.townAt(x, y);
  if (gate && (!hero || hero === sel || !sel)) {
    const action = gate.owner !== 0 ? 'Siege' : sel && !hero ? 'Move to gate' : 'Enter town';
    const commander = g.townHero(gate);
    return `<b>${gate.name}</b> · ${action}${commander ? '<br>♜ ' + commander.name : ''}`;
  }
  if (hero) {
    if (sel && hero !== sel)
      return `<b>${hero.name}</b><br>⇄ ${g.canMeet(sel, hero) ? 'Exchange' : 'Meet to exchange'} troops & artifacts`;
    return `<b>${hero.name}</b><br>Level ${hero.level} ${hero.cls}`;
  }
  const o = g.objAt(x, y);
  const town = o ? undefined : g.townCovering(x, y);
  if (town) {
    const owner = town.owner >= 0 ? s.players[town.owner].name : 'Neutral';
    return `<b>${town.name}</b><br>${FACTION_NAMES[town.faction]} town (${owner})`;
  }
  if (!o) return null;
  switch (o.type) {
    case 'market': return '<b>Marketplace</b><br>Trade resources';
    case 'habitat': return `<div class="mine-tip"><img src="${creaturePortrait(o.creature!)}" width="54" height="54">
      <div><b>${habitats[o.creature!]}</b><br>${o.count} ${CREATURES[o.creature!].plural} · +${habitatGrowth(o.creature!)}/week
      <br>${costHtml(CREATURES[o.creature!].cost)} each</div></div>`;
    case 'door': return null;
    case 'beacon': {
      const owner = o.owner! < 0 ? 'Neutral' : playerColorName(s.players[o.owner!]);
      return '<b>◆ ' + beaconName(o) + '</b> · ' + owner + '<br>' + resIcon('gold') + '+' + TRIBUTE + ' / day';
    }
    case 'monster': {
      if (o.escort) return scoutWarband(o,sel ? threat(monsterPower(o)/Math.max(1,heroPower(sel))) : null);
      const c = CREATURES[o.creature!];
      const ratio = sel ? (c.power * o.count!) / Math.max(1, heroPower(sel)) : 1;
      return `<b>${quantityWord(o.count!)} ${c.plural}</b><br>Threat: ${threat(ratio)}`;
    }
    case 'resource': return `<b>${RES_NAMES[o.res!]}</b>`;
    case 'chest': return (o.prize?'<b>Treasure race '+o.prize+'/3</b><br>'+prizeLabel[o.prize]:'<b>Treasure Chest</b>')+'<br>Gold or experience';
    case 'mine': {
      const owner = (o.owner ?? -1) >= 0 ? s.players[o.owner!].name : 'Unclaimed';
      const res = o.res!;
      const amount = res === 'gold' ? 1000 : res === 'wood' || res === 'ore' ? 2 : 1;
      return `<div class="mine-tip">${mineIcon(res)}<div><b>${MINE_NAMES[res]}</b>
        <div>${resIcon(res)}+${amount} / day</div><small>${owner}</small></div></div>`;
    }
    case 'artifact': {
      const item = ARTIFACTS[o.artifact!];
      return `<div class="artifact-tip">${artifactIcon(item.id)}<div><b>${item.name}</b><small>${SLOT_NAMES[item.slot]} · ${item.desc}</small></div></div>`;
    }
    case 'statStone': {
      const stat = o.stat!;
      const name = stat === 'atk' ? 'Sword Peak' : stat === 'def' ? 'Shield Bastion' : 'Stone of ' + STAT_NAMES[stat];
      return `<div class="mine-tip">${upgradeIcon(stat)}<div><b>${name}</b><br>+1 ${STAT_NAMES[stat]}${sel?.visited.includes(o.id) ? '<br><i>Already visited</i>' : ''}</div></div>`;
    }
    case 'learnStone': return `<b>Learning Stone</b><br>+1000 experience${sel?.visited.includes(o.id) ? '<br><i>Already visited</i>' : ''}`;
    case 'well': return '<b>Magic Well</b><br>Restores all mana';
    case 'shrine': {
      const spell=SPELLS[o.spell!], reason=sel && shrineRestriction(sel,spell.id);
      return '<div class="mine-tip">'+spellIcon(spell.id)+'<div><b>'+spell.name+'</b><br>'+
        SCHOOLS[spell.school]+' Shrine '+GUILD_RANKS[spell.level-1]+' · '+spell.mana+' mana<br>'+
        '<small>'+spellDesc(spell,sel?heroStat(sel,'sp'):0,sel?.skills)+'</small><br>'+
        (reason||'Visit to learn')+'</div></div>';
    }
    case 'windmill': return `<b>${levelAt(s.map,y) ? 'Foundry' : 'Windmill'}</b><br>Free resources every week${o.week === weekOf(s.day) ? '<br><i>Already visited this week</i>' : ''}`;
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
  private routeEl = h('div', 'route-card');
  private warning = h('div', 'realm-warning');
  private objectives = h('section','dominion');
  private tip = h('aside', 'first-day');
  private heroList: HTMLElement;
  private townList: HTMLElement;
  private panel: HTMLElement;
  private logEl: HTMLElement;
  private bannerEl: HTMLElement;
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
    book.title = 'Open spellbook (B)';
    book.onclick = () => app.mapBook();
    this.buttons.book = book;
    const realm = h('button', 'btn small realm-link', '<span class="castle"></span>Kingdom');
    realm.title = 'Kingdom overview (K)';
    realm.onclick = () => kingdom(app);
    top.append(this.resEl, this.dateEl, realm, book, menu);

    const side = h('div', 'side');
    const layer=h('button','btn small level-switch');
    this.buttons.layer=layer;
    layer.onclick=()=>app.toggleLevel();
    layer.title='View other level (U)';
    this.mini = h('canvas', 'minimap');
    this.mini.width = this.mini.height = 192;
    const jump = (e: PointerEvent) => {
      const r = this.mini.getBoundingClientRect();
      const {w}=app.game.state.map;
      const y=Math.max(0,Math.min(w-1,((e.clientY-r.top)/r.height)*w-.5));
      app.adv.focus(((e.clientX - r.left) / r.width) * w - 0.5, y+app.adv.level*w, true);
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
    const roster = h('div', 'roster');
    roster.append(this.heroList, this.townList, this.panel, this.tip);
    const tools = h('div', 'map-tools');
    const replay = this.buttons.replay = h('button', 'btn small', '↻ Replay <kbd>V</kbd>');
    replay.setAttribute('aria-keyshortcuts', 'V');
    replay.setAttribute('aria-label', 'Replay visible enemy movement');
    replay.onclick = () => void app.replayEnemyMoves();
    const journal = this.buttons.journal = h('button','btn small','Journal');
    journal.setAttribute('aria-keyshortcuts','J');
    journal.title='Expedition journal (J)';
    journal.onclick=()=>void openJournal(app);
    tools.append(replay, journal, layer);
    const mapWrap = h('div','mini-wrap');
    const expand = h('button','btn small expand-map','⛶');
    expand.title='Strategic map (G)';
    expand.setAttribute('aria-label','Strategic map');
    expand.setAttribute('aria-keyshortcuts','G');
    expand.onclick=()=>void atlas(app);
    mapWrap.append(this.mini,expand);
    side.append(mapWrap, tools, roster, actions);
    const plans = h('div', 'plans');
    plans.append(this.warning, this.objectives, this.routeEl);

    this.logEl = h('div', 'log');
    this.bannerEl = h('div', 'banner');
    this.bannerEl.style.display = 'none';
    this.el.append(top, side, plans, this.logEl, this.bannerEl);
    uiRoot().append(this.el);
    setInterval(() => {
      if (this.el.style.display !== 'none' && this.app.game) this.drawMinimap();
    }, 150);
  }

  show(v: boolean) {
    this.el.style.display = v ? 'block' : 'none';
  }

  setMode(mode: 'map' | 'town') {
    this.el.classList.toggle('in-town', mode === 'town');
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

  replayBar(stop: () => void) {
    const bar = h('div', 'banner replay-bar');
    const face = h('img');
    face.alt = '';
    const label = h('span');
    label.setAttribute('aria-live', 'polite');
    const exit = h('button', 'btn small', '■ Stop');
    exit.title = 'Stop replay (Esc)';
    exit.onclick = stop;
    bar.append(face, label, exit);
    uiRoot().append(bar);
    return {
      show: (trail: EnemyTrail, index: number, total: number) => {
        const player = this.app.game.state.players[trail.owner];
        face.src = heroPortrait(trail.defId, player.color);
        face.style.borderColor = hex(player.color);
        label.textContent = `Replay ${index}/${total} · ${playerColorName(player)} · ${HEROES[trail.defId].name}`;
      },
      close: () => bar.remove(),
    };
  }

  inspect(x: number, y: number) {
    const info = describeTile(this.app, x, y);
    if (!info) return;
    const report = typeof info !== 'string';
    const guarded = !report && mapAction(this.app.game, x, y) === 'guarded';
    void dialog<void>({
      title: report ? 'Scouting report' : guarded ? '⚔ Guarded' : 'Inspect',
      body: report ? info : h('div', 'map-inspection', info),
      buttons: [{ label: 'Close', primary: true, value: undefined }],
      escape: undefined,
    });
  }

  private showRoute() {
    const app = this.app, g = app.game, hero = app.hero, plan = app.route;
    const card = this.routeEl;
    card.replaceChildren();
    if (!hero || !plan || app.busy) return;
    const { target: {x, y}, days, today, left } = plan;
    const visible = (a: number, b: number) => g.human.explored[b * g.state.map.w + a];
    const town = g.townAt(x, y), other = g.heroAt(x, y), object = g.objAt(x, y);
    const guard = town || other ? null : object?.type === 'monster' ? object : g.monsterNear(x,y);
    let enemy = 0, name = 'Travel', portrait = '';
    if (visible(x, y)) {
      if (town && town.owner !== hero.owner) {
        const commander = g.townHero(town);
        enemy = (commander ? heroPower(commander) : armyPower(town.garrison)) + (other ? heroPower(other) : 0);
        name = 'Siege · ' + town.name;
      } else if (other) {
        if (other.owner !== hero.owner) enemy = heroPower(other);
        name = (enemy ? 'Attack ' : 'Meet ') + other.name;
        portrait = heroPortrait(other.defId, g.state.players[other.owner].color);
      } else if (guard && visible(guard.x, guard.y)) {
        const c = CREATURES[guard.creature!];
        enemy = monsterPower(guard);
        portrait = creaturePortrait(c.id);
        name = guard.escort ? guardName(guard) : quantityWord(guard.count!) + ' ' + c.plural;
      } else if (town) name = town.name;
      else if (object) {
        const labels = {
          beacon: beaconName(object),
          shrine:'Shrine · '+SPELLS[object.spell!]?.name,
          market:'Marketplace', habitat:habitats[object.creature!], door:doorLabel(object),
          resource: RES_NAMES[object.res!], chest: 'Treasure Chest', windmill: levelAt(g.state.map,y) ? 'Foundry' : 'Windmill',
          artifact: ARTIFACTS[object.artifact!]?.name, mine: MINE_NAMES[object.res!],
          statStone: '+1 ' + STAT_NAMES[object.stat!], learnStone: 'Learning Stone', well: 'Magic Well', monster: 'Battle',
        };
        name = labels[object.type];
      }
    }
    const tile=g.state.map.terrain[y*g.state.map.w+x];
    if(name==='Travel' && tile===T_PORT) name='Harbor';
    if(name==='Travel' && tile===T_WATER) name='Sail';
    if(plan.sailing) name='⚓ '+name;
    if(plan.crossing) name='✦ '+name;
    if(plan.portal) {
      const end=plan.target.door && object?.type==='door';
      name=end ? 'Dimension Door · '+(object.doorMode==='both'?'↔ Two-way':'→ One-way') : '✧ '+name;
    }
    const eta = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : 'In ' + days + ' days';
    const info = h('div', 'route-detail', '<b>' + name + '</b>');
    if (plan.intermediate) info.append(h('div','muted','First stop on route'));
    if (plan.purchases) info.append(h('div', '', '⚓ '+costHtml(BOAT_COST, g.human.res, plan.purchases)));
    if (enemy) {
      const ratio = enemy / Math.max(1, heroPower(hero));
      info.append(h('div', ratio >= 1.1 ? 'err' : ratio < 0.7 ? 'ok' : '', '⚔ ' + threat(ratio) + ' threat'));
    }
    info.append(h('div', '', eta + ' · ' + movement(left) + ' move left'));
    const go = h('button', 'btn small primary', 'Move');
    go.disabled = !today;
    go.title = today ? 'Move to target (M)' : 'Continue tomorrow';
    go.onclick = () => app.moveSelected();
    const cancel = h('button', 'btn small', '×');
    cancel.title = 'Cancel route (Backspace)';
    cancel.setAttribute('aria-label','Cancel route');
    cancel.onclick = () => app.cancelRoute();
    if (portrait) {
      const image = h('img');
      image.src = portrait;
      image.alt = '';
      if ((other && other.owner !== hero.owner) || guard?.escort) {
        const scout = h('button', 'route-scout');
        scout.title = 'Scout ' + (other?.name ?? name);
        scout.setAttribute('aria-label', scout.title);
        scout.append(image);
        const inspect = () => this.inspect(guard?.x ?? x,guard?.y ?? y);
        scout.onclick = inspect;
        bindDetails(scout, inspect);
        card.append(scout);
      } else card.append(image);
    }
    card.append(info, go, cancel);
    card.title = 'Estimated arrival with the current army';
  }

  private updateObjectives() {
    const app=this.app, s=app.game.state, panel=this.objectives;
    const {sites,need,leader}=dominion(s);
    panel.replaceChildren();
    if (!sites.length) return;
    const days = s.dominion?.days ?? 0;
    const owner = leader ? playerColorName(leader) : '';
    const status = leader ? owner+' · '+days+'/'+HOLD_DAYS+' dawns' : 'Hold '+need+' for '+HOLD_DAYS+' dawns';
    const header = h('div', 'dominion-header');
    const heading = h('button','dominion-title',
      '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m5 15 7-7 7 7"/></svg><b>Dominion</b>');
    const progress = h('span');
    heading.append(progress);
    const info = h('button','dominion-rules','ⓘ');
    info.title = 'Dominion rules';
    info.setAttribute('aria-label', info.title);
    info.onclick = () => void dialog({
      title:'Dominion', escape:undefined, buttons:[{label:'Close',value:undefined}],
      body:'Control at least '+need+' beacons for '+HOLD_DAYS+' consecutive dawns or defeat all rivals.<br><br>'+
        'Each beacon pays '+TRIBUTE+' gold per day. Losing the majority resets the countdown.',
    });
    const row=h('div','beacon-row');
    for (const o of sites) {
      const p=s.players[o.owner!];
      const below=levelAt(s.map,o.y)===1;
      const button=h('button','beacon-link','<i></i>'+(below?'↓ ':'')+beaconName(o));
      button.style.setProperty('--gem',p ? hex(p.color) : '#ffcf62');
      button.title=beaconName(o)+(below?' · Underground':'')+' · '+(p ? playerColorName(p) : 'Neutral')+' · +'+TRIBUTE+' gold/day';
      button.setAttribute('aria-label','Focus '+button.title);
      button.onclick=()=>app.locate(o.x,o.y);
      bindDetails(button,()=>{
        const guard = app.game.monsterNear(o.x,o.y);
        this.inspect(guard?.x ?? o.x,guard?.y ?? o.y);
      });
      row.append(button);
    }
    const meter = h('div','dawn-meter');
    for (let i=0;i<HOLD_DAYS;i++) meter.append(h('i',i<days?'lit':''));
    panel.classList.toggle('danger',!!leader?.id && days>=HOLD_DAYS-2);
    header.append(heading, info);
    const details = h('div');
    details.id = 'dominion-details';
    details.append(row, meter);
    heading.setAttribute('aria-controls', details.id);
    const sync = () => {
      const collapsed = dominionPanel.get() === 'Collapsed';
      details.hidden = collapsed;
      panel.classList.toggle('collapsed', collapsed);
      heading.setAttribute('aria-expanded', String(!collapsed));
      heading.title = collapsed ? 'Expand Dominion' : 'Collapse Dominion';
      progress.textContent = collapsed && !leader ? sites.filter(o => o.owner === 0).length + '/' + need + ' beacons' : status;
    };
    heading.onclick = () => {
      dominionPanel.set(details.hidden ? 'Expanded' : 'Collapsed');
      sync();
    };
    sync();
    panel.append(header, details);
  }

  private updateTip() {
    const app=this.app, g=app.game, hero=app.hero;
    this.tip.replaceChildren();
    if (tips.get() === 'Off' || g.state.day !== 1 || !hero || g.state.winner !== null) return;
    const bar = h('div');
    const guide = h('button', '', 'First day · ?');
    guide.title = 'How to play (F1)';
    guide.onclick = () => void showControls();
    const close = h('button','','×');
    close.setAttribute('aria-label','Turn off first day tips');
    close.onclick = () => { tips.set('Off'); this.tip.replaceChildren(); };
    bar.append(guide, close);
    const town=g.townAt(hero.x,hero.y);
    const text = app.route?.today ? 'Click again or press M to travel.' :
      hero.move < 70 || app.route ? 'Press E to end the day. Your route carries over.' :
      town && !g.stats.built ? 'Press T to visit your town. Open the hall to build.' :
      town && !g.stats.recruited && g.recruitmentPlan(town).total > 0 ? 'Open a dwelling in town to recruit troops.' :
      hero.move === maxMove(hero) ? 'Click a road to travel. Press J for expeditions.' :
      'Hold right-click on a creature to check its threat.';
    this.tip.append(bar,h('span','',text));
  }

  update() {
    const app = this.app, g = app.game;
    if (!g) return;
    const s = g.state, p = g.human;
    this.el.inert = app.busy;
    this.buttons.layer.hidden=s.map.levels!==2;
    const replay = this.buttons.replay;
    this.buttons.journal.textContent=s.objects.some(o=>o.prize)?'♦ Journal':'Journal';
    replay.disabled = !s.lastEnemyMoves?.length;
    replay.title = replay.disabled ? 'No enemy movement seen last turn' : 'Replay enemy movement from last turn (V)';
    this.buttons.layer.textContent=app.adv.level ? 'Depths ⇅' : 'Surface ⇅';
    this.warning.textContent = g.townsOf(0).length ? '' : '⚑ Capture a town · ' + (7 - p.noTownDays) + ' days left';
    this.showRoute();
    this.updateObjectives();
    this.updateTip();
    const inc = g.income(p);
    this.resEl.innerHTML = RES_IDS.map((k) =>
      `<span class="res-item" title="${RES_NAMES[k]}: +${inc[k]} per day">${resIcon(k)}${p.res[k]}${k === 'gold' ? `<small>+${inc[k]}</small>` : ''}</span>`).join('');
    const d = dateOf(s.day);
    this.dateEl.innerHTML = `<span>Month ${d.month} · Week ${d.week} · </span>Day ${d.day}`;
    this.dateEl.title = `Month ${d.month} · Week ${d.week} · Day ${d.day}`;

    const sel = app.hero;
    this.heroList.innerHTML = '';
    for (const hero of g.activeHeroesOf(0)) {
      const card = h('button', 'card' + (hero === sel ? ' selected' : ''));
      card.setAttribute('aria-label',hero.name);
      card.setAttribute('aria-pressed',String(hero === sel));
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
      const card = h('button', 'card town', townIcon(t));
      const name = h('span', 'town-label');
      name.textContent = t.name;
      card.append(name);
      if (t.built) {
        const check = h('span', 'town-built');
        check.setAttribute('aria-hidden', 'true');
        card.append(check);
      }
      const status = t.built ? 'Built today' : 'Nothing built today';
      const enemies = townWatch(s,t);
      if (enemies.length) card.append(h('span','town-alert','!'));
      const label = `${t.name} · ${FACTION_NAMES[t.faction]} · ${status}` +
        (enemies.length ? ' · Nearby: '+enemies.map(h=>h.name).join(', ')+' · Kingdom (K)' : '');
      card.setAttribute('aria-label', label);
      card.title = label + ' · Center on town · Click again to enter';
      card.onclick = () => app.focusOrOpenTown(t);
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
        <div class="meter" title="Movement left today"><b class="move" style="width:${(sel.move / maxMove(sel)) * 100}%"></b><span>Move ${movement(sel.move)}/${movement(maxMove(sel))}</span></div>
        <div class="meter" title="Mana"><b class="mana" style="width:${(sel.mana / Math.max(1, maxMana(sel))) * 100}%"></b><span>Mana ${sel.mana}/${maxMana(sel)}</span></div>`;
      this.panel.append(armyRow(sel.army, () => app.openHero(sel)));
    } else {
      const town = g.townsOf(0).find(t => g.townHero(t));
      if (town) {
        const deploy = h('button', 'btn small', '♜ ' + town.name + ' · Garrison');
        deploy.onclick = () => app.openTown(town);
        this.panel.append(deploy);
      } else this.panel.innerHTML = '<div class="muted">No hero selected.<br>Hire one in a town tavern.</div>';
    }
    const route = app.route;
    const boat = !route && sel && g.nearbyBoat(sel);
    this.buttons.move.innerHTML = (boat ? '⚓ Board' : 'Move') + '<kbd>M</kbd>';
    this.buttons.move.title = boat ? 'Board nearby boat (M)' : 'Move to target (M / Space)';
    this.buttons.move.disabled = app.busy || !(boat && sel ? sel.move >= boat.cost : route?.today);
    this.buttons.next.disabled = app.busy || g.activeHeroesOf(0).length < 2;
    this.buttons.hero.disabled = !sel;
    this.buttons.book.disabled = app.busy || !sel;
    this.buttons.end.disabled = app.busy;
    this.drawMinimap();
  }

  private drawMinimap() {
    const app = this.app, s = app.game.state;
    const { w, terrain, decor } = s.map;
    const offset = app.adv.level*w;
    const ex = app.game.human.explored;
    const size = this.mini.width, k = size / w;
    let stamp = 0;
    for (let i = 0; i < ex.length; i++) stamp += ex[i];
    stamp += s.seed * 7919 + offset*100000;
    if (stamp !== this.terrainStamp) {
      this.terrainStamp = stamp;
      this.terrainLayer.width = this.terrainLayer.height = size;
      const c = this.terrainLayer.getContext('2d')!;
      c.fillStyle = '#05070c';
      c.fillRect(0, 0, size, size);
      for (let y = 0; y < w; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y+offset) * w + x;
          if (!ex[i]) continue;
          const t = terrain[i];
          c.fillStyle = offset && t===T_WATER ? '#17848a' : t===T_CAVERN ? (decor[i] ? '#4a485e' : '#908697')
            : t>=6 ? terrainInk[t] : t === T_WATER ? '#2b6ea8' : t === T_MOUNTAIN ? (offset?'#242336':'#8a847c') : t === T_ROAD ? '#c8ad7a'
            : decor[i] === D_TREE ? '#2f6a30' : t === T_SAND ? '#d9c690' : t === T_DIRT ? '#8f7048' : '#4f8f3a';
          c.fillRect(x * k, y * k, k + 0.5, k + 0.5);
        }
      }
    }
    const c = this.mini.getContext('2d')!;
    c.drawImage(this.terrainLayer, 0, 0);
    c.save();
    c.translate(0,-offset*k);
    if(s.map.levels) terrain.forEach((t,i)=>{
      if((t!==T_PORT && t!==T_STAIRS) || !ex[i]) return;
      c.fillStyle=terrainInk[t];
      c.fillRect(i%w*k-2,Math.floor(i/w)*k-2,k+4,k+4);
    });
    if (!offset) for (const tile of s.boats ?? []) {
      if (!ex[tile]) continue;
      const x=(tile%w+.5)*k, y=(Math.floor(tile/w)+.5)*k;
      c.fillStyle = '#fff2ca';
      c.beginPath();
      c.moveTo(x+1,y-4);
      c.lineTo(x+1,y+1);
      c.lineTo(x-3,y+1);
      c.fill();
      c.fillStyle = '#c56532';
      c.fillRect(x-3,y+1,6,2);
    }
    const color = (owner: number | undefined) => hex((owner ?? -1) >= 0 ? s.players[owner!].color : NEUTRAL_COLOR);
    for (const o of s.objects) {
      if(o.prize) {
        c.save();
        c.translate((o.x+.5)*k,(o.y+.5)*k);
        c.rotate(Math.PI/4);
        c.fillStyle='#ffda54';
        c.strokeStyle='#431e09';
        c.lineWidth=2;
        c.fillRect(-4,-4,8,8);
        c.strokeRect(-4,-4,8,8);
        c.restore();
      }
      if (o.type==='beacon') paintBeacon(c,(o.x+.5)*k,(o.y+.5)*k,5.6,o.owner!<0?'#ffcf62':color(o.owner));
      if (ex[o.y*w+o.x] && (o.type==='market'||o.type==='habitat'||o.type==='door'||o.type==='shrine')) {
        c.fillStyle=o.type==='shrine'?'#dfa1ff':o.type==='market'?'#ffda62':o.type==='habitat'?'#99ef8b':o.doorMode==='both'?'#4cffff':'#ff964c';
        const px=(o.x+.5)*k,py=(o.y+.5)*k;
        c.strokeStyle='#171623';
        c.lineWidth=1;
        c.beginPath();
        if(o.type==='door') c.arc(px,py,2.8,0,Math.PI*2);
        else c.rect(px-2,py-2,4,4);
        c.fill(); c.stroke();
      }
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
    const marker = app.adv.replayMarker;
    for (const hero of s.heroes) {
      if (hero.stationedAt !== undefined || hero.id === marker?.heroId) continue;
      if (!ex[hero.y * w + hero.x]) continue;
      c.beginPath();
      c.arc((hero.x + 0.5) * k, (hero.y + 0.5) * k, k * 0.95, 0, Math.PI * 2);
      c.fillStyle = color(hero.owner);
      c.fill();
      c.lineWidth = 1.5;
      c.strokeStyle = hero.id === app.hero?.id ? '#ffe680' : '#ffffff';
      c.stroke();
    }
    if (marker) {
      c.beginPath();
      c.arc((marker.x + .5) * k, (marker.y + .5) * k, Math.max(4, k), 0, Math.PI * 2);
      c.fillStyle = color(marker.owner);
      c.fill();
      c.strokeStyle = '#ffe89a';
      c.stroke();
    }
    const t = app.adv.cam.target, r = app.adv.cam.dist * 0.45;
    c.strokeStyle = 'rgba(255,255,255,0.85)';
    c.lineWidth = 1;
    c.strokeRect((t.x - r) * k, (t.z - r * 0.7) * k, r * 2 * k, r * 1.4 * k);
    c.restore();
  }
}
