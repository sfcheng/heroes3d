import type { App } from '../app';
import { buildingsFor } from '../data/buildings';
import { armyCount, maxMove } from '../game/rules';
import { RES_IDS, RES_NAMES, type Town } from '../game/types';
import { heroPortrait } from '../render/portraits';
import { armyRow, dialog, h, hex, resIcon } from './dom';
import { townIcon } from './illustrations';
import { campaignTotals } from './epilogue';
import { royalCouncil } from './edicts';
import { townWatch } from '../game/watch';
import { shipments } from './caravans';

/** Enter a town directly from the new week's reinforcement report. */
export async function weekReport(app: App, month: number, week: number) {
  const g = app.game;
  const body = h('div', 'week-report');
  body.append(royalCouncil(app));
  let visit: (t: Town) => void;
  const towns = g.townsOf(0);
  for (const t of towns) {
    const troops = g.weeklyGrowth(t).map(stack=>({...stack,id:g.trainedRank(t,stack.id)}));
    const item = h('div', 'week-town');
    const icon = h('button', 'week-enter', townIcon(t));
    const caption = h('span', '', t.name);
    caption.append(h('small', '', '+' + armyCount(troops) + ' recruits'));
    icon.append(caption);
    icon.title = 'Visit ' + t.name;
    icon.onclick = () => visit(t);
    item.append(icon, armyRow(troops));
    body.append(item);
  }
  if (!towns.length) body.append(h('div', 'err', 'Capture a town · ' + (7 - g.human.noTownDays) + ' days left'));
  body.append(h('small', 'muted', 'Wandering creatures have grown in number.'));
  const selected = await dialog<Town | undefined>({
    title: 'Month ' + month + ' · Week ' + week,
    body,
    escape: undefined,
    onOpen: (finish) => {
      visit = finish;
    },
    buttons: [{ label: 'Continue', value: undefined, primary: true }],
  });
  app.hud.update();
  if (selected) await app.openTown(selected);
}

/** A snapshot of owned assets, with direct navigation to each town and active hero. */
export async function kingdom(app: App) {
  const g = app.game,
    s = g.state,
    p = g.human;
  const towns = g.townsOf(p.id),
    heroes = g.activeHeroesOf(p.id);
  const body = h('div', 'realm');
  const ledger = h('div', 'realm-ledger');
  const drawLedger = () => {
    const income = g.income(p);
    ledger.replaceChildren();
    for (const id of RES_IDS) {
      const cell = h('div', '', resIcon(id) + '<b>' + p.res[id] + '</b><span>+' + income[id] + '</span>');
      cell.title =
        RES_NAMES[id] +
        ' · ' +
        s.objects.filter((o) => o.type === 'mine' && o.owner === p.id && o.res === id).length +
        ' mines';
      ledger.append(cell);
    }
  };
  drawLedger();
  body.append(royalCouncil(app,drawLedger),h('h4', '', 'Treasury · Next dawn'), ledger);
  const roster = h('div', 'realm-roster');
  const castles = h('div'),
    party = h('div');
  castles.append(h('h4', '', 'Towns · ' + towns.length));
  party.append(h('h4', '', 'Field heroes · ' + heroes.length));
  let navigate: (visit: () => void) => void;
  function link(parent: HTMLElement, icon: HTMLElement, label: string, detail: string, fn: () => void) {
    const button = h('button', 'btn realm-row');
    const text = h('span');
    text.append(h('b', '', label), h('small', '', detail));
    button.append(icon, text);
    button.onclick = () => navigate(fn);
    parent.append(button);
  }
  for (const t of towns) {
    const available = Object.values(t.avail).reduce((a, b) => a + b, 0);
    const remaining = buildingsFor(t.faction).filter((b) => !t.buildings.includes(b.id));
    const status = !remaining.length
      ? 'Complete'
      : t.built
        ? 'Built'
        : remaining.some((b) => !g.buildError(t, b.id))
          ? 'Can build'
          : 'Need resources';
    const guard = g.townHero(t);
    const troops = armyCount(guard?.army ?? t.garrison);
    for (const enemy of townWatch(s,t)) {
      const warning = h('button','btn watch-alert');
      const img = h('img');
      img.src = heroPortrait(enemy.defId,s.players[enemy.owner].color);
      img.alt = '';
      const info = h('span');
      info.append(h('b','',enemy.name+' near '+t.name),h('small','','Locate on map →'));
      warning.append(img,info);
      warning.onclick = () => navigate(()=>app.locate(enemy.x,enemy.y));
      castles.append(warning);
    }
    link(castles, h('span', 'realm-town', townIcon(t)), t.name, status + ' · ' + available + ' recruits · ' + troops + ' stationed', () =>
      app.openTown(t),
    );
  }
  for (const hero of heroes) {
    const img = h('img');
    img.src = heroPortrait(hero.defId, p.color);
    img.alt = '';
    link(
      party,
      img,
      hero.name,
      'Lv ' + hero.level + ' · ' + Math.round((hero.move / maxMove(hero)) * 100) + '% move · ' + hero.mana + ' mana',
      () => app.select(hero),
    );
  }
  if (!towns.length) castles.append(h('div', 'err', 'Capture a town · ' + (7 - p.noTownDays) + ' days left'));
  if (!heroes.length) party.append(h('div', 'muted', 'Deploy or hire a hero in town.'));
  roster.append(castles, party);
  const rivals = h('div', 'realm-rivals');
  for (const rival of s.players.filter((other) => other.ai)) {
    const badge = h('span', rival.alive ? '' : 'muted', rival.name + (rival.alive ? '' : ' · Defeated'));
    badge.style.borderLeftColor = hex(rival.color);
    rivals.append(badge);
  }
  body.append(
    roster,shipments(g),
    h('h4', '', 'Rivals · ' + s.players.filter((other) => other.ai && other.alive).length + ' remaining'),
    rivals,
  );
  const campaign = h('details', 'kingdom-stats');
  campaign.ontoggle = () => {
    if (campaign.open) campaign.scrollIntoView({ block: 'nearest' });
  };
  campaign.append(h('summary', '', 'Campaign totals · Since day ' + g.stats.fromDay), campaignTotals(g));
  body.append(campaign);
  const visit = await dialog<(() => void) | undefined>({
    title: 'Kingdom',
    body,
    wide: true,
    escape: undefined,
    onOpen: (finish) => {
      navigate = finish;
    },
    buttons: [{ label: 'Close', value: undefined, primary: true }],
  });
  app.hud.update();
  visit?.();
}
