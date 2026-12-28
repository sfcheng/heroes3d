import { CH, CW, Combat, GATE, WALL, type CUnit, type Deployment } from '../game/combat';
import { T_ASH, T_CAVERN, T_WATER, T_SNOW, T_SAND, PLAYER_COLORS } from '../game/types';
import { creaturePortrait, heroPortrait } from '../render/portraits';
import { bindDetails, h, inspectCreature } from './dom';
import { sfx } from './audio';
import './deployment.css';
import { runes } from './runes';

/** This board is a disposable copy of the battle, including the real opening obstacles. */
export function deploymentBoard(c: Combat, side: number, share: number) {
  const body = h('div', 'brief deployment');
  const header = h('div', 'commanders');
  for (const [i, team] of [c.setup.att, c.setup.def].entries()) {
    const ours = i === side;
    const card = h('div', 'commander ' + (ours ? 'ours' : 'foe'));
    const face = h('img');
    face.alt = '';
    face.src = team.hero
      ? heroPortrait(team.hero.defId, PLAYER_COLORS[team.owner])
      : creaturePortrait(c.units.find((u) => u.side === i)!.def.id);
    const text = h('div');
    const name = h('b');
    name.textContent = team.name;
    text.append(name, h('small', '', (ours ? 'Your army' : 'Enemy') + (team.hero ? ' · Lv ' + team.hero.level : '')));
    card.append(face, text);
    header.append(card);
  }
  const strength = h('div', 'force-balance');
  strength.title = 'Estimated army strength before terrain and fortifications';
  const fill = h('i');
  fill.style.width = share * 100 + '%';
  if (side) strength.style.direction = 'rtl';
  strength.append(fill);

  const board = h('div', 'formation');
  board.setAttribute('aria-label', 'Starting formation');
  board.setAttribute('role', 'group');
  const initial = c.formation(side);
  const depth = c.deploymentDepth(side);
  const left = side === 1 ? CW - depth : 0;
  const terrain = c.setup.terrain;
  board.dataset.land =
    terrain === T_WATER
      ? 'sea'
      : terrain === T_SNOW
        ? 'snow'
        : terrain === T_ASH || terrain === T_CAVERN
          ? 'rock'
          : terrain === T_SAND
            ? 'sand'
            : 'land';
  board.style.gridTemplate = 'repeat(' + CH + ',1fr) / repeat(' + CW + ',1fr)';
  board.style.aspectRatio = CW + ' / ' + CH;
  const controls = h('div', 'formation-controls');
  const hint = h('span');
  hint.setAttribute('role', 'status');
  const reset = h('button', 'btn small', '↺ Reset');
  controls.append(hint, reset);
  body.append(header, strength, board);
  if (c.runes.size) {
    const legend = h('div', 'rune-legend');
    for (const kind of new Set(c.runes.values())) {
      const r = runes[kind];
      const item = h('div', '', `<img src="${r.icon}" alt=""><span><b>${r.name}</b><small>${r.stat}</small></span>`);
      item.title = r.detail;
      legend.append(item);
    }
    body.append(legend);
  }
  body.append(controls);

  let selected: CUnit | undefined;
  const selection = () => {
    hint.textContent = selected ? selected.def.name + ' · Choose a gold tile' : 'Select a stack to reposition';
  };
  function candidate(u: CUnit, x: number, y: number): Deployment | null {
    const arrangement = c.formation(side);
    arrangement.slots[u.slot] = { x, y };
    return c.deploy(arrangement, true) ? arrangement : null;
  }
  function move(next: Deployment | null) {
    if (!next || !selected || !c.deploy(next)) return false;
    sfx('click');
    render(selected.slot);
    return true;
  }
  function place(el: HTMLElement, x: number, y: number, size = 1) {
    el.style.gridColumn = x + 1 + ' / span ' + size;
    el.style.gridRow = y + 1 + ' / span ' + size;
    board.append(el);
  }
  function render(focusSlot?: number) {
    board.replaceChildren();
    selection();
    const here = c.formation(side);
    reset.disabled =
      !selected &&
      Object.entries(here.slots).every(([slot, p]) => {
        const q = initial.slots[Number(slot)];
        return p.x === q.x && p.y === q.y;
      });
    for (let y = 0; y < CH; y++)
      for (let x = 0; x < CW; x++) {
        const open = x >= left && x < left + depth;
        const cell = h('div', 'rank-cell' + (open ? ' home-rank' : ''));
        if (x === WALL && c.walls[y >> 1]) {
          const gate = y >> 1 === GATE;
          cell.classList.add(gate ? 'gate' : 'wall');
          cell.title = gate ? 'Gate' : 'Wall';
        } else if (c.obstacles.has(y * CW + x)) {
          cell.classList.add('obstacle');
          cell.title = 'Obstacle';
        }
        const kind = c.runes.get(y * CW + x);
        if (kind) {
          cell.classList.add('field-rune');
          cell.style.backgroundImage = 'url("' + runes[kind].icon + '")';
          cell.title = runes[kind].name + ' · ' + runes[kind].stat;
        }
        place(cell, x, y);
        if (!selected || !open || c.unitAt(x, y)) continue;
        // A large stack can cover the clicked square with any corner.
        const n = selected.size - 1;
        const next =
          candidate(selected, x, y) ??
          (n
            ? (candidate(selected, x - n, y) ?? candidate(selected, x, y - n) ?? candidate(selected, x - n, y - n))
            : null);
        if (!next) continue;
        const target = h('button', 'open-rank');
        target.setAttribute('aria-label', 'Place ' + selected.def.name + ' at ' + (x + 1) + ', ' + (y + 1));
        target.onclick = () => move(next);
        const goal = next.slots[selected.slot];
        const ghost = h('div', 'formation-ghost');
        const preview = () => place(ghost, goal.x, goal.y, n + 1);
        target.onmouseenter = target.onfocus = preview;
        target.onmouseleave = target.onblur = () => ghost.remove();
        place(target, x, y);
      }
    for (const u of c.units) {
      const ours = side === u.side;
      const button = h(
        'button',
        'rank-stack ' + (ours ? 'ours' : 'foe'),
        '<img alt="" src="' + creaturePortrait(u.def.id) + '"><span>' + u.count + '</span>',
      );
      button.title = u.def.name + (ours ? ' · Select' : ' · Inspect');
      button.setAttribute('aria-label', (ours ? 'Your ' : 'Enemy ') + u.def.name + ' · ' + u.count);
      if (ours) button.setAttribute('aria-pressed', String(u === selected));
      bindDetails(button, () => inspectCreature(u.def.id));
      button.addEventListener('keydown', (e) => {
        if (!ours || e.altKey || e.metaKey || e.ctrlKey) return;
        const delta: Record<string, number[]> = {
          ArrowUp: [0, -1],
          ArrowLeft: [-1, 0],
          ArrowDown: [0, 1],
          ArrowRight: [1, 0],
        };
        if (!Object.hasOwn(delta, e.key)) return;
        e.preventDefault();
        selected = u;
        const [dx, dy] = delta[e.key];
        if (!move(candidate(u, u.x + dx, u.y + dy))) render(u.slot);
      });
      button.onclick = () => {
        if (!ours) return void inspectCreature(u.def.id);
        selected = selected === u ? undefined : u;
        sfx('click');
        render(u.slot);
      };
      place(button, u.x, u.y, u.size);
      if (ours && focusSlot === u.slot) button.focus({ preventScroll: true });
    }
    if (selected) {
      const current = selected;
      const info = h('button', 'rank-info', 'ⓘ');
      info.setAttribute('aria-label', 'Inspect ' + current.def.name);
      info.onclick = () => inspectCreature(current.def.id);
      hint.prepend(info);
    }
  }
  reset.onclick = () => {
    selected = undefined;
    c.deploy(initial);
    render();
    board.querySelector<HTMLButtonElement>('.ours')?.focus();
  };
  render();
  return body;
}
