import type { App } from '../app';
import { buildingsFor, HERO_COST, MARKET } from '../data/buildings';
import { ABILITY_TEXT, CREATURES } from '../data/creatures';
import { HEROES, SKILLS } from '../data/heroes';
import { spellDesc, SPELLS } from '../data/spells';
import { addToArmy, armyCount, heroStat } from '../game/rules';
import { RES_NAMES, type ResId, type Town } from '../game/types';
import { creaturePortrait, heroPortrait } from '../render/portraits';
import { sfx } from './audio';
import { armyRow, costHtml, h, resIcon, uiRoot } from './dom';
import { buildingIcon, spellIcon } from './illustrations';
import { openSpellbook } from './spellbook';

type Tab = 'build' | 'recruit' | 'guild' | 'tavern' | 'market';

/** Opens the town screen and resolves when the player leaves. */
export function openTownScreen(app: App, town: Town): Promise<void> {
  return new Promise((resolve) => {
    const g = app.game, p = g.human;
    let tab: Tab = 'build';
    const el = h('div', 'town-screen');
    const head = h('div', 'town-head');
    const body = h('div', 'town-body');
    const foot = h('div', 'town-foot');
    el.append(head, body, foot);
    uiRoot().append(el);

    const visitor = () => g.visitingHero(town);
    const close = () => {
      window.removeEventListener('keydown', onKey);
      el.remove();
      resolve();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && !document.querySelector('.modal-back')) close();
    };
    window.addEventListener('keydown', onKey);

    const note = (text: string) => {
      const n = h('div', 'town-note', text);
      el.append(n);
      setTimeout(() => n.remove(), 2200);
    };

    function render() {
      app.refresh();
      // ----- header -----
      head.innerHTML = '';
      const inc = g.income(p);
      head.append(h('div', 'town-name', `<b>${town.name}</b><small>${town.faction === 'haven' ? 'Haven' : 'Inferno'} · income ${resIcon('gold')}${inc.gold}/day</small>`));
      const tabs = h('div', 'tabs');
      const names: [Tab, string][] = [['build', 'Build'], ['recruit', 'Recruit'], ['guild', 'Mage Guild'], ['tavern', 'Tavern'], ['market', 'Market']];
      for (const [id, label] of names) {
        const b = h('button', 'tab' + (tab === id ? ' active' : ''), label);
        b.onclick = () => {
          tab = id;
          sfx('click');
          render();
        };
        tabs.append(b);
      }
      head.append(tabs);
      const leave = h('button', 'btn primary', 'Leave town');
      leave.onclick = close;
      head.append(leave);

      // ----- body -----
      body.innerHTML = '';
      if (tab === 'build') renderBuild();
      else if (tab === 'recruit') renderRecruit();
      else if (tab === 'guild') renderGuild();
      else if (tab === 'tavern') renderTavern();
      else renderMarket();

      // ----- armies -----
      foot.innerHTML = '';
      const hero = visitor();
      const gar = h('div', 'army-box');
      gar.append(h('div', 'army-label', '<b>Garrison</b>' + (hero ? '<small>Click to transfer</small>' : '')));
      gar.append(armyRow(town.garrison, !hero ? undefined : (i) => {
        const st = town.garrison[i];
        if (!st || !hero) return;
        if (addToArmy(hero.army, st.id, st.n)) {
          town.garrison[i] = null;
          render();
        } else note('The hero has no free slot.');
      }));
      const vis = h('div', 'army-box');
      if (hero) {
        vis.append(h('div', 'army-label', `<img src="${heroPortrait(hero.defId, p.color)}" alt=""><b>${hero.name}</b><small>click a stack to leave it in town</small>`));
        vis.append(armyRow(hero.army, (i) => {
          const st = hero.army[i];
          if (!st) return;
          if (hero.army.filter(Boolean).length < 2) return note('A hero cannot travel without troops.');
          if (addToArmy(town.garrison, st.id, st.n)) {
            hero.army[i] = null;
            render();
          } else note('The garrison is full.');
        }));
      } else {
        vis.append(h('div', 'army-label', '<b>No visiting hero</b>'));
        vis.append(armyRow(new Array(7).fill(null)));
      }
      foot.append(gar, vis);
    }

    function renderBuild() {
      const grid = h('div', 'grid');
      if (town.built) body.append(h('div', 'hint', 'You have already built here today. Come back tomorrow.'));
      for (const b of buildingsFor(town.faction)) {
        const built = town.buildings.includes(b.id);
        const err = g.buildError(town, b.id);
        const card = h('div', 'bcard' + (built ? ' built' : err ? ' locked' : ' ready'));
        const pic = buildingIcon(town.faction, b.id);
        card.innerHTML = `${pic}<div class="binfo"><b>${b.name}</b><small>${b.desc}</small>
          <div>${built ? '<span class="ok">Built</span>' : costHtml(b.cost, p.res)}</div>
          ${!built && err ? `<small class="err">${err}</small>` : ''}</div>`;
        if (!built && !err) {
          const btn = h('button', 'btn small primary', 'Build');
          btn.setAttribute('aria-label', 'Build '+b.name);
          btn.onclick = () => {
            if (g.build(town, b.id)) {
              sfx('build');
              const hero = visitor();
              if (b.guild && hero) note(`${hero.name} studies the new spells.`);
              render();
            }
          };
          card.append(btn);
        }
        grid.append(card);
      }
      body.append(grid);
    }

    function renderRecruit() {
      const hero = visitor();
      const dwellings = buildingsFor(town.faction).filter((b) => b.creature && town.buildings.includes(b.id));
      const bar = h('div', 'hint');
      bar.innerHTML = hero ? `<b>${hero.name}</b> · Weekly reinforcements`
        : '<b>Bring a hero to the castle gate to recruit.</b>';
      const all = h('button', 'btn small primary', 'Recruit all');
      all.disabled = !dwellings.some((b) => g.recruitLimit(town, b.creature!) > 0);
      all.onclick = () => {
        const total = g.recruitAll(town);
        if (total) sfx('pickup');
        else note('Nothing to recruit.');
        render();
      };
      bar.append(all);
      body.append(bar);
      const grid = h('div', 'grid');
      for (const b of dwellings) {
        const c = CREATURES[b.creature!];
        const avail = town.avail[c.id] ?? 0;
        const max = g.recruitLimit(town, c.id);
        const card = h('div', 'rcard');
        const abilities = [...(c.shots ? ['Shooter'] : []), ...c.abilities.map((a) => (ABILITY_TEXT[a] ?? a).split(' - ')[0])].join(', ');
        card.innerHTML = `<img src="${creaturePortrait(c.id)}" alt="">
          <div class="binfo"><b>${c.name}</b><small class="inl">tier ${c.tier}</small>
          <small>Atk ${c.attack} · Def ${c.defense} · Dmg ${c.minDmg}-${c.maxDmg} · HP ${c.hp} · Spd ${c.speed} · Init ${c.initiative}</small>
          ${abilities ? `<small class="abil">${abilities}</small>` : ''}
          <div>Available: <b>${avail}</b> &nbsp; ${costHtml(c.cost, p.res)} each</div></div>`;
        const ctl = h('div', 'rctl');
        const slider = h('input');
        slider.type = 'range';
        slider.min = '0';
        slider.max = String(max);
        slider.value = String(max);
        slider.disabled = max === 0;
        const btn = h('button', 'btn small primary');
        const sync = () => {
          const n = Number(slider.value);
          btn.innerHTML = n ? `Recruit ${n} &nbsp; ${costHtml(c.cost, undefined, n)}` : 'Recruit';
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
        grid.append(card);
      }
      body.append(grid);
    }

    function renderGuild() {
      const lvl = g.guildLevel(town);
      const hero = visitor();
      const sp = hero ? heroStat(hero, 'sp') : 1;
      if (hero) {
        const book = h('button', 'btn small book-link guild-book', spellIcon('book')+'Spellbook');
        book.onclick = () => openSpellbook(hero);
        body.append(book);
      }
      if (!lvl) body.append(h('div', 'hint', 'Build a Mage Guild to teach spells to visiting heroes and to refill their mana.'));
      else body.append(h('div', 'hint', hero ? `${hero.name} has learned every spell on offer and their mana is restored.` : 'Heroes who visit this town learn these spells.'));
      for (let l = 0; l < 3; l++) {
        const row = h('div', 'guild-row');
        row.append(h('div', 'guild-level', `Level ${l + 1}`));
        if (l < lvl) {
          for (const id of town.spells[l]) {
            const s = SPELLS[id];
            row.append(h('div', 'spell-card', `${spellIcon(s.id)}<b>${s.name}</b><span>${s.mana} mana</span><small>${spellDesc(s, sp)}</small>`));
          }
        } else row.append(h('div', 'muted', `Requires Mage Guild ${['I', 'II', 'III'][l]}`));
        body.append(row);
      }
    }

    function renderTavern() {
      if (!town.buildings.includes('tavern')) {
        body.append(h('div', 'hint', 'Build a Tavern to hire heroes.'));
        return;
      }
      body.append(h('div', 'hint', `Hire a hero for ${resIcon('gold')}${HERO_COST}. You can lead up to four heroes.`));
      const grid = h('div', 'grid');
      const err = g.hireError(town);
      for (const offer of g.tavernOffers(p)) {
        const d = HEROES[offer.defId];
        const lvl = offer.hero ? offer.hero.level : 1;
        const card = h('div', 'rcard');
        card.innerHTML = `<img src="${heroPortrait(d.id, p.color)}" alt="">
          <div class="binfo"><b>${d.name}</b><small class="inl">Level ${lvl} ${d.cls}</small>
          <small>${d.bio}</small>
          <small>Attack ${d.stats[0]} · Defense ${d.stats[1]} · Spellpower ${d.stats[2]} · Knowledge ${d.stats[3]} · ${SKILLS[d.skill].name}</small>
          ${offer.hero ? '<small class="abil">Returned from a lost battle with all experience intact.</small>' : ''}
          ${err ? `<small class="err">${err}</small>` : ''}</div>`;
        const btn = h('button', 'btn small primary', 'Hire');
        btn.disabled = !!err;
        btn.onclick = () => {
          const hero = g.hire(town, offer);
          if (hero) {
            sfx('pickup');
            note(`${hero.name} joins your cause.`);
            app.select(hero, false);
          }
          render();
        };
        card.append(btn);
        grid.append(card);
      }
      body.append(grid);
    }

    function renderMarket() {
      if (!town.buildings.includes('market')) {
        body.append(h('div', 'hint', 'Build a Marketplace to trade resources.'));
        return;
      }
      body.append(h('div', 'hint', 'Trade resources for gold. Hold Shift to trade five at a time.'));
      const table = h('div', 'market');
      for (const res of Object.keys(MARKET.buy) as ResId[]) {
        const row = h('div', 'mrow');
        row.append(h('span', 'mname', `${resIcon(res)} ${RES_NAMES[res]} <b>${p.res[res]}</b>`));
        const buy = h('button', 'btn small', `Buy for ${resIcon('gold')}${MARKET.buy[res]}`);
        buy.disabled = p.res.gold < MARKET.buy[res];
        const sell = h('button', 'btn small', `Sell for ${resIcon('gold')}${MARKET.sell[res]}`);
        sell.disabled = p.res[res] < 1;
        const act = (isBuy: boolean) => (e: MouseEvent) => {
          let done = 0;
          for (let k = 0; k < (e.shiftKey ? 5 : 1); k++) if (g.trade(p, res, isBuy)) done++;
          if (done) sfx('click');
          render();
        };
        buy.onclick = act(true);
        sell.onclick = act(false);
        row.append(buy, sell);
        table.append(row);
      }
      body.append(table);
    }

    // Tell the player what a freshly arrived hero picked up.
    const hero = visitor();
    if (hero && armyCount(town.garrison) === 0 && g.guildLevel(town) > 0) note(`${hero.name}'s mana is restored.`);
    render();
  });
}
