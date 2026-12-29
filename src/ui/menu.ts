import type { App } from '../app';
import { HERO_DEFS, SKILLS } from '../data/heroes';
import { MAPS, type Scenario } from '../game/mapgen';
import { personalBest } from '../game/records';
import { showControls } from './guide';
import { mapPreview } from './mapPreview';
import { HOLD_DAYS } from '../game/beacons';
import { FACTIONS, FACTION_NAMES, PLAYER_COLORS } from '../game/types';
import { factionCreatures } from '../data/creatures';
import { SPELLS, spellDesc } from '../data/spells';
import { heroStats, spellIcon } from './illustrations';
import { learnedSkill } from './levelUp';
import type { NewGameOpts } from '../game/game';
import { heroPortrait } from '../render/portraits';
import { sfx } from './audio';
import { settings } from './settings';
import { bindDetails, creatureButton, dialog, h, message } from './dom';
import { saveDialog } from './saves';

export function showSetup(
  root: HTMLElement,
  home: () => void,
  startGame: (options: NewGameOpts & { scenario: Scenario }) => void,
) {
  let scenario: Scenario = MAPS[0];
  let hero = HERO_DEFS[0];
  let difficulty = 1;
  let startingSeat = 0;
  const button = (label: string, cls: string, run: () => void) => {
    const b = h('button', cls, label);
    b.onclick = () => {
      sfx('click');
      run();
    };
    return b;
  };
  function setup() {
    root.className = 'campaign setup';
    const panel = h('section', 'campaign-panel', '<h1>New Game</h1>');
    const columns = h('div', 'campaign-columns');
    const map = h('section', 'campaign-map');
    const modes = h('div','campaign-modes');
    const objective = h('div','campaign-objective');
    const picker = h('div', 'map-picker');
    const select = h('select');
    select.setAttribute('aria-label', 'Map');
    let maps: Scenario[] = [];
    const last = [0,0];
    const switchMode = (mode:number) => {
      maps = MAPS.filter(m => Number('beacons' in m) === mode);
      select.replaceChildren(...maps.map(m => new Option(m.name,m.id)));
      [...modes.children].forEach((b,i)=>b.setAttribute('aria-pressed', String(mode===i)));
      chooseMap(last[mode]);
    };
    modes.append(button('Conquest','',()=>switchMode(0)),button('◆ Dominion','',()=>switchMode(1)));
    const preview = h('div', 'campaign-preview');
    const info = h('div', 'map-info');
    const best = h('div', 'map-best');
    function showRecord() {
      const record = personalBest(scenario, difficulty, startingSeat);
      best.textContent = record ? '♛  Day ' + record.day + ' · ' + record.hero.name : '';
      best.title = record ? 'Fastest victory from this town on this difficulty' : '';
    }
    function chooseMap(i: number) {
      select.selectedIndex = (i + maps.length) % maps.length;
      scenario = maps[select.selectedIndex];
      startingSeat=0;
      last[Number('beacons' in scenario)] = select.selectedIndex;
      objective.textContent = 'beacons' in scenario
        ? 'Hold ' + Math.ceil(scenario.beacons/2) + ' of ' + scenario.beacons + ' beacons for ' + HOLD_DAYS + ' dawns'
        : 'Defeat all rival kingdoms';
      showRecord();
      const below = 'underground' in scenario && scenario.underground.some(seat => seat === 0);
      const draw=(underground:boolean)=>{
        const {canvas,towns}=mapPreview(scenario,underground);
        const arena=h('div','start-sites');
        arena.append(canvas);
        towns.forEach(({x,y},i)=>{
          const size=scenario.size;
          if ((y>=size)!==underground) return;
          const owner=i===startingSeat?0:i===0?startingSeat:i;
          const site=button('♜','start-site',()=>{
            startingSeat=i;
            draw(underground);
            showRecord();
            preview.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({preventScroll:true});
          });
          site.style.setProperty('--seat','#'+PLAYER_COLORS[owner].toString(16).padStart(6,'0'));
          site.style.left=(x+.5)/size*100+'%';
          site.style.top=(y%size-.5)/size*100+'%';
          site.title=(owner?'Start here':'Your town')+' · '+(underground?'Underground':'Surface')+' · '+(i+1);
          site.setAttribute('aria-label',site.title);
          site.setAttribute('aria-pressed',String(!owner));
          arena.append(site);
        });
        const old=preview.querySelector('.start-sites');
        if (old) old.replaceWith(arena);
        else preview.prepend(arena);
      };
      preview.replaceChildren();
      draw(below);
      if ('levels' in scenario && scenario.levels === 2) {
        let underground = below;
        const toggle = button('', 'preview-layer', () => {
          underground = !underground;
          draw(underground);
          updateLayer();
        });
        function updateLayer() {
          toggle.textContent = underground ? '↑ Surface' : '↓ Underground';
          toggle.title = underground ? 'View surface' : 'View underground';
        }
        updateLayer();
        preview.append(toggle);
      }
      const extra =
        'frontier' in scenario ? ' · 12 towns · Ships · Underground' :
        'levels' in scenario ? (scenario.levels === 2 ? ' · Ships · Underground' : ' · Ships · Islands') : '';
      info.textContent = `${scenario.size} × ${scenario.size} · ${preview.querySelector('canvas')!.dataset.rivals} AI${extra}`;
    }
    const prev = button('‹', 'cycle', () => chooseMap(select.selectedIndex - 1));
    const next = button('›', 'cycle', () => chooseMap(select.selectedIndex + 1));
    prev.setAttribute('aria-label', 'Previous map');
    next.setAttribute('aria-label', 'Next map');
    select.onchange = () => chooseMap(select.selectedIndex);
    picker.append(prev, select, next);
    switchMode(0);
    map.append(modes, picker, preview, h('div','start-help','Choose a castle · You play blue'), info, objective);

    const side = h('section', 'campaign-party', '<h3>Faction</h3>');
    const factions = h('div', 'faction-strip');
    const roster = h('div', 'hero-strip');
    const detail = h('div', 'hero-summary');
    const units = h('div', 'troop-strip');
    const tiers = h('div', 'difficulty-strip');
    const mark = (row: HTMLElement, index: number) => {
      [...row.children].forEach((el, i) => el.setAttribute('aria-pressed', String(i === index)));
    };
    function chooseFaction() {
      mark(factions, FACTIONS.indexOf(hero.faction));
      const heroes = HERO_DEFS.filter((d) => d.faction === hero.faction);
      function chooseHero() {
        mark(roster, heroes.indexOf(hero));
        const heading = h('div', '', `<strong>${hero.name}</strong> · ${hero.cls}`);
        heading.append(learnedSkill(hero.skill, 1));
        const stats = h('div', '', heroStats(hero.stats));
        const spells = h('span', 'starting-spells');
        for (const id of hero.spells) {
          const spell = SPELLS[id];
          const inspect = () =>
            dialog({
              title: spell.name,
              escape: undefined,
              body: `<div class="initial-spell">${spellIcon(id)}<b>Level ${spell.level} · ${spell.mana} mana</b>
              <p>${spellDesc(spell, hero.stats[2], { [hero.skill]: 1 })}</p></div>`,
              buttons: [{ label: 'Close', value: undefined, primary: true }],
            });
          const icon = button(spellIcon(id), 'spell-choice', inspect);
          icon.title = spell.name;
          icon.setAttribute('aria-label', spell.name);
          bindDetails(icon, inspect);
          spells.append(icon);
        }
        stats.append(spells);
        detail.replaceChildren(heading, stats);
        units.replaceChildren(
          ...factionCreatures(hero.faction).map((c) => {
            const troop = hero.army.find(([id]) => id === c.id);
            const range = troop && (troop[1] === troop[2] ? String(troop[1]) : troop[1] + '–' + troop[2]);
            return creatureButton(c.id, range);
          }),
        );
      }
      roster.replaceChildren(
        ...heroes.map((d) => {
          const b = button(
            `<img src="${heroPortrait(d.id, PLAYER_COLORS[0])}" alt="${d.name}">`,
            'portrait-choice',
            () => {
              hero = d;
              chooseHero();
            },
          );
          b.title = d.name + ' · ' + SKILLS[d.skill].name;
          return b;
        }),
      );
      chooseHero();
    }
    for (const id of FACTIONS) {
      const b = button(`<span>${FACTION_NAMES[id]}</span>`, 'faction-choice ' + id, () => {
        if (hero.faction !== id) {
          hero = HERO_DEFS.find((d) => d.faction === id)!;
          chooseFaction();
        }
      });
      factions.append(b);
    }
    ['Easy', 'Normal', 'Hard'].forEach((label, i) => {
      tiers.append(
        button(label, '', () => {
          difficulty = i;
          mark(tiers, i);
          showRecord();
        }),
      );
    });
    mark(tiers, difficulty);
    chooseFaction();
    side.append(
      factions,
      h('h3', '', 'Starting hero'),
      roster,
      detail,
      h('h3', '', 'Creatures <small>Starting counts in gold</small>'),
      units,
    );
    map.append(h('h3', '', 'Difficulty'), tiers, best);
    columns.append(map, side);
    const back = button('‹ Back', 'realm-action', home);
    back.setAttribute('aria-label', 'Back');
    const start = button('Start Game', 'realm-action gilded', () => {
      startGame({ scenario, difficulty, faction: hero.faction, heroId: hero.id, startingSeat });
    });
    const footer = h('footer');
    footer.append(back, start);
    panel.append(columns, footer);
    root.replaceChildren(panel);
    root.scrollTop = 0;
    select.focus({ preventScroll: true });
  }

  root.onkeydown = (e) => {
    if (e.key === 'Escape' && root.classList.contains('setup')) {
      home();
      root.querySelector('button')?.focus();
    }
  };
  setup();
}

