import { GUILD_RANKS, SCHOOLS, schoolBonus, SPELL_LIST, spellDesc, type SpellDef } from '../data/spells';
import { heroStat, maxMana } from '../game/rules';
import type { Hero } from '../game/types';
import { h, openModal } from './dom';
import { spellIcon } from './illustrations';
import { sfx } from './audio';
import './spellbook.css';

/** The same personal spellbook is used for browsing and combat targeting. */
export function openSpellbook(hero: Hero, choose?: (spell: SpellDef) => void, travel?: (spell: SpellDef) => void) {
  const power = heroStat(hero, 'sp');
  const known = SPELL_LIST.filter(spell => hero.spells.includes(spell.id) && (!choose || spell.kind !== 'travel'));
  const book = h('section', 'grimoire');
  book.setAttribute('role', 'dialog');
  book.setAttribute('aria-modal', 'true');
  book.setAttribute('aria-label', 'Spellbook');
  const header = h('header', 'grimoire-head', `${spellIcon('book')}<h2>Spellbook</h2>`);
  header.append(
    h(
      'div',
      'book-stats',
      `<b>${hero.name}</b><span>${known.length} ${known.length === 1 ? 'spell' : 'spells'}</span><strong>${hero.mana} / ${maxMana(hero)} mana</strong>`,
    ),
  );
  const close = h('button', 'book-close', '×');
  close.setAttribute('aria-label', 'Close spellbook');
  close.title = 'Close spellbook (Esc)';
  header.append(close);
  const pages = h('div', 'book-pages');
  const prior = document.activeElement;
  const dismiss = openModal(book, 'book-back');
  function finish() {
    window.removeEventListener('keydown', key, true);
    dismiss();
    if (prior instanceof HTMLElement && prior.isConnected) prior.focus({ preventScroll: true });
  }
  function key(e: KeyboardEvent) {
    if (e.code === 'Escape' || e.code === 'KeyS' || (!choose && e.code === 'KeyB') || (choose && e.code === 'KeyC')) {
      e.preventDefault();
      if (!e.repeat) finish();
    }
    if (e.code === 'Tab') {
      const buttons = book.querySelectorAll<HTMLButtonElement>('button:enabled');
      const first = buttons[0],
        last = buttons[buttons.length - 1];
      if (document.activeElement === (e.shiftKey ? first : last)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    }
    e.stopPropagation();
  }
  close.onclick = finish;
  const groups = known.some(s => s.kind === 'travel')
    ? ['Adventure', 'Battle'] : ['Damage & Curses', 'Blessings & Healing'];
  for (const group of groups) {
    const entries = known.filter(s => {
      if (group === 'Adventure') return s.kind === 'travel';
      if (group === 'Battle') return s.kind !== 'travel';
      return (group === 'Blessings & Healing') === (s.kind === 'buff' || s.kind === 'heal');
    });
    if (!entries.length) continue;
    const page = h('div', 'book-page');
    page.append(h('h3', '', group));
    for (const spell of entries) {
      const bonus = schoolBonus(spell, hero.skills);
      const low = hero.mana < spell.mana;
      const cast = spell.kind === 'travel' ? travel : choose;
      const state = low ? 'Low mana' : cast ? 'Cast' : '';
      const entry = h(
        cast ? 'button' : 'div',
        'spell-entry' + (low ? ' low' : ''),
        `${spellIcon(spell.id)}<span class="spell-copy">
        <span class="spell-name"><b>${spell.name}</b><em>${spell.mana} mana</em></span>
        <span class="spell-desc">${spellDesc(spell, power, hero.skills)}</span>
        <span class="spell-meta">${SCHOOLS[spell.school]}${bonus ? ` +${bonus} SP` : ''} · Level ${GUILD_RANKS[spell.level - 1]}${state ? ' · ' + state : ''}</span>
        </span>`,
      );
      if (entry instanceof HTMLButtonElement && cast) {
        entry.disabled = low;
        entry.onclick = () => {
          finish();
          cast(spell);
        };
      }
      page.append(entry);
    }
    pages.append(page);
  }
  if (!known.length) pages.append(h('div', 'book-page book-empty', 'No spells learned yet.'));
  const note = groups[0] === 'Adventure'
    ? (travel ? 'Select an adventure spell. Confirm a destination to cast.' : 'Cast adventure spells from the map spellbook (B).')
    : choose && known.length
    ? 'Choose a spell, then select its target.'
    : 'Visit a Mage Guild to learn the spells it offers.';
  book.append(header, pages, h('footer', '', note));
  book.parentElement!.onclick = (e) => {
    if (e.target === book.parentElement) finish();
  };
  window.addEventListener('keydown', key, true);
  close.focus({ preventScroll: true });
  sfx('click');
}
