import type { App } from '../app';
import { TownView } from '../render/townView';
import { buildingDef, buildingsFor } from '../data/buildings';
import { marketPanel } from './market';
import { caravanDialog, shipments } from './caravans';
import { CREATURES } from '../data/creatures';
import { tavernPanel } from './tavern';
import { GUILD_RANKS, maxSpellLevel, SCHOOLS, spellDesc, SPELLS } from '../data/spells';
import { SKILL_LEVELS } from '../data/heroes';
import { addToArmy, emptyArmy, heroStat } from '../game/rules';
import { FACTION_NAMES, type Town } from '../game/types';
import { heroPortrait } from '../render/portraits';
import { sfx } from './audio';
import { addStackUpgrades, infoControl, inspectDwelling, rankSelector, trainingRows } from './promotions';
import { armyRow, bindDetails, costHtml, creatureButton, dialog, h, resIcon, uiRoot } from './dom';
import { buildingIcon, heroStats, spellIcon } from './illustrations';
import { openHeroScreen } from './heroScreen';
import { exchangeDialog } from './exchange';
import { openSpellbook } from './spellbook';
import { showControls } from './guide';

type Tab = 'build' | 'recruit' | 'guild' | 'tavern' | 'market';

/** Opens the town screen and resolves when the player leaves. */
export function openTownScreen(app: App, town: Town): Promise<void> {
  return new Promise((resolve) => {
    const g = app.game,
      p = g.human;
    let tab: Tab | null = null;
    let selected = '';
    const basic = new Set<string>();
    const market = marketPanel(
      p,
      (from, to, n) => g.trade(town, from, to, n),
      () => app.hud.update(),
    );
    const el = h('div', 'town-screen');
    const head = h('div', 'town-head');
    const area = h('div', 'town-landscape');
    const labels = h('div', 'town-labels');
    const shade = h('div', 'town-shade');
    const panel = h('section', 'town-panel');
    const title = h('div', 'town-panel-title');
    panel.setAttribute('role', 'region');
    const body = h('div', 'town-body');
    const foot = h('div', 'town-foot');
    const badges = new Map<string, HTMLButtonElement>();
    const visitor = () => g.visitingHero(town) ?? g.townHero(town);
    const toggle = h('button', 'btn small', '◇ Labels');
    const name = h('div', 'town-name');
    const leave = h('button', 'btn', 'Leave town ↗');
    const back = h('button', 'btn small', '✕');
    back.setAttribute('aria-label', 'Back to town');
    head.append(toggle, name, leave);
    panel.append(title, body);
    shade.append(panel);
    area.append(labels, shade);
    el.append(head, area, foot);
    uiRoot().append(el);
    const view = new TownView(town, p.color, labels, area);
    app.engine.setView(view);
    const cameraBar = h('div', 'town-camera');
    cameraBar.setAttribute('role', 'group');
    cameraBar.setAttribute('aria-label', 'Town camera');
    const cameraAction = (key: string) => {
      if (!view.enabled || !view.orbit.key(key)) return false;
      view.cameraChanged();
      return true;
    };
    for (const [code, label, path] of [
      ['Minus', 'Zoom out (−)', 'M4 12h16'],
      ['Equal', 'Zoom in (+)', 'M4 12h16M12 4v16'],
      ['KeyQ', 'Rotate left (Q)', 'M7 4 2 9l5 5M2 9h11c10 0 10 10 0 10H9'],
      ['KeyR', 'Rotate right (R)', 'M17 4l5 5-5 5M22 9h-11C1 9 1 19 11 19h4'],
      ['Home', 'Reset view (Home)', 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6M12 9l3 3-3 3-3-3Z'],
    ]) {
      const b = h('button', '', `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`);
      b.title = label;
      b.setAttribute('aria-label', label);
      b.onclick = () => cameraAction(code);
      cameraBar.append(b);
    }
    area.append(cameraBar);
    const actions = {
      build: 'Construction',
      recruit: 'Recruit troops',
      guild: 'Mage Guild',
      tavern: 'Hire a hero',
      market: 'Marketplace',
    };
    const action = (id: string): Tab =>
      id.startsWith('dwell')
        ? 'recruit'
        : id.startsWith('guild')
          ? 'guild'
          : id === 'market' || id === 'tavern'
            ? id
            : 'build';
    head.onpointerenter = foot.onpointerenter = () => view.highlight('');
    const enter = (id: string) => {
      selected = id;
      tab = action(id);
      view.highlight('');
      sfx('click');
      render();
      body.scrollTop = 0;
      back.focus({ preventScroll: true });
    };
    const dismiss = () => {
      tab = null;
      render();
      badges.get(selected)?.focus({ preventScroll: true });
    };
    view.onPick = enter;
    view.onHover = (id) => badges.forEach((badge, key) => badge.classList.toggle('lit', key === id));
    view.onLayout = (id, x, y) => {
      const badge = badges.get(id);
      if (!badge) return;
      badge.style.left = x + 'px';
      badge.style.top = y + 'px';
    };
    toggle.setAttribute('aria-pressed', 'true');
    toggle.onclick = () => {
      view.highlight('');
      labels.classList.toggle('quiet');
      toggle.setAttribute('aria-pressed', String(!labels.classList.contains('quiet')));
    };
    const close = () => {
      window.removeEventListener('keydown', onKey);
      view.dispose();
      el.remove();
      resolve();
    };
    leave.onclick = close;
    back.onclick = dismiss;
    shade.onclick = (e) => {
      if (e.target === shade) dismiss();
    };
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('.modal-back') || e.defaultPrevented) return;
      if (e.key === '?' || e.key === 'F1') {
        e.preventDefault();
        void showControls('Towns');
        return;
      }
      if (e.code !== 'Escape') {
        if (!e.altKey && !e.ctrlKey && !e.metaKey && cameraAction(e.code)) e.preventDefault();
        return;
      }
      if (tab) dismiss();
      else close();
    };
    window.addEventListener('keydown', onKey);

    const note = (text: string) => {
      area.querySelector('.town-note')?.remove();
      const n = h('div', 'town-note', text);
      n.setAttribute('role', 'status');
      area.append(n);
      setTimeout(() => n.remove(), 2400);
    };

    function render(built?: string) {
      app.refresh();
      view.sync(built);
      view.enabled = !tab;
      shade.hidden = !tab;
      labels.hidden = cameraBar.hidden = !!tab;
      const hall = view.sites.get('hall')!.id;
      name.innerHTML = `<b>${town.name}</b><small>${FACTION_NAMES[town.faction]} · ${resIcon('gold')}${buildingDef(town.faction, hall).income}/day</small>`;
      labels.classList.toggle('crowded', view.sites.size > 6);
      labels.replaceChildren();
      badges.clear();
      for (const { id } of view.sites.values()) {
        const b = buildingDef(town.faction, id);
        const badge = h('button', 'town-badge', buildingIcon(town.faction, id) + `<span>${b.name}</span>`);
        badge.dataset.site = id;
        badge.title = b.name + ' · ' + actions[action(id)];
        badge.setAttribute('aria-label', badge.title);
        badge.onclick = () => enter(id);
        badge.onpointerenter = () => view.highlight(id);
        badge.onpointerleave = () => view.highlight('');
        if (b.upgrade) bindDetails(badge, () => inspectDwelling(b, town, g));
        if (id === built) {
          badge.classList.add('new-site');
          setTimeout(() => badge.classList.remove('new-site'), 2400);
        }
        badges.set(id, badge);
        labels.append(badge);
      }
      body.replaceChildren();
      if (tab) {
        panel.dataset.tab = tab;
        panel.setAttribute('aria-label', actions[tab]);
        title.innerHTML = buildingIcon(town.faction, selected) + `<b>${actions[tab]}</b>`;
        title.append(back);
        if (tab === 'build') renderBuild();
        else if (tab === 'recruit') renderRecruit();
        else if (tab === 'guild') renderGuild();
        else if (tab === 'tavern') renderTavern();
        else renderMarket();
      }

      // ----- armies -----
      foot.innerHTML = '';
      const gate = g.visitingHero(town);
      const guard = g.townHero(town);
      const inside = guard?.army ?? town.garrison;
      const controls = h('div', 'guard-actions');
      const exchange = async () => {
        if (!gate) return;
        await exchangeDialog(gate, guard ?? { name: town.name, army: inside });
        render();
      };
      if (gate || guard) {
        const swap = h('button', 'btn small', guard ? (gate ? '⇄ Swap' : 'Deploy →') : '← Station');
        if (guard && gate) swap.title = 'Swap heroes';
        swap.onclick = () => {
          if (!g.changeGuard(town)) return note('Free an army slot first.');
          if (guard) app.select(guard);
          sfx('click');
          render();
        };
        controls.append(swap);
      }
      if (gate) {
        const trade = h('button', 'btn small primary', '⇆ Exchange');
        trade.onclick = exchange;
        controls.append(trade);
      }
      const rows = [inside, gate?.army ?? emptyArmy()].map((army, index) => {
        const hero = index ? gate : guard;
        const box = h('div', 'army-box');
        const label = h('div', 'army-label', index ? '<b>Visiting hero</b>' : '<b>Garrison</b>');
        const commander = h('div', 'town-commander');
        if (hero) {
          const portrait = h('button', 'commander-frame');
          const image = h('img');
          image.src = heroPortrait(hero.defId, p.color);
          image.alt = '';
          const caption = h('span');
          const heroName = h('span');
          heroName.textContent = hero.name;
          caption.append(heroName, ' · Lv. ' + hero.level);
          portrait.title = hero.name + ' · Lv. ' + hero.level;
          portrait.append(image, caption);
          portrait.onclick = async () => {
            await openHeroScreen(app, hero);
            render();
          };
          const inspect = () => {
            const stats = (['atk', 'def', 'sp', 'kn'] as const).map(k => heroStat(hero, k));
            void dialog<void>({
              title: hero.name,
              body: `<div class="commander-details">Level ${hero.level} ${hero.cls}<div>${heroStats(stats)}</div></div>`,
              buttons: [{ label: 'Close', value: undefined }], escape: undefined,
            });
          };
          bindDetails(portrait, inspect);
          commander.append(portrait);
          label.append(infoControl(hero.name, inspect));
        } else {
          const crest = h('div', 'commander-frame vacant', index
            ? '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M7 54V13h8v7h7v-7h7v10h6V13h7v7h7v-7h8v41H42V40a10 10 0 0 0-20 0v14Z"/></svg>'
            : buildingIcon(town.faction, 'hall4'));
          crest.append(h('span', '', index ? 'Empty gate' : 'No commander'));
          commander.append(crest);
        }
        const row = armyRow(
          army,
          !gate
            ? undefined
            : (i) => {
                if (guard) return exchange();
                const stack = army[i];
                if (!stack) return;
                if (index && army.filter(Boolean).length < 2) return note('A hero needs troops.');
                if (!addToArmy(index ? inside : gate.army, stack.id, stack.n)) return note('Army full.');
                army[i] = null;
                render();
              },
        );
        addStackUpgrades(row, g, town, army, hero?.name ?? 'Garrison', refreshTraining);
        const troops = h('div', 'town-troops');
        troops.append(label, row);
        box.append(commander, troops);
        return box;
      });
      foot.append(rows[0], controls, rows[1]);
      // Position the rebuilt badges before focus returns to the selected building.
      if (!tab) view.layout();
    }

    function construct(id: string) {
      if (!g.build(town, id)) return;
      const b = buildingDef(town.faction, id);
      tab = null;
      render(id);
      sfx('build');
      sfx('experience', { gain: 0.54, delay: 0.84 });
      note('✦ ' + b.name + ' built');
    }

    function renderBuild() {
      const grid = h('div', 'grid');
      if (town.built) body.append(h('div', 'hint', 'Next construction tomorrow'));
      const rank = (id: string) => (town.buildings.includes(id) ? 2 : g.buildError(town, id) ? 1 : 0);
      // One card per dwelling. Replace the base project once construction is complete.
      const projects = buildingsFor(town.faction).filter((b) =>
        b.upgrade ? town.buildings.includes(b.requires[0]) : !b.creature || !town.buildings.includes(b.id),
      );
      for (const b of projects.sort((a, b) => rank(a.id) - rank(b.id))) {
        const built = town.buildings.includes(b.id);
        const err = g.buildError(town, b.id);
        const card = h('div', 'bcard' + (built ? ' built' : err ? ' locked' : ' ready'));
        const pic = buildingIcon(town.faction, b.id);
        card.innerHTML = `${pic}<div class="binfo"><b>${b.name}</b><small>${b.desc}</small>
          <div>${built ? '<span class="ok">Built</span>' : costHtml(b.cost, p.res)}</div>
          ${!town.built && !built && err ? `<small class="err">${err}</small>` : ''}</div>`;
        if (b.upgrade) {
          const art = card.querySelector('.structure-art')!;
          const icon = h('button', 'dwelling-icon');
          art.replaceWith(icon);
          icon.append(art);
          const inspect = () => inspectDwelling(b, town, g);
          const offer = async () => {
            if (await inspectDwelling(b, town, g, true)) construct(b.id);
          };
          icon.setAttribute('aria-label', b.name);
          icon.onclick = offer;
          bindDetails(icon, inspect);
          card.querySelector('.binfo')!.append(infoControl(b.name, inspect));
          if (!built && !err) {
            const upgrade = h('button', 'btn small primary', 'Upgrade');
            upgrade.setAttribute('aria-label', 'Upgrade ' + b.name);
            upgrade.onclick = offer;
            card.append(upgrade);
          }
        } else if (!built && !err) {
          const btn = h('button', 'btn small primary', 'Build');
          btn.setAttribute('aria-label', 'Build ' + b.name);
          btn.onclick = () => construct(b.id);
          card.append(btn);
        }
        grid.append(card);
      }
      body.append(grid);
    }

    function refreshTraining() {
      sfx('experience');
      render();
    }

    function renderRecruit() {
      const target = g.recruitmentTarget(town);
      const dwellings = buildingsFor(town.faction).filter((b) => b.creature && town.buildings.includes(b.id));
      const chosen = selected.replace(/Plus$/, '');
      dwellings.sort((a, b) => Number(b.id === chosen) - Number(a.id === chosen));
      const bar = h('div', 'hint');
      bar.append(h('b', '', target?.name ?? 'Unavailable'));
      const plan = g.recruitmentPlan(town, basic);
      const growth = new Map(g.weeklyGrowth(town).map((s) => [s.id, s.n]));
      const all = h(
        'button',
        'btn small primary',
        plan.total ? 'Recruit all · ' + plan.total + ' &nbsp; ' + costHtml(plan.cost) : 'Recruit all',
      );
      all.disabled = !plan.total;
      all.title = plan.orders.map((o) => o.n + ' ' + CREATURES[o.id].plural).join('\n');
      all.onclick = () => {
        const total = g.recruitAll(town, basic);
        if (total) sfx('pickup');
        else note('Nothing to recruit.');
        render();
      };
      bar.append(all);
      body.append(bar);
      const grid = h('div', 'grid');
      for (const b of dwellings) {
        const base = CREATURES[b.creature!];
        const project = buildingDef(town.faction, b.id + 'Plus');
        const elite = CREATURES[project.upgrade!];
        const unlocked = town.buildings.includes(project.id);
        const c = unlocked && !basic.has(base.id) ? elite : base;
        const avail = town.avail[base.id] ?? 0;
        const max = g.recruitLimit(town, c.id);
        const section = h('div', 'dwelling-row');
        const card = h('div', b.id === chosen ? 'rcard chosen' : 'rcard');
        const meta = h(
          'div',
          'binfo',
          `<b>${c.name}</b><small>Tier ${c.tier} · ${costHtml(c.cost, p.res)} each</small>
          <div>Available <b>${avail}</b> <small class="inl">+${growth.get(base.id) ?? 0}/week</small></div>`,
        );
        if (unlocked) {
          card.append(
            rankSelector(base, elite, c.id, (id) => {
              if (id === base.id) basic.add(base.id);
              else basic.delete(base.id);
              render();
              body.querySelector<HTMLButtonElement>('[data-rank="' + id + '"]')?.focus({ preventScroll: true });
            }),
          );
        } else card.append(creatureButton(c.id));
        card.append(meta);
        const ctl = h('div', 'rctl');
        const slider = h('input');
        slider.type = 'range';
        slider.setAttribute('aria-label', 'Recruit ' + c.plural);
        slider.min = '0';
        slider.max = String(max);
        slider.value = String(max);
        slider.disabled = max === 0;
        const btn = h('button', 'btn small primary');
        const sync = () => {
          const n = Number(slider.value);
          btn.innerHTML = n ? `Recruit ${n} &nbsp; ${costHtml(c.cost, undefined, n)}` : 'Recruit';
          if (!max && target && avail)
            btn.textContent = target.army.some((s) => !s || s.id === c.id) ? 'Need resources' : 'Army full';
          btn.disabled = n === 0;
        };
        slider.oninput = sync;
        btn.onclick = () => {
          const got = g.recruit(town, c.id, Number(slider.value));
          if (got) sfx('pickup');
          else note('No free army slot.');
          render();
        };
        sync();
        ctl.append(slider, btn);
        card.append(ctl);
        section.append(card);
        if (unlocked) section.append(...trainingRows(g, town, base, refreshTraining));
        else {
          const offer = h(
            'button',
            'rank-offer',
            buildingIcon(town.faction, project.id) +
              '<b>Upgrade dwelling</b><span>' +
              elite.name +
              '</span>' +
              costHtml(project.cost, p.res),
          );
          const inspect = () => inspectDwelling(project, town, g);
          offer.onclick = async () => {
            if (await inspectDwelling(project, town, g, true)) construct(project.id);
          };
          bindDetails(offer, inspect);
          const footer = h('div', 'upgrade-offer');
          footer.append(offer, infoControl(project.name, inspect));
          section.append(footer);
        }
        grid.append(section);
      }
      body.append(grid);
    }

    function renderGuild() {
      const lvl = g.guildLevel(town);
      const hero = visitor();
      const limit = maxSpellLevel(hero?.skills.spellWisdom);
      const sp = hero ? heroStat(hero, 'sp') : 1;
      if (hero) {
        const book = h('button', 'btn small book-link guild-book', spellIcon('book') + 'Spellbook');
        book.onclick = () => openSpellbook(hero);
        body.append(book);
      }
      if (!lvl)
        body.append(
          h('div', 'hint', 'Build a Mage Guild to teach spells to visiting heroes and to refill their mana.'),
        );
      else
        body.append(
          h(
            'div',
            'hint',
            hero
              ? `${hero.name} · Learns up to level ${GUILD_RANKS[limit - 1]}`
              : 'Heroes who visit this town learn these spells.',
          ),
        );
      for (const [l, rank] of GUILD_RANKS.entries()) {
        const row = h('div', 'guild-row');
        row.append(h('div', 'guild-level', `Level ${rank}`));
        if (l < lvl) {
          const ids = g.guildSpells(town, l + 1);
          const locked = hero && l >= limit && ids.some(id => !hero.spells.includes(id));
          if (locked) row.append(h('div', 'wisdom-required', `Requires ${SKILL_LEVELS[l + 1 - maxSpellLevel()]} Wisdom`));
          for (const id of ids) {
            const s = SPELLS[id];
            row.append(
              h(
                'div',
                'spell-card' + (locked && !hero.spells.includes(id) ? ' wisdom-locked' : ''),
                `${spellIcon(s.id)}<b>${s.name}</b><span>${SCHOOLS[s.school]} · ${s.mana} mana</span><small>${spellDesc(s, sp, hero?.skills)}</small>`,
              ),
            );
          }
        } else row.append(h('div', 'muted', `Requires Mage Guild ${rank}`));
        body.append(row);
      }
    }

    function renderTavern() {
      tavernPanel(g, town, title, body, (offer) => {
        const hero = g.hire(town, offer);
        if (hero) {
          sfx('pickup');
          note(`${hero.name} joins your cause.`);
          app.select(hero, false);
        }
        render();
        back.focus({ preventScroll: true });
      });
    }

    function renderMarket() {
      if (!town.buildings.includes('market')) {
        body.append(h('div', 'hint', 'Build a Marketplace to trade resources.'));
        return;
      }
      if(g.townsOf(town.owner).length>1) {
        const caravan=h('button','btn caravan-open',buildingIcon(town.faction,'market')+
          '<span>Send caravan<small>Hire for another town</small></span>');
        caravan.onclick=async()=>{
          if(await caravanDialog(g,town)) {
            render();
            note('Caravan dispatched');
          }
        };
        body.append(caravan);
      }
      body.append(market(),shipments(g));
    }

    render();
  });
}