/** In-game menu. */
export async function showGameMenu(app: App) {
  const body = h('div', '', '<p class="muted">Autosaves before opponents move.</p>');
  const choice = await dialog<string>({
    title: app.game.state.map.name ?? 'Menu',
    escape: 'resume',
    body,
    buttons: [
      { label: 'Resume', value: 'resume', primary: true },
      { label: 'Save game', value: 'save' },
      { label: 'Load game', value: 'load' },
      { label: 'Settings', value: 'settings' },
      { label: 'How to play', value: 'help' },
      { label: 'Quit to title', value: 'quit' },
    ],
  });
  if (choice === 'save' || choice === 'load') {
    await saveDialog(choice, app);
  } else if (choice === 'help') await showControls();
  else if (choice === 'settings') await settings(app);
  else if (choice === 'quit') {
    const quit = await dialog({
      title: 'Quit to title',
      body: 'Update autosave before leaving?',
      escape: 'cancel',
      buttons: [
        { label: 'Save and quit', value: 'save', primary: true },
        { label: 'Quit without saving', value: 'discard' },
        { label: 'Cancel', value: 'cancel' },
      ],
    });
    if (quit === 'cancel') return;
    if (quit === 'save' && !app.save()) {
      await message('Autosave failed', 'Download a file from Save game before leaving.');
      return;
    }
    app.quitToTitle();
  }
}
